alter table public.neverending_projects
  add column if not exists public_description text,
  add column if not exists cover_image_path text,
  add column if not exists published_at timestamptz;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('neverending-artwork','neverending-artwork',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "NeverEnding owners upload artwork" on storage.objects;
create policy "NeverEnding owners upload artwork" on storage.objects
for insert to authenticated with check (
 bucket_id='neverending-artwork'
 and exists (select 1 from public.neverending_projects p
  where p.id::text=(storage.foldername(name))[1] and p.owner_id=(select auth.uid()))
);

drop policy if exists "NeverEnding owners update artwork" on storage.objects;
create policy "NeverEnding owners update artwork" on storage.objects
for update to authenticated using (
 bucket_id='neverending-artwork'
 and exists (select 1 from public.neverending_projects p
  where p.id::text=(storage.foldername(name))[1] and p.owner_id=(select auth.uid()))
) with check (
 bucket_id='neverending-artwork'
 and exists (select 1 from public.neverending_projects p
  where p.id::text=(storage.foldername(name))[1] and p.owner_id=(select auth.uid()))
);

create or replace function private.neverending_guard_publication()
returns trigger language plpgsql security definer set search_path='' as $
begin
 if (select auth.uid()) is distinct from old.owner_id then
   raise exception 'Only the project owner can change publication visibility.';
 end if;
 if new.visibility='public' and (
   new.current_master_path is null
   or not exists (select 1 from storage.objects o
     where o.bucket_id='neverending-public-masters' and o.name=new.current_master_path)
 ) then
   raise exception 'Publish requires an assembled master copied to the public masters bucket.';
 end if;
 if new.visibility='public' and old.visibility is distinct from 'public' then
   new.published_at=coalesce(new.published_at,now());
 elsif new.visibility<>'public' then
   new.published_at=null;
 end if;
 return new;
end;
$;
revoke all on function private.neverending_guard_publication() from public,anon,authenticated;
drop trigger if exists neverending_publication_guard on public.neverending_projects;
create trigger neverending_publication_guard
before update of visibility,current_master_path on public.neverending_projects
for each row execute function private.neverending_guard_publication();
