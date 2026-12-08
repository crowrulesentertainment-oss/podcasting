# Phase 3.163 — Listener Studio Integration Simulation

**Status: synthetic browser simulation and automated contract suite created. Production remains NO-GO.**

## Browser prototype

Preview: https://crowrulesentertainment-oss.github.io/podcasting/prototypes/phase-3.163-listener-studio-simulation.html

The standalone page imports the pure Phase 3.162 adapter and connects it only to a local simulated server. It does not import the production Listener Studio module, instantiate Supabase, call PostgREST, or access hosted credentials.

## Supported scenarios

- Create a private playlist and receive a server-generated synthetic UUID.
- Add and remove published synthetic episodes.
- Reorder the complete membership list.
- Edit name, description, and visibility.
- Tombstone a playlist.
- Chain queued operations by advancing expected revision only after the previous operation is acknowledged.
- Persist the synthetic queue and simulated server in browser localStorage for reload testing.
- Switch between two synthetic owners; a queued operation is blocked if the current session owner differs.
- Simulate a server commit followed by a lost response. The queue remains pending, and a manual retry reuses the exact operation UUID and payload to receive the original idempotent acknowledgement.
- Simulate another-device edits to create a stale-revision conflict. The conflict panel shows the server snapshot and requires an explicit choice to discard the stale local intent; it does not silently merge or replay.
- Reset only the Phase 3.163 localStorage keys.

## Automated coverage

Deno tests exercise create, server UUID handoff, sequential revision chaining, add/remove/reorder/update/delete, account switching, uncertain transport recovery, stale conflict snapshots, and unpublished-episode rejection.

The browser page is a functional local prototype, but automated tests are not a substitute for manual browser, mobile, accessibility, or multi-tab testing.

## Safety boundary

- Synthetic data only; no real creator accounts or episode records.
- No Supabase client, hosted endpoint, or network transport.
- No production Listener Studio imports or direct-write changes.
- No migration, RPC, RLS, grant, or feature-flag changes.
- Existing production direct-write paths remain unchanged.

**Production release decision: NO-GO.** A future cutover still requires production RPC and PostgREST exposure verification, fresh RLS/grant review, mapping actual episode publication and collaborator rules, browser/manual validation, staging rehearsal, and explicit approval.
