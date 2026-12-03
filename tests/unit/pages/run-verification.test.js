import { describe, expect, it, vi } from "vitest";
import RunPage from "~/pages/run.vue";

describe("run checksum status", () => {
  const badge = (run) =>
    RunPage.computed.md5Status.call({
      run,
      storageDescription: { readOnly: false },
    });
  it("shows legacy mismatches even if the API marked verification complete", () => {
    expect(
      badge({
        md5VerificationStatus: "complete",
        rawFiles: [{ md5Mismatch: true }],
      })
    ).toMatchObject({ type: "is-danger", text: "Checksum Mismatch" });
  });
  it.each([{ disabled: true }, { skipped: 1 }, { total: 0 }])(
    "does not claim skipped checks are verified",
    (md5VerificationResult) => {
      expect(
        badge({ md5VerificationStatus: "complete", md5VerificationResult })
      ).toMatchObject({
        type: "is-warning",
        text: "Checksums Not Fully Verified",
      });
    }
  );
  it("distinguishes an ingest failure before checksums ran", () => {
    expect(
      badge({
        status: "error",
        md5VerificationStatus: "failed",
        md5VerificationAttempts: 0,
        rawFiles: [{ MD5: "abc" }],
      }).text
    ).toBe("File Ingest Failed — Checksums Not Run");
    expect(
      badge({
        status: "error",
        md5VerificationStatus: "failed",
        md5VerificationAttempts: 1,
      }).text
    ).not.toContain("Checksums Not Run");
  });
  it("shows a successful verification normally", () => {
    expect(
      badge({
        md5VerificationStatus: "complete",
        md5VerificationResult: {
          verified: 2,
          total: 2,
          mismatches: 0,
          skipped: 0,
        },
      })
    ).toMatchObject({ type: "is-success", text: "Checksums Verified" });
  });
  it("continues polling a run in processing state", () => {
    const startPolling = vi.fn();
    RunPage.mounted.call({
      storageDescription: { readOnly: false },
      run: { status: "processing", md5VerificationStatus: "complete" },
      startPolling,
    });
    expect(startPolling).toHaveBeenCalled();
  });
});

describe("run polling after ingest failures", () => {
  const failedRun = {
    _id: "run-1",
    status: "error",
    md5VerificationStatus: "pending",
    md5VerificationAttempts: 0,
    rawFiles: [],
    additionalFiles: [],
  };

  it("loads the queue summary alongside the run", async () => {
    const ingest = { status: "failed", attempts: 3 };
    const result = await RunPage.asyncData({
      route: { query: { id: failedRun._id } },
      $axios: {
        get: vi.fn().mockResolvedValue({ data: { run: failedRun, ingest } }),
      },
      error: vi.fn(),
    });

    expect(result.ingest).toEqual(ingest);
  });

  it("does not start polling a confirmed terminal ingest failure", () => {
    const startPolling = vi.fn();
    RunPage.mounted.call({
      storageDescription: { readOnly: false },
      run: failedRun,
      ingest: { status: "failed" },
      startPolling,
    });

    expect(startPolling).not.toHaveBeenCalled();
  });

  it.each([undefined, null, { status: "pending" }, { status: "claimed" }])(
    "starts polling while ingest is retrying or unknown: %j",
    (ingest) => {
      const startPolling = vi.fn();
      RunPage.mounted.call({
        storageDescription: { readOnly: false },
        run: failedRun,
        ingest,
        startPolling,
      });

      expect(startPolling).toHaveBeenCalledOnce();
    }
  );

  function pollingContext(run, ingest) {
    return {
      run: { ...failedRun, status: "processing" },
      ingest: { status: "claimed" },
      $axios: {
        get: vi.fn().mockResolvedValue({ data: { run, ingest } }),
      },
      $buefy: { toast: { open: vi.fn() } },
      md5Status: { text: "Checksums Verified", type: "is-success" },
      stopPolling: vi.fn(),
      startPolling: vi.fn(),
    };
  }

  it("stops when an active ingest becomes terminally failed", async () => {
    const context = pollingContext(failedRun, { status: "failed" });
    await RunPage.methods.fetchRunStatus.call(context);

    expect(context.run).toEqual(failedRun);
    expect(context.ingest.status).toBe("failed");
    expect(context.stopPolling).toHaveBeenCalledOnce();
  });

  it.each([undefined, null, { status: "pending" }, { status: "claimed" }])(
    "keeps polling after a failed attempt while ingest is retrying or unknown: %j",
    async (ingest) => {
      const context = pollingContext(failedRun, ingest);
      // A new response must replace a stale terminal summary, even if an
      // older API instance omits the optional queue field.
      context.ingest = { status: "failed" };
      await RunPage.methods.fetchRunStatus.call(context);

      expect(context.ingest).toEqual(ingest || null);
      expect(context.stopPolling).not.toHaveBeenCalled();
    }
  );

  it("continues polling an in-progress checksum check", async () => {
    const context = pollingContext(
      { ...failedRun, md5VerificationStatus: "in_progress" },
      { status: "failed" }
    );
    await RunPage.methods.fetchRunStatus.call(context);

    expect(context.stopPolling).not.toHaveBeenCalled();
  });

  it("still stops when ingest and verification complete normally", async () => {
    const context = pollingContext(
      { ...failedRun, status: "complete", md5VerificationStatus: "complete" },
      { status: "done" }
    );
    await RunPage.methods.fetchRunStatus.call(context);

    expect(context.stopPolling).toHaveBeenCalledOnce();
  });
});

describe("authoritative queue state and retry polling", () => {
  const run = {
    _id: "run-1",
    status: "pending",
    md5VerificationStatus: "pending",
    additionalFiles: [],
  };
  const contextFor = (updatedRun, ingest) => ({
    ...RunPage.data(),
    run,
    $axios: {
      get: vi.fn().mockResolvedValue({ data: { run: updatedRun, ingest } }),
    },
    $buefy: { toast: { open: vi.fn() } },
    stopPolling: vi.fn(),
    startPolling: vi.fn(),
    md5Status: { text: "Checksum status", type: "is-light" },
  });
  it.each(["pending", "processing", "complete", "error"])(
    "stops on mount and polling when the failed queue disagrees with Run.status=%s",
    async (status) => {
      const updated = { ...run, status };
      const context = contextFor(updated, { status: "failed" });
      RunPage.mounted.call({
        ...context,
        run: updated,
        ingest: { status: "failed" },
        storageDescription: { readOnly: false },
      });
      expect(context.startPolling).not.toHaveBeenCalled();
      await RunPage.methods.fetchRunStatus.call(context);
      expect(context.stopPolling).toHaveBeenCalledOnce();
      expect(context.startPolling).not.toHaveBeenCalled();
    }
  );
  it.each(["pending", "claimed"])(
    "polls %s retries even with terminal run and checksum states",
    async (status) => {
      const updated = {
        ...run,
        status: "error",
        md5VerificationStatus: "failed",
      };
      const context = contextFor(updated, { status });
      RunPage.mounted.call({
        ...context,
        run: updated,
        ingest: { status },
        storageDescription: { readOnly: false },
      });
      expect(context.startPolling).toHaveBeenCalledOnce();
      await RunPage.methods.fetchRunStatus.call(context);
      expect(context.stopPolling).not.toHaveBeenCalled();
    }
  );
  it("keeps active verification on mount despite terminal ingestion", () => {
    const context = contextFor(run, null);
    RunPage.mounted.call({
      ...context,
      run: { ...run, md5VerificationStatus: "in_progress" },
      ingest: { status: "failed" },
      storageDescription: { readOnly: false },
    });
    expect(context.startPolling).toHaveBeenCalledOnce();
  });
  it("starts polling after queuing and ignores GETs started before the retry", async () => {
    let resolveGet;
    const context = contextFor(run, null);
    context.$axios.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveGet = resolve;
        })
    );
    const pending = RunPage.methods.fetchRunStatus.call(context);
    RunPage.methods.retryQueued.call(context, {
      status: "pending",
      attempts: 0,
    });
    resolveGet({ data: { run, ingest: { status: "failed" } } });
    expect(await pending).toBe(false);
    expect(context.ingest.status).toBe("pending");
    expect(context.startPolling).toHaveBeenCalledOnce();
    expect(context.stopPolling).not.toHaveBeenCalled();
  });
  it("refreshes delivered attachment rows after a retry", async () => {
    const context = contextFor(
      {
        ...run,
        status: "complete",
        md5VerificationStatus: "complete",
        additionalFiles: [{ file: { originalName: "report.txt" } }],
      },
      { status: "done" }
    );
    await RunPage.methods.fetchRunStatus.call(context);
    expect(context.additionalFiles[0].fileName).toBe("report.txt");
  });
  it("distinguishes pending from running checksums and stale run errors during retry", () => {
    const badge = (status) =>
      RunPage.computed.md5Status.call({
        run: { ...run, status: "error", md5VerificationStatus: status },
        ingest: { status: "pending" },
        storageDescription: { readOnly: false },
      });
    expect(badge("pending").text).toBe("Checksum Verification Pending");
    expect(badge("in_progress").text).toBe("Verifying Checksums...");
    expect(badge("failed").text).toBe("Checksum Verification Failed");
  });
});
