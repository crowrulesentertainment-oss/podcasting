# Phase 3.84 — Staging evidence worksheet

Copy this worksheet only after a dedicated staging project is approved.

## Environment identity
- Project ref:
- Dashboard project URL (no credentials):
- Confirmed not production ref `cevylpnoexugwgygvtgu`: YES / NO
- Inspection date/time (UTC):
- Inspection role:
- PostgreSQL version:
- Read-only transaction confirmed: YES / NO

## Evidence checklist

| Surface | Evidence captured | Result / artifact | Status |
|---|---|---|---|
| Exposed schemas / Data API allowlist | Dashboard setting screenshot/export | | NOT VERIFIED |
| Relations and RLS flags | Query 2 | | NOT VERIFIED |
| RLS policies and expressions | Query 3 | | NOT VERIFIED |
| Table/view/sequence grants | Query 4 | | NOT VERIFIED |
| View security mode | Query 5 | | NOT VERIFIED |
| Function owner, definer, search_path, ACL | Query 6 | | NOT VERIFIED |
| BYPASSRLS role attributes | Query 7 | | NOT VERIFIED |
| Storage buckets and policies | Query 8 | | NOT VERIFIED |
| Realtime publication membership | Query 9 | | NOT VERIFIED |
| Realtime private channel authorization | Separate controlled test | | NOT VERIFIED |
| Two-user positive/negative acceptance | Phases 3.81–3.83 adapted to real schema | | NOT VERIFIED |

## Object-by-object reconciliation
For each object in `docs/PHASE-3.80-RLS-ACCEPTANCE-MATRIX.md`, record exact live name, type, owner, RLS/FORCE RLS, grants, policies, related view/function, Storage/Realtime use, and test evidence. Do not silently omit absent or renamed objects.

## Findings
- Confirmed failures:
- Unresolved questions:
- Required staging-only remediation:
- Retest evidence:
- Explicit production approval still required: YES
