-- Phase 5.15: restrict new moderation and appeal RPCs to signed-in members.
revoke all on function public.moderate_community_report(uuid,text,text) from public, anon;
grant execute on function public.moderate_community_report(uuid,text,text) to authenticated;
revoke all on function public.request_community_report_appeal(uuid,text) from public, anon;
grant execute on function public.request_community_report_appeal(uuid,text) to authenticated;
revoke all on function private.moderate_community_report(uuid,text,text) from public, anon;
grant execute on function private.moderate_community_report(uuid,text,text) to authenticated;
revoke all on function private.request_community_report_appeal(uuid,text) from public, anon;
grant execute on function private.request_community_report_appeal(uuid,text) to authenticated;
