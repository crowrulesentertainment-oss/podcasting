import {createEpisodePlaylistOfflineQueue,createMemoryQueueStore} from "../../prototypes/episode-playlist-offline-queue.js";
import {createPlaylistQueueLifecycle} from "../../prototypes/playlist-queue-lifecycle.js";
import {createPlaylistQueueRecoveryController} from "../../prototypes/playlist-queue-diagnostics.js";
const USER="10000000-0000-4000-8000-000000000001",P1="20000000-0000-4000-8000-000000000001",P2="20000000-0000-4000-8000-000000000002",EP="30000000-0000-4000-8000-000000000001";
const ids=["40000000-0000-4000-8000-000000000001","40000000-0000-4000-8000-000000000002","40000000-0000-4000-8000-000000000003","40000000-0000-4000-8000-000000000004","40000000-0000-4000-8000-000000000005"];
const queue=createEpisodePlaylistOfflineQueue({store:createMemoryQueueStore(),now:()=>Date.now()});
const lifecycle=createPlaylistQueueLifecycle({queue,featureEnabled:false});
const controller=createPlaylistQueueRecoveryController({queue,lifecycle});
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let selected=null,confirming=null,toastTimer;
async function seed(){
 const ops=[
  {id:ids[0],playlist:P1,action:"episode.add",status:"queued"},
  {id:ids[1],playlist:P1,action:"episode.reorder",status:"claimed"},
  {id:ids[2],playlist:P2,action:"playlist.update",status:"uncertain"},
  {id:ids[3],playlist:P2,action:"episode.remove",status:"conflict"},
  {id:ids[4],playlist:P2,action:"episode.add",status:"blocked"}
 ];
 for(const x of ops)await queue.enqueue({ownerId:USER,playlistKey:"playlist:"+x.playlist,operation:{protocol:"episode-playlist-sync/v1",operation_id:x.id,action:x.action,playlist_id:x.playlist,expected_revision:2,episode_id:EP}});
 let c=await queue.claimNext({ownerId:USER,workerId:"demo-worker"}); // first queued becomes claimed
 await queue.markUncertain({operationId:c.record.operation.operation_id,leaseToken:c.leaseToken,reason:"synthetic transport timeout"});
 c=await queue.claimNext({ownerId:USER,workerId:"demo-worker"}); // next ordered item
 await queue.markUncertain({operationId:c.record.operation.operation_id,leaseToken:c.leaseToken,reason:"synthetic transport timeout"});
 // Move first uncertain to queued; next claim creates a distinct claimed state.
 const records=await queue.list({ownerId:USER});
 const uncertain=records.find(r=>r.status==="uncertain");
 await queue.resolveUncertain({operationId:uncertain.operation.operation_id,ownerId:USER,reconciliation:{authoritative:true,operation_id:uncertain.operation.operation_id,operation:uncertain.operation,outcome:"not_committed"}});
 c=await queue.claimNext({ownerId:USER,workerId:"demo-worker"});
 if(c)await queue.markUncertain({operationId:c.record.operation.operation_id,leaseToken:c.leaseToken});
 // Record a conflict with the first operation in playlist P2, then its dependent will be blocked.
 const p2=records.find(r=>r.operation.playlist_id===P2);
 if(p2){const claim=await queue.claimNext({ownerId:USER,workerId:"demo-worker"});if(claim)await queue.markUncertain({operationId:claim.record.operation.operation_id,leaseToken:claim.leaseToken});}
}
function time(v){return v?new Date(v).toLocaleString():"—"}
function statusLabel(s){return s.replaceAll("_"," ")}
async function render(){
 const model=await controller.dashboard();
 const metrics=$("#metrics");metrics.innerHTML=Object.entries(model.counts).map(([k,v])=>`<article class="metric"><span>${esc(k)}</span><strong>${v}</strong></article>`).join("");
 const q=$("#queue-search").value.trim().toLowerCase(),filter=$("#status-filter").value;
 const items=model.items.filter(x=>(filter==="all"||x.status===filter)&&[x.operationId,x.action,x.playlistLabel,x.status].join(" ").toLowerCase().includes(q));
 $("#result-count").textContent=`${items.length} of ${model.total} operations`;
 $("#record-list").innerHTML=items.map(x=>`<article class="record"><div class="record-main"><div class="record-title">${esc(x.action)} <span class="muted">· #${esc(x.operationLabel)}</span></div><div class="record-meta">Playlist ${esc(x.playlistLabel)} · ${x.attempts} attempts · Updated ${esc(time(x.updatedAt))}</div></div><span class="status ${esc(x.status)}">${esc(statusLabel(x.status))}</span><button class="open-detail" type="button" data-open="${esc(x.operationId)}">Details</button></article>`).join("");
 $("#empty-state").hidden=items.length>0;
}
async function showDetails(id){
 const model=await controller.dashboard();selected=model.items.find(x=>x.operationId===id);if(!selected)return;
 $("#detail-title").textContent=selected.action;
 $("#detail-content").innerHTML=`<div class="detail-grid"><div class="detail-cell"><span>Operation ID</span><strong>${esc(selected.operationId)}</strong></div><div class="detail-cell"><span>Status</span><strong>${esc(statusLabel(selected.status))}</strong></div><div class="detail-cell"><span>Playlist</span><strong>${esc(selected.playlistLabel)}</strong></div><div class="detail-cell"><span>Attempts</span><strong>${selected.attempts}</strong></div><div class="detail-cell"><span>Created</span><strong>${esc(time(selected.createdAt))}</strong></div><div class="detail-cell"><span>Last updated</span><strong>${esc(time(selected.updatedAt))}</strong></div></div>${selected.reason?`<div class="detail-warning">${esc(selected.reason)}</div>`:""}${selected.status==="uncertain"?'<div class="detail-warning">No authenticated reconciliation service is connected. This operation cannot be retried or acknowledged from this dashboard.</div>':""}`;
 const actions=$("#detail-actions");actions.innerHTML=selected.status==="conflict"?'<button class="danger" id="discard-button" type="button">Review dependent operations</button>':selected.status==="uncertain"?'<span class="muted">Waiting for authoritative server verification</span>':'<span class="muted">No recovery action available for this status</span>';
 if(selected.status==="conflict")$("#discard-button").addEventListener("click",()=>openConfirm(selected));
 $("#details-dialog").showModal();
}
function openConfirm(item){confirming=item;$("#confirm-copy").textContent="This will mark later blocked operations for this playlist as discarded. It will not alter the conflicting operation or contact a server.";$("#confirm-id").value="";$("#confirm-action").disabled=true;$("#confirm-dialog").showModal();}
$("#confirm-id").addEventListener("input",()=>{$("#confirm-action").disabled=$("#confirm-id").value.trim()!==confirming?.operationId;});
$("#confirm-action").addEventListener("click",async()=>{if(!confirming||$("#confirm-id").value.trim()!==confirming.operationId)return;try{const result=await controller.discardDependents({operationId:confirming.operationId,typedConfirmation:$("#confirm-id").value.trim()});$("#confirm-dialog").close();$("#details-dialog").close();toast(`Discarded ${result.discarded} dependent operation(s) in this synthetic demo.`);await render();}catch(e){toast(e.message,true);}});
function toast(message,error=false){const t=$("#toast");t.textContent=message;t.style.background=error?"#542b30":"#253a31";t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),3500);}
$("#record-list").addEventListener("click",e=>{const b=e.target.closest("[data-open]");if(b)showDetails(b.dataset.open);});
$("#queue-search").addEventListener("input",render);$("#status-filter").addEventListener("change",render);$("#refresh").addEventListener("click",render);
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>b.closest("dialog").close()));
await seed();await lifecycle.bindVerifiedAccount({userId:USER,verified:true});await render();
