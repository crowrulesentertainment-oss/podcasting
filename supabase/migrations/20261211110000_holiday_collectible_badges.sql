-- CrowRules Podcasting: persistent seasonal and holiday achievements.
-- Extends the existing catalog and creator badge collection; preserves existing RLS.

begin;

insert into public.podcast_badge_catalog
(badge_key,name,description,category,icon,scope,is_active,display_order)
values
('holiday_first_voice','First Holiday Voice','Published your first public seasonal or holiday episode.','Holiday Collection','🎙️','creator',true,501),
('holiday_storyteller','Seasonal Storyteller','Published three public seasonal or holiday episodes.','Holiday Collection','📖','creator',true,502),
('holiday_headliner','Holiday Headliner','Published ten public seasonal or holiday episodes.','Holiday Collection','🌟','creator',true,503),
('holiday_first_listener','First Holiday Listen','Completed your first qualified seasonal episode listen.','Holiday Collection','🎧','any',true,504),
('holiday_listener_five','Holiday Listener','Completed five qualified seasonal episode listens.','Holiday Collection','🍂','any',true,505),
('holiday_explorer','Seasonal Explorer','Completed twelve qualified seasonal episode listens.','Holiday Collection','🧭','any',true,506),
('holiday_year_round','Four-Season Crow','Participated in seasonal podcasting across at least three seasons.','Holiday Collection','🐦‍⬛','any',true,507)
on conflict (badge_key) do update set
 name=excluded.name, description=excluded.description, category=excluded.category,
 icon=excluded.icon, scope=excluded.scope, is_active=true,
 display_order=excluded.display_order, updated_at=now();

create or replace function public.claim_holiday_badges()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_creator_id uuid;
 v_creator_count bigint := 0;
 v_creator_seasons integer := 0;
 v_listener_count bigint := 0;
 v_listener_seasons integer := 0;
 v_awarded text[];
begin
 if v_uid is null then
   raise exception 'Sign in to collect holiday badges.' using errcode='42501';
 end if;

 select c.id into v_creator_id
 from public.members m
 join public.creators c on c.member_id=m.id
 where m.user_id=v_uid and c.is_active=true
 order by c.created_at asc
 limit 1;

 if v_creator_id is not null then
   select count(distinct e.id),
          count(distinct case
            when extract(month from coalesce(e.published_at,e.created_at)) in (12,1,2) then 'winter'
            when extract(month from coalesce(e.published_at,e.created_at)) in (3,4,5) then 'spring'
            when extract(month from coalesce(e.published_at,e.created_at)) in (6,7,8) then 'summer'
            else 'autumn' end)
   into v_creator_count,v_creator_seasons
   from public.podcasts p
   join public.podcast_episodes e on e.podcast_id=p.id
   where p.creator_id=v_creator_id and p.status='published'
     and e.status='published' and e.is_published=true and e.is_active=true
     and concat_ws(' ',e.title,e.description) ~* '(holiday|christmas|winter|thanksgiving|halloween|new year|valentine|easter|spring|summer|autumn|fall|mother.?s day|father.?s day|pride|juneteenth|hanukkah|diwali|ramadan|eid|lunar new year|kwanzaa|st.? patrick|memorial day|veteran|independence day|gratitude|seasonal|celebrat|tradition|harvest|solstice|equinox|heritage)';
 end if;

 select count(distinct l.episode_id),
        count(distinct case
          when extract(month from coalesce(e.published_at,e.created_at)) in (12,1,2) then 'winter'
          when extract(month from coalesce(e.published_at,e.created_at)) in (3,4,5) then 'spring'
          when extract(month from coalesce(e.published_at,e.created_at)) in (6,7,8) then 'summer'
          else 'autumn' end)
 into v_listener_count,v_listener_seasons
 from public.podcast_listens l
 join public.podcast_episodes e on e.id=l.episode_id
 join public.podcasts p on p.id=e.podcast_id
 where l.user_id=v_uid
   and (l.completed=true or coalesce(l.seconds_listened,0)>=60)
   and p.status='published' and e.status='published'
   and e.is_published=true and e.is_active=true
   and concat_ws(' ',e.title,e.description) ~* '(holiday|christmas|winter|thanksgiving|halloween|new year|valentine|easter|spring|summer|autumn|fall|mother.?s day|father.?s day|pride|juneteenth|hanukkah|diwali|ramadan|eid|lunar new year|kwanzaa|st.? patrick|memorial day|veteran|independence day|gratitude|seasonal|celebrat|tradition|harvest|solstice|equinox|heritage)';

 if v_creator_count >= 1 then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata)
   values(v_uid,'holiday_first_voice',jsonb_build_object('is_public',true,'source','holiday_achievement','role','creator','qualifying_episodes',v_creator_count))
   on conflict(user_id,badge_key) do nothing;
 end if;
 if v_creator_count >= 3 then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata)
   values(v_uid,'holiday_storyteller',jsonb_build_object('is_public',true,'source','holiday_achievement','role','creator','qualifying_episodes',v_creator_count))
   on conflict(user_id,badge_key) do nothing;
 end if;
 if v_creator_count >= 10 then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata)
   values(v_uid,'holiday_headliner',jsonb_build_object('is_public',true,'source','holiday_achievement','role','creator','qualifying_episodes',v_creator_count))
   on conflict(user_id,badge_key) do nothing;
 end if;
 if v_listener_count >= 1 then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata)
   values(v_uid,'holiday_first_listener',jsonb_build_object('is_public',true,'source','holiday_achievement','role','listener','qualified_listens',v_listener_count))
   on conflict(user_id,badge_key) do nothing;
 end if;
 if v_listener_count >= 5 then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata)
   values(v_uid,'holiday_listener_five',jsonb_build_object('is_public',true,'source','holiday_achievement','role','listener','qualified_listens',v_listener_count))
   on conflict(user_id,badge_key) do nothing;
 end if;
 if v_listener_count >= 12 then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata)
   values(v_uid,'holiday_explorer',jsonb_build_object('is_public',true,'source','holiday_achievement','role','listener','qualified_listens',v_listener_count))
   on conflict(user_id,badge_key) do nothing;
 end if;
 if greatest(v_creator_seasons,v_listener_seasons) >= 3 then
   insert into public.podcast_creator_badges(user_id,badge_key,metadata)
   values(v_uid,'holiday_year_round',jsonb_build_object('is_public',true,'source','holiday_achievement','creator_seasons',v_creator_seasons,'listener_seasons',v_listener_seasons))
   on conflict(user_id,badge_key) do nothing;
 end if;

 select coalesce(array_agg(b.badge_key order by b.awarded_at),array[]::text[])
 into v_awarded
 from public.podcast_creator_badges b
 where b.user_id=v_uid and b.badge_key like 'holiday_%';

 return jsonb_build_object(
   'creator',jsonb_build_object('has_profile',v_creator_id is not null,'seasonal_episodes',v_creator_count,'seasons',v_creator_seasons),
   'listener',jsonb_build_object('qualified_listens',v_listener_count,'seasons',v_listener_seasons),
   'awarded',to_jsonb(v_awarded)
 );
end;
$$;

revoke all on function public.claim_holiday_badges() from public;
revoke all on function public.claim_holiday_badges() from anon;
grant execute on function public.claim_holiday_badges() to authenticated;

commit;
