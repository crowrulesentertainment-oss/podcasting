# Phase 3.104 — Browser IndexedDB safety and multi-tab coordination

- IndexedDB schema version 2 adds a metadata store while preserving existing account queues.
- Blocked upgrades fail with a recovery message; version changes close stale connections. No queue data is deleted.
- Web Locks serializes sends by origin and account. Contention returns `locked-by-another-tab`; missing Web Locks returns `lock-unavailable` and sends nothing.
- Stable operation IDs and server idempotency are still required; Web Locks is not server-side exactly-once delivery.
- IndexedDB is not encrypted. Never persist credentials, tokens, or unnecessary personal data.

## Verification boundary

Deno CI runs deterministic lock and persistence contracts, not a browser. Manual validation in current Chromium, Firefox, and Safari—including reload persistence and storage quota behavior—remains outstanding. No automated browser runner was available in the repository during this milestone.

No hosted Supabase project, production schema, credentials, data, or production UI was changed. This remains a prototype contract, not production activation.
