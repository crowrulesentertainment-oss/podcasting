const STATES = new Set(["signed-out","ready","syncing","offline","online-awaiting-user","conflict","failed","recovery-required","session-mismatch","storage-error"]);
const LABELS = {
  "signed-out": "Sign in to sync your listening collections",
  ready: "All changes are saved on this device",
  syncing: "Syncing your changes",
  offline: "You're offline — changes are waiting",
  "online-awaiting-user": "Connection restored. Your changes are saved on this device. Select Sync now when you’re ready.",
  conflict: "A change needs your review",
  failed: "Some changes could not be saved",
  "recovery-required": "Your local sync data needs attention",
  "session-mismatch": "Your account session changed — sync is paused",
  "storage-error": "Local storage is unavailable — changes are not queued",
};
export function deriveListenerSyncView(snapshot = {}) {
  const state = STATES.has(snapshot.state) ? snapshot.state : "storage-error";
  const queue = Array.isArray(snapshot.queue) ? snapshot.queue : [];
  const counts = {
    pending: queue.filter(item => item?.state === "pending" || item?.state === "sending").length,
    conflicted: queue.filter(item => item?.state === "conflicted").length,
    failed: queue.filter(item => item?.state === "failed").length,
  };
  const blocked = ["signed-out","offline","online-awaiting-user","conflict","failed","recovery-required","session-mismatch","storage-error"].includes(state);
  return Object.freeze({
    state,
    label: LABELS[state],
    counts: Object.freeze(counts),
    canSync: (state === "ready" || state === "online-awaiting-user") && counts.pending > 0,
    canReview: state === "conflict" || counts.conflicted > 0,
    canRecover: state === "recovery-required" || state === "failed" || state === "storage-error",
    isBlocked: blocked,
    announcement: LABELS[state] + ". " + counts.pending + " waiting, " + counts.conflicted + " conflicts, " + counts.failed + " failed.",
  });
}
