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
