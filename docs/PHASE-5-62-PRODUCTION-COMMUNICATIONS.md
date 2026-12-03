# Phase 5.62 — Unified Production Communications & Crew Alert Network

## Delivered
- Festival-scoped network-wide and studio-specific crew message channels.
- Director/technical director/producer/stage manager network announcements.
- Automatic in-app incident notifications for festival staff, assigned studio crew, and the festival owner.
- Per-recipient read and acknowledgement timestamps.
- Real-time refresh via Supabase Postgres Changes, protected by table RLS.
- Critical/high/normal notification priority derived from incident severity.

## Security
- Messages require an authenticated festival staff member or festival owner.
- Studio messages additionally require a studio assignment or management role.
- Announcements are restricted to festival owners and designated production leads.
- Notifications can only be read/updated by their recipient; clients cannot insert notifications.
- Incident notification fan-out runs through a private-schema trigger function with a fixed search_path; direct EXECUTE is revoked from client roles.
- No service-role key, secret key, email credential, or SMS credential is used in the browser.

## Operational notes
- Realtime publication membership is added when the publication exists; table RLS remains the data access boundary.
- Supabase Dashboard setting **Realtime → Settings → Allow public access** must remain disabled for any private Broadcast/Presence topics used elsewhere. This phase uses RLS-protected Postgres Changes.
- Email/SMS delivery is not enabled. Notifications are in-app only until an approved provider and server-side secret are configured.
- Crew responses are recorded as acknowledgement timestamps; this does not imply the incident is resolved.
- Live multi-user behavior still requires signed-in crew accounts and an active festival/studio assignment to test.

## Files
- `assets/js/documentary-festival-communications.js`
- `supabase/migrations/20261203133000_documentary_festival_communications.sql`
- `documentary-festival-network.html`
