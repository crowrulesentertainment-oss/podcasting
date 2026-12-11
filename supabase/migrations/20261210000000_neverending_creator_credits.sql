-- NeverEnding creator recognition: expose only the signed-in user's published contribution history.
create or replace function public.neverending_my_creator_credits()
returns jsonb
language sql
stable
security definer
set search_path=''
as $$
 select jsonb_build_object(
  'total_contributions',count(s.id),
  'total_seconds',coalesce(sum(s.duration_seconds),0),
  'projects',count(distinct s.project_id),
  'contributions',coalesce(jsonb_agg(jsonb_build_object(
    'segment_id',s.id,'project_id',s.project_id,'project_title',p.title,
    'segment_title',s.title,'segment_number',s.segment_number,
    'duration_seconds',s.duration_seconds,'created_at',s.created_at
  ) order by s.created_at desc) filter(where s.id is not null),'[]'::jsonb)
 )
 from public.neverending_segments s
 join public.neverending_projects p on p.id=s.project_id
 where s.creator_id=auth.uid() and s.status='published'
 and auth.uid() is not null
$$;
revoke all on function public.neverending_my_creator_credits() from public,anon;
grant execute on function public.neverending_my_creator_credits() to authenticated;
