# Phase 3.140 — Queue Diagnostics & Export

## Delivered
- Added `prototypes/playlist-sync-diagnostics.js`, a pure diagnostics helper for error categorization, retry eligibility, and privacy-safe support bundles.
- Error categories distinguish transient network and rate-limit failures from authentication, permission, revision conflict, validation, and unknown failures.
- Retry eligibility is explicit, bounded by the configured attempt limit, requires an online browser hint, and excludes conflicts and non-retryable categories.
- Support bundle export uses strict allowlists, generated operation/event references, and redacts account, playlist, episode, raw error, payload, stack, and URL data.
- Event history accepts only known event types and a bounded latest 100 entries.

## Safety boundaries
- This module is not wired to production Listener Studio or a live queue adapter.
- It does not retry, mutate queue records, send diagnostics, or contact Supabase.
- The support bundle contains only allowlisted metadata. Callers should still avoid passing real user data into untrusted diagnostic surfaces.
- The Phase 3.139 dashboard remains synthetic-only; this phase adds tested diagnostics primitives but does not change live sync behavior.

## Verification
- Deno tests cover error categorization, retry eligibility, retry bounds, offline behavior, conflict exclusion, and support-bundle redaction.
- Browser validation of the dashboard remains a separate manual step.

## Files
- `prototypes/playlist-sync-diagnostics.js`
- `supabase/tests/phase-3.140-playlist-sync-diagnostics.test.ts`
- `docs/PHASE-3.140-QUEUE-DIAGNOSTICS-EXPORT.md`
