-- Phase 5.21: community reputation and earned contribution milestones.
alter table public.podcast_member_profiles
  add column if not exists community_achievements_public boolean not null default false;

insert into public.community_achievements(code,title,description,icon)
values
 ('community-regular','Community Regular','Made 10 thoughtful public posts or comments.','messages-square'),
 ('community-builder','Community Builder','Made 25 thoughtful public posts or comments.','users'),
 ('community-pillar','Community Pillar','Made 50 thoughtful public posts or comments.','award')
on conflict (code) do update
set title=excluded.title, description=excluded.description, icon=excluded.icon;

create or replace function private.award_community_contribution_achievements()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_posts bigint;
  v_contributions bigint;
  v_code text;
begin
  if new.user_id is null
     or new.is_public is distinct from true
     or new.activity_type not in ('community_post','community_comment')
     or pg_catalog.length(pg_catalog.btrim(coalesce(new.payload->>'body',''))) < 20 then
    return new;
  end if;

  select count(*) into v_posts
  from public.cr_podcast_activity_v5 a
  where a.user_id = new.user_id
    and a.activity_type = 'community_post'
    and a.is_public = true
    and pg_catalog.length(pg_catalog.btrim(coalesce(a.payload->>'body',''))) >= 20;

  select count(*) into v_contributions
  from public.cr_podcast_activity_v5 a
  where a.user_id = new.user_id
    and a.activity_type in ('community_post','community_comment')
    and a.is_public = true
    and pg_catalog.length(pg_catalog.btrim(coalesce(a.payload->>'body',''))) >= 20;

  if v_posts >= 1 then
    insert into public.community_member_achievements(user_id,achievement_id)
    select new.user_id,a.id
    from public.community_achievements a
    where a.code='first-post'
    on conflict (user_id,achievement_id) do nothing;
  end if;

  if v_posts >= 5 then
    insert into public.community_member_achievements(user_id,achievement_id)
    select new.user_id,a.id
    from public.community_achievements a
    where a.code='conversation-starter'
    on conflict (user_id,achievement_id) do nothing;
  end if;

  foreach v_code in array array[
    case when v_contributions >= 10 then 'community-regular' end,
    case when v_contributions >= 25 then 'community-builder' end,
    case when v_contributions >= 50 then 'community-pillar' end
  ] loop
    if v_code is not null then
      insert into public.community_member_achievements(user_id,achievement_id)
      select new.user_id,a.id
      from public.community_achievements a
      where a.code=v_code
      on conflict (user_id,achievement_id) do nothing;
    end if;
  end loop;

  return new;
end;
$function$;

revoke all on function private.award_community_contribution_achievements() from public, anon, authenticated;

drop trigger if exists award_community_contribution_achievements on public.cr_podcast_activity_v5;
create trigger award_community_contribution_achievements
after insert on public.cr_podcast_activity_v5
for each row execute function private.award_community_contribution_achievements();

drop policy if exists "Read achievements for public profiles or self" on public.community_member_achievements;
create policy "Read achievements for self or opted-in public profiles"
on public.community_member_achievements
for select
to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1
    from public.community_profiles cp
    join public.podcast_member_profiles mp on mp.user_id = cp.id
    where cp.id = community_member_achievements.user_id
      and cp.is_public = true
      and mp.is_public = true
      and mp.community_achievements_public = true
  )
);
