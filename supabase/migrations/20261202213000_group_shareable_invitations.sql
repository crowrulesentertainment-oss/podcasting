-- Phase 5.31: secure shareable group invitations
create table if not exists public.podcast_community_circle_share_invites (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  invite_token uuid not null unique,
  max_uses integer null check (max_uses is null or max_uses between 1 and 1000),
  uses_count integer not null default 0 check (uses_count >= 0),
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint circle_share_invites_expiry_future check (expires_at > created_at)
);
create index if not exists circle_share_invites_circle_created_idx on public.podcast_community_circle_share_invites(circle_id, created_at desc);
create index if not exists circle_share_invites_active_idx on public.podcast_community_circle_share_invites(circle_id, expires_at) where revoked_at is null;
alter table public.podcast_community_circle_share_invites enable row level security;
revoke all on table public.podcast_community_circle_share_invites from anon, authenticated;
grant select, insert, update on table public.podcast_community_circle_share_invites to authenticated;
create policy "Group owners manage share invitations" on public.podcast_community_circle_share_invites for select to authenticated using (created_by = (select auth.uid()) and exists (select 1 from public.podcast_community_circles c where c.id = circle_id and c.owner_id = (select auth.uid())));
create policy "Group owners create share invitations" on public.podcast_community_circle_share_invites for insert to authenticated with check (created_by = (select auth.uid()) and uses_count = 0 and revoked_at is null and exists (select 1 from public.podcast_community_circles c where c.id = circle_id and c.owner_id = (select auth.uid())));
create policy "Group owners revoke share invitations" on public.podcast_community_circle_share_invites for update to authenticated using (created_by = (select auth.uid()) and exists (select 1 from public.podcast_community_circles c where c.id = circle_id and c.owner_id = (select auth.uid()))) with check (created_by = (select auth.uid()) and exists (select 1 from public.podcast_community_circles c where c.id = circle_id and c.owner_id = (select auth.uid())) and uses_count >= 0);
create or replace function private.accept_circle_share_invite(p_token uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_invite public.podcast_community_circle_share_invites%rowtype;
begin
 if v_user is null then raise exception 'Sign in to accept this group invitation.' using errcode = '28000'; end if;
 if p_token is null then raise exception 'This invitation link is invalid.' using errcode = '22023'; end if;
 select * into v_invite from public.podcast_community_circle_share_invites i where i.invite_token = p_token for update;
 if not found then raise exception 'This invitation link is invalid or unavailable.' using errcode = '22023'; end if;
 if v_invite.revoked_at is not null or v_invite.expires_at <= now() or (v_invite.max_uses is not null and v_invite.uses_count >= v_invite.max_uses) then raise exception 'This invitation has expired, been revoked, or reached its use limit.' using errcode = '22023'; end if;
 if exists (select 1 from public.podcast_community_circle_members m where m.circle_id = v_invite.circle_id and m.member_id = v_user) then return v_invite.circle_id; end if;
 insert into public.podcast_community_circle_members(circle_id, member_id, role) values (v_invite.circle_id, v_user, 'member') on conflict do nothing;
 if not found then return v_invite.circle_id; end if;
 update public.podcast_community_circle_share_invites set uses_count = uses_count + 1 where id = v_invite.id;
 return v_invite.circle_id;
end; $$;
revoke all on function private.accept_circle_share_invite(uuid) from public, anon, authenticated;
grant execute on function private.accept_circle_share_invite(uuid) to authenticated;
create or replace function public.accept_circle_share_invite(p_token uuid) returns uuid language sql security invoker set search_path = '' as $$ select private.accept_circle_share_invite(p_token); $$;
revoke all on function public.accept_circle_share_invite(uuid) from public, anon, authenticated;
grant execute on function public.accept_circle_share_invite(uuid) to authenticated;
