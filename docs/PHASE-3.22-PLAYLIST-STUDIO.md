# Phase 3.22 — Playlist Studio

## Delivered
- Edit playlist names and descriptions through the existing authenticated Supabase client.
- Toggle playlist visibility using the existing `is_public` field; updates are scoped to both playlist ID and signed-in owner ID.
- Reorder playlist episodes with drag-and-drop and persist their sequence through the existing `position` column.
- Remove individual episodes using a playlist-and-episode-scoped delete.
- Preview playlist artwork from the first episode's existing thumbnail/show artwork. Custom playlist artwork upload is not enabled because the existing playlist contract does not expose a dedicated artwork field.
- Preserve existing queue playback through `CrowRulesPlayer.setQueue`.

## Safety and limitations
- Uses existing `cr_podcast_playlists_v5` and `cr_podcast_playlist_items_v5` contracts only; no migration, grant, policy, or production data change.
- Playlist metadata writes are scoped by `id` and `user_id`; episode removal and reordering are scoped by playlist ID.
- Public/private is a visibility flag only. A public share URL or anonymous public playlist page is not added because no verified public playlist route/read contract was established.
- Reordering uses the existing numeric `position` column. Artwork is a preview, not an uploaded custom image.
- Saved episode bookmarks and private notes remain browser-local as documented in Phase 3.21.

## Verification
- Deno regression tests cover edit/update, owner scoping, visibility, removal, ordering, artwork preview, and player queue reuse.
- GitHub Actions validates the browser module and the existing disposable PostgreSQL notification integration suite. No production deployment is performed.
