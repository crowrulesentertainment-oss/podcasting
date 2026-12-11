# NeverEnding Audio Assembly Worker

A separate, long-running Node 22 + FFmpeg process consumes approved contributions and publishes immutable MP3 master versions.

## Guarantees
- Original creator uploads are never changed or deleted.
- Every master uses a new object path in the private `neverending-audio` bucket.
- A database RPC locks each project and allocates its next version atomically.
- Only one assembly job per project can run at once; approved segments are processed by contribution number.
- Failed jobs retry automatically up to five total attempts.
- The master pointer changes only after the new file uploads and the completion RPC succeeds.
- The Supabase service-role key stays server-side and must never be added to GitHub Pages code or committed.

## Run
Copy `.env.example` to `.env`, set the Supabase URL and service-role key, then:
```sh
docker build -t crowrules-neverending-worker workers/neverending
docker run --env-file workers/neverending/.env --restart unless-stopped crowrules-neverending-worker
```
The image includes FFmpeg and ffprobe. Temporary files are removed after each job. Supabase Storage remains the durable source of truth.

Apply `supabase/migrations/20261210150000_neverending_ordered_audio_assembly_worker.sql` before starting the worker.

## Deployment
Deploy this folder as a continuously running Docker worker on a host that supports background processes. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `NEVERENDING_BUCKET`, `POLL_INTERVAL_MS`, and `MAX_AUDIO_SECONDS` as host secrets. This commit prepares the worker but does not provision or start a hosting service.
