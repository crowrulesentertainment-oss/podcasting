(() => {
 const db=window.crSupabase;
 const $=id=>document.getElementById(id);
 const status=$("creatorStatus"),fileInput=$("audioFile"),uploadBtn=$("uploadButton"),fileDrop=$("fileDrop");
 const bucket="crowrules-podcast-studio",table="cr_creator_media_assets_62",maxBytes=50*1024*1024;
 const allowedExt=["mp3","wav","m4a","aac","ogg","flac","webm"];\n const mimeByExt={mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4",aac:"audio/aac",ogg:"audio/ogg",flac:"audio/flac",webm:"audio/webm"};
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
 const setProgress=p=>{$("uploadProgress").hidden=false;$("uploadProgressBar").style.width=p+"%"};
 const refresh=async()=>{
  const {data,error}=await db.from(table).select("id,asset_type,storage_path,original_filename,mime_type,size_bytes,processing_status,processing_progress,processing_error,created_at,media_metadata").eq("owner_id",user.id).order("created_at",{ascending:false}).limit(50);
  if(error)throw error;assets=data||[];
  $("assetCount").textContent=assets.length;
  $("queuedCount").textContent=assets.filter(a=>a.processing_status==="ready"&&a.media_metadata?.transcoding?.status!=="completed").length;
  $("processedCount").textContent=assets.filter(a=>a.media_metadata?.transcoding?.status==="completed"||a.processing_status==="completed").length;
  $("assetListMeta").textContent=assets.length+" item"+(assets.length===1?"":"s");
  const list=$("assetList");
  if(!assets.length){list.innerHTML='<div class="asset-empty">Your private media library is empty. Upload your first audio file above.</div>';return}
  list.innerHTML=assets.map(a=>{
   const date=new Date(a.created_at).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
   const statusText=a.processing_status==="ready"?"Queued":a.processing_status==="processing"?"Processing":a.processing_status==="failed"?"Failed":a.media_metadata?.transcoding?.status==="completed"?"Processed":a.processing_status;
   return '<div class="asset-row"><div><div class="asset-name">'+safe(a.original_filename||"Untitled media")+'</div><div class="asset-meta">'+safe(bytes(Number(a.size_bytes||0)))+' · '+safe(date)+'</div></div><div class="asset-meta">'+safe((a.asset_type||"media").toUpperCase())+'</div><div class="asset-status '+safe(a.processing_status)+'">'+safe(statusText)+'</div><button class="asset-action" type="button" data-preview="'+safe(a.id)+'">Preview</button></div>';
  }).join("");
 };
 const upload=async()=>{
  if(!selectedFile||!user)return;
  const file=selectedFile,ext=extOf(file.name),mime=mimeByExt[ext],assetId=crypto.randomUUID(),path=user.id+"/originals/"+assetId+"."+ext;
  uploadBtn.disabled=true;uploadBtn.textContent="Uploading…";say("Uploading your original to private storage…");setProgress(10);
  let stored=false;
  try{
   const {error:storageError}=await db.storage.from(bucket).upload(path,file,{contentType:mime,upsert:false,cacheControl:"3600"});
   if(storageError)throw storageError;stored=true;setProgress(72);
   const {error:rowError}=await db.from(table).insert({
    id:assetId,owner_id:user.id,asset_type:"audio",bucket_id:bucket,storage_path:path,
    original_filename:file.name,mime_type:mime,size_bytes:file.size,
    processing_status:"ready",processing_progress:0,metadata:{source:"creator-studio",visibility:"private"},
    media_metadata:{source:"creator-studio",original:{filename:file.name,mime_type:mime,size_bytes:file.size}}
   });
   if(rowError)throw rowError;
   setProgress(100);say("Upload complete. Your original is private and queued for media processing.");
   selectedFile=null;fileInput.value="";$("selectedFile").textContent="No file selected";
   await refresh();
  }catch(error){
   if(stored){const {error:cleanupError}=await db.storage.from(bucket).remove([path]);if(cleanupError)console.error("Could not clean up orphaned upload:",cleanupError)}
   console.error(error);say(error.message||"Upload failed. Please try again.",true);
  }finally{uploadBtn.disabled=!selectedFile;uploadBtn.textContent="Upload privately";setTimeout(()=>{$("uploadProgress").hidden=true;$("uploadProgressBar").style.width="0"},1200)}
 };
 const preview=async id=>{
  const asset=assets.find(a=>a.id===id);if(!asset)return;
  const {data,error}=await db.storage.from(bucket).createSignedUrl(asset.storage_path,300);
  if(error){say("Preview unavailable: "+error.message,true);return}
  window.dispatchEvent(new CustomEvent("cr:play",{detail:{src:data.signedUrl,title:asset.original_filename||"Media preview",show:"Your private media · CrowRules Creator Studio",episodeId:asset.id}}));
 };
 const init=async()=>{
  if(!db){say("Supabase could not initialize. Refresh the page and try again.",true);return}
  const {data:{session},error}=await db.auth.getSession();
  if(error)throw error;
  if(!session){location.replace("login.html?next="+encodeURIComponent("creator.html"));return}
  user=session.user;$("creatorEmail").textContent=user.email||"Signed in";
  say("Signed in. Loading your private media library…");
  await refresh();say("Your Creator Studio is ready. Uploads are private and remain unpublished.");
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
 $("assetList")?.addEventListener("click",e=>{const button=e.target.closest("[data-preview]");if(button)preview(button.dataset.preview)});
 $("signOutButton")?.addEventListener("click",async()=>{await db.auth.signOut();location.replace("login.html")});
 db?.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT")location.replace("login.html")});
 init().catch(e=>{console.error(e);say(e.message||"Could not load Creator Studio.",true)});
})();