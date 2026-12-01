import { sb } from "./client.js";
(() => {
"use strict";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let user=null,directory=[],playlists=[],collabs=[],shares=[],profile=null,observer=null;
const status=m=>{const e=$("#cr-library-status");if(e)e.textContent=m};
const date=d=>d?new Date(d).toLocaleDateString(undefined,{month:"short",day:"numeric"}):"";
async function loadSocial(){
 if(!user){directory=[];playlists=[];collabs=[];shares=[];profile=null;render();return}
 const [d,p,c,s,pr]=await Promise.all([
  sb.from("podcast_member_directory").select("user_id,handle,display_name"),
  sb.from("podcast_playlists").select("id,name,is_public").eq("user_id",user.id),
  sb.from("podcast_playlist_collaborators").select("id,playlist_id,user_id,role"),
  sb.from("podcast_episode_shares").select("id,sender_id,recipient_id,episode_id,message,is_read,created_at,podcast_episodes(title,slug)").or("sender_id.eq."+user.id+",recipient_id.eq."+user.id).order("created_at",{ascending:false}).limit(40),
  sb.from("podcast_member_listening_profiles").select("display_name,bio,avatar_url,is_public,show_followed_shows,show_public_playlists").eq("user_id",user.id).maybeSingle()
 ]);
 for(const [name,r] of Object.entries({directory:d,playlists:p,collaborators:c,shares:s,profile:pr}))if(r.error)console.warn("[Social Listening] "+name,r.error.message);
 directory=d.data||[];playlists=p.data||[];collabs=c.data||[];shares=s.data||[];profile=pr.data||null;
 render();
}
function render(){
 const mine=directory.find(x=>x.user_id===user?.id);
 if($("#cr-social-handle"))$("#cr-social-handle").value=mine?.handle||"";
 if($("#cr-social-name"))$("#cr-social-name").value=profile?.display_name||mine?.display_name||"";
 if($("#cr-social-bio"))$("#cr-social-bio").value=profile?.bio||"";
 if($("#cr-social-public"))$("#cr-social-public").checked=!!profile?.is_public;
 if($("#cr-social-shows"))$("#cr-social-shows").checked=!!profile?.show_followed_shows;
 if($("#cr-social-playlists"))$("#cr-social-playlists").checked=profile?.show_public_playlists!==false;
 const link=$("#cr-social-profile-link");if(link){link.hidden=!user;link.href=user?"./listening-profile.html?id="+encodeURIComponent(user.id):"./login.html"}
 const inbox=$("#cr-social-inbox");if(!inbox)return;
 if(!user){inbox.innerHTML='<div class="cr-library-empty">Sign in to see episode shares and create a member profile.</div>';return}
 const incoming=shares.filter(x=>x.recipient_id===user.id);
 const outgoing=shares.filter(x=>x.sender_id===user.id);
 inbox.innerHTML=(incoming.length?'<h4>Received</h4>'+incoming.map(x=>'<div class="cr-share-row"><div><b>'+esc(x.podcast_episodes?.title||"Episode shared with you")+'</b><small>From '+esc(directory.find(d=>d.user_id===x.sender_id)?.display_name||directory.find(d=>d.user_id===x.sender_id)?.handle||"CrowRules member")+' · '+esc(date(x.created_at))+'</small>'+(x.message?'<p>'+esc(x.message)+'</p>':'')+'</div><a href="./episode.html?slug='+encodeURIComponent(x.podcast_episodes?.slug||x.episode_id)+'">Open episode</a></div>').join(""):'<div class="cr-library-empty">No episodes have been shared with you yet.</div>')+(outgoing.length?'<h4>Sent</h4>'+outgoing.slice(0,8).map(x=>'<div class="cr-share-row"><span>Episode sent to '+esc(directory.find(d=>d.user_id===x.recipient_id)?.handle||"a member")+'</span><small>'+esc(date(x.created_at))+'</small></div>').join(""):"");
}
async function saveProfile(){
 if(!user){status("Sign in to create a member profile.");return}
 const handle=$("#cr-social-handle").value.trim().replace(/^@/,""),display=$("#cr-social-name").value.trim(),bio=$("#cr-social-bio").value.trim();
 if(!/^[A-Za-z0-9_]{3,24}$/.test(handle)){status("Choose a handle with 3–24 letters, numbers or underscores.");return}
 if(!display){status("Add a display name.");return}
 const d=await sb.from("podcast_member_directory").upsert({user_id:user.id,handle,display_name:display,updated_at:new Date().toISOString()},{onConflict:"user_id"});
 if(d.error){status(d.error.code==="23505"?"That handle is already taken. Choose another.":"Could not save your member handle: "+d.error.message);return}
 const p=await sb.from("podcast_member_listening_profiles").upsert({user_id:user.id,display_name:display,bio,avatar_url:profile?.avatar_url||null,is_public:$("#cr-social-public").checked,show_followed_shows:$("#cr-social-shows").checked,show_public_playlists:$("#cr-social-playlists").checked,updated_at:new Date().toISOString()},{onConflict:"user_id"});
 if(p.error){status("Could not save profile privacy settings: "+p.error.message);return}
 status("Your listening profile is saved.");await loadSocial();
}
async function shareEpisode(id){
 if(!user){status("Sign in to share an episode.");return}
 const handle=prompt("Enter the recipient's CrowRules @handle:");if(!handle)return;
 const target=directory.find(d=>d.handle.toLowerCase()===handle.trim().replace(/^@/,"").toLowerCase());
 if(!target){status("Member not found. They need to create a CrowRules listening profile first.");return}
 if(target.user_id===user.id){status("You can't share an episode with yourself.");return}
 const message=prompt("Add a short message (optional):")||"";
 const {error}=await sb.from("podcast_episode_shares").insert({sender_id:user.id,recipient_id:target.user_id,episode_id:id,message:message.slice(0,500)});
 if(error){status("Episode share failed: "+error.message);return}
 status("Episode shared with @"+target.handle+".");await loadSocial();
}
async function invite(playlistId){
 if(!user){status("Sign in to invite a collaborator.");return}
 const handle=prompt("Enter the collaborator's CrowRules @handle:");if(!handle)return;
 const target=directory.find(d=>d.handle.toLowerCase()===handle.trim().replace(/^@/,"").toLowerCase());
 if(!target){status("Member not found. Ask them to create a listening profile first.");return}
 if(target.user_id===user.id){status("You already own this playlist.");return}
 const role=confirm("Give this member editing access? Choose Cancel for view-only access.")?"editor":"viewer";
 const {error}=await sb.from("podcast_playlist_collaborators").upsert({playlist_id:playlistId,user_id:target.user_id,role,invited_by:user.id},{onConflict:"playlist_id,user_id"});
 if(error){status("Could not invite collaborator: "+error.message);return}
 status("@"+target.handle+" added as a "+role+".");await loadSocial();
}
async function copyPlaylist(id){
 const p=playlists.find(x=>x.id===id);if(!p)return;
 const url=new URL("./shared-playlist.html?id="+encodeURIComponent(id),location.href).href;
 try{await navigator.clipboard.writeText(url);status((p.is_public?"Public playlist":"Collaborator-only playlist")+" link copied.");}
 catch{prompt("Copy this playlist link:",url)}
}
function enhance(){
 document.querySelectorAll(".cr-media-card[data-episode]").forEach(card=>{
  const id=card.dataset.episode,actions=card.querySelector(".cr-media-actions");
  if(!actions||actions.querySelector('[data-social-share="'+id+'"]'))return;
  const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent="Share";b.dataset.socialShare=id;actions.append(b);
 });
 document.querySelectorAll(".cr-playlist-card[data-playlist]").forEach(card=>{
  const id=card.dataset.playlist,tools=card.querySelector(".cr-playlist-heading");
  if(!tools||tools.querySelector('[data-social-invite="'+id+'"]'))return;
  const group=document.createElement("div");group.className="cr-social-playlist-actions";
  const share=document.createElement("button");share.type="button";share.textContent="Copy link";share.dataset.socialPlaylist=id;
  const inviteBtn=document.createElement("button");inviteBtn.type="button";inviteBtn.textContent="Invite collaborator";inviteBtn.dataset.socialInvite=id;
  group.append(share,inviteBtn);tools.append(group);
 });
}
document.addEventListener("click",e=>{
 const share=e.target.closest("[data-social-share]");if(share){shareEpisode(share.dataset.socialShare);return}
 const inviteBtn=e.target.closest("[data-social-invite]");if(inviteBtn){invite(inviteBtn.dataset.socialInvite);return}
 const link=e.target.closest("[data-social-playlist]");if(link)copyPlaylist(link.dataset.socialPlaylist);
});
$("#cr-social-save")?.addEventListener("click",saveProfile);
(async()=>{
 const {data}=await sb.auth.getUser();user=data?.user||null;
 await loadSocial();enhance();
 observer=new MutationObserver(enhance);observer.observe(document.querySelector("#cr-library-main")||document.body,{childList:true,subtree:true});
 sb.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;loadSocial()});
})();
})();