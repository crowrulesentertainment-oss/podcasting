alter table public.neverending_projects
 add column if not exists scheduled_release_at timestamptz;

create index if not exists neverending_projects_public_release_idx
 on public.neverending_projects (scheduled_release_at)
 where visibility='public';

create or replace function private.neverending_guard_publication()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
 if (select auth.uid()) is distinct from old.owner_id then
   raise exception 'Only the project owner can change publication settings.';
 end if;
 if new.visibility='public' and (
   new.current_master_path is null
   or not exists (select 1 from storage.objects o
     where o.bucket_id='neverending-public-masters'
       and o.name=new.current_master_path)
 ) then
   raise exception 'A public master copy is required before scheduling or publishing.';
 end if;
 if new.visibility='public' and old.visibility is distinct from 'public' then
   new.published_at=coalesce(new.scheduled_release_at,now());
 elsif new.visibility='public' and new.scheduled_release_at is distinct from old.scheduled_release_at then
   new.published_at=new.scheduled_release_at;
 elsif new.visibility<>'public' then
   new.published_at=null;
   new.scheduled_release_at=null;
 end if;
 return new;
end;
$$;
revoke all on function private.neverending_guard_publication() from public,anon,authenticated;

drop trigger if exists neverending_publication_guard on public.neverending_projects;
create trigger neverending_publication_guard
before update of visibility,current_master_path,scheduled_release_at on public.neverending_projects
for each row execute function private.neverending_guard_publication();
