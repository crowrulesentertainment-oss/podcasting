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
let selected=null,confirming=null,toastTimer,detailsReturnFocus=null,confirmReturnFocus=null;
async function seed(){
 const specs=[
  {id:ids[0],playlist:"20000000-0000-4000-8000-000000000010",action:"episode.reorder",mode:"claimed"},
  {id:ids[1],playlist:"20000000-0000-4000-8000-000000000011",action:"playlist.update",mode:"uncertain"},
  {id:ids[2],playlist:"20000000-0000-4000-8000-000000000012",action:"episode.remove",mode:"acknowledged"},
  {id:ids[3],playlist:P2,action:"episode.add",mode:"conflict"},
  {id:"40000000-0000-4000-8000-000000000006",playlist:P2,action:"episode.add",mode:"blocked"},
  {id:ids[4],playlist:"20000000-0000-4000-8000-000000000014",action:"episode.add",mode:"queued"}
 ];
 for(const x of specs)await queue.enqueue({ownerId:USER,playlistKey:"playlist:"+x.playlist,operation:{protocol:"episode-playlist-sync/v1",operation_id:x.id,action:x.action,playlist_id:x.playlist,expected_revision:2,episode_id:EP}});
 for(const x of specs){
  if(x.mode==="queued"||x.mode==="blocked")continue;
  const claim=await queue.claimNext({ownerId:USER,workerId:"demo-worker"});
  if(!claim||claim.record.operation.operation_id!==x.id)throw new Error("Synthetic queue order mismatch while preparing "+x.mode);
  if(x.mode==="claimed")continue;
  if(x.mode==="uncertain"){await queue.markUncertain({operationId:x.id,leaseToken:claim.leaseToken,reason:"synthetic transport timeout"});continue;}
  if(x.mode==="acknowledged"){await queue.acknowledge({operationId:x.id,leaseToken:claim.leaseToken,revision:3,playlistId:x.playlist});continue;}
  if(x.mode==="conflict"){await queue.recordConflict({operationId:x.id,leaseToken:claim.leaseToken,revision:3,snapshot:{playlist_id:x.playlist,name:"Synthetic playlist",description:null,is_public:false,ordered_episode_ids:[EP]}});}
 }
}
function time(v){return v?new Date(v).toLocaleString():"—"}
function statusLabel(s){return s.replaceAll("_"," ")}
async function render(){
 const model=await controller.dashboard();
 const metrics=$("#metrics");metrics.innerHTML=Object.entries(model.counts).map(([k,v])=>`<article class="metric"><span>${esc(k)}</span><strong>${v}</strong></article>`).join("");
 const q=$("#queue-search").value.trim().toLowerCase(),filter=$("#status-filter").value;
 const items=model.items.filter(x=>(filter==="all"||x.status===filter)&&[x.operationId,x.action,x.playlistLabel,x.status].join(" ").toLowerCase().includes(q));
 $("#result-count").textContent=`${items.length} of ${model.total} operations`;
 $("#record-list").innerHTML=items.map(x=>`<article class="record"><div class="record-main"><div class="record-title">${esc(x.action)} <span class="muted">· #${esc(x.operationLabel)}</span></div><div class="record-meta">Playlist ${esc(x.playlistLabel)} · ${x.attempts} attempts · Updated ${esc(time(x.updatedAt))}</div></div><span class="status ${esc(x.status)}" aria-label="Status: ${esc(statusLabel(x.status))}">${esc(statusLabel(x.status))}</span><button class="open-detail" type="button" data-open="${esc(x.operationId)}" aria-label="View details for ${esc(x.action)}">Details</button></article>`).join("");
 $("#empty-state").hidden=items.length>0;
}
async function showDetails(id){
 const model=await controller.dashboard();selected=model.items.find(x=>x.operationId===id);if(!selected)return;
 $("#detail-title").textContent=selected.action;
 $("#detail-content").innerHTML=`<div class="detail-grid"><div class="detail-cell"><span>Operation ID</span><strong>${esc(selected.operationId)}</strong></div><div class="detail-cell"><span>Status</span><strong>${esc(statusLabel(selected.status))}</strong></div><div class="detail-cell"><span>Playlist</span><strong>${esc(selected.playlistLabel)}</strong></div><div class="detail-cell"><span>Attempts</span><strong>${selected.attempts}</strong></div><div class="detail-cell"><span>Created</span><strong>${esc(time(selected.createdAt))}</strong></div><div class="detail-cell"><span>Last updated</span><strong>${esc(time(selected.updatedAt))}</strong></div></div>${selected.reason?`<div class="detail-warning">${esc(selected.reason)}</div>`:""}${selected.status==="uncertain"?'<div class="detail-warning">No authenticated reconciliation service is connected. This operation cannot be retried or acknowledged from this dashboard.</div>':""}`;
 const actions=$("#detail-actions");actions.innerHTML=selected.status==="conflict"?'<button class="danger" id="discard-button" type="button">Review dependent operations</button>':selected.status==="uncertain"?'<span class="muted">Waiting for authoritative server verification</span>':'<span class="muted">No recovery action available for this status</span>';
 if(selected.status==="conflict")$("#discard-button").addEventListener("click",()=>openConfirm(selected));
 detailsReturnFocus=document.activeElement;$("#details-dialog").showModal();$("#details-dialog [data-close]").focus();
}
function openConfirm(item){confirmReturnFocus=document.activeElement;confirming=item;$("#confirm-copy").textContent="This will mark later blocked operations for this playlist as discarded. It will not alter the conflicting operation or contact a server.";$("#confirm-id").value="";$("#confirm-action").disabled=true;$("#confirm-dialog").showModal();$("#confirm-id").focus();}
$("#confirm-id").addEventListener("input",()=>{$("#confirm-action").disabled=$("#confirm-id").value.trim()!==confirming?.operationId;});
$("#confirm-action").addEventListener("click",async()=>{if(!confirming||$("#confirm-id").value.trim()!==confirming.operationId)return;try{const operationId=confirming.operationId;const result=await controller.discardDependents({operationId,typedConfirmation:$("#confirm-id").value.trim()});$("#confirm-dialog").close();$("#details-dialog").close();toast(`Discarded ${result.discarded} dependent operation(s) in this synthetic demo.`);await render();document.querySelector(`[data-open="${operationId}"]`)?.focus();}catch(e){toast(e.message,true);}});
function toast(message,error=false){const t=$("#toast");t.textContent=message;t.style.background=error?"#542b30":"#253a31";t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),3500);}
$("#record-list").addEventListener("click",e=>{const b=e.target.closest("[data-open]");if(b)showDetails(b.dataset.open);});
$("#queue-search").addEventListener("input",render);$("#status-filter").addEventListener("change",render);$("#refresh").addEventListener("click",render);
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>b.closest("dialog").close()));
$("#details-dialog").addEventListener("close",()=>{if(detailsReturnFocus?.isConnected)detailsReturnFocus.focus();});
$("#confirm-dialog").addEventListener("close",()=>{if(confirmReturnFocus?.isConnected)confirmReturnFocus.focus();});
$("#details-dialog").addEventListener("cancel",()=>{selected=null;});
$("#confirm-dialog").addEventListener("cancel",()=>{confirming=null;});
await seed();await lifecycle.bindVerifiedAccount({userId:USER,verified:true});await render();
