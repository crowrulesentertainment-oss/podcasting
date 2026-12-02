-- Phase 5.32: group growth milestones, referral attribution, and campaigns
create table if not exists public.podcast_community_circle_milestones (
 id uuid primary key default gen_random_uuid(),
 circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 milestone_key text not null,
 member_threshold integer not null check (member_threshold in (10,25,50,100,500)),
 member_count integer not null,
 achieved_at timestamptz not null default now(),
 unique(circle_id,milestone_key)
);
create index if not exists circle_milestones_circle_achieved_idx on public.podcast_community_circle_milestones(circle_id,achieved_at);
alter table public.podcast_community_circle_milestones enable row level security;
revoke all on public.podcast_community_circle_milestones from anon,authenticated;
grant select on public.podcast_community_circle_milestones to authenticated;
create policy "Circle members view growth milestones" on public.podcast_community_circle_milestones for select to authenticated using (private.crowspace_is_circle_member(circle_id));

create table if not exists public.podcast_community_circle_referrals (
 id uuid primary key default gen_random_uuid(),
 circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 invite_id uuid not null references public.podcast_community_circle_share_invites(id) on delete cascade,
 referrer_id uuid not null references auth.users(id) on delete cascade,
 referred_member_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique(circle_id,referred_member_id)
);
create index if not exists circle_referrals_leaderboard_idx on public.podcast_community_circle_referrals(circle_id,referrer_id,created_at);
alter table public.podcast_community_circle_referrals enable row level security;
revoke all on public.podcast_community_circle_referrals from anon,authenticated;
grant select on public.podcast_community_circle_referrals to authenticated;
create policy "Circle members view referral totals" on public.podcast_community_circle_referrals for select to authenticated using (private.crowspace_is_circle_member(circle_id));

create table if not exists public.podcast_community_circle_growth_campaigns (
 id uuid primary key default gen_random_uuid(),
 circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 3 and 80),
 target_members integer not null check (target_members between 2 and 5000),
 starts_at timestamptz not null default now(),
 ends_at timestamptz not null,
 status text not null default 'active' check (status in ('active','completed','cancelled')),
 created_at timestamptz not null default now(),
 constraint circle_growth_campaign_dates check (ends_at > starts_at)
);
create unique index if not exists one_active_circle_growth_campaign on public.podcast_community_circle_growth_campaigns(circle_id) where status='active';
create index if not exists circle_growth_campaigns_circle_dates on public.podcast_community_circle_growth_campaigns(circle_id,starts_at desc);
alter table public.podcast_community_circle_growth_campaigns enable row level security;
revoke all on public.podcast_community_circle_growth_campaigns from anon,authenticated;
grant select,insert,update on public.podcast_community_circle_growth_campaigns to authenticated;
create policy "Circle members view growth campaigns" on public.podcast_community_circle_growth_campaigns for select to authenticated using (private.crowspace_is_circle_member(circle_id));
create policy "Circle leaders create growth campaigns" on public.podcast_community_circle_growth_campaigns for insert to authenticated with check (created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy "Circle leaders update growth campaigns" on public.podcast_community_circle_growth_campaigns for update to authenticated using (created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id)) with check (created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id));

create or replace function private.award_circle_member_milestones()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
 select count(*)::integer into v_count from public.podcast_community_circle_members where circle_id=new.circle_id;
 insert into public.podcast_community_circle_milestones(circle_id,milestone_key,member_threshold,member_count)
 select new.circle_id, 'members_'||threshold, threshold, v_count
 from unnest(array[10,25,50,100,500]) as threshold
 where v_count >= threshold
 on conflict(circle_id,milestone_key) do nothing;
 return new;
end;
$$;
revoke all on function private.award_circle_member_milestones() from public,anon,authenticated;
create trigger circle_member_growth_milestones after insert on public.podcast_community_circle_members for each row execute function private.award_circle_member_milestones();
insert into public.podcast_community_circle_milestones(circle_id,milestone_key,member_threshold,member_count)
select m.circle_id,'members_'||threshold,threshold,m.member_count
from (select circle_id,count(*)::integer member_count from public.podcast_community_circle_members group by circle_id) m
cross join unnest(array[10,25,50,100,500]) as threshold
where m.member_count>=threshold
on conflict(circle_id,milestone_key) do nothing;

drop policy if exists "Group owners manage share invitations" on public.podcast_community_circle_share_invites;
drop policy if exists "Group owners create share invitations" on public.podcast_community_circle_share_invites;
drop policy if exists "Group owners revoke share invitations" on public.podcast_community_circle_share_invites;
create policy "Members manage their own share invitations" on public.podcast_community_circle_share_invites for select to authenticated using (created_by=(select auth.uid()) and private.crowspace_is_circle_member(circle_id));
create policy "Members create share invitations" on public.podcast_community_circle_share_invites for insert to authenticated with check (created_by=(select auth.uid()) and uses_count=0 and revoked_at is null and private.crowspace_is_circle_member(circle_id));
create policy "Members revoke their own share invitations" on public.podcast_community_circle_share_invites for update to authenticated using (created_by=(select auth.uid()) and private.crowspace_is_circle_member(circle_id)) with check (created_by=(select auth.uid()) and private.crowspace_is_circle_member(circle_id) and uses_count>=0);

create or replace function private.accept_circle_share_invite(p_token uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_invite public.podcast_community_circle_share_invites%rowtype;
begin
 if v_user is null then raise exception 'Sign in to accept this group invitation.' using errcode='28000'; end if;
 if p_token is null then raise exception 'This invitation link is invalid.' using errcode='22023'; end if;
 select * into v_invite from public.podcast_community_circle_share_invites i where i.invite_token=p_token for update;
 if not found then raise exception 'This invitation link is invalid or unavailable.' using errcode='22023'; end if;
 if v_invite.revoked_at is not null or v_invite.expires_at<=now() or (v_invite.max_uses is not null and v_invite.uses_count>=v_invite.max_uses) then raise exception 'This invitation has expired, been revoked, or reached its use limit.' using errcode='22023'; end if;
 if exists(select 1 from public.podcast_community_circle_members m where m.circle_id=v_invite.circle_id and m.member_id=v_user) then return v_invite.circle_id; end if;
 insert into public.podcast_community_circle_members(circle_id,member_id,role) values(v_invite.circle_id,v_user,'member') on conflict do nothing;
 if not found then return v_invite.circle_id; end if;
 update public.podcast_community_circle_share_invites set uses_count=uses_count+1 where id=v_invite.id;
 insert into public.podcast_community_circle_referrals(circle_id,invite_id,referrer_id,referred_member_id) values(v_invite.circle_id,v_invite.id,v_invite.created_by,v_user) on conflict(circle_id,referred_member_id) do nothing;
 return v_invite.circle_id;
end;
$$;
revoke all on function private.accept_circle_share_invite(uuid) from public,anon,authenticated;
grant execute on function private.accept_circle_share_invite(uuid) to authenticated;
