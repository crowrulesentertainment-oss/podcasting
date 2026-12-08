import {assertEquals} from "jsr:@std/assert";
import {createTrustedPlaylistQueueSession} from "../../prototypes/trusted-playlist-queue-session.js";

const A="10000000-0000-4000-8000-000000000001";
const B="10000000-0000-4000-8000-000000000002";
function harness(){
 let callback,scheduled=[],user={id:A};
 const auth={onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};},getUser:async()=>({data:{user},error:null})};
 const session=createTrustedPlaylistQueueSession({auth,queue:{list:async()=>[]},featureEnabled:false,schedule:fn=>scheduled.push(fn)});
 return {session,setUser:id=>user=id?{id}:null,emit:event=>callback(event,{user:{id:B}}),run:async()=>{const f=scheduled.shift();if(f){f();await new Promise(r=>setTimeout(r,0));}}};
}
Deno.test("public session exposes no identity-binding or lifecycle mutation capability",async()=>{
 const h=harness();
 for(const key of ["bindVerifiedAccount","setVerifiedUserId","setIdentity","lifecycle","identitySink"])assertEquals(key in h.session,false);
 await h.session.start();
 assertEquals(h.session.getAccountState(),{state:"bound",userId:A});
});
Deno.test("only getUser result can bind; callback payload cannot select another account",async()=>{
 const h=harness();await h.session.start();h.setUser(A);h.emit("TOKEN_REFRESHED");await h.run();
 assertEquals(h.session.getAccountState(),{state:"bound",userId:A});
});
Deno.test("sign-out clears private identity and cannot be undone by caller input",async()=>{
 const h=harness();await h.session.start();h.emit("SIGNED_OUT");
 assertEquals(h.session.getAccountState(),{state:"signed_out"});
 assertEquals(h.session.bindVerifiedAccount,undefined);
});
Deno.test("feature gate stays disabled after trusted identity binding",async()=>{
 const h=harness();await h.session.start();
 assertEquals(h.session.canSynchronize(),false);
 let blocked=false;try{h.session.assertCanSynchronize();}catch{blocked=true;}
 assertEquals(blocked,true);
});
Deno.test("malformed Auth identity never reaches the private identity sink",async()=>{
 const h=harness();h.setUser("not-a-uuid");
 assertEquals((await h.session.start()).state,"signed_out");
 assertEquals(h.session.getAccountState(),{state:"signed_out"});
});
