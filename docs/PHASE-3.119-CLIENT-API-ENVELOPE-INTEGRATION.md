# Phase 3.119 — Listener Studio Client API Integration Preparation

**Branch:** `main`  
**Status:** Prototype adapter and synthetic contract tests  
**Production decision:** **NO-GO — not deployed**

## Changes

The queue-to-Supabase bridge now recognizes the Phase 3.118 envelope:

- Exact acknowledgement requires the server-returned `operationId` to equal the submitted operation ID. Missing/mismatched IDs are not acknowledged.
- Revision conflicts are converted into the queue's collection snapshot shape.
- Permanent API codes become permanent queue failures.
- Retryable API codes preserve the queued operation for a later explicit retry.
- Unknown or internally inconsistent envelopes fail closed as retryable.
- Error messages and database details are discarded at the bridge boundary.

The legacy prototype response format remains supported while the repository endpoint is still a design candidate.

## Error mapping

| API code | Queue result |
|---|---|
| UNAUTHENTICATED, FORBIDDEN | Permanent |
| INVALID_ARGUMENT, RESOURCE_NOT_FOUND | Permanent |
| ALREADY_EXISTS, INVALID_REFERENCE | Permanent |
| RETRYABLE_CONFLICT, RETRYABLE_DATABASE | Retryable |
| RETRYABLE_BUSY, RETRYABLE_CANCELLED | Retryable |
| INTERNAL_ERROR | Retryable |

A conflict is not treated as a permanent failure or a transient transport error. It is returned with the current server snapshot for the existing explicit conflict-review flow.

## Verification

The Phase 3.119 Deno test suite covers exact acknowledgement identity, mismatch/missing acknowledgement IDs, conflict snapshot normalization, malformed snapshots, all documented permanent/retryable codes, and unknown envelopes.

## Boundaries

- No live endpoint has been created or invoked.
- No production Listener Studio module imports this prototype.
- No production Supabase schema, grants, policies, migrations, Edge Functions, secrets, or Data API settings were changed.
- Actual Supabase/PostgREST response decoding and hosted JWT behavior remain unverified.
