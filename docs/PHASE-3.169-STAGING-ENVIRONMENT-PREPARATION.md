# Phase 3.169 — Staging Environment Preparation

## Deliverables
- Interactive checklist: `/prototypes/phase-3.169-staging-preparation.html`
- Five workstreams: isolation/configuration, database/RPC contract, Auth/RLS/security, synchronization rehearsal, recovery/observability.
- 22 reviewer-marked prerequisites.
- JSON preparation report and print/PDF workflow.
- Chromium, Firefox, and WebKit automated tests.

## Environment status
No separate Supabase staging project or isolated backend was provisioned by this phase. No credentials were requested or stored. This phase creates the preparation and evidence workflow only.

## Required technical verification before rehearsal
1. Confirm an isolated staging project and independent configuration.
2. Inventory the exact staging schema and playlist operation contract before implementing any migration.
3. Verify RPC signatures, execution privileges, security mode, search_path, and idempotency.
4. Verify RLS and ownership behavior for owner, unrelated authenticated user, and anonymous access.
5. Rehearse all six operations, retry/idempotency, revision conflicts, account switching, offline replay, and concurrent tabs with synthetic data.
6. Document rollback, reset, and observability.

Supabase security review must not rely on `TO authenticated` alone; row ownership must be enforced. UPDATE policies require both `USING` and `WITH CHECK`. Do not use user-editable `user_metadata` for authorization. Never expose service-role/secret keys in browser code. Avoid SECURITY DEFINER unless justified and tightly scoped; inspect function EXECUTE grants, including default PUBLIC privileges.

## Gate semantics
All 22 checklist items marked means only that a reviewer has completed the checklist. The page deliberately reports **REVIEW REQUIRED**, not approved. Actual staging execution requires explicit human approval and a real isolated backend. Production changes and production cutover remain separately prohibited without explicit approval.

## Safety
The dashboard is static and local. It does not connect to Supabase, production, or staging; does not store secrets; and performs no schema, data, grants, policy, or RPC changes. All future rehearsal fixtures must be synthetic.
