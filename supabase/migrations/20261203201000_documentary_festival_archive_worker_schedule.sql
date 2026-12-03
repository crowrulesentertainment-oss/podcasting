-- Phase 5.59: install private worker credentials and persistent schedule.
do $$
declare
  worker_token text;
begin
  if not exists (select 1 from vault.secrets where name = 'cr_documentary_archive_worker_token') then
    worker_token := encode(extensions.gen_random_bytes(32), 'hex');
    perform vault.create_secret(
      worker_token,
      'cr_documentary_archive_worker_token',
      'Private bearer token for the scheduled CrowRules documentary archive worker'
    );
  end if;

  if not exists (select 1 from vault.secrets where name = 'cr_documentary_archive_project_url') then
    perform vault.create_secret(
      'https://cevylpnoexugwgygvtgu.supabase.co',
      'cr_documentary_archive_project_url',
      'Project URL used by the documentary archive worker cron job'
    );
  end if;

  if not exists (select 1 from vault.secrets where name = 'cr_documentary_archive_publishable_key') then
    perform vault.create_secret(
      'sb_publishable_AdfM5y6RqvF3tbvEVzDZSg_JuGTQLD-',
      'cr_documentary_archive_publishable_key',
      'Publishable API key used only to reach the scheduled Edge Function gateway'
    );
  end if;

  if not exists (select 1 from public.cr_documentary_archive_worker_auth where singleton = true) then
    select decrypted_secret into worker_token
    from vault.decrypted_secrets
    where name = 'cr_documentary_archive_worker_token';
    if worker_token is null then
      raise exception 'Archive worker token is missing from Vault';
    end if;
    insert into public.cr_documentary_archive_worker_auth(singleton, token_hash, updated_at)
    values (true, encode(extensions.digest(convert_to(worker_token, 'UTF8'), 'sha256'), 'hex'), now());
  end if;
end;
$$;

select cron.schedule(
  'cr-documentary-archive-worker-59',
  '* * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'cr_documentary_archive_project_url')
        || '/functions/v1/cr-documentary-archive-worker',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'cr_documentary_archive_publishable_key'),
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cr_documentary_archive_worker_token')
      ),
      body := jsonb_build_object('source', 'supabase-cron'),
      timeout_milliseconds := 10000
    );
  $job$
);
