/**
 * Delay before a retry: exponential backoff with full jitter.
 *
 * Chat sites rate-limit per IP, so retrying straight away mostly hits the same
 * limit. Full jitter (a random delay between 0 and the exponential cap)
 * also keeps concurrent pages from retrying in lockstep.
 *
 * @param {number} retryCount - How many times this request has already failed (0 = first attempt)
 * @param {Object} [options]
 * @param {number} [options.baseMs=2000] - Cap for the first retry
 * @param {number} [options.maxMs=30000] - Upper bound for any delay
 * @param {Function} [options.random=Math.random] - Source of randomness in [0, 1)
 * @returns {number} Delay in milliseconds
 */
export function backoffDelayMs(retryCount, { baseMs = 2000, maxMs = 30000, random = Math.random } = {}) {
  if (retryCount <= 0) return 0;
  const cap = Math.min(maxMs, baseMs * 2 ** (retryCount - 1));
  return Math.floor(random() * cap);
}
