# Phase 3.101 — Listener Studio visual conflict resolution

**Status: prototype and deterministic decision contract only.**

Phase 3.101 introduces a visual review surface for comparing the latest server collection with a locally queued version. It is intentionally separate from the production Listener Studio page.

## Prototype

Open `prototypes/listener-studio-conflict-resolution.html` through the repository's GitHub Pages deployment or a local static server. The page uses synthetic sample data and imports `prototypes/collection-conflict-resolution.js`.

The review presents:
- Current server snapshot and revision.
- Local device snapshot and revision.
- **Keep server** — preview the exact server membership.
- **Keep this device** — preview the local membership and ordering.
- **Merge memberships** — preserve server ordering and append local-only memberships.
- **Cancel** — preserve both versions and close the review.

Every preview is based on the latest server revision. The module rejects cross-account, cross-collection, deleted, malformed, or duplicate-membership snapshots. The original snapshots are never mutated.

## Safety boundaries

- No authentication, network request, Supabase access, browser storage, or production collection is used.
- The prototype does not save or submit a resolution.
- Every choice is a preview and explicitly indicates that confirmation would be required.
- The module does not invent a backend operation type or claim that a preview is synchronized.
- Deleted collections remain protected; restoration must create a new collection identity.

## Verification

`supabase/tests/phase-3.101-collection-conflict-resolution.test.ts` covers server/local/merge decisions, ordering, base revision, immutable source snapshots, cancellation, account and collection isolation, deleted collections, malformed revisions, and duplicate memberships.

The Phase 3.101 test is included in the editorial contract CI workflow. Passing synthetic tests validates this deterministic prototype contract only; it does not prove live Supabase policies or production Listener Studio behavior.
