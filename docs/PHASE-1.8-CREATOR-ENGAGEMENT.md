# Phase 1.8 — Creator-to-Listener Engagement

## Implemented in this frontend milestone
- Episode detail pages now include listener comments and a personal like reaction.
- Published comments are loaded from `podcast_episode_comments`; signed-in listeners can submit comments using their authenticated user ID.
- Episode likes use `podcast_episode_reactions` with the existing one-like-per-user/episode uniqueness constraint. Listeners can add or remove their own reaction.
- Signed-out visitors can read published comments and are prompted to sign in before commenting or reacting.
- User-generated text is inserted with DOM text nodes. Comment length is limited to 1,200 characters in the UI.
- The shared player, published episode lookup, and public show verification remain intact.

## Verified existing backend contracts
- `podcast_episode_comments`: public SELECT is restricted to `status = 'published'`; authenticated INSERT requires `user_id = auth.uid()`. No reply/parent column exists, so this implementation does not claim threaded replies.
- `podcast_episode_reactions`: authenticated users manage only their own rows; the database allows only the `like` reaction and enforces unique `(user_id, episode_id)`. SELECT is owner-only, so this UI does not publish global reaction totals.
- The comment table's default status is `published`. There is no author edit policy in the inspected policy set; the UI does not offer edit/delete controls.
- Existing `podcast_show_posts` permits authenticated members to post against published shows without a verified creator-only INSERT condition. Therefore this phase does not expose it as a creator-only announcement composer.
- `podcast_show_post_comments` includes public comment and creator moderation policies, but is tied to show posts rather than episode detail.

## Not included / backend requirements
- Threaded episode replies require a parent/reply relation and matching RLS contract.
- Reaction totals require an explicitly safe aggregate/view or policy; the existing reaction SELECT policy is owner-only.
- Creator-only announcements require a server-enforced ownership check on INSERT; current table policy does not establish this boundary.
- Moderation queue, hide/report tools, notifications to creators, and saved creator announcements need reviewed backend contracts before frontend activation.

## Safety and release status
- No SQL, schema, RLS, grants, Storage, Realtime publication, Edge Functions, or production settings were changed.
- The existing published episode view and parent-show publication check are unchanged.
- Browser E2E, authenticated multi-user tests, moderation tests, and mobile accessibility checks remain pending.
- The root `index.html` launch countdown remains untouched. Production activation remains separate and requires explicit approval.
