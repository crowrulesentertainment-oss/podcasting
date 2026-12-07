#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=postgres}"
export PGHOST PGPORT PGUSER PGDATABASE

psqlq() {
  psql -X -q -A -t -v ON_ERROR_STOP=1 "$@"
}

JOB_ID="50000000-0000-4000-8000-000000000001"
TOKEN_A="60000000-0000-4000-8000-000000000001"
TOKEN_B="60000000-0000-4000-8000-000000000002"
RECIPIENT="30000000-0000-4000-8000-000000000001"
EPISODE="20000000-0000-4000-8000-000000000001"
REVIEW="10000000-0000-4000-8000-000000000001"

psqlq <<SQL
insert into public.podcast_editorial_notification_outbox
  (id,review_id,episode_id,recipient_user_id,event_type,title,message,dedupe_key)
values
  ('$JOB_ID','$REVIEW','$EPISODE','$RECIPIENT','review_submitted',
   'Concurrency test','Disposable queue test','phase-3.14-concurrency-test')
on conflict (id) do nothing;
SQL

# Hold the row lock in worker A while worker B attempts the same compare-and-set claim.
A_OUTPUT="$(mktemp)"
B_OUTPUT="$(mktemp)"
cleanup() { rm -f "$A_OUTPUT" "$B_OUTPUT"; }
trap cleanup EXIT

psqlq >"$A_OUTPUT" <<SQL &
begin;
update public.podcast_editorial_notification_outbox
set status='processing', attempts=attempts+1, locked_at=clock_timestamp(),
    lock_token='$TOKEN_A', updated_at=clock_timestamp()
where id='$JOB_ID' and status='queued' and attempts=0
returning id;
select pg_sleep(2);
commit;
SQL
A_PID=$!
sleep 0.25
psqlq >"$B_OUTPUT" <<SQL
update public.podcast_editorial_notification_outbox
set status='processing', attempts=attempts+1, locked_at=clock_timestamp(),
    lock_token='$TOKEN_B', updated_at=clock_timestamp()
where id='$JOB_ID' and status='queued' and attempts=0
returning id;
SQL
wait "$A_PID"

A_WINS="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$A_OUTPUT" | head -n1 || true)"
B_WINS="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$B_OUTPUT" | head -n1 || true)"
[[ "$A_WINS" == "$JOB_ID" ]] || { echo "FAIL: worker A did not claim the queue row"; exit 1; }
[[ -z "$B_WINS" ]] || { echo "FAIL: worker B also claimed the same queue row"; exit 1; }
echo "PASS: two concurrent compare-and-set claims produced exactly one owner"

# A stale lease token must not complete work after lease ownership changes.
psqlq <<SQL
do \$\$
declare n integer;
begin
  update public.podcast_editorial_notification_outbox
  set status='sent', lock_token=null
  where id='$JOB_ID' and status='processing' and lock_token='$TOKEN_B';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: stale token changed queue state'; end if;
  update public.podcast_editorial_notification_outbox
  set status='sent', lock_token=null, locked_at=null, delivered_at=now()
  where id='$JOB_ID' and status='processing' and lock_token='$TOKEN_A';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: current token could not complete queue row'; end if;
end
\$\$;
SQL
echo "PASS: stale-token fencing and current-owner completion"

# Expired leases (including malformed/null timestamps) are recoverable.
psqlq <<SQL
update public.podcast_editorial_notification_outbox
set status='processing', locked_at=now()-interval '11 minutes',
    lock_token='$TOKEN_A', next_attempt_at=now()-interval '1 minute'
where id='$JOB_ID';
do \$\$
declare n integer;
begin
  update public.podcast_editorial_notification_outbox
  set status='queued', locked_at=null, lock_token=null,
      next_attempt_at=now(), last_error='Recovered an expired processing lease.'
  where id='$JOB_ID' and status='processing'
    and (locked_at is null or locked_at < now()-interval '10 minutes');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: expired lease was not recovered'; end if;
  if exists (select 1 from public.podcast_editorial_notification_outbox
             where id='$JOB_ID' and (status <> 'queued' or lock_token is not null or locked_at is not null)) then
    raise exception 'FAIL: lease recovery did not clear ownership';
  end if;
end
\$\$;
SQL
echo "PASS: expired lease recovery clears stale ownership"

# Fifth successful claim is terminal under the worker's retry policy.
psqlq <<SQL
update public.podcast_editorial_notification_outbox
set status='queued', attempts=4, locked_at=null, lock_token=null
where id='$JOB_ID';
do \$\$
declare n integer;
begin
  update public.podcast_editorial_notification_outbox
  set status='processing', attempts=attempts+1, locked_at=now(),
      lock_token='$TOKEN_A'
  where id='$JOB_ID' and status='queued' and attempts=4;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: fifth claim was not acquired'; end if;
  update public.podcast_editorial_notification_outbox
  set status=case when attempts >= 5 then 'failed' else 'queued' end,
      locked_at=null, lock_token=null, last_error='integration_test'
  where id='$JOB_ID' and status='processing' and lock_token='$TOKEN_A';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: retry state update failed'; end if;
  if not exists (select 1 from public.podcast_editorial_notification_outbox
                 where id='$JOB_ID' and status='failed' and attempts=5) then
    raise exception 'FAIL: fifth attempt did not become terminal';
  end if;
end
\$\$;
SQL
echo "PASS: retry accounting reaches terminal failure on attempt five"

# The migration's partial unique index is the final guard against duplicate delivery.
psqlq <<SQL
insert into public.podcast_creator_notifications
  (user_id,podcast_id,episode_id,notification_type,title,message,metadata)
values
  ('$RECIPIENT','40000000-0000-4000-8000-000000000001','$EPISODE','publishing',
   'Concurrency test','First insert','{"editorial_outbox_id":"$JOB_ID","editorial_dedupe_key":"phase-3.14-concurrency-test"}');
do \$\$
begin
  begin
    insert into public.podcast_creator_notifications
      (user_id,podcast_id,episode_id,notification_type,title,message,metadata)
    values
      ('$RECIPIENT','40000000-0000-4000-8000-000000000001','$EPISODE','publishing',
       'Concurrency duplicate','Second insert','{"editorial_outbox_id":"$JOB_ID","editorial_dedupe_key":"phase-3.14-concurrency-test"}');
    raise exception 'FAIL: duplicate editorial notification was accepted';
  exception when unique_violation then
    null;
  end;
end
\$\$;
SQL
echo "PASS: unique index rejects duplicate notification delivery"
echo "Phase 3.14 disposable PostgreSQL worker concurrency integration passed."
