// @ts-nocheck
import {assert,assertEquals,assertRejects,assertStringIncludes} from "jsr:@std/assert";
import {Simulation} from "../../prototypes/phase-3.163-listener-studio-simulation.js";
const OWNER=Simulation.OWNER_A,OTHER=Simulation.OWNER_B;
const EP1=Simulation.EPISODES[0].id,EP2=Simulation.EPISODES[1].id;
let serialQueue=Promise.resolve();
function serial(name,fn){Deno.test(name,()=>{const next=serialQueue.then(fn);serialQueue=next.catch(()=>{});return next;});}
function setup(){
 const data=new Map();
 globalThis.localStorage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};
 globalThis.window=globalThis;globalThis.simOwner=OWNER;globalThis.simDropNextResponse=false;
}
function op(action,payload,playlist){const input={operation_id:crypto.randomUUID(),action,payload};if(playlist){input.playlist_id=playlist.id;input.expected_revision=playlist.revision;}return Simulation.buildEpisodePlaylistOperation(input);}
async function create(){Simulation.queueOperation(OWNER,op("playlist.create",{name:"Synthetic list",description:null,is_public:false}));const result=await Simulation.sendQueued(0);return result.playlist_id;}
serial("synthetic server creates private playlist and returns canonical server UUID",async()=>{
 setup();const id=await create();const p=Simulation.readServer().playlists[id];
 assert(p);assertEquals(p.owner,OWNER);assertEquals(p.is_public,false);assertEquals(p.revision,1);
});
serial("queued operations chain revisions after each server acknowledgement",async()=>{
 setup();const id=await create();const p=Simulation.readServer().playlists[id];
 Simulation.queueOperation(OWNER,op("episode.add",{episode_id:EP1},p));
 Simulation.queueOperation(OWNER,op("episode.add",{episode_id:EP2},p));
 const first=await Simulation.sendQueued(1);assertEquals(first.revision,2);
 assertEquals(Simulation.readQueue()[2].operation.expected_revision,2);
 const second=await Simulation.sendQueued(2);assertEquals(second.revision,3);
 assertEquals(Simulation.readServer().playlists[id].episode_ids,[EP1,EP2]);
});
serial("update, reorder, remove, and tombstone actions are exercised end to end",async()=>{
 setup();const id=await create();let p=Simulation.readServer().playlists[id];
 for(const episode of [EP1,EP2]){Simulation.queueOperation(OWNER,op("episode.add",{episode_id:episode},p));await Simulation.sendQueued(Simulation.readQueue().length-1);p=Simulation.readServer().playlists[id];}
 Simulation.queueOperation(OWNER,op("episode.reorder",{ordered_episode_ids:[EP2,EP1]},p));await Simulation.sendQueued(Simulation.readQueue().length-1);p=Simulation.readServer().playlists[id];
 assertEquals(p.episode_ids,[EP2,EP1]);
 Simulation.queueOperation(OWNER,op("playlist.update",{name:"Renamed",description:"Updated",is_public:true},p));await Simulation.sendQueued(Simulation.readQueue().length-1);p=Simulation.readServer().playlists[id];
 assertEquals(p.name,"Renamed");assertEquals(p.is_public,true);
 Simulation.queueOperation(OWNER,op("episode.remove",{episode_id:EP1},p));await Simulation.sendQueued(Simulation.readQueue().length-1);p=Simulation.readServer().playlists[id];
 assertEquals(p.episode_ids,[EP2]);
 Simulation.queueOperation(OWNER,op("playlist.delete",{},p));await Simulation.sendQueued(Simulation.readQueue().length-1);
 assert(Simulation.readServer().playlists[id].deleted_at);
});
serial("account switch blocks a queued owner operation before server mutation",async()=>{
 setup();const id=await create();const p=Simulation.readServer().playlists[id];
 Simulation.queueOperation(OWNER,op("episode.add",{episode_id:EP1},p));globalThis.simOwner=OTHER;
 await assertRejects(()=>Simulation.sendQueued(1),TypeError,"does not match");
 assertEquals(Simulation.readServer().playlists[id].episode_ids,[]);
});
serial("lost response keeps operation pending and same operation ID replays acknowledgement",async()=>{
 setup();const id=await create();const p=Simulation.readServer().playlists[id];
 Simulation.queueOperation(OWNER,op("episode.add",{episode_id:EP1},p));globalThis.simDropNextResponse=true;
 await assertRejects(()=>Simulation.sendQueued(1),Error,"response was lost");
 assertEquals(Simulation.readServer().playlists[id].episode_ids,[EP1]);
 assertEquals(Simulation.readQueue()[1].status,"pending");
 const replay=await Simulation.sendQueued(1);assertEquals(replay.status,"acknowledged");
 assertEquals(Simulation.readServer().playlists[id].revision,2);
});
serial("stale revision returns server snapshot and requires explicit conflict resolution",async()=>{
 setup();const id=await create();const p=Simulation.readServer().playlists[id];
 Simulation.queueOperation(OWNER,op("playlist.update",{name:"Device edit",description:null,is_public:false},p));
 const state=Simulation.readServer();state.playlists[id].revision++;state.playlists[id].name="Other device";Simulation.writeServer(state);
 const result=await Simulation.sendQueued(1);assertEquals(result.status,"conflict");
 assertEquals(result.server_snapshot.name,"Other device");assertEquals(Simulation.readQueue()[1].status,"conflict");
});
serial("unpublished episode is rejected by simulated server eligibility check",async()=>{
 setup();const id=await create();const p=Simulation.readServer().playlists[id];
 Simulation.queueOperation(OWNER,op("episode.add",{episode_id:Simulation.EPISODES[3].id},p));
 await assertRejects(()=>Simulation.sendQueued(1),Error,"episode_unavailable");
});
serial("browser harness exposes all six operations, account switching, reload queue, conflict, and reset",async()=>{
 const html=await Deno.readTextFile(new URL("../../prototypes/phase-3.163-listener-studio-simulation.html",import.meta.url));
 for(const token of ["playlist.create","episode.add","episode.remove","episode.reorder","playlist.update","playlist.delete","Simulate lost response","Reset simulation data","account","localStorage","acceptServer","sendAll"])assertStringIncludes(html,token);
 assertStringIncludes(html,"phase-3.163-listener-studio-simulation.js");
 assert(!html.includes("supabase.from("));assert(!html.includes("createClient("));
});
