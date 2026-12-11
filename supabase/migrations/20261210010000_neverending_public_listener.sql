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

-- The membership predicate is intentionally safe for anonymous callers: auth.uid() is NULL,
-- so it returns false unless a signed-in owner/member matches.
grant execute on function private.neverending_is_member(uuid) to anon, authenticated;
grant select on public.neverending_projects, public.neverending_segments, public.neverending_versions to anon, authenticated;
