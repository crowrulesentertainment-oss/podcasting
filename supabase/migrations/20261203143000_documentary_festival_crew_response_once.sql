-- Crew members may answer an invitation once; production leads retain management access.
drop policy if exists cr_crew_shifts_update on public.podcast_documentary_festival_crew_shifts;
create policy cr_crew_shifts_update on public.podcast_documentary_festival_crew_shifts
for update to authenticated
using (
 (assigned_to=(select auth.uid()) and status='invited')
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_shifts.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_shifts.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
)
with check (
 (
  assigned_to=(select auth.uid())
  and status in ('confirmed','declined')
  and responded_at is not null
 )
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_shifts.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_shifts.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
);
