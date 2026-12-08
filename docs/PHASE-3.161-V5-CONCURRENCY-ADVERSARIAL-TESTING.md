# Phase 3.161 — v5 Playlist Concurrency & Adversarial Testing

**Scope:** synthetic PostgreSQL 17 only. Uses the complete Phase 3.160 SECURITY INVOKER v5 engine and isolated disposable schema.

## Test coverage

1. **Revision race:** 12 independent authenticated PostgreSQL sessions issue different episode additions against the same revision. Expected: exactly one acknowledgement, eleven revision conflicts, one membership, one revision increment.
2. **Idempotency burst:** 12 simultaneous calls share the same owner, operation UUID, payload, and expected revision. Expected: byte-identical acknowledgement responses and exactly one ledger row.
3. **Owner-scoped key reuse:** two distinct synthetic owners use the same operation UUID independently; expected two separate ledger entries and two distinct playlists.
4. **Delete/update race:** simultaneous metadata update and tombstone requests are resolved by parent row locking. If update wins, delete retries against the fresh revision; final state must be tombstoned. A later mutation must return `playlist_deleted`.
5. **Injected transaction failure:** a disposable trigger fails at the operation-ledger insert after the mutation logic has run. Expected rollback of membership, revision, and ledger. After removing the trigger, the same operation UUID safely retries and commits once.
6. **Capacity boundary:** a playlist seeded with 500 memberships rejects the 501st addition. Revision, membership count, and idempotency ledger remain unchanged.

## Fixture

- `phase3160`, `phase3160_private`, and `phase3160_auth` schemas only.
- Synthetic owners, playlists, and published episodes.
- Exact Phase 3.160 v5 parent/membership relations and RPC functions.
- Disposable PostgreSQL 17 service in GitHub Actions.
- No hosted Supabase endpoint, credentials, real user data, or production rows.

## Interpretation

A passing run validates the tested transaction behaviors in this disposable PostgreSQL environment. It does not establish PostgREST exposure, production grant/RLS parity, real episode eligibility, collaborator semantics, browser integration, or production readiness.

**Production decision remains NO-GO.** No production migration, RPC deployment, grants, policies, Listener Studio cutover, or activation is performed.
