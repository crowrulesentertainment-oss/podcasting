# Phase 2.3 — Draft Episode Editor

**Status:** Browser-local draft editor and listener preview implemented.
**Branch:** `podcasting-2027`
**Supabase production writes:** none

## Editor capabilities

Creator Studio now provides an editor for:
- Episode title (required, 160-character UI limit)
- Description
- Show notes
- Transcript
- Comma-separated tags
- Chapters as a JSON array

The listener preview updates as the title, description, and show notes are changed. All user-entered content is rendered as text, not interpreted as HTML.

The editor validates a non-empty title and requires chapters to parse as a JSON array. The Save local draft action stores a user- and episode-scoped draft in this browser's localStorage. Discard removes that local draft and restores the currently loaded server values.

A stored draft records the server episode's `updated_at` timestamp. If the server timestamp differs when the episode is loaded again, the editor warns that the server record changed since the local draft began. This is a warning for manual review, not an automatic merge.

## Important: local-only persistence

This phase does **not** update `public.podcast_episodes`. Drafts are stored only in the current browser profile and are not synchronized to another device, browser, or user session. Clearing browser site data can remove them. The interface explicitly tells creators that no server upload or database write occurred.

## Production database audit

Read-only inspection of the live project found:

- `podcast_episodes` has authenticated table-level SELECT, INSERT, UPDATE, and DELETE privileges, with column-level INSERT/UPDATE grants across many fields, including sensitive publishing, media, monetization, and lifecycle fields.
- The creator UPDATE policy is `TO authenticated` with both `USING` and `WITH CHECK` calling `private.can_manage_podcast(podcast_id)`.
- That helper permits the podcast creator (through `private.ensure_podcast_creator()`) or a `podcast_creators` row with `can_manage = true`. This is a manager check, not a narrower editor permission.
- The row-level policy does not restrict which columns a manager may update. A client-side allowlist alone is not a server-side security boundary.
- Several triggers run on episode updates. They include audit capture, creator badge evaluation, profile-stat refresh, premium-product synchronization, and lifecycle notifications. Some status changes can award points and notify followers. The media-validation trigger is tied to publication/media fields.

These grants and triggers mean that a direct client UPDATE is not yet an appropriately scoped draft-save API. It could permit changes to fields outside this editor or invoke side effects that need separate review.

## Security decision

No direct database writes were enabled. No RLS policies, grants, triggers, functions, tables, or migrations were changed. The editor uses a local browser draft only until a server-side draft-save contract is designed and verified.

## Next: Phase 2.4 — Safe Server-Side Draft Persistence

Recommended work:
1. Define a narrow set of draft-editable fields and enforce them server-side.
2. Preserve creator versus manager distinctions and ensure the row's podcast cannot be reassigned.
3. Prevent draft saves from changing status, publication flags, scheduling, access level, monetization, media URLs/IDs, counters, or YouTube controls.
4. Audit trigger behavior and ensure metadata-only saves do not create release notifications or award lifecycle points.
5. Add server-side optimistic concurrency using `updated_at` or a dedicated version field.
6. Test creator, manager, non-member, admin, and anonymous behavior before enabling remote saves.

Publishing, scheduling, deleting, premium access, and media upload remain separate workflows.
