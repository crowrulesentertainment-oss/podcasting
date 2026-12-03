-- Phase 5.55: scope remote studio channels to separate backstage room roles.
drop policy if exists documentary_remote_room_receive on realtime.messages;
create policy documentary_remote_room_receive
on realtime.messages for select to authenticated
using (
  extension in ('broadcast','presence')
  and (select realtime.topic()) ~ '^festival-remote:[0-9a-fA-F-]{36}:(production|hosts|presenters|filmmakers)$'
  and exists (
    select 1 from public.podcast_documentary_festival_schedule s
    join public.podcast_documentary_festivals f on f.id=s.festival_id
    where s.id=split_part((select realtime.topic()),':',2)::uuid
      and (
        f.created_by=(select auth.uid())
        or exists (
          select 1 from public.podcast_documentary_festival_staff st
          where st.festival_id=f.id and st.user_id=(select auth.uid())
            and (
              (split_part((select realtime.topic()),':',3)='production' and st.role in ('director','producer','stage_manager'))
              or (split_part((select realtime.topic()),':',3)='hosts' and st.role in ('director','producer','stage_manager','host'))
              or (split_part((select realtime.topic()),':',3)='presenters' and st.role in ('director','producer','stage_manager','presenter'))
              or (split_part((select realtime.topic()),':',3)='filmmakers' and st.role in ('director','producer','stage_manager','filmmaker'))
            )
        )
      )
  )
);
drop policy if exists documentary_remote_room_publish on realtime.messages;
create policy documentary_remote_room_publish
on realtime.messages for insert to authenticated
with check (
  extension in ('broadcast','presence')
  and (select realtime.topic()) ~ '^festival-remote:[0-9a-fA-F-]{36}:(production|hosts|presenters|filmmakers)$'
  and exists (
    select 1 from public.podcast_documentary_festival_schedule s
    join public.podcast_documentary_festivals f on f.id=s.festival_id
    where s.id=split_part((select realtime.topic()),':',2)::uuid
      and (
        f.created_by=(select auth.uid())
        or exists (
          select 1 from public.podcast_documentary_festival_staff st
          where st.festival_id=f.id and st.user_id=(select auth.uid())
            and (
              (split_part((select realtime.topic()),':',3)='production' and st.role in ('director','producer','stage_manager'))
              or (split_part((select realtime.topic()),':',3)='hosts' and st.role in ('director','producer','stage_manager','host'))
              or (split_part((select realtime.topic()),':',3)='presenters' and st.role in ('director','producer','stage_manager','presenter'))
              or (split_part((select realtime.topic()),':',3)='filmmakers' and st.role in ('director','producer','stage_manager','filmmaker'))
            )
        )
      )
  )
);
