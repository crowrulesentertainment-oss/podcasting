const CATEGORIES = Object.freeze({
  network: { retryable: true, action: "Wait for connectivity, then retry explicitly", code: "NETWORK_TRANSIENT" },
  rate_limit: { retryable: true, action: "Respect the server retry delay, then retry explicitly", code: "RATE_LIMITED" },
  authentication: { retryable: false, action: "Sign in again and verify the active account", code: "AUTH_REQUIRED" },
  conflict: { retryable: false, action: "Review the latest server snapshot and resolve the conflict", code: "REVISION_CONFLICT" },
  validation: { retryable: false, action: "Correct the operation data before trying again", code: "VALIDATION_FAILED" },
  permission: { retryable: false, action: "Verify ownership and access; do not retry blindly", code: "PERMISSION_DENIED" },
  unknown: { retryable: false, action: "Inspect the diagnostic code before taking action", code: "UNKNOWN_ERROR" }
});
const textOf = value => String(value ?? "").toLowerCase().slice(0, 500);
/** @param {{code?: string, message?: string, status?: number | string}} error */
export function categorizePlaylistSyncError(error = {}) {
  const code = textOf(error.code);
  const message = textOf(error.message);
  const status = Number(error.status);
  if (status === 429 || /rate.?limit|too many requests|retry.after/.test(code + " " + message)) return { category: "rate_limit", ...CATEGORIES.rate_limit };
  if (status === 401 || /auth|jwt|token.expir|not.signed.in/.test(code + " " + message)) return { category: "authentication", ...CATEGORIES.authentication };
  if (status === 403 || /permission|forbidden|not.owner|rls/.test(code + " " + message)) return { category: "permission", ...CATEGORIES.permission };
  if (status === 409 || /conflict|revision|stale.version/.test(code + " " + message)) return { category: "conflict", ...CATEGORIES.conflict };
  if (status === 400 || status === 422 || /invalid|validation|malformed/.test(code + " " + message)) return { category: "validation", ...CATEGORIES.validation };
  if (/network|offline|timeout|timed.out|timedout|econn|temporar|connection.reset|fetch.failed/.test(code + " " + message) || status >= 500) return { category: "network", ...CATEGORIES.network };
  return { category: "unknown", ...CATEGORIES.unknown };
}
/** @param {{status?: string, category?: string, attempts?: number, maxAttempts?: number, online?: boolean, conflictOpen?: boolean}} options */
export function getPlaylistRetryEligibility(options = {}) {
  const { status, category, attempts = 0, maxAttempts = 5, online = true, conflictOpen = false } = options;
  const reasons = [];
  if (status !== "failed") reasons.push("Operation is not in a failed state");
  if (!CATEGORIES[category]?.retryable) reasons.push("Error category is not safe for automatic retry");
  if (!Number.isInteger(attempts) || attempts < 0 || attempts >= maxAttempts) reasons.push("Retry attempt limit reached or attempt count invalid");
  if (!online) reasons.push("Browser is offline; wait for connectivity");
  if (conflictOpen || category === "conflict") reasons.push("An unresolved conflict must be reviewed first");
  return { eligible: reasons.length === 0, reasons, maxAttempts };
}
const allowedEventTypes = new Set(["queued", "send_started", "send_failed", "acknowledged", "retry_scheduled", "conflict_detected", "conflict_reviewed", "recovered"]);
/** @param {{records?: Array<Record<string, unknown>>, events?: Array<Record<string, unknown>>, generatedAt?: string, connectivity?: string}} options */
export function buildPlaylistSyncSupportBundle(options = {}) {
  const { records = [], events = [], generatedAt = new Date().toISOString(), connectivity = "unknown" } = options;
  const safeRecords = records.map((record, index) => {
    const classification = categorizePlaylistSyncError({ code: record.errorCode, message: record.errorMessage, status: record.httpStatus });
    const retry = getPlaylistRetryEligibility({ status: record.status, category: record.errorCategory || classification.category, attempts: record.attempts, online: connectivity === "online", conflictOpen: record.status === "conflict" });
    return {
      operationRef: "operation-" + (index + 1),
      action: /^[a-z]+\.[a-z]+$/.test(String(record.action || "")) ? record.action : "unknown",
      status: ["pending", "synced", "failed", "conflict", "held"].includes(record.status) ? record.status : "unknown",
      errorCategory: record.errorCategory || classification.category,
      diagnosticCode: CATEGORIES[record.errorCategory || classification.category]?.code || "UNKNOWN_ERROR",
      attempts: Number.isInteger(record.attempts) && record.attempts >= 0 ? record.attempts : 0,
      retryEligible: retry.eligible,
      updatedAt: /^\d{4}-\d{2}-\d{2}/.test(String(record.updated || "")) ? String(record.updated).slice(0, 32) : null
    };
  });
  const safeEvents = events.filter(event => allowedEventTypes.has(String(event.type))).slice(-100).map((event, index) => ({
    eventRef: "event-" + (index + 1),
    operationRef: typeof event.recordIndex === "number" && Number.isInteger(event.recordIndex) && event.recordIndex >= 0 && event.recordIndex < safeRecords.length ? "operation-" + (event.recordIndex + 1) : null,
    type: String(event.type),
    at: typeof event.at === "string" && /^\d{4}-\d{2}-\d{2}/.test(event.at) ? event.at.slice(0, 32) : null
  }));
  return {
    schemaVersion: 1,
    reportType: "playlist-sync-support-bundle",
    generatedAt,
    environment: "synthetic-demo",
    connectivity: connectivity === "online" || connectivity === "offline" ? connectivity : "unknown",
    privacy: { identifiersRedacted: true, payloadsExcluded: true, rawErrorsExcluded: true, accountAndMediaDataExcluded: true },
    records: safeRecords,
    eventHistory: safeEvents
  };
}
