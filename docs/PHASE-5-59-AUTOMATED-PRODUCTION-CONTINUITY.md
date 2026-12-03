# Phase 5.59 — Automated Production Continuity & Archive Services

## Overview

Phase 5.59 moves documentary archive processing and network connectivity incident detection out of the browser and into a scheduled Supabase Edge Function.

The production Network Master Control dashboard is now a monitoring and control interface. It no longer needs to remain open for archive transfers or scheduled connectivity checks to run.

## Components

- Edge Function: `cr-documentary-archive-worker`
- Schedule: `cr-documentary-archive-worker-59`, every minute
- Scheduler: Supabase Cron (`pg_cron`) and `pg_net`
- Credential storage: Supabase Vault
- Worker authentication: random bearer token stored in Vault; only its SHA-256 hash is stored in a table readable by `service_role`
- Archive queue: `podcast_documentary_festival_archive_handoffs`

The Edge Function has platform JWT verification disabled because the scheduled request uses a dedicated random bearer token. The function validates that token against the stored hash before using its server-side Supabase secret key. The publishable key in the Cron request is only the API gateway key; it is not treated as worker authorization. No service-role or secret key is embedded in the repository or browser.

## Persistent archive processing

Every minute the worker:

1. Reads due archive handoffs.
2. Atomically claims eligible rows with a five-minute worker lease.
3. Copies eligible files from the private `crowrules-podcast-studio` bucket into `festival-archive/<festival>/<recording>/<filename>`.
4. Checks source and destination object metadata.
5. Verifies equal, nonzero file sizes and matching MIME types when available.
6. Compares ETags when both are exposed by Storage.
7. Marks verified transfers `handed_off`, or records the error and schedules a retry.

The worker supports up to five attempts by default. Retry delay uses exponential backoff (1, 2, 4, 8, 16 minutes, capped at 60 minutes). Permanent errors such as an unsupported bucket or invalid archive path are not retried. Stale processing leases are reclaimed after expiry.

The source recording is retained. This is a copy, not a destructive move. The archive copy is stored in the same private bucket under a separate path; a separate cold-storage bucket is not configured.

## Network connectivity watchdog

The same scheduled worker inspects endpoint telemetry for active camera routes. It creates deduplicated connectivity incidents when:

- an endpoint reports a failed connection; or
- an active endpoint has not reported a heartbeat for more than 30 seconds.

Worker-detected incidents are identified by `detected_by_worker = true` and do not impersonate a human reporter. Incidents remain open for the production team to investigate and resolve; the watchdog does not automatically close them merely because a heartbeat resumes.

## Security hardening

- Archive handoff rows retain RLS and festival/staff scoping.
- Corrected the archive handoff staff-policy predicate to match the row's festival ID rather than a tautological staff-table comparison.
- Browser clients cannot forge worker attempt counts, leases, worker IDs, verification results, archive paths, or successful handoff status.
- The worker authentication hash table has RLS enabled and is not readable by `anon` or `authenticated`.
- Vault holds the worker bearer token, project URL, and gateway publishable key.
- OBS WebSocket credentials and TURN credentials remain separate from this worker and are not stored here.

## Operations

- Cron job: Supabase Dashboard → Integrations → Cron → `cr-documentary-archive-worker-59`
- Cron execution history: inspect `cron.job_run_details`
- HTTP invocation responses: inspect `net._http_response`
- Edge Function logs: Supabase Dashboard → Edge Functions → `cr-documentary-archive-worker`
- Network Master Control shows archive status, attempt count, last error, next retry time, and verification metadata.

The dashboard's archive button now refreshes queue status only. It does not perform a browser-side copy or expose the worker credential.

## First production verification

There were no festival archive recordings or active network routes in the project during implementation. The scheduled Edge Function has been invoked successfully by Cron and returned HTTP 200 with an empty queue. This verifies the scheduled invocation and worker authentication path, not a real object transfer or a real connectivity incident.

To verify a real handoff:

1. Create a festival, two studios, and an active camera route.
2. Complete a private recording upload into `crowrules-podcast-studio`.
3. Queue the recording in the Network workspace.
4. Wait for the next scheduled worker run.
5. Confirm the handoff status is `handed_off`, inspect the archive path, and compare the source and destination metadata.

To verify the watchdog, bring both route endpoints online, then stop one endpoint without closing the route. After the heartbeat threshold and next Cron run, confirm a connectivity incident appears in Network Master Control.

## Limits

- Only the private `crowrules-podcast-studio` bucket is currently supported for automated copies.
- The project bucket has a 500 MB object upload limit.
- Verification is metadata-based (size, MIME type, and ETag when available), not a cryptographic full-file checksum.
- The watchdog depends on endpoint heartbeats; it does not test the user's ISP, OBS hardware, or physical camera independently.
- No real multi-studio or recording-copy E2E test was possible because the project currently has no festival studios, active camera routes, or queued festival recordings.
