-- Restore anonymous and authenticated reads of media attached to public podcast groups.
-- Group uploads use: <circle UUID>/<uploader UUID>/<filename>.
-- Compare the storage object's first path segment to the circle ID; do not inspect the circle display name.
drop policy if exists "Public group media is viewable" on storage.objects;

create policy "Public group media is viewable"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'podcast-group-media'
  and exists (
    select 1
    from public.podcast_community_circles c
    where c.id::text = (storage.foldername(objects.name))[1]
      and c.is_public is true
  )
);
