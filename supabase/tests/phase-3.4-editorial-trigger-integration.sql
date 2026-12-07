-- Phase 3.4 — transactional editorial trigger integration test
-- RUN ONLY on a dedicated staging database after the Phase 2.9 migration is applied.
-- Requires psql variables:
--   review_id   = UUID of a disposable staging editorial review row
--   reviewer_b  = UUID of a second staging auth.users reviewer account
-- All review/outbox changes are rolled back at the end.

\set ON_ERROR_STOP on
\if :{?review_id}
\else
  \echo 'ERROR: pass -v review_id=<staging review UUID>'
  \quit 2
\endif
\if :{?reviewer_b}
\else
  \echo 'ERROR: pass -v reviewer_b=<second staging reviewer UUID>'
  \quit 2
\endif

begin;

create temp table phase34_params on commit drop as
select :'review_id'::uuid as review_id, :'reviewer_b'::uuid as reviewer_b;

create temp table phase34_original_review on commit drop as
select id, episode_id, submitted_by, reviewer_id, status, feedback, submitted_version, updated_at
from public.podcast_episode_editorial_reviews
where id = :'review_id'::uuid;

create temp table phase34_inserted_review (id uuid) on commit drop;

do $$
begin
  if not exists (select 1 from phase34_original_review) then
    raise exception 'FAIL: review_id does not identify a staging review fixture';
  end if;
  if not exists (
    select 1 from auth.users u join phase34_params p on u.id=p.reviewer_b
  ) then
    raise exception 'FAIL: reviewer_b must be a valid staging auth.users account';
  end if;
  if (select submitted_by from phase34_original_review) = (select reviewer_b from phase34_params) then
    raise exception 'FAIL: reviewer_b must differ from the episode submitter';
  end if;
  if (select reviewer_id from phase34_original_review) is not distinct from (select reviewer_b from phase34_params) then
    raise exception 'FAIL: reviewer_b must differ from the original reviewer to exercise assignment';
  end if;
  if exists (
    select 1 from public.podcast_editorial_notification_outbox o
    join phase34_original_review r on o.review_id=r.id
  ) then
    raise exception 'FAIL: use a fresh staging review fixture with no prior outbox events';
  end if;
end $$;

-- Test the AFTER INSERT trigger with a new review copied from the staging fixture.
with inserted as (
  insert into public.podcast_episode_editorial_reviews
    (episode_id,submitted_by,reviewer_id,status,feedback,submitted_version,created_at,updated_at)
  select episode_id,submitted_by,(select reviewer_b from phase34_params),
    'pending',null,submitted_version,clock_timestamp(),clock_timestamp()
  from phase34_original_review
  returning id
)
insert into phase34_inserted_review(id) select id from inserted;

do $$
declare
  v_inserted uuid;
  v_count integer;
begin
  select id into v_inserted from phase34_inserted_review;
  select count(*) into v_count
  from public.podcast_editorial_notification_outbox
  where review_id=v_inserted
    and recipient_user_id=(select reviewer_b from phase34_params)
    and event_type='review_submitted';
  if v_count <> 1 then raise exception 'FAIL: expected one insert submission event, got %',v_count; end if;
end $$;

-- One update exercises simultaneous reviewer assignment, resubmission, and revision request.
update public.podcast_episode_editorial_reviews
set reviewer_id = :'reviewer_b'::uuid,
    submitted_version = submitted_version + 1,
    status = 'revision_requested',
    updated_at = clock_timestamp()
where id = :'review_id'::uuid;

do $$
declare
  v_review uuid;
  v_count integer;
begin
  select id into v_review from phase34_original_review;
  select count(*) into v_count
  from public.podcast_editorial_notification_outbox
  where review_id = v_review and recipient_user_id = (select reviewer_b from phase34_params)
    and event_type = 'review_assigned';
  if v_count <> 1 then raise exception 'FAIL: expected one reviewer assignment event, got %',v_count; end if;

  select count(*) into v_count
  from public.podcast_editorial_notification_outbox
  where review_id = v_review and recipient_user_id = (select reviewer_b from phase34_params)
    and event_type = 'review_submitted' and dedupe_key like '%:resubmitted:%';
  if v_count <> 1 then raise exception 'FAIL: expected one resubmission event, got %',v_count; end if;

  select count(*) into v_count
  from public.podcast_editorial_notification_outbox
  where review_id = v_review and recipient_user_id = (select submitted_by from phase34_original_review)
    and event_type = 'revision_requested';
  if v_count <> 1 then raise exception 'FAIL: expected one revision request event, got %',v_count; end if;
end $$;

-- Decision transitions each produce one submitter event.
update public.podcast_episode_editorial_reviews
set status='approved', updated_at=clock_timestamp()
where id=:'review_id'::uuid;

update public.podcast_episode_editorial_reviews
set status='rejected', updated_at=clock_timestamp()
where id=:'review_id'::uuid;

-- An unchanged update must not enqueue another event.
update public.podcast_episode_editorial_reviews
set reviewer_id=reviewer_id, status=status,
    submitted_version=submitted_version, updated_at=clock_timestamp()
where id=:'review_id'::uuid;

do $$
declare
  v_review uuid;
  v_submitter uuid;
  v_count integer;
begin
  select id,submitted_by into v_review,v_submitter from phase34_original_review;
  select count(*) into v_count from public.podcast_editorial_notification_outbox
    where review_id=v_review and recipient_user_id=v_submitter and event_type='review_approved';
  if v_count <> 1 then raise exception 'FAIL: expected one approval event, got %',v_count; end if;
  select count(*) into v_count from public.podcast_editorial_notification_outbox
    where review_id=v_review and recipient_user_id=v_submitter and event_type='review_rejected';
  if v_count <> 1 then raise exception 'FAIL: expected one rejection event, got %',v_count; end if;
  raise notice 'PASS: assignment, resubmission, revision, approval, rejection, and no-op update';
end $$;

rollback;
