# Phase 3.117 — Candidate RPC Adversarial Security Review

**Branch:** `main`  
**Status:** Candidate hardening and disposable contract tests  
**Production decision:** **NO-GO — do not deploy**

## Findings and corrections

1. **NULL control-field bypass:** PostgreSQL uses three-valued boolean logic. A NULL expected revision or action could make the original compound IF condition evaluate to NULL, which PL/pgSQL treats as not true. That could fall through to a no-op revision increment. The guard now explicitly rejects NULL expected revisions and NULL actions.
2. **Weak idempotency digest:** The candidate used MD5 over a serialized JSONB request. The ledger now stores the canonical JSONB request and compares it directly, avoiding digest collision assumptions and making the request binding auditable.
3. **Unbounded/loose payload shapes:** The RPC now limits serialized payload size to 4 KiB, limits collection membership and reorder lists to 500, enforces exact action-specific key sets, and checks expected JSON types. Delete accepts only an empty object.
4. **Shared auth fixture mutation:** The earlier fixture replaced auth.uid() in the shared synthetic auth schema. The helper now lives in a dedicated phase3115_auth schema with explicit grants, so the fixture does not overwrite the bootstrap's shared auth helper. The stress cleanup removes both isolated schemas.
5. **Privileges:** The candidate remains SECURITY INVOKER; schema and function grants remain explicitly scoped to the synthetic authenticated role. No SECURITY DEFINER bypass was introduced.

## New disposable assertions

- NULL revision and NULL action rejected with invalid-parameter SQLSTATE.
- Extra keys, oversized payload, and non-empty delete payload rejected.
- Existing successful operation, retry, conflict, catalog publication, RLS isolation, and multi-session stress tests remain in the suite.
- Contract tests assert JSONB request comparison and isolated auth helper use.

## Remaining risks / open review

- Need to test every action with null/missing/wrong-type fields and extreme numeric values, including JSON null members and malformed reorder arrays.
- Need a deliberate SQLSTATE/error response contract for duplicate membership, FK failures, and cast/constraint errors; avoid leaking raw database details through a public API.
- Advisory lock uses a 64-bit hash of owner+operation UUID. A collision causes extra serialization (not an authorization bypass), but a dedicated lock-key strategy and high-contention measurements remain open.
- Need review of function owner, default privileges, actual Supabase exposed-schema configuration, and grants on a clean Supabase-compatible environment.
- The fixture uses a synthetic auth helper and PostgreSQL roles; it does not prove hosted Supabase JWT verification or RLS configuration.
- Operation-ledger retention remains undefined; no pruning is implemented.

**No production Supabase schema, grants, policies, migrations, secrets, Data API settings, Listener Studio code, or activation were changed.**

## CI execution

A focused GitHub Actions workflow, `.github/workflows/phase-3-117-security.yml`, provisions only an ephemeral PostgreSQL 17 service, creates disposable `anon` and `authenticated` roles, runs the SQL fixture and Deno contracts, then runs the multi-session stress harness. It is triggered by relevant changes on `main` or manual dispatch. No hosted Supabase credentials are used.
