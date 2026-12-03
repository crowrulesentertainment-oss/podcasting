# Phase 2.2 — Episode Detail & Production Workflow

**Status:** Read-only episode detail panels and production timeline implemented.
**Branch:** `podcasting-2027`
**Production database changes:** none

## Implemented

Each episode in Creator Studio now has an expandable detail panel containing:

- Release date, scheduled date, publication timestamp, and duration
- Explicit-content flag and access level
- Episode tags
- Show notes
- Transcript text, when present
- Chapter entries, when present
- A visual production timeline and the recorded production stage

The detail panel is collapsed by default. Long text is displayed as plain text with preserved line breaks; the UI does not interpret stored show notes or transcript content as HTML.

## Production timeline

The visual timeline currently uses a generic six-step workflow:
`draft → editing → review → ready → scheduled → published`.

It highlights the recorded `production_stage` when it matches a known stage, otherwise falls back to the episode status. This is a display aid only, not a persisted workflow state machine. The database currently reports only two distinct production-stage values: `editing` and `published`. No stage values are written or inferred back into Supabase.

## Security and field selection

Read-only schema inspection confirmed the fields used by the detail panel exist on `public.podcast_episodes`: `show_notes`, `transcript`, `tags`, `chapters`, `is_explicit`, release/scheduling timestamps, and production status.

The existing authenticated creator SELECT policy uses `private.can_manage_podcast(podcast_id)`; company admin SELECT policies also exist. The client continues to query only the current user's podcast IDs and uses an explicit column allowlist. It does not select audio/video URLs, YouTube processing internals, promotion approvals, media storage paths, or private signed URLs.

The table also has a public published-episode SELECT policy and anonymous SELECT grants on some episode fields. The Creator Studio does not broaden that public access; the existing RLS and grants remain unchanged.

## Live data observations

At implementation time, read-only aggregate queries found:
- 24 episodes with `status='published'` and `production_stage='published'`
- 1 draft episode with `production_stage='editing'`
- Current stored chapter arrays are empty in the inspected sample
- Tags and transcripts are populated only on some episodes

These are current database observations, not guarantees about future records.

## Not enabled

- Editing episode metadata or show notes
- Transcript upload/edit
- Chapter creation/reordering
- Production-stage changes
- Scheduling or publishing
- Media upload or playback
- Access-level or premium entitlement changes

The authenticated browser workflow still needs end-to-end testing before write controls are considered.

## Next: Phase 2.3 — Draft Editor & Autosave Design

Before implementing writes, audit all update/insert grants and constraints, trigger behavior, required columns, slug uniqueness, and creator/collaborator permission distinctions. Then implement a draft-only editor with validation, explicit save, conflict detection, and a safe preview. Do not enable publish/schedule/delete or premium controls as part of the draft editor.
