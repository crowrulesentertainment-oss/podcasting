# Phase 3.118 — RPC Error Handling and API Response Contract

**Branch:** `main`  
**Status:** Synthetic candidate implementation and disposable verification  
**Production decision:** **NO-GO — not deployed**

## Response contract

The candidate adds `phase3115.apply_operation_api(...)`, a SECURITY INVOKER wrapper around the transactional RPC.

Successful mutation:
```json
{"ok":true,"outcome":"acknowledged","operationId":"...","revision":3}
```

Optimistic concurrency conflict:
```json
{"ok":true,"outcome":"conflict","revision":4,"shows":[]}
```

Safe error:
```json
{"ok":false,"error":{"code":"INVALID_ARGUMENT","retryable":false}}
```

The wrapper maps SQLSTATEs to stable client codes and never returns SQL error messages, DETAIL, or database internals.

| SQLSTATE | Client code | Retryable |
|---|---|---:|
| 28000 | UNAUTHENTICATED | No |
| 42501 | FORBIDDEN | No |
| 22023 | INVALID_ARGUMENT | No |
| P0002 | RESOURCE_NOT_FOUND | No |
| 23505 | ALREADY_EXISTS | No |
| 23503 | INVALID_REFERENCE | No |
| 40001 | RETRYABLE_CONFLICT | Yes |
| 40P01 | RETRYABLE_DATABASE | Yes |
| 55P03 | RETRYABLE_BUSY | Yes |
| 57014 | RETRYABLE_CANCELLED | Yes |
| Other | INTERNAL_ERROR | Yes |

A stale revision remains a normal `outcome: conflict`, with the latest safe collection snapshot. It is not converted into an exception.

## Transaction behavior

The wrapper catches errors in a nested PL/pgSQL exception block. PostgreSQL rolls back the failed inner operation subtransaction before the wrapper returns the normalized error. A failed mutation therefore does not persist partial membership or revision changes. Failed operations are not written to the idempotency ledger; callers should correct permanent validation failures before retrying and use a fresh operation ID when the request intent changes.

## Verification scope

- Synthetic PostgreSQL checks for acknowledgement, stale revision conflict, invalid action, missing collection, duplicate membership, and unauthenticated requests.
- Deno static contract assertions for SQLSTATE mapping, privilege boundaries, and absence of raw database error text.
- The existing concurrency stress suite remains separate and continues to exercise the underlying transactional RPC.

## Limitations

- This is not yet a full typed API schema for the browser repository; adapter integration and response decoding remain separate work.
- Error categories are intentionally coarse. Constraint violations are normalized without leaking constraint names.
- Retryable classification is conservative and must be revisited against actual Supabase/PostgREST transport behavior.
- Hosted Supabase JWT behavior, API exposure settings, function owner, and real client transport have not been validated.
- No production Supabase migrations, grants, policies, Data API settings, secrets, or Listener Studio code were changed.
