import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import ReadList from "~/components/ReadList.vue";

const stubs = {
  "b-icon": true,
  "b-tooltip": true,
  "b-tag": true,
  "b-button": true,
};
describe("read rows during ingestion and verification", () => {
  it("does not tell a failed run with no reads that processing is ongoing", () => {
    const wrapper = mount(ReadList, {
      stubs,
      propsData: { runStatus: "pending", ingestFailed: true },
    });
    expect(wrapper.text()).toContain("Ingestion has stopped");
    expect(wrapper.text()).not.toContain("processing is still in progress");
    wrapper.destroy();
  });
  it.each([
    ["pending", true, false],
    ["in_progress", true, true],
    ["pending", false, false],
    [null, true, false],
    [null, false, true],
  ])(
    "verification %s, failed ingestion %s: calculating=%s",
    (verificationStatus, ingestFailed, calculating) => {
      const wrapper = mount(ReadList, {
        stubs,
        propsData: {
          runStatus: "pending",
          verificationStatus,
          ingestFailed,
          reads: [
            { _id: "read-1", file: { originalName: "read.fq.gz" }, MD5: "abc" },
          ],
        },
      });
      expect(wrapper.text().includes("Calculating...")).toBe(calculating);
      wrapper.destroy();
    }
  );
});
