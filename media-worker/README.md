# CrowRules Media Processing

Media processing for the existing `cr_creator_media_assets_62` library, using the public repository's GitHub Actions runners so the Render workspace can remain on Hobby without a paid background worker.

## What it does

- Runs every five minutes through GitHub Actions and can also be started manually.
- Processes up to five validated audio/video assets per run, then exits.
- Claims each asset with a conditional database update so overlapping runs cannot claim the same asset.
- Downloads originals from the private `crowrules-podcast-studio` Storage bucket. Originals are never overwritten or deleted.
- Normalizes audio to MP3 at 128 kbps / 48 kHz using FFmpeg loudness normalization (target -16 LUFS, -1.5 dBTP).
- Creates H.264/AAC MP4 video derivatives at up to 360p and 720p, plus an automatic JPEG thumbnail.
- Uploads derivatives to owner-scoped private Storage paths and merges derivative pointers into existing metadata.
- Updates existing processing status/progress/error fields and appends a bounded processing-history event.
- Requeues stale `processing` rows after 15 minutes.

The existing asset table's `processing_status` field is the queue. No new queue table, extension, migration, or RLS change is required. Existing browser validation must complete first and set an asset to `ready`.

## Required one-time setup

1. Open the repository's **Settings → Secrets and variables → Actions**.
2. Create a repository secret named `SUPABASE_SECRET_KEY`.
3. Paste the project's Supabase secret key into that secret. Do not put it in source code, a workflow file, a browser application, or a chat message.
4. Confirm GitHub Actions is enabled for this repository.
5. Open **Actions → CrowRules media processing** and run it manually once to verify the secret and runner setup.

The project URL and private bucket name are already configured in the workflow. The worker uses the secret key only inside the ephemeral GitHub-hosted runner.

## Runtime

- Runner: GitHub-hosted `ubuntu-24.04` standard runner.
- Schedule: every five minutes; GitHub may delay scheduled starts during high load.
- Maximum batch: five assets per run.
- File-size ceiling: 50 MiB, matching the existing upload validation limit.
- FFmpeg runs inside the repository's Docker image.
- Temporary source and derivative files live only on the ephemeral runner and are removed when the job ends.

Because this repository is public, GitHub documents standard hosted runner usage for public repositories as free. This does not change the Render workspace plan or provision Render compute. Review GitHub's current Actions usage policy and the repository's billing page periodically.

## Operational notes

Failed assets remain in `failed` state for inspection and are not retried automatically. Stale jobs are requeued if no database update is seen for 15 minutes. Processing is sequential to limit resource pressure. Derivative object paths are stable and upserted; source objects remain untouched.

If GitHub Actions is disabled, the repository secret is missing, or the scheduled run is delayed, ready assets remain queued in Supabase until a later successful run.
