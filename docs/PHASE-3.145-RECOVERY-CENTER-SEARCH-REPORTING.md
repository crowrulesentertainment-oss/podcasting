# Phase 3.145 — Recovery Center Search, Filtering & Reporting

## Delivered
- Search audit events by event type, status, generated event reference, action reference, and operation reference.
- Filter by event type and status.
- Filter inclusive calendar-date ranges.
- Sort matching events newest first.
- Show summary metrics for matching events, demo approvals, declined approvals, conflict reviews, exports, and latest activity.
- Export either the filtered result or the complete local audit history as privacy-safe JSON.

## Safety
Filtering and summaries run locally in the browser. The existing strict audit export allowlist remains in force. No account IDs, real playlist/episode IDs, payloads, credentials, raw errors, network requests, live queue adapters, or Supabase calls are introduced.

## Verification
Deno tests cover search, combined filters, inclusive date boundaries, summary metrics, malformed-record exclusion, and the Recovery Center UI contract. Manual browser testing remains separate.
