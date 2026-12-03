# Phase 5.63 — Production Scheduling & Intelligent Crew Response

## Delivered
- Private festival crew availability windows with available, tentative, unavailable and on-call statuses.
- Studio assignment-backed shift invitations with linked program schedule, role, start/end and response deadline.
- Crew members can confirm or decline only their own invitations.
- In-app invitation and director response notifications reuse the Phase 5.62 inbox.
- Database cron reminder job checks every five minutes for invitations whose response deadline has passed, then creates a single reminder per shift/recipient.
- Director, technical director, producer and stage manager can plan shifts and review responses.

## Security
- Both new tables have RLS enabled and explicit authenticated grants; anon access is revoked.
- Availability and shift tables are included in the Supabase Realtime publication; row-level security still governs visible rows.
- Availability is private to the user and authorized festival leadership.
- Shift creation requires a festival lead and a matching existing studio assignment.
- Crew members see their own shifts; festival staff can see festival shift coverage.
- Column-level update grants prevent an assigned crew member from changing shift ownership, festival, studio, assignment, or creator fields.
- Trigger functions live in the private schema, pin an empty search_path and have client EXECUTE revoked.

## Automation and limitations
- The pg_cron job runs every five minutes and sends in-app reminders; it does not send email or SMS.
- Reminder notifications are generated once per shift. A changed response deadline after the reminder has fired does not automatically create a second reminder.
- Availability is self-reported; shift assignment does not automatically block calendar conflicts or override unavailable status. The planner displays availability for the lead to review.
- No sample festivals, crew, or shifts were created. Actual multi-user acceptance testing requires a festival and assigned accounts.

## Files
- `assets/js/documentary-festival-crew-scheduling.js`
- `supabase/migrations/20261203140000_documentary_festival_crew_scheduling.sql`
- `supabase/migrations/20261203141500_documentary_festival_crew_scheduling_scope.sql`
- `supabase/migrations/20261203143000_documentary_festival_crew_response_once.sql`
- `supabase/migrations/20261203144500_documentary_festival_crew_scheduling_realtime.sql`
- `documentary-festival-network.html`
