import {assertEquals,assertRejects} from "jsr:@std/assert";
import postgres from "npm:postgres@3.4.7";
const url=Deno.env.get("DATABASE_URL");
if(!url) throw new Error("DATABASE_URL must point only to the disposable CI PostgreSQL service");
const sql=postgres(url,{max:1});
const A="10000000-0000-4000-8000-000000000001", B="20000000-0000-4000-8000-000000000002";
const E1="30000000-0000-4000-8000-000000000001", E2="30000000-0000-4000-8000-000000000002", E3="30000000-0000-4000-8000-000000000003";
const uid=()=>crypto.randomUUID();
async function asUser<T>(user:string,fn:()=>Promise<T>):Promise<T>{await sql`set role authenticated`;try{await sql`select set_config('request.jwt.claim.sub',${user},false)`;return await fn();}finally{await sql`reset role`;}}
async function op(user:string,request:Record<string,unknown>):Promise<Record<string,unknown>>{return await asUser(user,async()=> (await sql`select public.apply_episode_playlist_operation(${sql.json(JSON.parse(JSON.stringify(request)))}::jsonb) as result`)[0].result);}
Deno.test("Phase 3.171 six actions, replay, revisions, owner isolation and tombstone",async(t)=>{
 try {
  await sql`insert into public.podcast_episodes(id,is_published) values(${E1},true),(${E2},true),(${E3},false)`;
  const create={protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"playlist.create",name:"My list",description:null,is_public:false};
  const made=await op(A,create); assertEquals(made.status,"acknowledged"); assertEquals(made.revision,1);
  const replay=await op(A,create); assertEquals(replay,made);
  const pid=made.playlist_id;
  const add1={protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"episode.add",playlist_id:pid,expected_revision:1,episode_id:E1};
  const a1=await op(A,add1); assertEquals(a1.revision,2);
  const add2={...add1,operation_id:uid(),expected_revision:2,episode_id:E2};
  const a2=await op(A,add2); assertEquals(a2.revision,3);
  const reorder={protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"episode.reorder",playlist_id:pid,expected_revision:3,ordered_episode_ids:[E2,E1]};
  assertEquals((await op(A,reorder)).revision,4);
  const update={protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"playlist.update",playlist_id:pid,expected_revision:4,name:"Renamed",description:"ok",is_public:true};
  assertEquals((await op(A,update)).revision,5);
  const stale={...update,operation_id:uid(),name:"Stale"}; const conflict=await op(A,stale); assertEquals(conflict.status,"conflict");
  const remove={protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"episode.remove",playlist_id:pid,expected_revision:5,episode_id:E1};
  assertEquals((await op(A,remove)).revision,6);
  await assertRejects(()=>op(A,{protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"episode.add",playlist_id:pid,expected_revision:6,episode_id:E3}));
  await assertRejects(()=>op(B,{protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"playlist.delete",playlist_id:pid,expected_revision:6}));
  const del={protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"playlist.delete",playlist_id:pid,expected_revision:6};
  assertEquals((await op(A,del)).revision,7);
  await assertRejects(()=>op(A,{protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"episode.add",playlist_id:pid,expected_revision:7,episode_id:E1}));
 } finally { await sql.end(); }
});
