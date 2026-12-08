import {assertEquals,assertRejects} from "jsr:@std/assert";
import postgres from "npm:postgres@3.4.7";
const url=Deno.env.get("DATABASE_URL");
if(!url) throw new Error("DATABASE_URL must point only to disposable CI PostgreSQL");
const db=postgres(url,{max:4});
const A="10000000-0000-4000-8000-000000000001";
const B="20000000-0000-4000-8000-000000000002";
const uid=()=>crypto.randomUUID();
async function asRole(role:string,subject:string|null,fn:(tx:any)=>Promise<any>):Promise<any>{
 return await db.begin(async(tx:any)=>{
  await tx.unsafe("set local role "+(role==="anon"?"anon":"authenticated"));
  if(subject) await tx`select set_config('request.jwt.claim.sub',${subject},true)`;
  else await tx`select set_config('request.jwt.claim.sub','',true)`;
  return await fn(tx);
 });
}
async function callAs(user:string,request:Record<string,unknown>){
 return await asRole("authenticated",user,async(tx:any)=>(await tx`select public.apply_episode_playlist_operation(${tx.json(JSON.parse(JSON.stringify(request)))}::jsonb) as result`)[0].result);
}
const create=(name:string)=>({protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"playlist.create",name,description:null,is_public:false});
Deno.test("Phase 3.173 request allowlists, malformed input, anonymous denial and owner RLS",async()=>{
 try {
  // The RPC must not be callable by anon; underlying private tables have no anon grants.
  await assertRejects(()=>asRole("anon",null,async(tx:any)=>tx`select public.apply_episode_playlist_operation('{}'::jsonb)`));
  await assertRejects(()=>asRole("anon",null,async(tx:any)=>tx`select * from public.cr_podcast_playlists_v5`));
  await assertRejects(()=>asRole("anon",null,async(tx:any)=>tx`select * from public.cr_podcast_playlist_operations_v1`));

  // Exact accepted shape succeeds. Additional fields and forged owner identity are rejected.
  const own=await callAs(A,create("Owner A"));
  assertEquals(own.status,"acknowledged");
  await assertRejects(()=>callAs(A,{...create("Unknown field"),debug:true}));
  await assertRejects(()=>callAs(A,{...create("Forged owner"),user_id:B}));
  await assertRejects(()=>callAs(A,{...create("Forged owner 2"),owner_id:B}));
  await assertRejects(()=>callAs(A,{...create("Missing required"),is_public:undefined}));
  await assertRejects(()=>callAs(A,{...create("Bad UUID"),operation_id:"not-a-uuid"}));
  await assertRejects(()=>callAs(A,{...create("Bad protocol"),protocol:"episode-playlist-sync/v9"}));
  await assertRejects(()=>callAs(A,{...create("Bad action"),action:"playlist.export"}));
  await assertRejects(()=>callAs(A,{...create("Oversized name"),name:"x".repeat(61)}));
  await assertRejects(()=>callAs(A,{...create("Oversized description"),description:"x".repeat(501)}));

  // Each account can only read its own parent rows through RLS.
  const other=await callAs(B,create("Owner B"));
  const aRows=await asRole("authenticated",A,async(tx:any)=>tx`select id,name,user_id from public.cr_podcast_playlists_v5 where name in ('Owner A','Owner B')`);
  const bRows=await asRole("authenticated",B,async(tx:any)=>tx`select id,name,user_id from public.cr_podcast_playlists_v5`);
  assertEquals(aRows.length,1); assertEquals(aRows[0].id,own.playlist_id); assertEquals(aRows[0].user_id,A);
  assertEquals(bRows.length,1); assertEquals(bRows[0].id,other.playlist_id); assertEquals(bRows[0].user_id,B);

  // Authenticated users cannot directly insert rows owned by another account.
  await assertRejects(()=>asRole("authenticated",A,async(tx:any)=>tx`insert into public.cr_podcast_playlists_v5(user_id,name) values(${B},'cross-owner insert')`));
  // Ledger and membership RLS prevent reading another owner's private records.
  const ledgerA=await asRole("authenticated",A,async(tx:any)=>tx`select * from public.cr_podcast_playlist_operations_v1`);
  assertEquals(ledgerA.every((row:any)=>row.owner_id===A),true);
  await assertRejects(()=>callAs(A,{protocol:"episode-playlist-sync/v1",operation_id:uid(),action:"playlist.delete",playlist_id:other.playlist_id,expected_revision:1}));
 } finally { await db.end(); }
});
