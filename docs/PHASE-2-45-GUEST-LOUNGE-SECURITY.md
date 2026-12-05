# Phase 2.45 — Guest Lounge Security & Workflow Verification

**Status:** Candidate regression contract added; CI validation pending.
**Branch:** `podcasting-2027`
**Production impact:** None. No production schema, Auth, RLS, Storage, Edge Function, or feature-flag changes.

## Scope

The existing Guest Lounge supports authenticated guest profiles, guest applications, invitations, invitation responses, recording-room preparation, readiness updates, and host-message threads. This phase adds a dedicated regression gate around the guest-facing authorization and privacy boundaries.

## Regression contract

- The guest workspace remains hidden until Supabase confirms an authenticated user.
- Profile and application reads are scoped to the current authenticated user.
- Invitations, recording rooms, and conversation threads are queried with the current guest user ID.
- Accept/decline operations are restricted to the current guest and invitations still in the invited state.
- Recording readiness updates are restricted to the current guest.
- Messages are loaded only for thread IDs returned by the guest-scoped thread query; new messages use the authenticated user as sender and only open threads expose a composer.
- The browser client does not request raw audio URLs, Storage object paths, bucket identifiers, or signed recording URLs.
- Database-provided strings are rendered as text, not interpreted as HTML.
- New guest profiles are created pending and unpublished.

## Important authorization boundary

Client-side user-ID filters are defense in depth, not an authorization substitute. Supabase Row Level Security and database constraints must independently enforce guest ownership for every table and write operation. This phase does not assert that production RLS has been audited or repaired; production policy verification remains a separate release gate.

## Validation

Added `tests/unit/guest-lounge-security-contract.test.js` to the standard unit-test suite (`npm run test:unit`). The candidate CI result must be checked after this commit before calling the phase validated.

## Not included

- Recording uploads, playback, private media downloads, or signed URL generation.
- Host-side invitation management or admin moderation.
- Changes to production guest tables, policies, buckets, or functions.
- Production activation.
