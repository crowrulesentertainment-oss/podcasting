# Phase 3.9 — Notification Worker Simulation & Failure Recovery

## Delivered

A deterministic, in-memory queue simulation was added to exercise the worker's intended state transitions without Supabase credentials, network calls, or notification dispatch.

Coverage includes:
- Two workers competing for one queued job.
- Expired and null-timestamp lease recovery.
- Lock-token fencing so a stale worker cannot complete or retry a reclaimed job.
- Exponential retry delay and terminal failure after five claimed attempts.
- Idempotent duplicate handling.
- Disabled preference suppression.
- Successful delivery and lease cleanup.

## Run locally

```sh
deno test supabase/tests/phase-3.9-worker-simulation.test.ts
```

The simulation is deliberately deterministic and uses a single-process in-memory model. It verifies expected state-machine behavior; it does not prove PostgreSQL row-lock/CAS behavior, actual parallel Edge Function execution, network failure modes, or the unique index under database concurrency.

## Production and staging boundaries

- No Supabase project or branch is accessed.
- No migration is applied and no Edge Function is deployed.
- No credentials, secrets, schedules, or notification deliveries are used.
- The simulation is not a replacement for the Phase 3.4 transactional SQL integration test or the Phase 3.3 staging preflight.
- Real database concurrency and Edge Function runtime validation remain blocked pending a healthy isolated staging environment and separate approval.
