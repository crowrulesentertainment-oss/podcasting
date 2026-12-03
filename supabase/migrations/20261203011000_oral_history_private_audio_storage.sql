-- Phase 5.41: dedicated private audio storage, isolated from image-only group media.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('podcast-oral-histories','podcast-oral-histories',false,104857600,array['audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/ogg','audio/x-m4a','audio/aac'])
on conflict(id) do update set public=false,file_size_limit=104857600,allowed_mime_types=excluded.allowed_mime_types;
create policy oral_history_audio_upload on storage.objects for insert to authenticated with check(
 bucket_id='podcast-oral-histories' and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
 and (storage.foldername(name))[2]=(select auth.uid())::text
 and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=((storage.foldername(name))[1])::uuid and m.member_id=(select auth.uid()))
);
create policy oral_history_audio_read on storage.objects for select to anon,authenticated using(
 bucket_id='podcast-oral-histories' and exists(select 1 from public.podcast_community_circle_oral_histories h
 join public.podcast_community_circles c on c.id=h.circle_id where h.media_path=name and (
 (h.status='published' and ((h.visibility='public' and c.is_public=true) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=h.circle_id and m.member_id=(select auth.uid()))))
 or h.author_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(h.circle_id))));
create policy oral_history_audio_delete_own on storage.objects for delete to authenticated using(
 bucket_id='podcast-oral-histories' and (storage.foldername(name))[2]=(select auth.uid())::text);
