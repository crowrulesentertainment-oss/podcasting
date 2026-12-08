import assert from "node:assert/strict";
import test from "node:test";
import {validateQueueStagingTarget,runQueueStagingContractCases} from "../../prototypes/playlist-queue-staging-harness.js";

const production="cevylpnoexugwgygvtgu";
const staging="stagingprojectref12345";
const valid={environment:"staging",projectRef:staging,productionProjectRef:production,supabaseUrl:`https://${staging}.supabase.co`,credentialMode:"user-session",writesEnabled:false,serverReadEnabled:false};

test("accepts an explicitly isolated staging target",()=>{
 const target=validateQueueStagingTarget(valid);
 assert.equal(target.environment,"staging");
 assert.equal(target.projectRef,staging);
 assert.equal(target.writesEnabled,false);
 assert.equal(target.serverReadEnabled,false);
 assert.equal(Object.isFrozen(target),true);
});

for(const [name,patch] of [
 ["production environment",{environment:"production"}],
 ["production project reference",{projectRef:production}],
 ["URL/project mismatch",{supabaseUrl:"https://differentprojectref123.supabase.co"}],
 ["non-HTTPS URL",{supabaseUrl:`http://${staging}.supabase.co`}],
 ["service credential mode",{credentialMode:"service-role"}],
 ["writes enabled",{writesEnabled:true}],
 ["live integration enabled",{serverReadEnabled:true}],
 ["privileged credential property",{serviceRoleKey:"synthetic-never-use"}],
 ["URL with extra path",{supabaseUrl:`https://${staging}.supabase.co/other`}]
]){
 test(`rejects ${name}`,()=>{
  assert.throws(()=>validateQueueStagingTarget({...valid,...patch}),{code:"QUEUE_STAGING_TARGET_REJECTED"});
 });
}

test("runs only passing synthetic contract cases",async()=>{
 const target=validateQueueStagingTarget(valid);
 const calls=[];
 const report=await runQueueStagingContractCases({target,invokeRead:async request=>{calls.push(request);return {records:[]};},cases:[
  {name:"account A empty fixture",run:async read=>({passed:(await read({account:"synthetic-A"})).records.length===0})},
  {name:"account B empty fixture",run:async read=>({passed:(await read({account:"synthetic-B"})).records.length===0})}
 ]});
 assert.equal(report.passed,2);
 assert.equal(calls.length,2);
 assert.equal(report.environment,"staging");
});

test("fails closed when a synthetic contract case fails",async()=>{
 const target=validateQueueStagingTarget(valid);
 await assert.rejects(()=>runQueueStagingContractCases({target,invokeRead:async()=>({records:[]}),cases:[{name:"cross-account denial",run:async()=>({passed:false})}]}),/staging contract case failed/);
});

test("refuses a production or write-enabled target at runner boundary",async()=>{
 await assert.rejects(()=>runQueueStagingContractCases({target:{environment:"staging",writesEnabled:true,serverReadEnabled:false},invokeRead:async()=>({}),cases:[]}),{code:"QUEUE_STAGING_TARGET_REJECTED"});
});
