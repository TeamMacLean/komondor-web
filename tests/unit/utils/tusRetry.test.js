import { describe, it, expect } from "vitest";
import {
  TUS_RETRY_DELAYS,
  shouldRetryTusError,
  isQuotaFullError,
} from "../../../utils/tusRetry";

const withStatus = (status) => ({
  originalRequest: {},
  originalResponse: { getStatus: () => status },
});

describe("shouldRetryTusError", () => {
  it("retries when the per-user upload quota is full (429)", () => {
    expect(shouldRetryTusError(withStatus(429))).toBe(true);
  });

  it("retries server errors and network failures, as tus does by default", () => {
    expect(shouldRetryTusError(withStatus(502))).toBe(true);
    expect(shouldRetryTusError(withStatus(503))).toBe(true);
    expect(shouldRetryTusError({ originalRequest: {} })).toBe(true);
  });

  it("retries 409 and 423, as tus does by default", () => {
    expect(shouldRetryTusError(withStatus(409))).toBe(true);
    expect(shouldRetryTusError(withStatus(423))).toBe(true);
  });

  it("does not retry refusals that waiting cannot fix", () => {
    [400, 401, 403, 404, 413].forEach((status) => {
      expect(shouldRetryTusError(withStatus(status))).toBe(false);
    });
  });
});

describe("isQuotaFullError", () => {
  it("recognises a 429 from the response", () => {
    expect(isQuotaFullError(withStatus(429))).toBe(true);
    expect(isQuotaFullError(withStatus(500))).toBe(false);
  });

  it("recognises a 429 from tus's error message", () => {
    expect(
      isQuotaFullError(
        new Error("tus: unexpected response, response code: 429, response text")
      )
    ).toBe(true);
    expect(isQuotaFullError(new Error("response code: 4290"))).toBe(false);
    expect(isQuotaFullError(null)).toBe(false);
  });
});

describe("TUS_RETRY_DELAYS", () => {
  it("lasts longer than an API restart", () => {
    const total = TUS_RETRY_DELAYS.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(5 * 60 * 1000);
  });
});
