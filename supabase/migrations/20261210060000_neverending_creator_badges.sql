insert into public.podcast_badge_catalog (badge_key,name,description,category,icon,scope,is_active,display_order)
values ('ne_first_voice','First Voice','Published your first NeverEnding contribution.','NeverEnding','🎙️','creator',true,210),('ne_story_weaver','Story Weaver','Published five NeverEnding contributions.','NeverEnding','🧵','creator',true,220),('ne_voice_ensemble','Voice Ensemble','Published twenty-five NeverEnding contributions.','NeverEnding','🎧','creator',true,230),('ne_legendary_voice','Legendary Voice','Published one hundred NeverEnding contributions.','NeverEnding','🌟','creator',true,240),('ne_story_starter','Story Starter','Started a NeverEnding project that has a public release.','NeverEnding','📖','creator',true,250)
on conflict (badge_key) do update set name=excluded.name,description=excluded.description,category=excluded.category,icon=excluded.icon,scope=excluded.scope,is_active=true,display_order=excluded.display_order,updated_at=now();
create or replace function public.neverending_claim_earned_badges()
returns table(badge_key text,badge_name text,newly_awarded boolean) language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_count integer; v_started boolean; v_badge record; v_rows integer; v_new boolean;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 select count(*)::integer into v_count from public.neverending_segments s where s.creator_id=v_user and s.status='published';
 select exists(select 1 from public.neverending_projects p where p.owner_id=v_user and p.visibility='public' and p.status in ('active','completed')) into v_started;
 for v_badge in select * from (values ('ne_first_voice',1),('ne_story_weaver',5),('ne_voice_ensemble',25),('ne_legendary_voice',100)) as x(k,n)
 loop
  if v_count>=v_badge.n then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata) values(v_user,v_badge.k,jsonb_build_object('is_public',true,'source','neverending','verified_count',v_count)) on conflict(user_id,badge_key) do nothing;
   get diagnostics v_rows=row_count; v_new:=v_rows>0;
   return query select v_badge.k,c.name,v_new from public.podcast_badge_catalog c where c.badge_key=v_badge.k;
  end if;
 end loop;
 if v_started then
  insert into public.podcast_creator_badges(user_id,badge_key,metadata) values(v_user,'ne_story_starter',jsonb_build_object('is_public',true,'source','neverending')) on conflict(user_id,badge_key) do nothing;
  get diagnostics v_rows=row_count; v_new:=v_rows>0;
  return query select 'ne_story_starter'::text,c.name,v_new from public.podcast_badge_catalog c where c.badge_key='ne_story_starter';
 end if;
end;
$$;
revoke all on function public.neverending_claim_earned_badges() from public,anon;
grant execute on function public.neverending_claim_earned_badges() to authenticated;
