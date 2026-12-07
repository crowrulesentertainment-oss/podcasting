# Phase 3.50 — Listener Conflict Review Prototype

## Scope

This milestone builds an isolated, static prototype for reviewing cross-device custom-collection conflicts. It is not wired into Listener Studio and is not linked from the production navigation.

## Prototype

Open `prototypes/collection-conflict-review.html` locally. The page uses sample in-memory data to compare two device snapshots, preview choosing either version or keeping both membership additions, cancel without discarding either candidate, and preview restoring a deleted collection under a new ID.

## Safety boundaries

- No Supabase client, Auth session, network requests, browser storage, or production data.
- No writes, migrations, grants, RLS changes, or Edge Function changes.
- No live navigation or production activation.
- Review requires matching account ownership.
- A restore receives a new collection ID and starts at revision zero; it never revives a tombstoned identity.
- Conflict choices return copies; both original snapshots remain available for audit/recovery.
- "Keep both" is only available for membership conflicts. Reorder conflicts require an explicit device-version choice; no timestamp or generic merge silently wins.

## Automated acceptance tests

`supabase/tests/phase-3.50-collection-conflict-review.test.ts` verifies explicit version selection, membership merge de-duplication, cancellation preservation, account isolation, fresh-ID restore, and rejection of unsafe generic reorder merging.

This is a prototype and contract test only. A production implementation still requires the separately reviewed sync schema, server-side authorization, durable operation queue, optimistic concurrency, privacy testing, and explicit rollout approval.
