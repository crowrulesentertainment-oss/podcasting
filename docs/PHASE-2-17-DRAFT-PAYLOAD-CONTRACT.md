# Phase 2.17 — Episode Draft Payload Contract Alignment

**Status:** Implemented on the development branch; CI verification pending.
**Production:** No changes.

## Shared browser contract

Added `assets/js/episode-draft-validation.js` as the single browser-side contract for the Creator Studio and remote draft API. The editor validates before writing either the local recovery copy or a remote draft; the API validates again immediately before its RPC call.

The six approved fields and limits are:

| Field | Contract |
|---|---|
| `title` | Non-empty string, max 160 characters |
| `description` | String, max 5,000 characters |
| `show_notes` | String, max 20,000 characters |
| `transcript` | String, max 100,000 characters |
| `tags` | Array of at most 50 non-empty strings, max 60 characters each |
| `chapters` | Array of at most 200 supported entries |

Chapter entries are either non-empty strings (max 200 characters) or objects limited to `title`, `name`, `startTime`, `start_time`, and `start`. Labels and textual start values have explicit length limits; numeric start values must be finite and non-negative. Unknown keys, invalid types, blank values, and excessive counts are rejected.

The aggregate server payload limit remains 128 KB.

## Server enforcement and tests

The draft-only SQL now enforces the matching field lengths, tag rules, and supported chapter structures. The PostgreSQL regression harness adds over-limit description and blank-tag rejection tests.

Added Node unit tests covering the shared validator's accepted shapes, exact-field allowlist, text limits, tag constraints, chapter constraints, and aggregate payload size. The Creator Studio CI workflow now runs `npm run test:unit` before browser tests.

## Safety

The SQL remains under `supabase/drafts/`, outside the active migrations directory. No connected Supabase project was changed, remote draft mode remains disabled, and no paid services were provisioned. The new CI runs must pass before this phase is marked verified.
