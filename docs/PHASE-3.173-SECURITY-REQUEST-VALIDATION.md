# Phase 3.173 — Security Hardening & Request Validation

## Scope and safety
Phase 3.173 hardens the disposable PostgreSQL contract prototype and adds security-negative integration tests. CI provisions a throwaway PostgreSQL 16 service and uses only synthetic UUIDs. No production Supabase endpoint, project credentials, real user rows, or live data is used.

## Changes
- Strict six-action allowlist for operation names.
- Per-action field allowlists reject unknown keys and caller-supplied `user_id` / `owner_id`.
- Required fields are checked before operation execution.
- Operation IDs are validated as UUIDs before casting.
- Existing function privileges continue to deny PUBLIC and anon execution; authenticated remains the only explicitly granted caller.
- RLS checks cover anonymous table/RPC denial, owner-only playlist reads, direct cross-owner insert denial, owner-scoped operation ledger reads, and cross-owner mutation denial.
- Input-negative tests cover unsupported protocol/action, malformed UUID, missing required field, unexpected fields, and overlong name/description.

## Test boundaries
The tests exercise the isolated Phase 3.171 prototype and its mock `auth.uid()`, not the production Supabase API gateway or live RLS definitions. PostgreSQL role switching validates database grants and policies in the fixture. It does not cryptographically verify JWTs. Some PostgreSQL errors may be raised by UUID, type, or table constraints; the tests assert rejection rather than relying on error text.

The fixture is intentionally a simplified disposable model. No claim is made that production table columns, constraints, RLS policies, or RPC signatures match it. This phase is not a penetration test, load test, or third-party security audit.

## Release decision
**Production: NO-GO.** No production schema changes, grants, policies, RPC deployment, client integration, feature flags, dual writes, or cutover are included. Production approval and separate read-only schema/security verification remain mandatory.
