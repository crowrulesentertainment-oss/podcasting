import assert from "node:assert/strict";
import {createAuthRecoveryBackoff} from "../../prototypes/auth-recovery-backoff.js";
function fakeClock(){let next=0;const jobs=new Map();return {schedule(fn,delay){const id=++next;jobs.set(id,{fn,delay});return id;},cancel(id){jobs.delete(id);},run(id){const job=jobs.get(id);if(!job)return false;jobs.delete(id);job.fn();return job.delay;},jobs};}
const clock=fakeClock(),attempts=[];
const recovery=createAuthRecoveryBackoff({schedule:clock.schedule,cancel:clock.cancel,delays:[10,20,40],onRetry:meta=>attempts.push(meta)});
assert.deepEqual(recovery.fail(),{state:"scheduled",attempt:1,delay:10});
assert.deepEqual(recovery.fail(),{state:"scheduled",attempt:2,delay:20});
assert.equal(clock.jobs.size,1,"newer failure replaces pending retry");
const second=[...clock.jobs.keys()][0];assert.equal(clock.run(second),20);assert.equal(attempts.length,1);
assert.deepEqual(recovery.fail(),{state:"scheduled",attempt:3,delay:40});
assert.deepEqual(recovery.fail(),{state:"exhausted",attempt:3});
recovery.recover();assert.equal(recovery.getState().attempt,0);
recovery.fail();const stale=[...clock.jobs.keys()][0];recovery.recover();clock.run(stale);assert.equal(attempts.length,1,"recovery invalidates queued callback");
recovery.fail();recovery.stop();assert.equal(clock.jobs.size,0);assert.equal(recovery.getState().stopped,true);
console.log("PASS auth recovery backoff: bounded escalation, duplicate-failure coalescing, recovery cancellation, stop cleanup");
