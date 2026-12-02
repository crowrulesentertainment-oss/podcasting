# CrowRules Media Processing Worker

Private background worker for the existing `cr_creator_media_assets_62` media library.

## What it does

- Polls validated audio/video assets in `ready` state that do not yet have a completed FFmpeg record.
- Claims each asset with a conditional database update, so only one worker instance can claim a given asset.
- Downloads originals from the private `crowrules-podcast-studio` Storage bucket. Originals are never overwritten or deleted.
- Normalizes audio to MP3 at 128 kbps / 48 kHz using FFmpeg loudness normalization (target -16 LUFS, -1.5 dBTP).
- Creates H.264/AAC MP4 video derivatives at up to 360p and 720p, plus an automatic JPEG thumbnail.
- Uploads derivatives to owner-scoped private Storage paths and merges derivative pointers into existing metadata.
- Updates existing processing status/progress/error fields and appends a bounded processing-history event.
- Requeues stale `processing` rows after a worker restart.

The existing asset table's `processing_status` field is the queue. This avoids a new queue table, extension, migration, or RLS change. Existing browser validation must complete first and set an asset to `ready`.

## Render environment

- `SUPABASE_URL`: project URL
- `SUPABASE_SECRET_KEY`: Supabase secret key (server-side only; never put this in the website or GitHub)
- `MEDIA_BUCKET`: defaults to `crowrules-podcast-studio`
- `POLL_INTERVAL_MS`: defaults to 5000
- `MAX_FILE_BYTES`: defaults to 500 MiB

Deploy one worker instance. The service requires a paid Render background-worker plan; review the Blueprint plan before approving its creation.

## Operational notes

Failed assets remain in `failed` state for inspection and are not retried automatically. Stale jobs are requeued if no database heartbeat/update is seen for 15 minutes. The worker is intentionally sequential to limit CPU and memory pressure. Processing is idempotent at the derivative object paths and leaves the source object intact.
