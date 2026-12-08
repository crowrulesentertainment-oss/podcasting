# Phase 3.136 — Listener Studio playlist conflict review interface

## Delivered
- Adds a standalone responsive Listener Studio conflict-review page.
- Compares local and server playlist metadata and episode membership.
- Displays local-only, server-only, and unavailable episode IDs.
- Offers Keep Server, Keep This Device, Merge Memberships, and Cancel.
- Requires the user to inspect a plan and check an acknowledgement before the simulated confirmation.
- Uses the Phase 3.135 review/confirmation boundary and re-fetches the latest snapshot before the simulated executor is called.

## Strict limitation
The page is a synthetic demonstration. The executor is an in-memory stub; no real network request, Supabase write, IndexedDB mutation, or production Listener Studio integration occurs. The page uses hard-coded synthetic IDs and sample content. Do not treat the simulated confirmation as a live resolution.

## Verification
A Deno contract test checks all four choices, module integration, visible simulation-only warnings, and comparison fields. Real browser execution remains a manual step.
