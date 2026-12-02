(() => {
 const db=window.crSupabase,root=document.getElementById("messagesContent");
 if(!root||!db)return;
 const $=s=>root.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const time=v=>{const d=new Date(v);return Number.isNaN(+d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 const say=(el,msg,kind="")=>{if(el){el.className="social-message "+(kind?"social-"+kind:"");el.textContent=msg}};
 const fallback="CR";
 let me=null,profiles=new Map(),conversations=[],activeId=null,activeConversation=null,messages=[],attachments=[],threadMeta=new Map();
 async function init(){
  const {data,error}=await db.auth.getUser();me=data?.user||null;
  if(error||!me){root.innerHTML='<section class="social-panel"><span class="eyebrow">MEMBER MESSAGING</span><h1>Your inbox</h1><p>Sign in to send and receive private messages with other CrowRules members.</p><a class="button button-red" href="login.html">Log in</a> <a class="text-link" href="signup.html">Create a free account</a></section>';return}
  root.innerHTML='<section class="social-panel messages-intro"><span class="eyebrow">CROWRULES COMMUNITY</span><h1>Messages</h1><p class="social-muted">Private conversations between members. New conversations begin as message requests; you can accept or decline before replying.</p><div class="social-actions"><a class="button button-outline" href="community.html">Community feed</a><a class="button button-outline" href="member.html">My profile</a></div></section><div class="messages-layout"><aside class="social-panel messages-sidebar"><div class="messages-sidebar-head"><h2>Inbox</h2><button class="button button-small button-outline" id="messagesRefresh" type="button">Refresh</button></div><label class="messages-search-label" for="messagesThreadSearch">Search your inbox</label><input id="messagesThreadSearch" type="search" maxlength="100" placeholder="Search names or messages"><div class="messages-tabs"><button type="button" class="is-active" data-filter="all">All <span id="messagesAllCount">0</span></button><button type="button" data-filter="requests">Received <span id="messagesReceivedCount">0</span></button><button type="button" data-filter="sent">Sent <span id="messagesSentCount">0</span></button></div><div id="messagesThreads" class="messages-threads">Loading conversations…</div><div class="messages-discover"><h3>Start a conversation</h3><input id="messagesSearch" type="search" maxlength="80" placeholder="Find a public member"><div id="messagesPeople" class="messages-people"></div></div></aside><section class="social-panel messages-chat" id="messagesChat"><div class="messages-empty"><span class="eyebrow">YOUR PRIVATE INBOX</span><h2>Select a conversation</h2><p>Choose a conversation or find a member to send a message request.</p></div></section></div>';
  root.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>{root.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("is-active",x===b));renderThreads(b.dataset.filter)}));
  $("#messagesRefresh").addEventListener("click",loadAll);
  $("#messagesSearch").addEventListener("input",renderPeople);
  $("#messagesThreadSearch").addEventListener("input",()=>renderThreads(root.querySelector("[data-filter].is-active")?.dataset.filter||"all"));
  await loadAll();
  const params=new URLSearchParams(location.search),conversationId=params.get("conversation"),target=params.get("to");if(conversationId){const c=conversations.find(x=>x.id===conversationId);if(c)await openConversation(c)}else if(target&&target!==me.id)await startConversation(target);
 }
 async function loadProfiles(ids){
  const missing=[...new Set(ids)].filter(id=>id&&!profiles.has(id));if(!missing.length)return;
  const {data}=await db.from("community_profiles").select("id,display_name,username,avatar_url,is_public").eq("is_public",true).in("id",missing);
  (data||[]).forEach(p=>profiles.set(p.id,p));
 }
 function person(id){return profiles.get(id)||{display_name:"CrowRules member",username:"",avatar_url:""}}
 function otherId(c){return c.participant_low===me.id?c.participant_high:c.participant_low}
 async function loadAll(){
  $("#messagesThreads").textContent="Loading conversations…";
  const {data,error}=await db.from("podcast_direct_conversations").select("id,participant_low,participant_high,initiated_by,status,created_at,updated_at").or("participant_low.eq."+me.id+",participant_high.eq."+me.id).order("updated_at",{ascending:false}).limit(100);
  if(error){$("#messagesThreads").innerHTML='<p class="social-muted">Inbox unavailable: '+esc(error.message)+'</p>';return}
  conversations=data||[];
  await loadProfiles(conversations.map(otherId));
  threadMeta=new Map();
  if(conversations.length){
   const ids=conversations.map(x=>x.id);
   const {data:recent}=await db.from("podcast_direct_messages").select("id,conversation_id,sender_id,body,created_at,read_at").in("conversation_id",ids).order("created_at",{ascending:false}).limit(500);
   (recent||[]).forEach(m=>{const meta=threadMeta.get(m.conversation_id)||{last:m,unread:0};if(!meta.last||new Date(m.created_at)>new Date(meta.last.created_at))meta.last=m;if(m.sender_id!==me.id&&!m.read_at)meta.unread++;threadMeta.set(m.conversation_id,meta)});
  }
  renderThreads(root.querySelector("[data-filter].is-active")?.dataset.filter||"all");
  await loadPeople();
  if(activeId){const c=conversations.find(x=>x.id===activeId);if(c)await openConversation(c);else{activeId=null;renderEmptyChat()}}
 }
 function renderThreads(filter="all"){
  const list=$("#messagesThreads");if(!list)return;
  const q=($("#messagesThreadSearch")?.value||"").trim().toLowerCase();
  const received=conversations.filter(x=>x.status==="pending"&&x.initiated_by!==me.id).length;
  const sent=conversations.filter(x=>x.status==="pending"&&x.initiated_by===me.id).length;
  $("#messagesAllCount").textContent=String(conversations.length);
  $("#messagesReceivedCount").textContent=String(received);
  $("#messagesSentCount").textContent=String(sent);
  const items=conversations.filter(c=>{
   if(filter==="requests"&&!(c.status==="pending"&&c.initiated_by!==me.id))return false;
   if(filter==="sent"&&!(c.status==="pending"&&c.initiated_by===me.id))return false;
   const p=person(otherId(c)),last=threadMeta.get(c.id)?.last;
   return !q||[p.display_name,p.username,last?.body].some(v=>String(v||"").toLowerCase().includes(q));
  });
  if(!items.length){list.innerHTML='<p class="social-muted messages-no-threads">'+(q?"No conversations match your search.":filter==="requests"?"No new message requests.":filter==="sent"?"No sent requests.":"No conversations yet.")+'</p>';return}
  list.innerHTML=items.map(c=>{
   const id=otherId(c),p=person(id),pending=c.status==="pending"?(c.initiated_by===me.id?"Request sent":"New request"):"",meta=threadMeta.get(c.id)||{},last=meta.last;
   return '<button type="button" class="messages-thread '+(c.id===activeId?"is-active":"")+'" data-thread="'+esc(c.id)+'"><span class="messages-avatar">'+(p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':esc((p.display_name||"C").slice(0,1).toUpperCase()))+'</span><span class="messages-thread-copy"><strong>'+esc(p.display_name||"CrowRules member")+'</strong><small>'+esc(last?.body||pending||"Private conversation")+'</small></span><span class="messages-thread-meta">'+(meta.unread?'<b class="messages-unread-count">'+meta.unread+'</b>':"")+(pending?'<span class="messages-pending">'+esc(pending)+'</span>':'')+'</span></button>';
  }).join("");
  list.querySelectorAll("[data-thread]").forEach(b=>b.addEventListener("click",()=>{const c=conversations.find(x=>x.id===b.dataset.thread);if(c)openConversation(c)}));
 }
 async function loadPeople(){
  const {data,error}=await db.from("community_profiles").select("id,display_name,username,avatar_url,bio").eq("is_public",true).neq("id",me.id).order("updated_at",{ascending:false}).limit(60);
  if(!error)(data||[]).forEach(p=>profiles.set(p.id,p));
  renderPeople();
 }
 function renderPeople(){
  const el=$("#messagesPeople");if(!el)return;const q=($("#messagesSearch").value||"").trim().toLowerCase();
  const found=[...profiles.entries()].filter(([id,p])=>id!==me.id&&((p.display_name||"").toLowerCase().includes(q)||(p.username||"").toLowerCase().includes(q))).slice(0,12);
  el.innerHTML=found.map(([id,p])=>'<button type="button" class="messages-person" data-person="'+esc(id)+'"><span class="messages-avatar">'+(p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':esc((p.display_name||"C").slice(0,1).toUpperCase()))+'</span><span><strong>'+esc(p.display_name||"CrowRules member")+'</strong><small>'+(p.username?"@"+esc(p.username):"Public member")+'</small></span><span class="messages-start">Message</span></button>').join("")||'<p class="social-muted">'+(q?"No public members match that search.":"No public member profiles are available yet.")+'</p>';
  el.querySelectorAll("[data-person]").forEach(b=>b.addEventListener("click",()=>startConversation(b.dataset.person)));
 }
 async function startConversation(target){
  if(!target||target===me.id)return;
  const low=[me.id,target].sort()[0],high=[me.id,target].sort()[1];
  let c=conversations.find(x=>x.participant_low===low&&x.participant_high===high);
  if(!c){
   const {data,error}=await db.from("podcast_direct_conversations").insert({participant_low:low,participant_high:high,initiated_by:me.id,status:"pending"}).select("id,participant_low,participant_high,initiated_by,status,created_at,updated_at").single();
   if(error){
    const {data:existing}=await db.from("podcast_direct_conversations").select("id,participant_low,participant_high,initiated_by,status,created_at,updated_at").eq("participant_low",low).eq("participant_high",high).maybeSingle();
    if(!existing){say($("#messagesPeople"),"Could not start a message request. The member may have blocked messages or disabled requests.","error");return}c=existing;
   }else c=data;
  }
  if(!conversations.some(x=>x.id===c.id))conversations.unshift(c);
  activeId=c.id;renderThreads(root.querySelector("[data-filter].is-active")?.dataset.filter||"all");await openConversation(c);
 }
 function renderEmptyChat(){const el=$("#messagesChat");if(el)el.innerHTML='<div class="messages-empty"><span class="eyebrow">YOUR PRIVATE INBOX</span><h2>Select a conversation</h2><p>Choose a conversation or find a member to send a message request.</p></div>'}
 async function openConversation(c){
  activeId=c.id;activeConversation=c;renderThreads(root.querySelector("[data-filter].is-active")?.dataset.filter||"all");
  const peer=otherId(c),p=person(peer),el=$("#messagesChat");
  el.innerHTML='<div class="messages-chat-head"><div><span class="eyebrow">PRIVATE CONVERSATION</span><h2>'+esc(p.display_name||"CrowRules member")+'</h2><small>'+esc(p.username?"@"+p.username:"Member")+'</small></div><div class="messages-chat-tools"><button type="button" class="community-action" id="messageReport">Report</button><button type="button" class="community-action" id="messageBlock">Block</button></div></div><div id="messagesStatus" class="messages-status"></div><div id="messagesList" class="messages-list">Loading messages…</div><div id="messagesComposer"></div>';
  const {data,error}=await db.from("podcast_direct_messages").select("id,conversation_id,sender_id,body,created_at,read_at").eq("conversation_id",c.id).order("created_at",{ascending:true}).limit(200);
  if(error){$("#messagesList").textContent="Messages could not be loaded: "+error.message;return}
  messages=data||[];
  const messageIds=messages.map(m=>m.id);
  attachments=[];
  if(messageIds.length){
   const {data:files}=await db.from("podcast_direct_message_attachments").select("id,message_id,conversation_id,uploaded_by,object_path,file_name,mime_type,size_bytes,created_at").eq("conversation_id",c.id).in("message_id",messageIds);
   attachments=files||[];
  }
  const unread=messages.filter(m=>m.sender_id!==me.id&&!m.read_at).map(m=>m.id);
  if(unread.length)await db.from("podcast_direct_messages").update({read_at:new Date().toISOString()}).in("id",unread);
  if(threadMeta.has(c.id))threadMeta.get(c.id).unread=0;
  renderThreads(root.querySelector("[data-filter].is-active")?.dataset.filter||"all");
  renderMessages();
  renderComposer();
  $("#messageReport").addEventListener("click",()=>reportPeer(peer));
  $("#messageBlock").addEventListener("click",()=>blockPeer(peer));
 }
 function renderMessages(){
  const list=$("#messagesList");if(!list)return;
  list.innerHTML=messages.map(m=>{
   const files=attachments.filter(a=>a.message_id===m.id);
   return '<article class="messages-bubble '+(m.sender_id===me.id?"is-mine":"")+'"><p>'+esc(m.body)+'</p>'+(files.length?'<div class="messages-attachments">'+files.map(a=>'<button type="button" class="messages-attachment" data-attachment="'+esc(a.id)+'">↳ '+esc(a.file_name)+' <small>('+Math.max(1,Math.round(a.size_bytes/1024))+' KB)</small></button>').join("")+'</div>':'')+'<small>'+esc(time(m.created_at))+(m.sender_id===me.id?(m.read_at?" · Read":" · Sent"):"")+'</small></article>';
  }).join("")||'<p class="social-muted messages-empty-state">No messages yet. Send a message to get the conversation started.</p>';
  list.scrollTop=list.scrollHeight;
  list.querySelectorAll("[data-attachment]").forEach(b=>b.addEventListener("click",()=>openAttachment(b.dataset.attachment)));
 }
 async function openAttachment(id){
  const file=attachments.find(x=>x.id===id);if(!file)return;
  const {data,error}=await db.storage.from("crowspace-messenger").createSignedUrl(file.object_path,900,{download:file.mime_type==="application/pdf"||file.mime_type==="text/plain"});
  if(error||!data?.signedUrl){say($("#messagesStatus"),"Attachment unavailable: "+(error?.message||"Could not create a secure link."),"error");return}
  window.location.assign(data.signedUrl);
 }
 function renderComposer(){
  const el=$("#messagesComposer"),c=activeConversation;if(!el||!c)return;
  if(c.status==="declined"){el.innerHTML='<p class="social-muted">This message request was declined. You cannot send further messages.</p>';return}
  if(c.status==="pending"&&c.initiated_by!==me.id){el.innerHTML='<div class="messages-request-actions"><p>This member wants to message you. Accept to reply, or decline the request.</p><button type="button" class="button button-red" id="acceptRequest">Accept request</button><button type="button" class="button button-outline" id="declineRequest">Decline</button></div>';$("#acceptRequest").addEventListener("click",()=>updateRequest("accepted"));$("#declineRequest").addEventListener("click",()=>updateRequest("declined"));return}
  if(c.status==="pending"&&c.initiated_by===me.id&&messages.length){el.innerHTML='<p class="social-muted">Message request sent. You can reply after the member accepts.</p>';return}
  el.innerHTML='<form id="directMessageForm" class="messages-compose"><textarea name="body" maxlength="3000" required rows="2" placeholder="Write a private message…"></textarea><label class="messages-file-picker">Attach files (up to 12 MB each)<input name="files" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,audio/webm,audio/ogg,audio/mp4,audio/mpeg,video/mp4,video/webm"></label><div><small>Be respectful. Do not share sensitive information.</small><button type="submit" class="button button-red">Send message</button></div><p id="directMessageFeedback" class="social-message"></p></form>';
  $("#directMessageForm").addEventListener("submit",sendMessage);
 }
 async function sendMessage(ev){
  ev.preventDefault();const form=ev.currentTarget,body=String(new FormData(form).get("body")||"").trim(),files=[...(form.querySelector('input[type="file"]').files||[])];
  if(!body||body.length>3000)return;
  const allowed=["image/jpeg","image/png","image/webp","image/gif","application/pdf","text/plain","audio/webm","audio/ogg","audio/mp4","audio/mpeg","video/mp4","video/webm"];
  if(files.some(f=>f.size<1||f.size>12582912||!allowed.includes(f.type))){say($("#directMessageFeedback"),"One or more files are unsupported or exceed the 12 MB limit.","error");return}
  const btn=form.querySelector("button[type=submit]");btn.disabled=true;
  const {data,error}=await db.from("podcast_direct_messages").insert({conversation_id:activeId,sender_id:me.id,body}).select("id,conversation_id,sender_id,body,created_at,read_at").single();
  if(error){btn.disabled=false;say($("#directMessageFeedback"),"Message could not be sent. The request may be blocked or awaiting acceptance.","error");return}
  messages.push(data);threadMeta.set(activeId,{last:data,unread:0});form.querySelector("textarea").value="";
  let uploaded=0;
  for(const file of files){
   const safeName=file.name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g,"_").slice(-100)||"attachment";
   const path="dm/"+activeId+"/"+me.id+"/"+crypto.randomUUID()+"-"+safeName;
   const {error:uploadError}=await db.storage.from("crowspace-messenger").upload(path,file,{contentType:file.type,upsert:false,cacheControl:"900"});
   if(uploadError){say($("#directMessageFeedback"),"Message sent, but "+file.name+" could not be attached: "+uploadError.message,"error");continue}
   const {error:rowError}=await db.from("podcast_direct_message_attachments").insert({message_id:data.id,conversation_id:activeId,uploaded_by:me.id,object_path:path,file_name:file.name.slice(0,255),mime_type:file.type,size_bytes:file.size});
   if(rowError){await db.storage.from("crowspace-messenger").remove([path]);say($("#directMessageFeedback"),"Message sent, but attachment details could not be saved: "+rowError.message,"error");continue}
   uploaded++;
  }
  form.querySelector('input[type="file"]').value="";
  btn.disabled=false;
  if(files.length&&!uploaded)say($("#directMessageFeedback"),"Message sent. No attachments were added; please retry the files.","error");
  else if(uploaded)say($("#directMessageFeedback"),uploaded+" attachment"+(uploaded===1?"":"s")+" added.","success");
  const {data:c}=await db.from("podcast_direct_conversations").select("id,participant_low,participant_high,initiated_by,status,created_at,updated_at").eq("id",activeId).maybeSingle();
  if(c){activeConversation=c;conversations=conversations.map(x=>x.id===c.id?c:x);renderThreads()}
  await openConversation(activeConversation);
 }
 async function updateRequest(status){
  const {error}=await db.from("podcast_direct_conversations").update({status,updated_at:new Date().toISOString()}).eq("id",activeId);
  if(error){say($("#messagesStatus"),"Could not update request: "+error.message,"error");return}
  activeConversation={...activeConversation,status};conversations=conversations.map(x=>x.id===activeId?activeConversation:x);say($("#messagesStatus"),status==="accepted"?"Request accepted. You can now reply.":"Request declined.");renderComposer();renderThreads();
 }
 async function reportPeer(peer){
  const reason=prompt("Choose a reason: harassment, spam, hate, threats, sexual_content, or other");if(!reason)return;
  const allowed=["harassment","spam","hate","threats","sexual_content","other"];const normalized=reason.trim().toLowerCase();if(!allowed.includes(normalized)){say($("#messagesStatus"),"Please enter one of the listed report reasons.","error");return}
  const details=(prompt("Additional details (optional):")||"").trim().slice(0,1500);
  const {error}=await db.from("podcast_direct_reports").insert({conversation_id:activeId,reporter_id:me.id,reported_user_id:peer,reason:normalized,details});
  say($("#messagesStatus"),error?"Report could not be submitted: "+error.message:"Thank you. Your report has been sent to the moderation team.",error?"error":"success");
 }
 async function blockPeer(peer){
  if(!confirm("Block this member? You will no longer be able to exchange direct messages."))return;
  const {error}=await db.from("podcast_direct_blocks").insert({blocker_id:me.id,blocked_user_id:peer});
  if(error){say($("#messagesStatus"),"Member could not be blocked: "+error.message,"error");return}
  say($("#messagesStatus"),"Member blocked. This conversation is now closed.","success");
  activeConversation={...activeConversation,status:"declined"};renderComposer();
 }
 init();
})();