begin;

-- OAuth registration completes after the initial auth.users INSERT. Record the
-- explicit consent metadata on the subsequent Auth user-metadata update too.
create or replace function private.record_podcasting_membership_consent()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  accepted boolean;
  version_value text;
  consent_source text;
begin
  accepted := coalesce(new.raw_user_meta_data->>'terms_accepted','false')='true';
  version_value := nullif(btrim(new.raw_user_meta_data->>'terms_version'),'');
  consent_source := case when tg_op='INSERT' then 'signup' else 'oauth_signup' end;
  if lower(coalesce(new.raw_user_meta_data->>'app',''))='podcasting'
     and accepted
     and version_value is not null then
    insert into public.podcasting_membership_consent_ledger(user_id,terms_version,client_asserted_at,source)
    values(new.id,version_value,new.raw_user_meta_data->>'terms_accepted_at',consent_source)
    on conflict(user_id,terms_version) do nothing;
  end if;
  return new;
end;
$function$;

revoke all on function private.record_podcasting_membership_consent() from public,anon,authenticated;
drop trigger if exists podcasting_record_membership_consent on auth.users;
create trigger podcasting_record_membership_consent
after insert or update of raw_user_meta_data on auth.users
for each row execute function private.record_podcasting_membership_consent();

commit;
