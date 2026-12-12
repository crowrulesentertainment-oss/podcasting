alter table public.neverending_projects
 add column if not exists last_assembled_segment_number integer not null default 0
 check(last_assembled_segment_number>=0);
create index if not exists neverending_assembly_jobs_project_order_idx
 on public.neverending_assembly_jobs(project_id,status,created_at);

create or replace function public.neverending_worker_claim_job()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_job public.neverending_assembly_jobs; v_project public.neverending_projects;
 v_segment public.neverending_segments; v_previous public.neverending_versions;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Worker service role required'; end if;
 -- Recover work abandoned by a stopped worker.
 update public.neverending_assembly_jobs
 set status=case when attempt_count>=5 then 'failed' else 'queued' end,
     last_error='Worker lease expired; job returned to queue',claimed_at=null
 where status='processing' and claimed_at < now()-interval '15 minutes';

 select p.* into v_project
 from public.neverending_projects p
 where exists(select 1 from public.neverending_assembly_jobs q where q.project_id=p.id and q.status='queued')
 and not exists(select 1 from public.neverending_assembly_jobs r where r.project_id=p.id and r.status='processing')
 order by p.updated_at,p.created_at
 limit 1
 for update skip locked;
 if v_project.id is null then return null; end if;

 select j.* into v_job
 from public.neverending_assembly_jobs j
 join public.neverending_segments s on s.id=j.segment_id
 where j.project_id=v_project.id and j.status='queued' and s.status='approved'
 and s.segment_number>v_project.last_assembled_segment_number
 order by s.segment_number,j.created_at
 limit 1
 for update of j skip locked;
 if v_job.id is null then return null; end if;

 select s.* into v_segment from public.neverending_segments s where s.id=v_job.segment_id;
 select v.* into v_previous from public.neverending_versions v
 where v.project_id=v_project.id and v.version_number=v_project.current_master_version
 and v.assembly_status='published' limit 1;

 update public.neverending_assembly_jobs
 set status='processing',base_version=v_project.current_master_version,
 target_version=v_project.current_master_version+1,attempt_count=attempt_count+1,
 claimed_at=now(),last_error=null
 where id=v_job.id returning * into v_job;

 return jsonb_build_object('job',to_jsonb(v_job),'project',to_jsonb(v_project),
 'segment',to_jsonb(v_segment),'previous_version',case when v_previous.id is null then null else to_jsonb(v_previous) end);
end;
$$;

create or replace function public.neverending_worker_complete_job(
 p_job_id uuid,p_master_audio_path text,p_duration_seconds integer,p_included_segment_ids uuid[])
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_job public.neverending_assembly_jobs; v_segment public.neverending_segments;
 v_project public.neverending_projects;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Worker service role required'; end if;
 if coalesce(p_master_audio_path,'')='' or p_duration_seconds<0 or p_included_segment_ids is null then
  raise exception 'Invalid assembly result';
 end if;
 select * into v_job from public.neverending_assembly_jobs where id=p_job_id and status='processing' for update;
 if v_job.id is null then raise exception 'Assembly job is not processing'; end if;
 select * into v_project from public.neverending_projects where id=v_job.project_id for update;
 select * into v_segment from public.neverending_segments where id=v_job.segment_id for update;
 if v_project.current_master_version<>v_job.base_version or v_job.target_version<>v_job.base_version+1 then
  raise exception 'Master version changed while this job was processing';
 end if;
 if v_segment.status<>'approved' then raise exception 'Only approved segments can be assembled'; end if;

 insert into public.neverending_versions(project_id,version_number,master_audio_path,duration_seconds,
 included_segment_ids,assembly_status,assembly_key,created_by,published_at)
 values(v_job.project_id,v_job.target_version,p_master_audio_path,p_duration_seconds,
 p_included_segment_ids,'published',v_job.idempotency_key,v_segment.creator_id,now());

 update public.neverending_projects set current_master_path=p_master_audio_path,
 current_master_version=v_job.target_version,last_assembled_segment_number=v_segment.segment_number,
 total_duration_seconds=p_duration_seconds,
 segment_count=(select count(*) from public.neverending_segments
  where project_id=v_job.project_id and status in('approved','published')),updated_at=now()
 where id=v_job.project_id;
 update public.neverending_segments set status='published' where id=v_segment.id;
 update public.neverending_assembly_jobs set status='completed',completed_at=now(),last_error=null where id=v_job.id;
 insert into public.neverending_activity(project_id,actor_id,event_type,details)
 values(v_job.project_id,v_segment.creator_id,'master_version_published',
 jsonb_build_object('version',v_job.target_version,'segment_id',v_segment.id,'master_audio_path',p_master_audio_path));
 return jsonb_build_object('ok',true,'version',v_job.target_version,'master_audio_path',p_master_audio_path);
end;
$$;

create or replace function public.neverending_worker_fail_job(p_job_id uuid,p_error text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_job public.neverending_assembly_jobs;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'Worker service role required'; end if;
 update public.neverending_assembly_jobs
 set status=case when attempt_count>=5 then 'failed' else 'queued' end,
 last_error=left(coalesce(p_error,'Unknown assembly error'),2000),claimed_at=null
 where id=p_job_id and status='processing' returning * into v_job;
 if v_job.id is null then raise exception 'Assembly job is not processing'; end if;
 return jsonb_build_object('ok',true,'status',v_job.status,'attempt_count',v_job.attempt_count);
end;
$$;

revoke all on function public.neverending_worker_claim_job() from public,anon,authenticated;
revoke all on function public.neverending_worker_complete_job(uuid,text,integer,uuid[]) from public,anon,authenticated;
revoke all on function public.neverending_worker_fail_job(uuid,text) from public,anon,authenticated;
grant execute on function public.neverending_worker_claim_job() to service_role;
grant execute on function public.neverending_worker_complete_job(uuid,text,integer,uuid[]) to service_role;
grant execute on function public.neverending_worker_fail_job(uuid,text) to service_role;
