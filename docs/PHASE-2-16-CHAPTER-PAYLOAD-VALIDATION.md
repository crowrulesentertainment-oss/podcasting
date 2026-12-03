# Phase 2.16 — Episode Draft Chapter Payload Validation

**Status:** Implemented on the development branch; CI verification pending.
**Production:** No changes.

## Why this phase

The Creator Studio accepts chapter data as JSON. The server previously checked only that chapters were an array with no more than 200 entries. That left the remote RPC willing to persist arbitrary nested values, even though the editor renders only string entries or objects containing supported chapter fields.

## Validation now enforced by the draft-save RPC

- Maximum 200 chapter entries.
- A chapter may be a non-empty string of at most 200 characters.
- Or it may be an object containing only `title`, `name`, `startTime`, `start_time`, and/or `start`.
- Title/name values must be strings.
- Start values must be strings or numbers.
- At least one supported label or start field must be present.
- Unknown object keys and unsupported scalar/array/null chapter entries are rejected with SQLSTATE `22023`.

This matches the shapes the current Creator Studio renderer understands and prevents unbounded/unsupported chapter structures from being stored.

## Regression coverage

Added checks for:
- Rejecting an object with an unknown property.
- Rejecting a numeric chapter entry.
- Accepting a string chapter and an object chapter using `title` and `startTime`.

The checks run in the existing disposable PostgreSQL integration suite.

## Safety and deployment

The SQL remains in `supabase/drafts/` and is not an active migration. No Supabase project was modified. Remote draft mode remains disabled. The change must pass the isolated PostgreSQL integration workflow before the phase is considered verified; real Supabase Auth/JWT integration remains a separate prerequisite before production activation.
