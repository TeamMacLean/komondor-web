import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import Recovery from "~/components/runs/RunIngestRecovery.vue";

const flushPromises = () => new Promise((resolve) => setImmediate(resolve));
const wrappers = [];
const run = {
  _id: "run-1",
  status: "pending", // deliberately stale: the queue is authoritative
  md5VerificationStatus: "pending",
  rawFiles: [],
  group: { _id: "group-1", ldapGroups: ["CN=research"] },
};
const uploaded = { name: "report.txt", uploadName: "fresh-upload-1", data: {} };
const uploader = {
  template: "<div />",
  methods: {
    getFiles() {
      return [uploaded];
    },
    isUploadComplete() {
      return true;
    },
    clear() {},
  },
};
function panel({
  ingest = { status: "failed" },
  user = { username: "member", groups: ["group-1"] },
  readOnly = false,
  post = vi.fn().mockResolvedValue({ data: { ingest: { status: "pending" } } }),
  refresh = vi.fn().mockResolvedValue(true),
  runOverride = {},
} = {}) {
  const wrapper = mount(Recovery, {
    propsData: { run: { ...run, ...runOverride }, ingest, readOnly, refresh },
    mocks: { $auth: { user }, $axios: { post } },
    stubs: {
      Uploader: uploader,
      "b-button": {
        props: ["disabled", "loading"],
        template:
          '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
      },
    },
  });
  wrappers.push(wrapper);
  return { wrapper, post, refresh };
}
const button = (wrapper, text) =>
  wrapper.findAll("button").wrappers.find((node) => node.text() === text);
const consumed = { status: "failed", errorCode: "UPLOAD_ALREADY_CONSUMED" };
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.destroy());
  vi.unstubAllEnvs();
});

describe("failed ingestion recovery", () => {
  it("explains consumed uploads from the structured code and never retries on mount", async () => {
    const { wrapper, post } = panel({ ingest: consumed });
    expect(wrapper.text()).toContain("already used by another record");
    expect(wrapper.text()).toContain(
      "original undelivered attachment list is not available"
    );
    expect(wrapper.text()).not.toMatch(
      /checksum mismatch|files are corrupt|all files arrived/i
    );
    expect(button(wrapper, "Retry existing files")).toBeUndefined();
    await wrapper.vm.submit("existing");
    expect(post).not.toHaveBeenCalled();
  });
  it.each([undefined, null, "SOMETHING_NEW"])(
    "uses generic guidance for errorCode %s, regardless of lastError",
    (errorCode) => {
      const { wrapper, post } = panel({
        ingest: {
          status: "failed",
          errorCode,
          lastError: "UPLOAD_ALREADY_CONSUMED: MD5.txt",
        },
      });
      expect(wrapper.find('[data-testid="consumed-guidance"]').exists()).toBe(
        false
      );
      expect(wrapper.text()).toContain("correct its cause");
      expect(button(wrapper, "Retry existing files")).toBeDefined();
      expect(post).not.toHaveBeenCalled();
    }
  );
  it.each([null, undefined])(
    "offers no retry for legacy missing summary %s",
    (ingest) => {
      const { wrapper, post } = panel({
        ingest: ingest === undefined ? null : ingest,
        runOverride: { status: "error" },
      });
      expect(wrapper.text()).toContain("no confirmed failed ingestion job");
      expect(wrapper.findAll("button").length).toBe(0);
      expect(post).not.toHaveBeenCalled();
    }
  );
  it("requires explicit all-undelivered consent and sends exactly the removal payload", async () => {
    const { wrapper, post } = panel({ ingest: consumed });
    await button(wrapper, "Correct additional attachments").trigger("click");
    expect(wrapper.text()).toContain("ALL undelivered additional attachments");
    expect(wrapper.text()).toContain(
      "retains delivered attachments and raw reads"
    );
    const remove = button(wrapper, "Retry without undelivered attachments");
    expect(remove.attributes("disabled")).toBeDefined();
    await wrapper.vm.submit("remove");
    expect(post).not.toHaveBeenCalled();
    await wrapper.find('[data-testid="removal-consent"]').setChecked(true);
    await remove.trigger("click");
    await flushPromises();
    expect(post).toHaveBeenCalledExactlyOnceWith("/runs/run-1/reingest", {
      additionalFiles: [],
      replaceAdditionalFiles: true,
    });
    expect(wrapper.text()).toContain("Retry queued");
    expect(wrapper.text()).toContain("not yet confirmed");
  });
  it("sends only fresh replacements by original name, leaving unrelated entries to the API merge", async () => {
    const { wrapper, post } = panel({
      ingest: consumed,
      runOverride: {
        additionalFiles: [{ file: { originalName: "delivered.txt" } }],
      },
    });
    await button(wrapper, "Correct additional attachments").trigger("click");
    wrapper.vm.uploadsChanged(true);
    await wrapper.vm.$nextTick();
    await wrapper.vm.submit("replace");
    expect(post).not.toHaveBeenCalled();
    await wrapper.find('[data-testid="names-consent"]').setChecked(true);
    await button(wrapper, "Retry with uploaded replacements").trigger("click");
    await flushPromises();
    expect(post).toHaveBeenCalledExactlyOnceWith("/runs/run-1/reingest", {
      additionalFiles: [
        {
          name: "report.txt",
          uploadName: "fresh-upload-1",
          uploadMethod: "local-filesystem",
        },
      ],
    });
    // No full replacement flag, guessed manifest, raw-file payload, or /runs/new.
    expect(post.mock.calls[0][1]).not.toHaveProperty("replaceAdditionalFiles");
    expect(wrapper.emitted("queued")[0]).toEqual([{ status: "pending" }]);
  });
  it("does not discard selected replacements through the removal action", async () => {
    const { wrapper, post } = panel();
    await wrapper.setData({
      editing: true,
      removalConfirmed: true,
      uploadNames: ["report.txt"],
    });
    await wrapper.vm.submit("remove");
    expect(post).not.toHaveBeenCalled();
  });
  it("rechecks upload completion at submission, not only its last event", async () => {
    const { wrapper, post } = panel();
    await wrapper.setData({ editing: true });
    wrapper.vm.uploadsChanged(true);
    await wrapper.setData({ namesConfirmed: true });
    wrapper.vm.$refs.uploader.isUploadComplete = () => false;
    await wrapper.vm.submit("replace");
    expect(post).not.toHaveBeenCalled();
  });
  it("prevents duplicate submissions while POST or refresh is pending and after queuing", async () => {
    let resolvePost;
    let resolveRefresh;
    const post = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvePost = resolve;
        })
    );
    const refresh = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        })
    );
    const { wrapper } = panel({ post, refresh });
    const pending = wrapper.vm.submit("existing");
    await wrapper.vm.submit("existing");
    expect(post).toHaveBeenCalledExactlyOnceWith("/runs/run-1/reingest", {});
    resolvePost({ data: { ingest: { status: "pending" } } });
    await flushPromises();
    await wrapper.vm.submit("existing");
    expect(post).toHaveBeenCalledTimes(1);
    resolveRefresh(true);
    await pending;
    await wrapper.vm.submit("existing");
    expect(post).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledOnce();
  });
  it.each([
    ["reader", { username: "reader", groups: ["other"] }, false],
    ["owner with read access", { username: "owner", groups: [] }, false],
    ["signed out", null, false],
    ["read-only storage", { username: "member", groups: ["group-1"] }, true],
  ])(
    "blocks %s in the UI and at submission",
    async (_label, user, readOnly) => {
      const { wrapper, post } = panel({
        user,
        readOnly,
        runOverride: { owner: "owner" },
      });
      expect(button(wrapper, "Retry existing files")).toBeUndefined();
      await wrapper.vm.submit("existing");
      await wrapper.vm.submit("remove");
      expect(post).not.toHaveBeenCalled();
    }
  );
  it.each([400, 401, 403, 404, 409, 500])(
    "explains HTTP %s and never resubmits automatically",
    async (status) => {
      const post = vi.fn().mockRejectedValue({
        response: { status, data: { error: "API explanation" } },
      });
      const { wrapper, refresh } = panel({ post });
      await wrapper.vm.submit("existing");
      expect(wrapper.find('[role="alert"]').text()).toContain(
        "API explanation"
      );
      expect(post).toHaveBeenCalledOnce();
      expect(refresh).toHaveBeenCalledTimes(status === 409 ? 1 : 0);
      if (status !== 409) expect(wrapper.vm.needsRefresh).toBe(true);
    }
  );
  it("refreshes a 409 storage conflict and closes mutation controls", async () => {
    let wrapper;
    const refresh = vi.fn(async () => {
      await wrapper.setProps({ readOnly: true });
      return true;
    });
    ({ wrapper } = panel({
      refresh,
      post: vi.fn().mockRejectedValue({ response: { status: 409 } }),
    }));
    await wrapper.vm.submit("existing");
    expect(wrapper.text()).toContain("storage is read-only");
    expect(button(wrapper, "Retry existing files")).toBeUndefined();
  });
  it("blocks a second POST after network uncertainty until status has been refreshed", async () => {
    const post = vi.fn().mockRejectedValue(new Error("Network Error"));
    const { wrapper, refresh } = panel({ post });
    await wrapper.vm.submit("existing");
    expect(wrapper.text()).toContain("result could not be confirmed");
    await wrapper.vm.submit("existing");
    expect(post).toHaveBeenCalledOnce();
    await wrapper.vm.refreshState();
    expect(refresh).toHaveBeenCalledOnce();
    expect(wrapper.vm.needsRefresh).toBe(false);
    expect(post).toHaveBeenCalledOnce();
  });
  it("does not call a refresh failure a failed retry", async () => {
    const { wrapper } = panel({ refresh: vi.fn().mockResolvedValue(false) });
    await wrapper.vm.submit("existing");
    expect(wrapper.text()).toContain("Retry queued");
    expect(wrapper.vm.needsRefresh).toBe(true);
    expect(wrapper.vm.errorMessage).toBe("");
  });
});
