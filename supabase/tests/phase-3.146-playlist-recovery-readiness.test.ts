import {assertEquals} from "jsr:@std/assert";
import {assessPlaylistRecoveryReadiness} from "../../prototypes/playlist-recovery-readiness.js";
const full={indexedDB:true,webLocks:true,secureRandom:true,secureContext:true,localStorage:true,storageEstimate:true,online:true,quotaBytes:1000,usageBytes:250};
Deno.test("Phase 3.146 all browser capabilities report ready without production activation",()=>{
 const result=assessPlaylistRecoveryReadiness(full);
 assertEquals(result.state,"ready");assertEquals(result.ready,true);assertEquals(result.productionReady,false);assertEquals(result.storage.usagePercent,25);
});
Deno.test("Phase 3.146 missing core browser APIs block readiness",()=>{
 const result=assessPlaylistRecoveryReadiness({...full,indexedDB:false,webLocks:false});
 assertEquals(result.state,"blocked");assertEquals(result.blockedCount,2);assertEquals(result.ready,false);
});
Deno.test("Phase 3.146 offline and unknown quota are warnings, not automatic sync",()=>{
 const result=assessPlaylistRecoveryReadiness({...full,online:false,storageEstimate:false});
 assertEquals(result.state,"warning");assertEquals(result.warningCount,2);assertEquals(result.productionReady,false);
});
Deno.test("Phase 3.146 invalid storage measurements are withheld",()=>{
 const result=assessPlaylistRecoveryReadiness({...full,quotaBytes:-1,usageBytes:2000});
 assertEquals(result.storage.quotaBytes,null);assertEquals(result.storage.usagePercent,null);
});
