-- Keep invitation usage counters and token fields server-controlled.
grant usage on schema private to authenticated;
revoke update on table public.podcast_community_circle_share_invites from authenticated;
grant update (revoked_at) on table public.podcast_community_circle_share_invites to authenticated;
