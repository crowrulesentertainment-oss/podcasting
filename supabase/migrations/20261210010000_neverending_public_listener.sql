-- NeverEnding public listener experience.
-- Only published contribution metadata and published master WAVs for public stories are readable without membership.
drop policy if exists "NeverEnding segments readable" on public.neverending_segments;
drop policy if exists "NeverEnding published segments readable" on public.neverending_segments;
create policy "NeverEnding published segments readable"
on public.neverending_segments for select
to anon, authenticated
using (
  private.neverending_is_member(project_id)
  or (
    status = 'published'
    and exists (
      select 1 from public.neverending_projects p
      where p.id = neverending_segments.project_id
        and p.visibility = 'public'
        and p.status in ('active','completed')
    )
  )
);

drop policy if exists "NeverEnding public master audio read" on storage.objects;
create policy "NeverEnding public master audio read"
on storage.objects for select
to anon, authenticated
using (
  bucket_id = 'neverending-audio'
  and exists (
    select 1
    from public.neverending_versions v
    join public.neverending_projects p on p.id = v.project_id
    where v.master_audio_path = objects.name
      and v.assembly_status = 'published'
      and p.visibility = 'public'
      and p.status in ('active','completed')
  )
);


-- A separate public bucket contains only published master copies; private source recordings remain private.
insert into storage.buckets(id,name,public)
values ('neverending-public-masters','neverending-public-masters',true)
on conflict (id) do update set public=true;

drop policy if exists "NeverEnding public master uploads by project members" on storage.objects;
create policy "NeverEnding public master uploads by project members"
on storage.objects for insert
to authenticated
with check (
 bucket_id='neverending-public-masters'
 and exists (
  select 1 from public.neverending_projects p
  where p.id=((storage.foldername(name))[1])::uuid
    and p.visibility='public'
    and p.status in ('active','completed')
    and private.neverending_is_member(p.id)
 )
);

grant execute on function private.neverending_is_member(uuid) to anon, authenticated;
grant select on public.neverending_projects, public.neverending_segments, public.neverending_versions to anon, authenticated;
