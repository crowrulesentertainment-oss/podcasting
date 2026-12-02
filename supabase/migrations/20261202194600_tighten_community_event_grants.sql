-- Phase 5.23: least-privilege Data API grants for community event features.
revoke all on table public.community_events from anon;
grant select on table public.community_events to anon;
revoke truncate,references,trigger on table public.community_events from authenticated;
grant select,insert,update,delete on table public.community_events to authenticated;

revoke all on table public.community_event_rsvps from anon;
grant select on table public.community_event_rsvps to anon;
revoke truncate,references,trigger on table public.community_event_rsvps from authenticated;
grant select,insert,update,delete on table public.community_event_rsvps to authenticated;

revoke all on table public.community_event_comments from anon;
grant select on table public.community_event_comments to anon;
revoke truncate,references,trigger on table public.community_event_comments from authenticated;
grant select,insert,update,delete on table public.community_event_comments to authenticated;
