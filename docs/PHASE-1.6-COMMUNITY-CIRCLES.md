# Phase 1.6 — Community Circles

## Delivered frontend
- `circles.html` and `assets/js/circles.js` provide a Podcasting-only circle directory, name/category search, public circle membership state, join actions, and a create-public-circle workflow.
- `circle.html` and `assets/js/circle.js` provide circle detail, rules, discussion/question/episode posts, replies, upcoming events, and member RSVPs.
- `assets/css/circles.css` styles the directory, create form, discussion threads, and event cards.
- The shared navigation and footer link to Community Circles.

## Existing Supabase contracts reused
- The app filters `podcast_community_circles.branch_key = 'podcasting'` so other CrowRules divisions' circles are not mixed into the Podcasting directory. The current database snapshot has four public circles under the `community` branch and none under `podcasting`; the new directory therefore starts empty until Podcasting members create circles.
- Public circle discovery uses the existing public SELECT policy. Authenticated owners and members can also see their private circles through the existing RLS rules when opening a direct URL.
- Joining a public circle inserts only the signed-in user's own membership as role `member`. Circle creation sets `owner_id = auth.uid()`, `is_public = true`, `is_featured = false`, and `branch_key = 'podcasting'`, then creates the owner's membership row.
- Only existing circle members can publish discussion, question, or episode posts and reply to unlocked posts. Announcement posts are deliberately not offered because the existing policy reserves them for moderators/owners.
- Upcoming events are read from the existing events table. RSVP actions are available only to circle members and use the existing `going`, `interested`, or `declined` response contract.
- Private-circle invitation management, moderator tools, media uploads, and event creation are not exposed in this phase.

## Security and scope
- Relevant columns, table grants, check constraints, and RLS policies were inspected read-only before wiring the UI.
- The frontend never reads private-circle content for non-members, never exposes circle rosters to anonymous visitors, and renders user content as text nodes.
- Meeting and episode links are rendered only when they are valid HTTPS URLs.
- No database schema, rows, grants, policies, Storage settings, Edge Functions, or production settings were changed.
- Browser E2E, multi-account membership tests, and moderation tests remain pending. Production activation remains separate and requires explicit approval.
