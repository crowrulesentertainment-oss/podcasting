-- Phase 5.35: automated group celebration notifications
alter table public.podcast_community_circle_notification_preferences
 add column if not exists celebration_alerts boolean not null default true;

create table if not exists private.podcast_circle_celebration_delivery_log (
 id uuid primary key default gen_random_uuid(),
 circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 celebration_kind text not null,
 source_key text not null,
 scheduled_for date not null,
 created_at timestamptz not null default now(),
 unique(user_id,celebration_kind,source_key,scheduled_for)
);
revoke all on private.podcast_circle_celebration_delivery_log from public,anon,authenticated;

create or replace function private.deliver_circle_celebration(
 p_circle_id uuid,p_user_id uuid,p_kind text,p_source_key text,p_scheduled_for date,p_message text,p_target_url text
) returns boolean language plpgsql security definer set search_path=''
as $function$
declare inserted_count integer;
begin
 if not exists(select 1 from public.podcast_community_circle_members m where m.circle_id=p_circle_id and m.member_id=p_user_id) then return false; end if;
 if not coalesce((select pref.celebration_alerts from public.podcast_community_circle_notification_preferences pref where pref.user_id=p_user_id),true) then return false; end if;
 insert into private.podcast_circle_celebration_delivery_log(circle_id,user_id,celebration_kind,source_key,scheduled_for)
 values(p_circle_id,p_user_id,p_kind,p_source_key,p_scheduled_for)
 on conflict(user_id,celebration_kind,source_key,scheduled_for) do nothing;
 get diagnostics inserted_count=row_count;
 if inserted_count=0 then return false; end if;
 insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
 values(p_user_id,null,p_kind,p_message,p_target_url);
 return true;
end;
$function$;
revoke all on function private.deliver_circle_celebration(uuid,uuid,text,text,date,text,text) from public,anon,authenticated;

create or replace function private.notify_circle_milestone_celebration()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_circle_name text;
begin
 select c.name into v_circle_name from public.podcast_community_circles c where c.id=new.circle_id;
 perform private.deliver_circle_celebration(m.circle_id,m.member_id,'group_milestone',new.id::text,new.achieved_at::date,
  coalesce(v_circle_name,'Your group')||' reached '||new.member_threshold::text||' members! Celebrate this community milestone.',
  '/podcasting/groups.html?circle='||new.circle_id::text)
 from public.podcast_community_circle_members m where m.circle_id=new.circle_id;
 return new;
end;
$function$;
revoke all on function private.notify_circle_milestone_celebration() from public,anon,authenticated;
drop trigger if exists circle_milestone_celebration_notify on public.podcast_community_circle_milestones;
create trigger circle_milestone_celebration_notify after insert on public.podcast_community_circle_milestones
for each row execute function private.notify_circle_milestone_celebration();

create or replace function private.notify_circle_monthly_recognition()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_circle_name text; v_member_name text;
begin
 if new.recognition_type<>'member_of_month' then return new; end if;
 select c.name into v_circle_name from public.podcast_community_circles c where c.id=new.circle_id;
 select coalesce(cp.display_name,'a group member') into v_member_name from public.community_profiles cp where cp.id=new.recipient_id;
 perform private.deliver_circle_celebration(m.circle_id,m.member_id,'group_member_recognition',new.id::text,new.period_start,
  coalesce(v_member_name,'A group member')||' was named Member of the Month in '||coalesce(v_circle_name,'your group')||'.',
  '/podcasting/groups.html?circle='||new.circle_id::text)
 from public.podcast_community_circle_members m where m.circle_id=new.circle_id;
 return new;
end;
$function$;
revoke all on function private.notify_circle_monthly_recognition() from public,anon,authenticated;
drop trigger if exists circle_monthly_recognition_notify on public.podcast_community_circle_recognitions;
create trigger circle_monthly_recognition_notify after insert on public.podcast_community_circle_recognitions
for each row execute function private.notify_circle_monthly_recognition();

create or replace function private.run_circle_celebration_reminders()
returns integer language plpgsql security definer set search_path=''
as $function$
declare item record; sent_count integer:=0; v_count integer; next_date date;
begin
 for item in
  select t.id,t.circle_id,t.title,t.cadence,t.next_occurrence,c.name
  from public.podcast_community_circle_traditions t
  join public.podcast_community_circles c on c.id=t.circle_id
  where t.is_active and t.next_occurrence=current_date+1
 loop
  select count(*) into v_count from public.podcast_community_circle_members m
  where m.circle_id=item.circle_id and private.deliver_circle_celebration(m.circle_id,m.member_id,'group_tradition_reminder',
   item.id::text,item.next_occurrence,'Tomorrow: '||item.title||' in '||item.name||'.',
   '/podcasting/groups.html?circle='||item.circle_id::text);
  sent_count:=sent_count+v_count;
  if item.cadence='weekly' then next_date:=item.next_occurrence+7;
  elsif item.cadence='monthly' then next_date=(item.next_occurrence+interval '1 month')::date;
  elsif item.cadence='annual' then next_date=(item.next_occurrence+interval '1 year')::date;
  else next_date:=null; end if;
  update public.podcast_community_circle_traditions set next_occurrence=next_date,is_active=(next_date is not null),updated_at=now()
  where id=item.id and next_occurrence=item.next_occurrence;
 end loop;
 for item in
  select c.id circle_id,c.created_at source_at,c.name label,'group_anniversary' kind
  from public.podcast_community_circles c where to_char(c.created_at,'MM-DD')=to_char(current_date+1,'MM-DD')
  union all
  select m.circle_id,m.joined_at,coalesce(cp.display_name,'A member')||' joined this group','member_join_anniversary'
  from public.podcast_community_circle_members m
  left join public.community_profiles cp on cp.id=m.member_id
  where to_char(m.joined_at,'MM-DD')=to_char(current_date+1,'MM-DD')
 loop
  select count(*) into v_count from public.podcast_community_circle_members m
  where m.circle_id=item.circle_id and private.deliver_circle_celebration(m.circle_id,m.member_id,item.kind,
   item.source_at::date::text,current_date+1,
   case when item.kind='group_anniversary' then item.label||' anniversary is tomorrow!'
    else item.label||' anniversary is tomorrow. Celebrate a fellow member!' end,
   '/podcasting/groups.html?circle='||item.circle_id::text);
  sent_count:=sent_count+v_count;
 end loop;
 return sent_count;
end;
$function$;
revoke all on function private.run_circle_celebration_reminders() from public,anon,authenticated;

do $$
begin
 if exists(select 1 from cron.job where jobname='podcast-circle-celebration-reminders') then
  perform cron.unschedule((select jobid from cron.job where jobname='podcast-circle-celebration-reminders' limit 1));
 end if;
 perform cron.schedule('podcast-circle-celebration-reminders','15 8 * * *','select private.run_circle_celebration_reminders();');
end $$;
