# Phase 5.60 — Production Rehearsal, Failover Testing & Disaster Recovery

## What this phase adds

The Network Master Control workspace now includes a persistent production rehearsal register. Production leads can start and track five rehearsal types:

- Full production rehearsal
- Connectivity failover
- OBS scene failover
- Recording recovery
- Archive restoration

Each run stores a structured checklist, operator notes, evidence observations, start/completion timestamps and outcome. A run can be marked passed only after every checklist item is checked. Failed and blocked runs remain in the audit history.

## Safety design

The rehearsal interface is evidence-driven. It does not pretend to disconnect a live route, switch OBS scenes, copy a recording or restore a backup automatically. Operators perform those actions on a controlled test setup and record what they observed.

Never rehearse failure injection during a public/live broadcast. Use a test event, spare OBS scene and short test recording. Preserve the original recording; restore to a separate path.

## Disaster recovery runbook

1. Declare incident: record affected festival, studios, route, start time and operator.
2. Stabilize broadcast: switch destination OBS to the pre-built local backup scene / standby slate. Confirm audio and program output.
3. Recover source: check source OBS, Virtual Camera, relay page, browser permissions, network and TURN configuration. Reconnect only after source telemetry is healthy.
4. Protect recording: stop writing to a damaged target, preserve local OBS recording files, and verify file size and playback before any copy.
5. Recover archive: inspect the archive handoff and worker logs. Retry only after correcting the reported cause. Never overwrite the source object.
6. Restore database: use Supabase Dashboard backup / point-in-time recovery controls according to the project's available plan and retention. A database restore is project-level recovery, not a per-row undo. Verify restored schema, auth, RLS and Cron jobs before directing users back.
7. Restore media: database backups do not by themselves prove that private Storage objects are restorable. Verify the separate media copy / archive path and perform a test restore to a separate object path.
8. Validate: sign in with a normal authorized user, confirm festival scoping, verify route status, play the restored recording and inspect archive metadata.
9. Close incident: document timeline, root cause, recovery evidence and follow-up owner.

## Recovery boundaries

- The rehearsal feature records evidence; it does not create Supabase backups or change backup retention.
- Supabase platform backup / PITR availability depends on the project's plan and configuration. Check the live Dashboard before relying on a recovery point.
- Phase 5.59 archives are copies in the same private Storage bucket. They are not independent off-site backups.
- Metadata verification (size, MIME and ETag when available) is not a cryptographic checksum or proof of playable media.
- OBS failover still requires a preconfigured local backup scene and an operator. No remote OBS failover is claimed.
- Real failover, media restoration and multi-user tests require actual studios, OBS clients, routes and recording objects.

## Access

Only the festival owner and assigned director, technical director, producer or stage manager roles can read or manage rehearsal records. The table has RLS enabled, anon has no access, and no delete policy is provided.
