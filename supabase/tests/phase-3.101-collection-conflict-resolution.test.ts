import { assertEquals, assertThrows } from "jsr:@std/assert";
import { beginVisualConflictReview, cancelVisualConflictReview, previewVisualConflictResolution } from "../../prototypes/collection-conflict-resolution.js";

const server={id:"favorites",ownerId:"alice",revision:12,name:"Favorites",showIds:["a","b","c"]};
const local={id:"favorites",ownerId:"alice",revision:11,name:"Favorites",showIds:["c","a","d"]};
const review=()=>beginVisualConflictReview({server,local});

Deno.test("server choice previews exact server membership at current revision",()=>{
 const result=previewVisualConflictResolution(review(),"keep-server");
 assertEquals(result.collection.showIds,["a","b","c"]);
 assertEquals(result.baseRevision,12);
 assertEquals(result.changes,{added:[],removed:[],reordered:false});
 assertEquals(result.confirmationRequired,true);
});

Deno.test("local choice explicitly previews local order and membership against server revision",()=>{
 const result=previewVisualConflictResolution(review(),"keep-local");
 assertEquals(result.collection.showIds,["c","a","d"]);
 assertEquals(result.baseRevision,12);
 assertEquals(result.changes.added,["d"]);
 assertEquals(result.changes.removed,["b"]);
 assertEquals(result.changes.reordered,false);
});

Deno.test("merge retains server order and appends local-only shows",()=>{
 const result=previewVisualConflictResolution(review(),"merge-memberships");
 assertEquals(result.collection.showIds,["a","b","c","d"]);
 assertEquals(result.changes.added,["d"]);
 assertEquals(result.changes.removed,[]);
});

Deno.test("original snapshots remain unchanged after every preview",()=>{
 const r=review();
 previewVisualConflictResolution(r,"keep-local");
 previewVisualConflictResolution(r,"merge-memberships");
 assertEquals(r.server.showIds,["a","b","c"]);
 assertEquals(r.local.showIds,["c","a","d"]);
});

Deno.test("cancel preserves both snapshots",()=>{
 const result=cancelVisualConflictReview(review());
 assertEquals(result.status,"cancelled");
 assertEquals(result.server.showIds,server.showIds);
 assertEquals(result.local.showIds,local.showIds);
});

Deno.test("cross-account and cross-collection versions are rejected",()=>{
 assertThrows(()=>beginVisualConflictReview({server,local:{...local,ownerId:"bob"}}),Error,"same account");
 assertThrows(()=>beginVisualConflictReview({server,local:{...local,id:"other"}}),Error,"same account");
});

Deno.test("deleted collections cannot be resolved under their old identity",()=>{
 assertThrows(()=>beginVisualConflictReview({server:{...server,deletedAt:123},local}),Error,"deleted");
});

Deno.test("invalid revision and duplicate memberships fail closed",()=>{
 assertThrows(()=>beginVisualConflictReview({server:{...server,revision:-1},local}),Error,"revision");
 assertThrows(()=>beginVisualConflictReview({server:{...server,showIds:["a","a"]},local}),Error,"unique");
});

Deno.test("unsupported choice and inactive review are rejected",()=>{
 assertThrows(()=>previewVisualConflictResolution(review(),"keep-both"),Error,"Choose server");
 assertThrows(()=>previewVisualConflictResolution({status:"cancelled"},"keep-server"),Error,"not active");
});
