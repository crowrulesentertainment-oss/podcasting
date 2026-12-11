create or replace function public.neverending_hall_of_fame(p_limit integer default 12)
returns table(user_id uuid,display_name text,username text,avatar_url text,contribution_count bigint,total_minutes numeric,story_count bigint,rank_position bigint)
language sql stable security definer set search_path=''
as $$
 with totals as (
  select s.creator_id,count(*)::bigint as contribution_count,round(coalesce(sum(s.duration_seconds),0)::numeric/60,1) as total_minutes,count(distinct s.project_id)::bigint as story_count
  from public.neverending_segments s join public.neverending_projects p on p.id=s.project_id
  where s.status='published' and p.visibility='public' and p.status in ('active','completed') group by s.creator_id
 ), ranked as (
  select t.*,row_number() over(order by t.contribution_count desc,t.story_count desc,t.total_minutes desc,t.creator_id) as rn from totals t
 )
 select r.creator_id,coalesce(nullif(btrim(pp.display_name),''),nullif(pp.username,''),'NeverEnding Creator'),pp.username,pp.avatar_url,r.contribution_count,r.total_minutes,r.story_count,r.rn
 from ranked r join public.podcasting_profiles pp on pp.id=r.creator_id where pp.is_creator=true order by r.rn limit greatest(1,least(coalesce(p_limit,12),50));
$$;
revoke all on function public.neverending_hall_of_fame(integer) from public,anon;
grant execute on function public.neverending_hall_of_fame(integer) to anon,authenticated;