// Retry policy for tus uploads to the API.
//
// The defaults (0, 1, 3 and 5 seconds) give up within 9 seconds. That is
// shorter than an API restart, so every deploy failed whatever large uploads
// were running, and a user re-adding them started new uploads beside the
// half-finished ones. These delays add up to about 8 minutes, and tus resumes
// the same upload from its last byte on each retry. The attempt counter resets
// whenever bytes land, so a long upload that is making progress is never cut
// off by a count of earlier hiccups.
export const TUS_RETRY_DELAYS = [
  0, 1000, 3000, 5000, 10000, 20000, 30000, 60000, 60000, 60000, 120000, 120000,
];

const QUOTA_FULL = 429;

/**
 * Whether a failed tus request is worth trying again.
 *
 * Same as tus-js-client's own rule (network errors, 5xx, 409 and 423), plus
 * 429: the API's per-user upload quota is full, and a slot frees as soon as
 * one of the user's other uploads finishes, so waiting is the right answer.
 * @param {Error} err - The tus error, carrying the request and response.
 * @returns {boolean} True to retry after the next delay.
 */
export const shouldRetryTusError = (err) => {
  const status =
    err && err.originalResponse ? err.originalResponse.getStatus() : 0;

  if (status === QUOTA_FULL) {
    return true;
  }

  if (status >= 400 && status < 500) {
    return status === 409 || status === 423;
  }

  return typeof navigator === "undefined" || navigator.onLine !== false;
};

/**
 * Whether an error that reached the user was the per-user quota refusing the
 * upload, after every retry.
 * @param {Error} err - The error Uppy reported.
 * @returns {boolean}
 */
export const isQuotaFullError = (err) => {
  if (!err) return false;
  if (err.originalResponse && err.originalResponse.getStatus) {
    return err.originalResponse.getStatus() === QUOTA_FULL;
  }
  return /response code: 429\b/.test(String(err.message || ""));
};
