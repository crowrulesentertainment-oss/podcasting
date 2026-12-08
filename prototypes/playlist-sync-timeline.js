const EVENT_TYPES = Object.freeze({
  queued: { label: "Queued", stage: "queued" },
  send_started: { label: "Sync started", stage: "in_progress" },
  send_failed: { label: "Sync failed", stage: "failed" },
  acknowledged: { label: "Sync acknowledged", stage: "complete" },
  retry_scheduled: { label: "Retry scheduled", stage: "waiting" },
  conflict_detected: { label: "Conflict detected", stage: "conflict" },
  conflict_reviewed: { label: "Conflict reviewed", stage: "review" },
  recovered: { label: "Recovered", stage: "complete" }
});
const validDate = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
/** @param {{events?: Array<Record<string, unknown>>, operationCount?: number}} options */
export function buildPlaylistSyncTimeline(options = {}) {
  const { events = [], operationCount = 0 } = options;
  return events.map((event, index) => {
    const eventType = typeof event.type === "string" ? event.type : "";
    const type = EVENT_TYPES[eventType];
    if (!type) return null;
    const hasRecordIndex = event.recordIndex !== undefined && event.recordIndex !== null;
    if (hasRecordIndex && (typeof event.recordIndex !== "number" || !Number.isInteger(event.recordIndex) || event.recordIndex < 0 || event.recordIndex >= operationCount)) return null;
    const recordIndex = hasRecordIndex ? event.recordIndex : null;
    const occurredAt = validDate(typeof event.at === "string" ? event.at : null);
    if (!occurredAt) return null;
    return {
      eventRef: "event-" + (index + 1),
      operationRef: recordIndex === null ? null : "operation-" + (recordIndex + 1),
      type: eventType,
      label: type.label,
      stage: type.stage,
      occurredAt,
      timestamp: Date.parse(occurredAt)
    };
  }).filter(Boolean).sort((a,b) => a.timestamp - b.timestamp || a.eventRef.localeCompare(b.eventRef))
    .map(({timestamp,...event}) => event);
}
/** @param {Array<{label:string,type:string,operationRef:string|null,occurredAt:string}>} timeline @param {{query?:string,type?:string,operationRef?:string}} options */
export function filterPlaylistSyncTimeline(timeline, options = {}) {
  const { query = "", type = "all", operationRef = "all" } = options;
  const needle = String(query).trim().toLowerCase().slice(0,100);
  return timeline.filter(event =>
    (type === "all" || event.type === type) &&
    (operationRef === "all" || event.operationRef === operationRef) &&
    (!needle || [event.label,event.type,event.operationRef || "",event.occurredAt].join(" ").toLowerCase().includes(needle))
  );
}
/** @param {Array<{stage:string,occurredAt:string}>} timeline */
export function summarizePlaylistSyncTimeline(timeline = []) {
  const summary = { total: timeline.length, queued: 0, inProgress: 0, failed: 0, conflicts: 0, completed: 0, latestEventAt: null };
  for (const event of timeline) {
    if (event.stage === "queued" || event.stage === "waiting") summary.queued++;
    if (event.stage === "in_progress") summary.inProgress++;
    if (event.stage === "failed") summary.failed++;
    if (event.stage === "conflict") summary.conflicts++;
    if (event.stage === "complete") summary.completed++;
    if (!summary.latestEventAt || event.occurredAt > summary.latestEventAt) summary.latestEventAt = event.occurredAt;
  }
  return summary;
}
