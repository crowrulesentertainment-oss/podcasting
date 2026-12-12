import { createClient } from '@supabase/supabase-js';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY']) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
const supabase=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const BUCKET=process.env.NEVERENDING_BUCKET||'neverending-audio', POLL_MS=Math.max(1000,Number(process.env.POLL_INTERVAL_MS||5000)), MAX_SECONDS=Math.max(60,Number(process.env.MAX_AUDIO_SECONDS||21600));
let stopping=false;
function run(bin,args){return new Promise((resolve,reject)=>{const p=spawn(bin,args,{stdio:['ignore','ignore','pipe']});let err='';p.stderr.on('data',b=>err=(err+b.toString()).slice(-10000));p.once('error',reject);p.once('close',c=>c===0?resolve():reject(new Error(`${bin} exited ${c}: ${err.slice(-3500)}`)))})}
async function download(key,dest){const {data,error}=await supabase.storage.from(BUCKET).download(key);if(error)throw new Error(`Download ${key}: ${error.message}`);await writeFile(dest,Buffer.from(await data.arrayBuffer()))}
async function duration(file){const value=await new Promise((resolve,reject)=>{const p=spawn('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file],{stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>err+=b);p.once('error',reject);p.once('close',c=>c===0?resolve(out.trim()):reject(new Error(err||'ffprobe failed')))});const n=Math.round(Number(value));if(!Number.isFinite(n)||n<0||n>MAX_SECONDS)throw new Error(`Master duration outside configured limit ${MAX_SECONDS}s`);return n}
async function assemble(data){
 const {job,project,segment}=data;if(!job?.id||!project?.id||!segment?.audio_path)throw new Error('Incomplete queue manifest');
 const dir=await mkdtemp(path.join(tmpdir(),'cr-ne-'));
 try{
  const input=path.join(dir,'segment.input'),prior=path.join(dir,'prior.input'),output=path.join(dir,'master.mp3');
  await download(segment.audio_path,input);
  const args=['-hide_banner','-loglevel','error','-y'];
  if(project.current_master_path){await download(project.current_master_path,prior);args.push('-i',prior,'-i',input,'-filter_complex','[0:a:0]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a0];[1:a:0]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a1];[a0][a1]concat=n=2:v=0:a=1[out]','-map','[out]')}
  else args.push('-i',input);
  args.push('-vn','-c:a','libmp3lame','-b:a','128k','-ar','44100','-ac','2','-map_metadata','-1',output);
  await run('ffmpeg',args);
  const seconds=await duration(output),version=Number(job.target_version);
  const masterPath=`${project.id}/masters/master-v${String(version).padStart(6,'0')}-${job.id}.mp3`;
  const bytes=await readFile(output);
  const {error:uploadError}=await supabase.storage.from(BUCKET).upload(masterPath,bytes,{contentType:'audio/mpeg',upsert:true,cacheControl:'31536000'});
  if(uploadError)throw new Error(`Master upload failed: ${uploadError.message}`);
  const included=[...new Set([...(data.previous_version?.included_segment_ids||[]),segment.id])];
  const {data:result,error}=await supabase.rpc('neverending_worker_complete_job',{p_job_id:job.id,p_master_audio_path:masterPath,p_duration_seconds:seconds,p_included_segment_ids:included});
  if(error)throw new Error(`Publish RPC failed: ${error.message}`);
  console.log(JSON.stringify({event:'master_published',project_id:project.id,job_id:job.id,version,duration_seconds:seconds,master_path:masterPath,result}));
 }finally{await rm(dir,{recursive:true,force:true})}
}
async function processOne(){const {data,error}=await supabase.rpc('neverending_worker_claim_job');if(error)throw new Error(`Claim failed: ${error.message}`);if(!data)return false;const id=data.job?.id;try{await assemble(data)}catch(e){const message=e instanceof Error?e.message:String(e);console.error(JSON.stringify({event:'assembly_failed',job_id:id,error:message}));if(id){const {error:fe}=await supabase.rpc('neverending_worker_fail_job',{p_job_id:id,p_error:message});if(fe)console.error(JSON.stringify({event:'failure_record_failed',job_id:id,error:fe.message}))}}return true}
process.on('SIGTERM',()=>stopping=true);process.on('SIGINT',()=>stopping=true);
console.log(JSON.stringify({event:'worker_started',bucket:BUCKET,poll_interval_ms:POLL_MS}));
while(!stopping){try{if(!await processOne())await sleep(POLL_MS)}catch(e){console.error(JSON.stringify({event:'worker_loop_error',error:e instanceof Error?e.message:String(e)}));await sleep(POLL_MS)}}
console.log(JSON.stringify({event:'worker_stopped'}));
