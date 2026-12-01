import { sb } from "./client.js";
(() => {
"use strict";
const $=s=>document.querySelector(s),id=new URLSearchParams(location.search).get("id");
let rows=[],canEdit=false,observer=null;
const status=m=>{const e=$("#cr-shared-status");if(e)e.textContent=m};
async function load(){
 if(!id)return;
 const {data:auth}=await sb.auth.getUser();
 const {data:p}=await sb.from("podcast_playlists").select("id,user_id").eq("id",id).maybeSingle();
 if(!p)return;
 let role=null;
 if(auth?.user?.id&&auth.user.id!==p.user_id){const {data:m}=await sb.from("podcast_playlist_collaborators").select("role").eq("playlist_id",id).eq("user_id",auth.user.id).maybeSingle();role=m?.role||null}
 canEdit=!!auth?.user?.id&&(auth.user.id===p.user_id||role==="editor");
 if(!canEdit)return;
 const {data,error}=await sb.from("podcast_playlist_items").select("id,episode_id,position").eq("playlist_id",id).order("position");
 if(error){status("Collaborative editing unavailable: "+error.message);return}
 rows=data||[];
 const add=$("#cr-shared-add");if(add){add.hidden=false;add.addEventListener("click",addEpisode)}
 enhance();
 observer=new MutationObserver(enhance);observer.observe($("#cr-shared-tracks")||document.body,{childList:true,subtree:true});
}
function enhance(){
 document.querySelectorAll(".cr-shared-track").forEach((card,index)=>{
  const item=rows[index];if(!item||card.querySelector("[data-collab-item]"))return;
  const controls=document.createElement("div");controls.className="cr-shared-track-actions";
  controls.innerHTML='<button type="button" data-collab-item="'+item.id+'" data-direction="-1" '+(index===0?"disabled":"")+' aria-label="Move up">↑</button><button type="button" data-collab-item="'+item.id+'" data-direction="1" '+(index===rows.length-1?"disabled":"")+' aria-label="Move down">↓</button><button type="button" data-collab-remove="'+item.id+'">Remove</button>';
  card.append(controls);
 });
}
async function addEpisode(){
 const term=prompt("Search for a published episode to add:");if(!term?.trim())return;
 const {data,error}=await sb.from("podcast_episodes").select("id,title").eq("status","published").eq("is_active",true).ilike("title","%"+term.trim()+"%").limit(12);
 if(error||!data?.length){status("No matching published episodes found.");return}
 const n=Number(prompt(data.map((x,i)=>(i+1)+". "+x.title).join("\n")));
 const ep=data[n-1];if(!ep)return;
 const {error:addError}=await sb.from("podcast_playlist_items").insert({playlist_id:id,episode_id:ep.id,position:rows.length});
 if(addError){status("Could not add episode: "+addError.message);return}
 location.reload();
}
async function reorder(itemId,direction){
 const index=rows.findIndex(x=>x.id===itemId),next=index+direction;
 if(index<0||next<0||next>=rows.length)return;
 [rows[index],rows[next]]=[rows[next],rows[index]];
 for(let i=0;i<rows.length;i++){const {error}=await sb.from("podcast_playlist_items").update({position:i}).eq("id",rows[i].id);if(error){status("Could not save playlist order: "+error.message);return}}
 location.reload();
}
async function remove(itemId){
 if(!confirm("Remove this episode from the shared playlist?"))return;
 const {error}=await sb.from("podcast_playlist_items").delete().eq("id",itemId);
 if(error){status("Could not remove episode: "+error.message);return}
 location.reload();
}
document.addEventListener("click",e=>{
 const b=e.target.closest("[data-collab-item]");if(b){reorder(b.dataset.collabItem,Number(b.dataset.direction));return}
 const r=e.target.closest("[data-collab-remove]");if(r)remove(r.dataset.collabRemove);
});
load();
})();
