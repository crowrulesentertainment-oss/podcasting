## Phase 1.2 — shared application shell and public catalog bridge

- `assets/js/config.js` stores only the project's public Supabase URL and publishable key. No service-role or secret key is present.
- `assets/js/supabase-client.js` creates one browser client using pinned `@supabase/supabase-js@2.120.0` and persistent PKCE auth sessions.
- `assets/js/app-shell.js` mounts the same responsive navigation and footer on pages with `data-site-header` / `data-site-footer` placeholders. Signed-out users see sign-in/join links; signed-in users see their account email, Creator Studio, and sign-out.
- `assets/js/audio-player.js` provides a shared audio/video dock, playback controls, seek, speed, next/previous, and a session-scoped queue snapshot. Cross-page navigation restores the selected episode and position but requires a user gesture to resume playback; it does not autoplay.
- `assets/js/home-catalog.js` reads public episode metadata from `podcast_public_episodes` and public show metadata from `podcasts`. It selects explicit fields only, renders text with DOM text nodes, and offers playback only when the existing public view returns an HTTPS media URL.
- `login.html` and `signup.html` provide email/password entry points through existing Supabase Auth.

### Verified backend contract (read-only inspection)

Project `cevylpnoexugwgygvtgu` is `ACTIVE_HEALTHY`. `podcasts` has a public SELECT policy limited to `status = 'published'`. `podcast_episodes` has a public SELECT policy requiring a published episode and published parent show. `podcast_public_episodes` is an existing `security_invoker=true` view with anon/authenticated SELECT privileges; its definition nulls audio/video URLs for premium access levels. Creator workspace tables `cr_creator_projects_61` and `cr_creator_episodes_61` have owner-only policies.

No database objects, rows, grants, policies, or storage settings were modified. The separate public member-profile view was not connected because its view options do not show `security_invoker=true`. Existing project security-advisor findings remain outside this milestone and require separate review.

### Scope notes

The player queue is session-scoped and survives full-page navigation by restoring state, but browser autoplay restrictions mean playback must be resumed by a user click after navigation. Premium media URLs are not exposed by the public episode view and are not bypassed. Auth UI uses only the public publishable key.

### Creator Studio compatibility note

The existing Creator Studio imports `assets/js/episode-draft-api.js`; this module was missing from the checked-in tree, so a guarded client adapter has now been added. A read-only inspection found no matching `cr_get_episode_draft`, `cr_save_episode_draft`, or `cr_delete_episode_draft` RPC functions in the connected project. Accordingly, `enableRemoteEpisodeDrafts` is explicitly false by default. Local browser drafts continue to work; remote draft reads/writes remain disabled until their server-side RPC contracts and authorization are implemented and reviewed. The browser test mocks were updated to the pinned SDK URL and the shared auth listener.
