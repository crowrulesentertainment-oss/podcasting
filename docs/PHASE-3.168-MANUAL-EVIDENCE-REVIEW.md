# Phase 3.168 — Manual Evidence Review and Release Gate

## Purpose
A local dashboard imports Phase 3.164 and Phase 3.167 JSON reports, validates their basic structure, summarizes checks, and identifies missing or incomplete evidence.

## Dashboard
`/prototypes/phase-3.168-manual-evidence-review.html`

Features:
- Import Phase 3.164 browser validation and Phase 3.167 device/accessibility reports.
- Structural validation of phase identifiers and expected arrays/objects.
- Summary of imported reports, automated failures, manual completion, and session outcome.
- Blocked/eligible-for-human-review status and explicit outstanding findings.
- Reviewer notes and downloadable JSON review bundle.

## Gate semantics
The dashboard only determines whether the imported evidence package meets basic completeness conditions. An eligible result means eligible for human staging-readiness review only. It is not staging approval, accessibility certification, or production approval.

A human reviewer must separately verify hosted Supabase schema, RPC exposure and grants, RLS/security behavior, staging rehearsal, and release authorization. The dashboard does not connect to Supabase or any production endpoint.

## Tests
Playwright runs the dashboard on Chromium, Firefox, and WebKit. Tests cover missing-report blocking, successful synthetic imports, invalid schema rejection, incomplete checklist blocking, and review export. All fixtures are synthetic.

## Safety
Files are read locally in the browser and retained only in page memory. No report upload, database write, migration, grant, policy, production API call, or production Listener Studio change occurs.
