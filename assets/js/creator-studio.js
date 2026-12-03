(() => {
 const db=window.crSupabase;
 const $=id=>document.getElementById(id);
 const status=$("creatorStatus"),fileInput=$("audioFile"),uploadBtn=$("uploadButton"),fileDrop=$("fileDrop");
 const bucket="crowrules-podcast-studio",table="cr_creator_media_assets_62",maxBytes=50*1024*1024;
 const allowedExt=["mp3","wav","m4a","aac","ogg","flac","webm"];
 const mimeByExt={mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4",aac:"audio/aac",ogg:"audio/ogg",flac:"audio/flac",webm:"audio/webm"};
 let user=null,selectedFile=null,assets=[];
 const say=(message,bad=false)=>{status.textContent=message;status.classList.toggle("is-error",bad)};
 const bytes=n=>n<1024*1024?(n/1024).toFixed(0)+" KB":(n/1024/1024).toFixed(1)+" MB";
 const safe=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const extOf=name=>(name.split(".").pop()||"").toLowerCase();
 const updateSelection=file=>{
  selectedFile=file||null;
  if(!file){$("selectedFile").textContent="No file selected";uploadBtn.disabled=true;return}
  const ext=extOf(file.name);
  if(!allowedExt.includes(ext)){say("That file type is not supported. Choose MP3, WAV, M4A, AAC, OGG, FLAC, or WebM audio.",true);selectedFile=null;uploadBtn.disabled=true;return}
  if(file.size>maxBytes){say("This upload exceeds the current 50 MB media-worker limit.",true);selectedFile=null;uploadBtn.disabled=true;return}
  if(file.size===0){say("The selected file is empty.",true);selectedFile=null;uploadBtn.disabled=true;return}
  $("selectedFile").textContent=file.name+" · "+bytes(file.size);
  uploadBtn.disabled=false;say("Ready to upload privately.");
 };
 const setProgress=(active,pct=0)=>{const wrap=$("uploadProgress"),bar=$("uploadProgressBar");wrap.hidden=!active;wrap.classList.toggle("is-active",active);bar.style.width=Math.max(0,Math.min(100,pct))+"%";wrap.setAttribute("aria-label",active?"Upload "+Math.round(pct)+" percent":"Upload progress");};
 const refresh=async()=>{
  const {data,error}=await db.from(table).select("id,asset_type,storage_path,original_filename,mime_type,size_bytes,duration_seconds,processing_status,processing_progress,processing_error,created_at,media_metadata").eq("owner_id",user.id).order("created_at",{ascending:false}).limit(50);
  if(error)throw error;assets=data||[];
  $("assetCount").textContent=assets.length;
  $("queuedCount").textContent=assets.filter(a=>a.processing_status==="ready"&&a.media_metadata?.transcoding?.status!=="completed").length;
  $("processedCount").textContent=assets.filter(a=>a.media_metadata?.transcoding?.status==="completed"||a.processing_status==="completed").length;
  $("assetListMeta").textContent=assets.length+" item"+(assets.length===1?"":"s");
  const list=$("assetList");
  if(!assets.length){list.innerHTML='<div class="asset-empty">Your private media library is empty. Upload your first audio file above.</div>';return}
  list.innerHTML=assets.map(a=>{
   const date=new Date(a.created_at).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
   const done=a.media_metadata?.transcoding?.status==="completed"&&!!a.media_metadata?.transcoding?.derivatives?.normalized_audio;
   const statusText=a.processing_status==="failed"?"Failed":a.processing_status==="processing"?"Processing · "+Number(a.processing_progress||0)+"%":done?"Processed":a.processing_status==="ready"?"Queued":a.processing_status;
   const detail=a.processing_error||a.media_metadata?.transcoding?.error||"";
   const transcode=a.media_metadata?.transcoding||{},profile=transcode.audio_profile||{},source=transcode.source_audio||{};
   const tech=done?[a.duration_seconds?Math.floor(a.duration_seconds/60)+":"+String(Math.floor(a.duration_seconds%60)).padStart(2,"0"):null,profile.codec,profile.bitrate,profile.sample_rate?Number(profile.sample_rate)/1000+" kHz":null,source.codec?"Source "+source.codec:null].filter(Boolean).join(" · "):"";
   return '<div class="asset-row"><div><div class="asset-name">'+safe(a.original_filename||"Untitled media")+'</div><div class="asset-meta">'+safe(bytes(Number(a.size_bytes||0)))+' · '+safe(date)+(tech?' · '+safe(tech):'')+(detail?' · '+safe(detail.slice(0,180)):'')+'</div></div><div class="asset-meta">'+safe((a.asset_type||"media").toUpperCase())+'</div><div class="asset-status '+safe(a.processing_status)+'">'+safe(statusText)+'</div><div class="asset-actions"><button class="asset-action" type="button" data-preview="'+safe(a.id)+'" '+(done?"":"disabled")+'>Preview</button>'+(a.processing_status==="failed"?'<button class="asset-action" type="button" data-retry="'+safe(a.id)+'">Retry</button>':'')+'</div></div>';
  }).join("");
 };
 const upload=async()=>{
  if(!selectedFile||!user)return;
  const file=selectedFile,ext=extOf(file.name),mime=mimeByExt[ext],resumeKey="cr-media-upload:"+user.id+":"+file.name+":"+file.size+":"+file.lastModified;
  let assetId;try{assetId=localStorage.getItem(resumeKey)||crypto.randomUUID();localStorage.setItem(resumeKey,assetId)}catch(_){assetId=crypto.randomUUID()}
  const path=user.id+"/originals/"+assetId+"."+ext;
  const targetId=$("autoAttachEpisode")?.value||"";
  const target=targetId?episodes.find(e=>e.id===targetId):null;
  if(targetId&&(!target||target.status!=="draft"||target.is_published)){say("Automatic attachment is only available for a draft episode in the selected show.",true);return}
  uploadBtn.disabled=true;uploadBtn.textContent="Uploading…";say("Starting secure resumable upload…");setProgress(true,0);
  let stored=false;
  try{
   const {data:{session}}=await db.auth.getSession();
   if(!session?.access_token)throw new Error("Your session expired. Sign in again before uploading.");
   if(!window.tus?.Upload)throw new Error("The resumable upload library did not load. Refresh Creator Studio and try again.");
   const projectHost=new URL(window.CR_CONFIG.supabaseUrl).hostname.replace(".supabase.co",".storage.supabase.co");
   const endpoint="https://"+projectHost+"/storage/v1/upload/resumable";
   await new Promise(async(resolve,reject)=>{
    const tusUpload=new window.tus.Upload(file,{
     endpoint,chunkSize:6*1024*1024,retryDelays:[0,3000,5000,10000,20000],
     headers:{authorization:"Bearer "+session.access_token,apikey:window.CR_CONFIG.supabasePublishableKey},
     uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,
     metadata:{bucketName:bucket,objectName:path,contentType:mime,cacheControl:"3600",metadata:JSON.stringify({source:"creator-studio",visibility:"private"})},
     onError:reject,
     onProgress:(uploaded,total)=>{const pct=total?uploaded/total*100:0;setProgress(true,pct);say("Uploading original… "+Math.round(pct)+"%");},
     onSuccess:()=>{stored=true;resolve();}
    });
    try{const previous=await tusUpload.findPreviousUploads();if(previous.length)tusUpload.resumeFromPreviousUpload(previous[0]);tusUpload.start();}catch(error){reject(error);}
   });
   const mediaMetadata={source:"creator-studio",original:{filename:file.name,mime_type:mime,size_bytes:file.size},auto_attach_episode_id:targetId||null};
   const {error:rowError}=await db.from(table).insert({
    id:assetId,owner_id:user.id,asset_type:"audio",bucket_id:bucket,storage_path:path,
    original_filename:file.name,mime_type:mime,size_bytes:file.size,
    processing_status:"ready",processing_progress:0,metadata:{source:"creator-studio",visibility:"private"},
    media_metadata:mediaMetadata
   });
   if(rowError)throw rowError;
   say(targetId?"Upload complete. Processing started; the audio will attach automatically when ready.":"Upload complete. Your original is private and queued for media processing.");
   try{localStorage.removeItem(resumeKey)}catch(_){}
   selectedFile=null;fileInput.value="";$("selectedFile").textContent="No file selected";$("autoAttachEpisode").value="";
   await refresh();
  }catch(error){
   if(stored){const {error:cleanupError}=await db.storage.from(bucket).remove([path]);if(cleanupError)console.error("Could not clean up orphaned upload:",cleanupError)}
   console.error(error);say(error.message||"Upload failed. Please try again.",true);
  }finally{uploadBtn.disabled=!selectedFile;uploadBtn.textContent="Upload privately";setProgress(false,0)}
 };
 const retryAsset=async id=>{
  const asset=assets.find(a=>a.id===id);if(!asset||asset.owner_id!==user.id||asset.processing_status!=="failed")return;
  const media={...(asset.media_metadata||{})};delete media.transcoding;
  const {error}=await db.from(table).update({processing_status:"ready",processing_progress:0,processing_error:null,media_metadata:media,updated_at:new Date().toISOString()}).eq("id",id).eq("owner_id",user.id).eq("processing_status","failed");
  if(error)throw error;
  say("Media requeued. The worker will retry it on its next run.");
  await refresh();
 };
 const preview=async id=>{
  const asset=assets.find(a=>a.id===id);if(!asset)return;
  const {data,error}=await db.storage.from(bucket).createSignedUrl(asset.storage_path,300);
  if(error){say("Preview unavailable: "+error.message,true);return}
  window.dispatchEvent(new CustomEvent("cr:play",{detail:{src:data.signedUrl,title:asset.original_filename||"Media preview",show:"Your private media · CrowRules Creator Studio",episodeId:asset.id}}));
 };

 let shows=[],episodes=[],selectedShowId=null;
 const showEditor=$("showEditor"),episodeEditor=$("episodeEditor"),showForm=$("showForm"),episodeForm=$("episodeForm");
 const slugify=value=>String(value||"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,90)||"episode";
 const openModal=el=>{el.hidden=false;document.body.style.overflow="hidden"};
 const closeModal=el=>{el.hidden=true;document.body.style.overflow=""};
 const showById=id=>shows.find(x=>x.id===id);
 const episodeById=id=>episodes.find(x=>x.id===id);
 const assetById=id=>assets.find(x=>x.id===id);
 const updatePublishChecklist=()=>{
  if(!episodeForm)return;
  const title=!!String(episodeForm.elements.title?.value||"").trim();
  const show=!!episodeForm.elements.podcast_id?.value;
  const mediaId=episodeForm.elements.media_asset_id?.value||"";
  const audio=!!String(episodeForm.elements.audio_url?.value||"").trim();
  const video=!!String(episodeForm.elements.video_url?.value||"").trim();
  const asset=mediaId?assetById(mediaId):null;
  const privateReady=!!asset&&asset.owner_id===user?.id&&asset.bucket_id===bucket&&asset.asset_type==="audio"&&asset.processing_status==="ready"&&asset.media_metadata?.transcoding?.status==="completed"&&!!asset.media_metadata?.transcoding?.derivatives?.normalized_audio;
  const checks={title,show,media:audio||video||privateReady,private:!mediaId||privateReady};
  Object.entries(checks).forEach(([key,ok])=>{const item=$("publishChecklist")?.querySelector('[data-check="'+key+'"]');if(item){item.dataset.state=ok?"complete":"pending";item.textContent=(ok?"✓ ":"○ ")+({title:"Episode title",show:"Show selected",media:"Playable media ready",private:"Private media ownership and processing"}[key]);}});
 };
 const loadShows=async()=>{
  const {data:memberships,error:membershipError}=await db.from("podcast_creators").select("podcast_id,role,can_manage").eq("user_id",user.id).eq("can_manage",true);
  if(membershipError)throw membershipError;
  const ids=[...new Set((memberships||[]).map(x=>x.podcast_id).filter(Boolean))];
  if(!ids.length){shows=[];$("showCount").textContent="0";$("creatorShowList").innerHTML='<div class="asset-empty">No creator-owned shows are connected to this account yet.</div>';$("creatorEpisodeList").innerHTML='<div class="asset-empty">Once a show is connected, its episodes will appear here.</div>';return}
  const {data,error}=await db.from("podcasts").select("id,creator_id,title,slug,category,description,artwork_url,trailer_url,website_url,rss_url,status,author_name,author_email,language,copyright,explicit_content,show_format,production_status,published_at,is_featured,is_live").in("id",ids).order("created_at",{ascending:false});
  if(error)throw error;shows=data||[];$("showCount").textContent=shows.length+" shows";
  $("creatorShowList").innerHTML=shows.map(p=>{let rss="";try{const u=new URL("/functions/v1/podcast-rss-feed",window.CR_CONFIG.supabaseUrl);u.searchParams.set("show",p.slug);rss=u.toString()}catch(_){}return '<article class="creator-show-card '+(p.id===selectedShowId?"is-selected":"")+'"><h3>'+safe(p.title)+'</h3><p>'+safe((p.description||"No show description yet.").slice(0,150))+'</p><div class="creator-show-card-meta"><span>'+safe(p.category||"Uncategorized")+'</span><span>'+safe(p.status||"draft")+'</span></div><div class="creator-card-actions"><button type="button" data-select-show="'+safe(p.id)+'">View episodes</button><button type="button" data-edit-show="'+safe(p.id)+'">Edit show</button>'+(p.status==="published"&&rss?'<a href="'+safe(rss)+'" target="_blank" rel="noopener noreferrer">Open RSS feed</a>':"")+'</div></article>'}).join("");
  const select=$("episodePodcastSelect");
  select.innerHTML=shows.map(p=>'<option value="'+safe(p.id)+'">'+safe(p.title)+'</option>').join("");
  if(!selectedShowId||!shows.some(p=>p.id===selectedShowId))selectedShowId=shows[0].id;
  await loadEpisodes(selectedShowId);
 };
 const loadEpisodes=async podcastId=>{
  selectedShowId=podcastId;const p=showById(podcastId);
  $("episodeListTitle").textContent=p?.title||"Episodes";
  $("creatorShowList").querySelectorAll(".creator-show-card").forEach(card=>card.classList.toggle("is-selected",card.querySelector("[data-select-show]")?.dataset.selectShow===podcastId));
  const {data,error}=await db.from("podcast_episodes").select("id,podcast_id,title,slug,description,episode_number,season_number,published_at,scheduled_at,release_date,duration_seconds,audio_url,video_url,thumbnail_url,artwork_url,show_notes,transcript,status,is_published,is_explicit,access_level,production_stage,tags,media_asset_id,created_at").eq("podcast_id",podcastId).order("created_at",{ascending:false});
  if(error)throw error;episodes=data||[];$("episodeCount").textContent=episodes.length+" episodes";
  const auto=$("autoAttachEpisode");if(auto){const drafts=episodes.filter(e=>e.status==="draft"&&!e.is_published);auto.innerHTML='<option value="">Do not auto-attach</option>'+drafts.map(e=>'<option value="'+safe(e.id)+'">'+safe(e.title)+'</option>').join("");}
  if(!episodes.length){$("creatorEpisodeList").innerHTML='<div class="asset-empty">No episodes yet. Create your first episode draft.</div>';return}
  $("creatorEpisodeList").innerHTML=episodes.map(e=>{
   const media=assetById(e.media_asset_id);
   const status=e.is_published||e.status==="published"?"Published":e.status||"Draft";
   return '<article class="creator-episode-card"><div><h3>'+safe(e.title)+'</h3><p>'+safe((e.description||"No description added.").slice(0,140))+'</p><div class="creator-episode-meta"><span class="creator-pill '+(status==="Published"?"is-published":"")+'">'+safe(status)+'</span><span>Season '+safe(e.season_number||1)+(e.episode_number?" · Episode "+safe(e.episode_number):"")+'</span><span>'+(media?"Private media attached: "+safe(media.original_filename):e.audio_url?"Audio URL added":"No media attached")+'</span></div></div><div class="creator-card-actions"><button type="button" data-edit-episode="'+safe(e.id)+'">Edit episode</button></div></article>';
  }).join("");
 };
 const editShow=id=>{
  const p=showById(id);if(!p)return;
  for(const key of ["title","category","description","artwork_url","website_url","author_name","language","copyright"])showForm.elements[key].value=p[key]||"";
  showForm.elements.explicit_content.checked=!!p.explicit_content;showForm.dataset.id=id;openModal(showEditor);
 };
 const populateMediaOptions=selectedId=>{
  const ready=assets.filter(a=>a.owner_id===user.id&&a.bucket_id===bucket&&a.asset_type==="audio"&&a.processing_status==="ready"&&a.media_metadata?.transcoding?.status==="completed"&&a.media_metadata?.transcoding?.derivatives?.normalized_audio);
  $("episodeMediaSelect").innerHTML='<option value="">No private media attached</option>'+ready.map(a=>'<option value="'+safe(a.id)+'">'+safe(a.original_filename||"Audio file")+' · '+safe(bytes(Number(a.size_bytes||0)))+'</option>').join("");
  $("episodeMediaSelect").value=selectedId||"";
 };
 const editEpisode=id=>{
  const e=id?episodeById(id):null;episodeForm.reset();episodeForm.elements.id.value=e?.id||"";
  episodeForm.elements.podcast_id.value=e?.podcast_id||selectedShowId||shows[0]?.id||"";
  for(const key of ["title","description","show_notes","transcript","audio_url","video_url","artwork_url","release_date","access_level","production_stage"])episodeForm.elements[key].value=e?.[key]??(key==="access_level"?"free":key==="production_stage"?"idea":"");
  episodeForm.elements.season_number.value=e?.season_number||1;
  episodeForm.elements.episode_number.value=e?.episode_number??"";
  episodeForm.elements.scheduled_at.value=e?.scheduled_at?new Date(e.scheduled_at).toISOString().slice(0,16):"";
  episodeForm.elements.chapters.value=JSON.stringify(e?.chapters||[],null,2);episodeForm.elements.tags.value=(e?.tags||[]).join(", ");
  episodeForm.elements.is_explicit.checked=!!e?.is_explicit;
  populateMediaOptions(e?.media_asset_id||"");
  $("episodeEditorTitle").textContent=e?"Edit episode":"Create episode";
  $("episodePublishNote").textContent=e?.is_published?"This episode is currently published. Saving as a draft will unpublish it. Publishing changes are visible to listeners.":"Publish with a public audio/video URL or attach processed private audio. Private audio is delivered through authenticated, short-lived playback URLs.";
  updatePublishChecklist();openModal(episodeEditor);
 };
 const saveShow=async ev=>{
  ev.preventDefault();const fd=new FormData(showForm),id=showForm.dataset.id;
  const payload={title:String(fd.get("title")||"").trim(),category:String(fd.get("category")||"").trim(),description:String(fd.get("description")||"").trim()||null,artwork_url:String(fd.get("artwork_url")||"").trim()||null,website_url:String(fd.get("website_url")||"").trim()||null,author_name:String(fd.get("author_name")||"").trim()||null,language:String(fd.get("language")||"en-us").trim()||"en-us",copyright:String(fd.get("copyright")||"").trim()||null,explicit_content:fd.get("explicit_content")==="on",updated_at:new Date().toISOString()};
  const button=showForm.querySelector('[type="submit"]');button.disabled=true;
  try{const {error}=await db.from("podcasts").update(payload).eq("id",id);if(error)throw error;closeModal(showEditor);await loadShows();say("Show details saved.");}
  catch(e){say(e.message||"Could not save show.",true)}finally{button.disabled=false}
 };
 const saveEpisode=async mode=>{
  const fd=new FormData(episodeForm),id=String(fd.get("id")||"").trim(),podcastId=String(fd.get("podcast_id")||"").trim(),title=String(fd.get("title")||"").trim();
  if(!podcastId||!title){say("Choose a show and enter an episode title.",true);return}
  const mediaId=String(fd.get("media_asset_id")||"").trim()||null;
  if(mediaId){const media=assetById(mediaId);if(!media||media.owner_id!==user.id||media.bucket_id!==bucket||media.asset_type!=="audio"||media.processing_status!=="ready"||media.media_metadata?.transcoding?.status!=="completed"||!media.media_metadata?.transcoding?.derivatives?.normalized_audio){say("Select a successfully processed private audio asset owned by your account.",true);return}}
  const audioUrl=String(fd.get("audio_url")||"").trim()||null,videoUrl=String(fd.get("video_url")||"").trim()||null;
  const privateReady=!!mediaId&&(()=>{const a=assetById(mediaId);return !!a&&a.owner_id===user.id&&a.bucket_id===bucket&&a.asset_type==="audio"&&a.processing_status==="ready"&&a.media_metadata?.transcoding?.status==="completed"&&!!a.media_metadata?.transcoding?.derivatives?.normalized_audio})();
  if(mode==="publish"&&!audioUrl&&!videoUrl&&!privateReady){say("Publishing requires a playable public audio/video URL or successfully processed private audio attached to this episode.",true);return}
  if(mode==="publish"&&mediaId&&!privateReady){say("This private audio is not fully processed yet. Wait for processing to complete or choose another processed asset.",true);return}
  for(const url of [audioUrl,videoUrl])if(url&&!/^https?:\/\//i.test(url)){say("Audio and video URLs must begin with https:// or http://.",true);return}
  let chapters=[];
  try{const raw=String(fd.get("chapters")||"[]").trim();chapters=raw?JSON.parse(raw):[];if(!Array.isArray(chapters))throw new Error("Chapters must be a JSON array.");chapters=chapters.map((chapter,index)=>{const start=Number(chapter.start_time??chapter.start??chapter.time);const label=String(chapter.title||chapter.name||"").trim();if(!label||!Number.isFinite(start)||start<0)throw new Error("Each chapter needs a title and a non-negative start_time in seconds (chapter "+(index+1)+").");return {title:label,start_time:Math.floor(start)}}).sort((a,b)=>a.start_time-b.start_time);}catch(error){say(error.message||"Chapters must be valid JSON.",true);return}
  const scheduled=String(fd.get("scheduled_at")||"").trim();
  const attachedAsset=mediaId?assetById(mediaId):null;
  const accessLevel=String(fd.get("access_level")||"free");
  if(mode==="schedule"&&(!scheduled||!Number.isFinite(new Date(scheduled).getTime())||new Date(scheduled).getTime()<=Date.now())){say("Choose a future date and time for scheduled release.",true);return}
  if(mode==="schedule"&&accessLevel!=="free"){say("RSS scheduling is currently for free public episodes. Premium episodes remain drafts until their separate access delivery is configured.",true);return}
  if(mode==="schedule"&&audioUrl&&!/^https:\\/\\//i.test(audioUrl)){say("RSS audio URLs must use HTTPS. Use a secure HTTPS audio URL or attach processed private audio.",true);return}
  if(mode==="schedule"&&!audioUrl&&!privateReady){say("Scheduled RSS release requires a public audio URL or processed private audio. Video-only releases are not included in RSS.",true);return}
  const publishState=mode==="publish"?"published":mode==="schedule"?"scheduled":"draft";
  const payload={podcast_id:podcastId,title,description:String(fd.get("description")||"").trim()||null,season_number:Number(fd.get("season_number")||1),episode_number:fd.get("episode_number")?Number(fd.get("episode_number")):null,release_date:String(fd.get("release_date")||"").trim()||null,scheduled_at:scheduled?new Date(scheduled).toISOString():null,show_notes:String(fd.get("show_notes")||"").trim()||null,transcript:String(fd.get("transcript")||"").trim()||null,chapters,audio_url:audioUrl,video_url:videoUrl,artwork_url:String(fd.get("artwork_url")||"").trim()||null,thumbnail_url:String(fd.get("artwork_url")||"").trim()||null,media_asset_id:mediaId,duration_seconds:attachedAsset?.duration_seconds??(mediaId?null:undefined),tags:String(fd.get("tags")||"").split(",").map(x=>x.trim()).filter(Boolean).slice(0,30),production_stage:mode==="publish"?"published":mode==="schedule"?"scheduled":String(fd.get("production_stage")||"idea"),access_level:accessLevel,is_explicit:fd.get("is_explicit")==="on",status:publishState,is_published:mode==="publish",published_at:mode==="publish"?new Date().toISOString():null,updated_at:new Date().toISOString()};
  if(!id)payload.slug=slugify(title)+"-"+crypto.randomUUID().slice(0,8);
  if(id){const prior=episodeById(id);if(prior?.media_asset_id&&prior.media_asset_id!==mediaId&&!window.confirm("Remove or replace this episode's private media attachment? The original file will remain safely in your private media library."))return}
  if(mode==="publish")updatePublishChecklist();
  const buttons=[$("saveEpisodeDraft"),$("publishEpisodeButton")];buttons.forEach(b=>b.disabled=true);
  try{
   let result;
   if(id)result=await db.from("podcast_episodes").update(payload).eq("id",id).eq("podcast_id",podcastId);
   else result=await db.from("podcast_episodes").insert(payload);
   if(result.error)throw result.error;
   closeModal(episodeEditor);selectedShowId=podcastId;await loadEpisodes(podcastId);say(mode==="publish"?"Episode published.":mode==="schedule"?"Episode scheduled for RSS publication.":"Episode draft saved.");
  }catch(e){say(e.message||"Could not save episode.",true)}finally{buttons.forEach(b=>b.disabled=false)}
 };
 const init=async()=>{
  if(!db){say("Supabase could not initialize. Refresh the page and try again.",true);return}
  const {data:{session},error}=await db.auth.getSession();
  if(error)throw error;
  if(!session){location.replace("login.html?next="+encodeURIComponent("creator.html"));return}
  user=session.user;$("creatorEmail").textContent=user.email||"Signed in";
  say("Signed in. Loading your private media library…");
  await refresh();await loadShows();say("Your Creator Studio is ready. Your shows and episodes are connected.");window.setInterval(()=>refresh().then(()=>selectedShowId?loadEpisodes(selectedShowId):null).catch(error=>console.warn("Media status refresh failed:",error)),10000);
 };
 document.querySelectorAll(".creator-tab").forEach(tab=>tab.addEventListener("click",()=>{
  document.querySelectorAll(".creator-tab").forEach(x=>x.classList.toggle("active",x===tab));
  ["mediaPanel","showsPanel","workflowPanel"].forEach(id=>$(id).hidden=id!==tab.dataset.panel);
 }));
 fileInput?.addEventListener("change",()=>updateSelection(fileInput.files?.[0]));
 ["dragenter","dragover"].forEach(type=>fileDrop?.addEventListener(type,e=>{e.preventDefault();fileDrop.classList.add("is-dragover")}));
 ["dragleave","drop"].forEach(type=>fileDrop?.addEventListener(type,e=>{e.preventDefault();fileDrop.classList.remove("is-dragover")}));
 fileDrop?.addEventListener("drop",e=>updateSelection(e.dataTransfer.files?.[0]));
 uploadBtn?.addEventListener("click",upload);
 $("refreshAssets")?.addEventListener("click",()=>refresh().then(()=>say("Media library refreshed.")).catch(e=>say(e.message,true)));
 $("assetList")?.addEventListener("click",e=>{const button=e.target.closest("[data-preview]");if(button)preview(button.dataset.preview);const retry=e.target.closest("[data-retry]");if(retry)retryAsset(retry.dataset.retry).catch(error=>say(error.message||"Could not retry media processing.",true))});
 $("signOutButton")?.addEventListener("click",async()=>{await db.auth.signOut();location.replace("login.html")});
 db?.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT")location.replace("login.html")});

 showForm?.addEventListener("submit",saveShow);
 episodeForm?.addEventListener("submit",ev=>{ev.preventDefault();saveEpisode("draft")});
 episodeForm?.addEventListener("input",updatePublishChecklist);episodeForm?.addEventListener("change",updatePublishChecklist);
 $("saveEpisodeDraft")?.addEventListener("click",()=>saveEpisode("draft"));
 $("publishEpisodeButton")?.addEventListener("click",()=>saveEpisode("publish"));
 $("scheduleEpisodeButton")?.addEventListener("click",()=>saveEpisode("schedule"));
 $("newEpisodeButton")?.addEventListener("click",()=>{if(!shows.length){say("There is no creator-owned show available for a new episode.",true);return}editEpisode(null)});
 document.querySelectorAll("[data-close-modal]").forEach(button=>button.addEventListener("click",()=>closeModal($(button.dataset.closeModal))));
 [showEditor,episodeEditor].forEach(modal=>modal?.addEventListener("click",ev=>{if(ev.target===modal)closeModal(modal)}));
 $("creatorShowList")?.addEventListener("click",ev=>{const edit=ev.target.closest("[data-edit-show]"),select=ev.target.closest("[data-select-show]");if(edit)editShow(edit.dataset.editShow);else if(select)loadEpisodes(select.dataset.selectShow).catch(e=>say(e.message,true))});
 $("creatorEpisodeList")?.addEventListener("click",ev=>{const edit=ev.target.closest("[data-edit-episode]");if(edit)editEpisode(edit.dataset.editEpisode)});
 init().catch(e=>{console.error(e);say(e.message||"Could not load Creator Studio.",true)});
})();