# Phase 3.188 — Queue Regression Test Repair

## Scope
Repair two stale test fixtures uncovered by the broader workflow run. No runtime behavior or production code is changed.

## Repairs
- Phase 3.177 lifecycle diagnostics now expect the complete queue state map, including the `discarded` status.
- Phase 3.110 Listener Sync Runtime fake IndexedDB store now implements the required `close()` lifecycle method.

## Verification
The targeted Deno test files are run by the existing regression workflows after this commit. The change is test-only.

## Safety
No Supabase project was connected. No database, Auth, Storage, RLS, grants, schema, production data, or feature flags were modified.
