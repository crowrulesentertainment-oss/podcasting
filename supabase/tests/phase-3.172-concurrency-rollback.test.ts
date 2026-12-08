import {assertEquals,assertRejects} from "jsr:@std/assert";
import postgres from "npm:postgres@3.4.7";
const url=Deno.env.get("DATABASE_URL");
if(!url) throw new Error("DATABASE_URL must point only to disposable CI PostgreSQL");
const admin=postgres(url,{max:5});
const A="10000000-0000-4000-8000-000000000001";
const E1="30000000-0000-4000-8000-000000000001";
const E2="30000000-0000-4000-8000-000000000002";
const uid=()=>crypto.randomUUID();
const base=(action:string,operation_id=uid())=>({protocol:"episode-playlist-sync/v1",operation_id,action});
async function asUser<T>(user:string,fn:(tx:ReturnType<typeof admin.begin> extends Promise<infer U>?U:never)=>Promise<T>):Promise<T>{
 return await admin.begin(async(tx:any)=>{await tx.unsafe("set local role authenticated");await tx`select set_config('request.jwt.claim.sub',${user},true)`;return await fn(tx);});
}
async function op(user:string,request:Record<string,unknown>){return await asUser(user,async(tx:any)=>(await tx`select public.apply_episode_playlist_operation(${tx.json(JSON.parse(JSON.stringify(request)))}::jsonb) as result`)[0].result);}
Deno.test("Phase 3.172 concurrent idempotency, revision race, altered key and rollback",async()=>{
 try {
  await admin`insert into public.podcast_episodes(id,is_published) values(${E1},true),(${E2},true) on conflict(id) do update set is_published=excluded.is_published`;

  // Two independent transactions submit the exact same operation key concurrently.
  const idem=base("playlist.create");
  const idemRequest={...idem,name:"Concurrent replay",description:null,is_public:false};
  const [idemA,idemB]=await Promise.all([op(A,idemRequest),op(A,idemRequest)]);
  assertEquals(idemA,idemB);
  assertEquals(idemA.status,"acknowledged");
  const createdCount=await admin`select count(*)::int as n from public.cr_podcast_playlists_v5 where user_id=${A} and name='Concurrent replay'`;
  assertEquals(createdCount[0].n,1);

  // Reusing a key with different content is rejected after the first commit.
  await assertRejects(()=>op(A,{...idemRequest,name:"Changed payload"}));

  // Two distinct edits race against the same expected revision: one wins, one conflicts.
  const create=await op(A,{...base("playlist.create"),name:"Race target",description:null,is_public:false});
  const pid=create.playlist_id;
  const edits=[
   op(A,{...base("playlist.update"),playlist_id:pid,expected_revision:1,name:"Race A",description:null,is_public:false}),
   op(A,{...base("playlist.update"),playlist_id:pid,expected_revision:1,name:"Race B",description:null,is_public:false})
  ];
  const results=await Promise.all(edits);
  assertEquals(results.filter((x:any)=>x.status==="acknowledged").length,1);
  assertEquals(results.filter((x:any)=>x.status==="conflict").length,1);
  const final=await admin`select revision,name from public.cr_podcast_playlists_v5 where id=${pid}`;
  assertEquals(final[0].revision,2);
  assertEquals(["Race A","Race B"].includes(final[0].name),true);

  // The RPC mutates the playlist before writing the operation ledger. A trigger
  // fails the ledger insert; PostgreSQL must roll back the earlier playlist insert.
  await assertRejects(()=>op(A,{...base("playlist.create"),name:"ROLLBACK_PROBE",description:null,is_public:false}));
  const rolledBack=await admin`select count(*)::int as n from public.cr_podcast_playlists_v5 where user_id=${A} and name='ROLLBACK_PROBE'`;
  const ledger=await admin`select count(*)::int as n from public.cr_podcast_playlist_operations_v1 where owner_id=${A} and request->>'name'='ROLLBACK_PROBE'`;
  assertEquals(rolledBack[0].n,0);
  assertEquals(ledger[0].n,0);
 } finally {
  await admin`drop trigger if exists phase_3_172_rollback_probe on public.cr_podcast_playlist_operations_v1`;
  await admin`drop function if exists public.phase_3_172_reject_rollback_probe()`;
  await admin.end();
 }
});
