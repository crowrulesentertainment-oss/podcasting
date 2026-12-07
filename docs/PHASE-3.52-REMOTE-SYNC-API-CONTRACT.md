# Phase 3.52 — Remote Sync API Contract and Server Authorization Design

## Status and scope

This phase defines and tests a transport-neutral request/response contract only. It does not create an Edge Function, RPC, SQL function, table, migration, grant, RLS policy, or production network connection. The reference validator lives in `prototypes/collection-sync-api-contract.js`.

## Request envelope

A client sends:

- `protocolVersion`: integer, currently `1`.
- `operationId`: stable idempotency key, 8–128 characters.
- `collectionId`: target collection identifier, 1–128 characters.
- `expectedRevision`: non-negative integer from the last server snapshot.
- `action`: one of `collection.create`, `collection.update`, `collection.delete`, `item.add`, `item.remove`, `item.reorder`.
- `payload`: JSON object, maximum 64 KiB.

The client MUST NOT send `ownerId`, `userId`, or `user_id` as authority in either the envelope or payload. The authenticated identity comes from the verified Supabase access token at the server boundary. Client-provided owner values are never trusted.

## Response envelope

| Status | Required fields | Client behavior |
|---|---|---|
| `acknowledged` | `operationId`, `revision` | Remove only the exact acknowledged operation |
| `conflict` | `current`, optional `reason` | Retain operation and open explicit conflict review |
| `rejected` | `code`, `message` | Do not retry automatically |
| `retryable` | optional `code`, `retryAfterMs` | Retain operation and retry with bounded backoff |

Rejected codes: `invalid_request`, `unauthenticated`, `forbidden`, `deleted`, `idempotency_mismatch`. A repeated operation ID with the same canonical request must return the original outcome; reusing the same ID with a different request body must be rejected as `idempotency_mismatch`.

## Server authorization requirements

1. Verify the Supabase JWT and derive the principal from verified claims / `auth.uid()`; never accept a user ID from request JSON.
2. Require an authenticated user for every collection mutation. Anonymous access is not sufficient.
3. For every read/write, verify collection ownership against the authenticated principal. Child item writes must authorize through the parent collection.
4. Use RLS as a second enforcement layer on all exposed tables. UPDATE policies require both `USING` and `WITH CHECK`; grants and RLS are separate gates.
5. Keep operation ledger and private implementation details in a non-exposed schema unless an explicit API design justifies otherwise. Grant only the minimum roles/functions required.
6. Avoid `SECURITY DEFINER` unless a reviewed design proves it necessary. If ever used, isolate it in a non-exposed schema, validate `auth.uid()` inside it, tightly restrict EXECUTE, and audit it.
7. Perform idempotency lookup, ownership validation, revision compare, mutation, revision increment, tombstone handling, and operation-ledger write in one database transaction.
8. A stale `expectedRevision` returns the authoritative current snapshot as a conflict; never silently apply last-write-wins.
9. A tombstoned collection rejects stale edits. Restoration creates a new collection ID and records the old ID as provenance.
10. Do not leak whether another user's collection ID exists. Unauthorized and nonexistent targets should have indistinguishable outward responses where practical.

## Suggested HTTP mapping (to be confirmed with chosen transport)

- `acknowledged`: 200
- `conflict`: 409
- `rejected/invalid_request`: 400
- `rejected/unauthenticated`: 401
- `rejected/forbidden` or `deleted`: 404 (avoid object enumeration)
- `rejected/idempotency_mismatch`: 409
- `retryable`: 429 or 503, with Retry-After when available

These mappings are design guidance, not an implemented endpoint.

## Current Supabase compatibility notes

Supabase's 2026 Data API change means new public tables/functions are no longer automatically exposed by default; existing projects are included in enforcement from October 30, 2026. Explicitly review Data API exposure and grants if a future implementation adds public-schema objects. Grants control reachability; RLS controls rows. The current design therefore does not assume a new table or RPC is automatically reachable.

## Verification

`supabase/tests/phase-3.52-collection-sync-api-contract.test.ts` validates request envelopes, rejects client-asserted identity, limits payload size, checks protocol/action/revision fields, and validates all four response classes. These are contract tests, not proof of server-side authorization. Authorization still requires separate database/endpoint integration tests before production.

## Production boundary

No production schema, Data API exposure, RLS, grants, Edge Function, secrets, client integration, navigation, or listener data changed. Do not enable sync until the endpoint and transactional authorization implementation are separately reviewed, tested with two real authenticated test users, and explicitly approved for rollout.
