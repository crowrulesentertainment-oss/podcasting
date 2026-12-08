# Phase 3.189 — Deterministic Collection Sync Retry Regression Repair

## Finding

The broad regression workflow exposed a timing-sensitive assertion in `phase-3.51-collection-sync-client.test.ts`. The test expected the retry delay to advance on consecutive flushes, but the production coordinator correctly defers a retry until its scheduled time. The test used the wall clock and default random jitter, so a second immediate flush could still be inside the wait window and produce a jittered value rather than the nominal delay.

## Repair

The test now injects a deterministic clock and midpoint jitter source. It advances the fake clock to each scheduled retry boundary before flushing again. The assertions continue to verify the configured exponential sequence and maximum cap (500 ms, 1,000 ms, then 1,200 ms).

Only the test fixture changed. Production sync behavior was not modified.

## Safety boundary

- No Supabase project was contacted.
- No database, Auth, RLS, grants, Edge Functions, or production data changed.
- No live staging integration or production activation occurred.
- This is deterministic automated contract testing, not production or physical-device validation.
