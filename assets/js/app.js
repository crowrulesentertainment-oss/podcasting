(()=> {
const BASE=location.pathname.includes('/podcasting/')?'/podcasting/':'/';
function ensureSitewideFavicon(){const iconUrl=BASE+'assets/images/crowrules-app-icon.svg';[['icon','image/svg+xml'],['apple-touch-icon','image/svg+xml']].forEach(([rel,type])=>{let link=document.head.querySelector('link[rel="'+rel+'"]');if(!link){link=document.createElement('link');link.rel=rel;document.head.appendChild(link)}link.type=type;link.href=iconUrl});}
const $=(s,r=document)=>r.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), slug=v=>String(v||'show').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'show', db=()=>window.CRDB;
let user=null,creatorId=null,shows=[];
let recordingStream=null,mediaRecorder=null,recordingAudioContext=null,recordingMixDestination=null,recordingMicSource=null,recordingIntroAudio=null,recordingOutroAudio=null,recordingIntroUrl=null,recordingOutroUrl=null,recordingOutroPending=false,recordingChunks=[],recordingBlob=null,recordingUrl=null,recordingTimer=null,recordingStartedAt=0,recordingElapsed=0,recordingMode='audio';
const msg=(el,t,b=false)=>{if(el){el.textContent=t;el.className='form-message'+(b?' error':'')}};
const withTimeout=(promise,ms,label)=>{let timer;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' timed out. Check your connection and reload the Studio.')),ms)})]).finally(()=>clearTimeout(timer))};
const urlFor=(path,id)=>BASE+path+'/?id='+encodeURIComponent(id);
function rssFeedUrl(show){return show?.rss_url||(show?.slug?'https://cevylpnoexugwgygvtgu.supabase.co/functions/v1/podcast-rss-feed?show='+encodeURIComponent(show.slug):'')}
const DISTRIBUTION_DIRECTORIES=[
 ['apple_podcasts','Apple Podcasts'],['spotify','Spotify'],['amazon_music','Amazon Music'],['iheart','iHeartRadio'],['tunein','TuneIn'],['pandora','Pandora'],['deezer','Deezer'],['podcast_index','Podcast Index'],['listen_notes','Listen Notes']
];
const DISTRIBUTION_PORTALS={
 apple_podcasts:'https://podcastsconnect.apple.com/',
 spotify:'https://podcasters.spotify.com/',
 amazon_music:'https://podcasters.amazon.com/',
 iheart:'https://podcasters.iheart.com/add-podcast/',
 tunein:'https://tunein.com/podcasters/',
 pandora:'https://simplecast.com/pandora/',
 deezer:'https://podcasters.deezer.com/',
 listen_notes:'https://www.listennotes.com/submit/'
};
const DISTRIBUTION_STATUS_LABELS={not_started:'Not started',ready:'Ready',submitted:'Submitted',pending_review:'Pending review',listed:'Listed',rejected:'Rejected',needs_action:'Needs action'};
let distributionSettings=[],distributionSubmissions=[];
function distributionTools(show){
 const feed=rssFeedUrl(show),setting=distributionSettings.find(x=>x.podcast_id===show.id),selected=setting?.selected_directories||[];
 if(show.status!=='published')return '<p class="small">Publish this show to unlock RSS distribution.</p>';
 if(!feed)return '<p class="small">RSS distribution is unavailable until this show has a public URL.</p>';
 const workflow=selected.map(key=>{
  const [unused,label]=DISTRIBUTION_DIRECTORIES.find(x=>x[0]===key)||[key,key],record=distributionSubmissions.find(x=>x.podcast_id===show.id&&x.directory===key),status=record?.status||'not_started';
  const portal=DISTRIBUTION_PORTALS[key];
  const auto=key==='podcast_index';
  const verified=record?.last_checked_at?new Date(record.last_checked_at).toISOString().slice(0,10):'';
  return '<div class="cr-dist-directory" data-dist-record="'+key+'"><div class="cr-dist-directory-head"><b>'+esc(label)+'</b><span class="cr-dist-status">'+esc(DISTRIBUTION_STATUS_LABELS[status]||status)+'</span></div><p class="small"><b>Creator-maintained tracker:</b> statuses are self-reported and are not live confirmations from '+esc(label)+'.</p>'+(auto?'<p class="small">Direct submission requires server-side Podcast Index write credentials. If they are missing, CrowRules will not send the feed.</p>':'<p class="small">Complete the directory’s owner verification and submission steps.</p>')+(portal?'<a class="cr-dist-portal" href="'+portal+'" target="_blank" rel="noopener noreferrer">Open '+esc(label)+' submission portal ↗</a>':'')+'<div class="cr-dist-status-fields"><label class="small">Your reported submission status<select data-dist-status-select aria-label="'+esc(label)+' submission status">'+Object.entries(DISTRIBUTION_STATUS_LABELS).map(([v,t])=>'<option value="'+v+'" '+(status===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label class="small">Public listing URL<input type="url" data-dist-listing placeholder="Paste the approved '+esc(label)+' listing URL" value="'+esc(record?.listing_url||'')+'" aria-label="'+esc(label)+' listing URL"></label><label class="small">Date you last checked<input type="date" data-dist-verified value="'+esc(verified)+'" aria-label="'+esc(label)+' last verified date"></label><label class="small">Private creator notes<textarea data-dist-notes rows="2" maxlength="1000" placeholder="Add reference IDs, follow-up details or review notes">'+esc(record?.notes||'')+'</textarea></label><button class="secondary" type="button" data-save-dist-status="'+key+'">Save directory record</button><p class="small">Last updated: '+(record?.updated_at?esc(new Date(record.updated_at).toLocaleDateString()):'Not yet saved')+'</p></div></div>';
 }).join('');
 return '<section class="cr-distribution-panel" data-distribution-panel data-podcast-id="'+esc(show.id)+'"><div class="cr-distribution-heading"><b>External directory distribution</b><span class="cr-distribution-state '+(setting?.distribution_enabled?'is-enabled':'')+'">'+(setting?.distribution_enabled?'Creator authorized':'Off by default')+'</span></div><p class="small">Choose directories for this show. Each show has its own permission. Saving preferences does not submit anything.</p><label class="cr-distribution-toggle"><input type="checkbox" data-dist-enabled '+(setting?.distribution_enabled?'checked':'')+'> Enable directory distribution for this show</label><div class="cr-distribution-options">'+DISTRIBUTION_DIRECTORIES.map(([key,label])=>'<label><input type="checkbox" data-dist-directory value="'+key+'" '+(selected.includes(key)?'checked':'')+'> '+label+'</label>').join('')+'</div><label class="cr-distribution-consent"><input type="checkbox" data-dist-consent> I authorize CrowRules to submit this show’s RSS feed to the selected directories and understand that directory-specific terms and owner verification may apply.</label><div class="actions"><button class="secondary" type="button" data-save-distribution>Save distribution preferences</button><button class="secondary" type="button" data-copy-rss="'+esc(feed)+'">Copy RSS feed</button></div><p class="small" data-dist-status>'+(setting?.distribution_enabled?'Authorization saved '+(setting.consented_at?'on '+new Date(setting.consented_at).toLocaleDateString():'')+'.':'No external directory submissions are authorized.')+'</p>'+(setting?.distribution_enabled&&selected.length?'<div class="cr-dist-workflow"><h4>Submission tracker</h4>'+workflow+(selected.includes('podcast_index')?'<button class="primary" type="button" data-submit-podcast-index>Submit to Podcast Index</button>':'')+'</div>':'')+'<p class="small cr-distribution-phase-note">After a directory accepts the feed, it reads the same RSS feed for future episode updates. Most major directories still require the creator to complete a one-time portal submission and verification.</p></section>';
}

function youtubeId(value){
 if(!value)return null;
 const raw=String(value).trim();
 if(/^[a-zA-Z0-9_-]{11}$/.test(raw))return raw;
 try{
  const u=new URL(raw);let id='';
  if(u.hostname==='youtu.be'||u.hostname.endsWith('.youtu.be'))id=u.pathname.split('/').filter(Boolean)[0]||'';
  else if(u.hostname.includes('youtube.com'))id=u.searchParams.get('v')||((u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)||[])[1]||'');
  return /^[a-zA-Z0-9_-]{11}$/.test(id)?id:null;
 }catch{return null}
}
function episodeArtwork(e,showArtwork){const id=youtubeId(e?.youtube_video_id||e?.video_url);return e?.artwork_url||e?.thumbnail_url||(id?'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg':null)||showArtwork||null}
function episodeArtworkMarkup(e,showArtwork,alt=''){const src=episodeArtwork(e,showArtwork);return src?'<img src="'+esc(src)+'" alt="'+esc(alt||e?.title||'Episode artwork')+' artwork" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover;display:block">':'♫'}
function videoEmbed(id,episodeId){return id?'<div class="video-frame"><iframe data-cr-video-episode="'+esc(episodeId||'')+'" src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'?enablejsapi=1&origin='+encodeURIComponent(location.origin)+'" title="YouTube video player" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>':''}
function crVideoSessionId(){try{let id=sessionStorage.getItem('cr_video_view_session');if(!id){id=crypto.randomUUID();sessionStorage.setItem('cr_video_view_session',id)}return id}catch{return crypto.randomUUID()}}
async function crRecordVideoView(episodeId){if(!episodeId||!db())return;try{const {error}=await db().rpc('cr_record_episode_video_view',{p_episode_id:episodeId,p_session_id:crVideoSessionId()});if(error)console.warn('Video view was not recorded:',error.message)}catch(error){console.warn('Video view analytics unavailable:',error)}}
function wireEpisodeVideoViews(host,episode){
 host.querySelectorAll('video').forEach(video=>{if(video.dataset.crViewWired)return;video.dataset.crViewWired='true';video.addEventListener('play',()=>crRecordVideoView(episode.id),{once:true})});
 const frames=[...host.querySelectorAll('iframe[data-cr-video-episode]')];if(!frames.length)return;
 let attempts=0,finished=false;
 const attach=()=>{
  if(finished)return;
  if(!window.YT?.Player){
   attempts++;
   if(attempts>=40){finished=true;console.info('YouTube view tracking skipped because the iframe API did not become available. Video playback remains available.');return}
   window.setTimeout(attach,250);return;
  }
  finished=true;
  frames.forEach(frame=>{if(frame.dataset.crViewWired)return;frame.dataset.crViewWired='true';try{new YT.Player(frame,{events:{onStateChange:event=>{if(event.data===YT.PlayerState.PLAYING)crRecordVideoView(frame.dataset.crVideoEpisode)}}})}catch(error){console.warn('YouTube view tracking could not attach:',error)}});
 };
 if(window.YT?.Player){attach();return}
 if(!window.__crYouTubeApiLoading){
  window.__crYouTubeApiLoading=true;
  const prior=window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady=()=>{try{if(typeof prior==='function')prior()}finally{attach()}};
  const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';script.async=true;
  script.onerror=()=>{window.__crYouTubeApiLoading=false;finished=true;console.info('YouTube view tracking unavailable; continuing without it.')};
  document.head.appendChild(script);
 }else attach();
}
async function session(){if(!db())throw Error('Database client did not load.');const {data,error}=await withTimeout(db().auth.getSession(),12000,'Account session check');if(error)throw error;user=data.session?.user||null;return user}
async function getCreator(){
 const m=await withTimeout(db().from('members').select('id,display_name,first_name,last_name').eq('user_id',user.id).maybeSingle(),12000,'Creator profile lookup');if(m.error)throw m.error;
 if(m.data){const c=await withTimeout(db().from('creators').select('id,display_name,name,is_active,created_at').eq('member_id',m.data.id).eq('is_active',true).order('created_at',{ascending:true}).limit(1).maybeSingle(),12000,'Creator access lookup');if(c.error)throw c.error;
 if(c.data){creatorId=c.data.id;return {display_name:c.data.display_name||c.data.name||m.data.display_name||[m.data.first_name,m.data.last_name].filter(Boolean).join(' ')||user.email}}}
 throw Error('Your account is signed in, but it does not have an active podcast creator profile. Choose Creator when creating a new account, or ask a CrowRules administrator to activate creator access.');
}
async function loadShows(){const {data,error}=await db().from('podcasts').select('id,title,slug,category,subcategory,description,artwork_url,status,total_plays,rss_url,author_name,author_email,language,website_url,copyright,explicit_content').eq('status','published').order('created_at',{ascending:false}).limit(60);if(error)throw error;shows=data||[];return shows}
async function fetchAllPages(makeQuery,pageSize=500){const rows=[];for(let from=0;;from+=pageSize){const {data,error}=await makeQuery().range(from,from+pageSize-1);if(error)throw error;const page=data||[];rows.push(...page);if(page.length<pageSize)break}return rows}
async function loadTusClient(){
 if(window.tus?.Upload)return window.tus;
 if(window.__crTusLoading)return window.__crTusLoading;
 window.__crTusLoading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js';script.async=true;script.onload=()=>window.tus?.Upload?resolve(window.tus):reject(Error('Resumable upload library did not initialize.'));script.onerror=()=>reject(Error('Could not load resumable upload support. Check your connection and try again.'));document.head.appendChild(script)});
 try{return await window.__crTusLoading}catch(error){window.__crTusLoading=null;throw error}
}
async function uploadPodcastMedia(path,file,onProgress){
 const bucket='crowrules-podcast-published',storage=db().storage.from(bucket);
 if(!file?.size)throw Error('Choose a media file first.');
 const mime=String(file.type||'').toLowerCase();
 const audioTypes=new Set(['audio/mpeg','audio/mp4','audio/aac','audio/x-m4a','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/flac']);
 const videoTypes=new Set(['video/mp4','video/webm','video/quicktime','video/x-m4v']);
 if(!audioTypes.has(mime)&&!videoTypes.has(mime))throw Error('Unsupported media format. Use MP3, M4A, AAC, WAV, OGG, WebM, FLAC, MP4, MOV or M4V.');
 if(file.size>50*1024*1024*1024)throw Error('This file exceeds the 50 GB per-file limit.');
 if(file.size<=6*1024*1024){const result=await storage.upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});if(result.error)throw result.error;return storage.getPublicUrl(path).data.publicUrl}
 const tusClient=await loadTusClient(),sessionResult=await db().auth.getSession(),session=sessionResult.data?.session;
 if(sessionResult.error)throw sessionResult.error;if(!session?.access_token)throw Error('Your sign-in session expired. Sign in again before uploading.');
 return await new Promise((resolve,reject)=>{
  const upload=new tusClient.Upload(file,{endpoint:'https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/upload/resumable',chunkSize:6*1024*1024,retryDelays:[0,1000,3000,5000,10000,20000],headers:{authorization:'Bearer '+session.access_token,apikey:db().supabaseKey},metadata:{bucketName:bucket,objectName:path,contentType:file.type||'application/octet-stream',cacheControl:'3600'},onError:error=>reject(error),onProgress:(sent,total)=>{if(onProgress)onProgress(sent,total)},onSuccess:()=>resolve(storage.getPublicUrl(path).data.publicUrl)});
  upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]);upload.start()}).catch(reject);
 });
}
function header(){
 const h=$('[data-header]'),main=document.querySelector('main');
 if(h){
  h.innerHTML='<div class="shell nav"><a class="brand" href="'+BASE+'" aria-label="CrowRules Podcasting home">CROWRULES <b>PODCASTING</b></a><button class="cr-nav-toggle" type="button" data-cr-nav-toggle aria-controls="cr-primary-nav" aria-expanded="false"><span aria-hidden="true">☰</span><span data-cr-nav-label>Menu</span></button><nav class="links" id="cr-primary-nav" aria-label="Main navigation"><a data-nav-path href="'+BASE+'">Home</a><a data-nav-path href="'+BASE+'shows/">Discover shows</a><a data-nav-path href="'+BASE+'episodes/">Episodes</a><a data-nav-path href="'+BASE+'rankings/">Rankings</a><a data-nav-path href="'+BASE+'community/">Community</a><details class="cr-nav-group"><summary>Explore</summary><div class="cr-nav-menu"><a data-nav-path href="'+BASE+'hosts/">Hosts</a><a data-nav-path href="'+BASE+'listeners/">Listeners</a><a data-nav-path href="'+BASE+'clubs/">Creator clubs</a><a data-nav-path href="'+BASE+'events/">Events</a><a data-nav-path href="'+BASE+'live/">Live rooms</a><a data-nav-path href="'+BASE+'rss/">RSS directory</a><a data-nav-path href="'+BASE+'awards/">Awards</a></div></details><details class="cr-nav-group"><summary>My CrowRules</summary><div class="cr-nav-menu"><a data-nav-path href="'+BASE+'studio/">Creator Studio</a><a data-nav-path href="'+BASE+'live/studio/">Live Studio</a><a data-nav-path href="'+BASE+'library/">My Nest</a><a data-nav-path href="'+BASE+'account/">Account center</a><a data-nav-path href="'+BASE+'messages/">Messages</a><a data-nav-path href="'+BASE+'notifications/">Notifications <span data-notification-count hidden>0</span></a><a data-nav-path href="'+BASE+'auth/">Sign in / Join</a></div></details></nav><div class="cr-nav-status"><span class="live-visitors" data-live-visitors role="status" aria-live="polite"><i></i><b>—</b> live</span><span class="pill" data-db-status role="status" aria-live="polite">Connecting…</span></div></div>';
  if(main&&!main.id)main.id='main-content';
  if(main&&!document.querySelector('.cr-skip-link')){const skip=document.createElement('a');skip.className='cr-skip-link';skip.href='#main-content';skip.textContent='Skip to content';h.insertAdjacentElement('beforebegin',skip)}
  const current=location.pathname.replace(/\/+$/,'/')||'/';
  h.querySelectorAll('a[data-nav-path]').forEach(link=>{const path=new URL(link.href,location.origin).pathname.replace(/\/+$/,'/')||'/';if(path===current){link.classList.add('active');link.setAttribute('aria-current','page');const group=link.closest('details');if(group)group.open=true}});
  const toggle=h.querySelector('[data-cr-nav-toggle]'),nav=h.querySelector('#cr-primary-nav');
  toggle?.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(open));h.classList.toggle('cr-nav-open',open);toggle.querySelector('[data-cr-nav-label]').textContent=open?'Close':'Menu';});
  nav?.addEventListener('click',event=>{if(event.target.closest('a')){h.classList.remove('cr-nav-open');toggle?.setAttribute('aria-expanded','false');const label=toggle?.querySelector('[data-cr-nav-label]');if(label)label.textContent='Menu'}});
  if(!window.__CR_NAV_DISMISS_HANDLERS){
   window.__CR_NAV_DISMISS_HANDLERS=true;
   document.addEventListener('click',event=>{const currentHeader=document.querySelector('[data-header]');if(currentHeader&&!currentHeader.contains(event.target))currentHeader.querySelectorAll('.cr-nav-group[open]').forEach(group=>group.open=false)});
   document.addEventListener('keydown',event=>{if(event.key==='Escape'){const currentHeader=document.querySelector('[data-header]');if(!currentHeader)return;currentHeader.querySelectorAll('.cr-nav-group[open]').forEach(group=>group.open=false);currentHeader.classList.remove('cr-nav-open');const currentToggle=currentHeader.querySelector('[data-cr-nav-toggle]');currentToggle?.setAttribute('aria-expanded','false');const label=currentToggle?.querySelector('[data-cr-nav-label]');if(label)label.textContent='Menu'}});
  }
 }
 if(main&&!document.querySelector('[data-cr-sitewide-share]')&&!(/[?&]id=/.test(location.search)&&/\/(episode|show)\/?$/.test(location.pathname))){
  const id=new URLSearchParams(location.search).get('id');
  const path=location.pathname.replace(BASE,'').replace(/^\/+|\/+$/g,'').replace(/\.html$/i,'');
  const sharePath=id&&/^episode\/?$/.test(path)?'share/'+encodeURIComponent(id)+'/'
   :id&&/^show\/?$/.test(path)?'share/show/'+encodeURIComponent(id)+'/'
   :'share/pages/'+(path||'home')+'/';
  const shareUrl=location.origin+BASE+sharePath;
  const title=document.title||'CrowRules Podcasting';
  const description=document.querySelector('meta[name="description"]')?.content||'Explore CrowRules Podcasting.';
  const textValue=title+' | CrowRules Podcasting';
  const panel=document.createElement('section');
  panel.className='cr-episode-share-panel cr-sitewide-share-panel';
  panel.dataset.crSitewideShare='true';
  panel.innerHTML='<div><span class="cr-episode-share-kicker">PASS THE STORY ALONG</span><h2>Share this page</h2><p>Send this CrowRules page with its own branded preview, title, description and artwork.</p></div><div class="cr-episode-share-actions"><button type="button" class="btn primary" data-cr-sitewide-copy>Copy share link</button><button type="button" class="btn secondary" data-cr-sitewide-native>Share…</button><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(shareUrl)+'">Facebook ↗</a><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text='+encodeURIComponent(textValue)+'&url='+encodeURIComponent(shareUrl)+'">X ↗</a><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://api.whatsapp.com/send?text='+encodeURIComponent(textValue+' '+shareUrl)+'">WhatsApp ↗</a></div><p class="cr-episode-share-status" data-cr-sitewide-status role="status" aria-live="polite">The share link opens a branded CrowRules preview for this page.</p>';
  main.insertAdjacentElement('afterend',panel);
  panel.querySelector('[data-cr-sitewide-copy]')?.addEventListener('click',async buttonEvent=>{
   const button=buttonEvent.currentTarget,status=panel.querySelector('[data-cr-sitewide-status]');
   try{await navigator.clipboard.writeText(shareUrl);button.textContent='✓ Link copied';if(status)status.textContent='Share link copied. Paste it anywhere.'}
   catch(error){if(status)status.textContent='Copy was blocked by your browser. Use one of the share links instead.'}
  });
  const native=panel.querySelector('[data-cr-sitewide-native]');
  if(native){if(!navigator.share)native.hidden=true;else native.addEventListener('click',async()=>{try{await navigator.share({title,text:description,url:shareUrl})}catch(error){if(error.name!=='AbortError'){const status=panel.querySelector('[data-cr-sitewide-status]');if(status)status.textContent='Sharing could not be opened on this device. Copy the link instead.'}}})}
 }
}function liveVisitorId(){try{let id=sessionStorage.getItem('cr_podcasting_tab_visitor_id');if(!id){id=crypto.randomUUID?crypto.randomUUID():([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));sessionStorage.setItem('cr_podcasting_tab_visitor_id',id)}return id}catch{return crypto.randomUUID?crypto.randomUUID():null}}
function liveVisitorPageKey(){const id=new URLSearchParams(location.search).get('id');return location.pathname+(id?'?id='+encodeURIComponent(id):'')}
async function updateLiveVisitors(){const badge=$('[data-live-visitors]');if(!badge||!db())return;const id=liveVisitorId();if(!id){badge.hidden=true;return}try{const {data,error}=await db().rpc('podcasting_live_visitor_heartbeat',{p_visitor_id:id,p_page_path:liveVisitorPageKey()});if(error)throw error;const count=Number(data);badge.querySelector('b').textContent=Number.isFinite(count)?count.toLocaleString():'—';badge.classList.add('is-live')}catch(e){console.warn('Live visitor counter unavailable:',e);badge.querySelector('b').textContent='—';badge.classList.remove('is-live')}}
function analyticsUuid(){if(window.crypto?.randomUUID)return crypto.randomUUID();const b=new Uint8Array(16);crypto.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;return [...b].map((x,i)=>((i===4||i===6||i===8||i===10)?'-':'')+x.toString(16).padStart(2,'0')).join('')}
function analyticsVisitorId(){try{let id=localStorage.getItem('cr_podcasting_visitor_id');if(!id){id=analyticsUuid();localStorage.setItem('cr_podcasting_visitor_id',id)}return id}catch{return analyticsUuid()}}
function analyticsPagePath(){let path=location.pathname.replace(/\/+$/,'')||'/';const id=new URLSearchParams(location.search).get('id');if(id&&/\/(show|episode)\/?$/i.test(path)){const safe=id.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,80);if(safe)path+='/item/'+safe}return path.slice(0,300)}
function analyticsDevice(){const ua=navigator.userAgent||'';if(/tablet|ipad/i.test(ua))return'tablet';if(/mobile|android|iphone/i.test(ua))return'mobile';return'desktop'}
async function recordCrowRulesPageView(){const client=db();if(!client||window.__CR_PAGE_VIEW_RECORDED)return;window.__CR_PAGE_VIEW_RECORDED=true;const sessionId=liveVisitorId(),visitorId=analyticsVisitorId(),path=analyticsPagePath();try{const presence=await client.rpc('podcasting_touch_live_presence',{p_session_id:sessionId,p_role:'guest',p_page_path:path});if(presence.error)throw presence.error;const geoKey='cr_podcasting_geo_session';if(sessionStorage.getItem(geoKey)!==sessionId){try{const geo=await client.functions.invoke('podcasting-live-visitor-geolocation',{body:{session_id:sessionId}});if(!geo.error)sessionStorage.setItem(geoKey,sessionId)}catch(e){console.info('Approximate visitor location unavailable for this session.')}}let referrer=null;try{referrer=document.referrer?new URL(document.referrer).hostname:null}catch{}const result=await client.rpc('podcasting_record_page_view',{p_idempotency_key:analyticsUuid(),p_visitor_id:visitorId,p_session_id:sessionId,p_page_path:path,p_page_title:(document.title||'CrowRules Podcasting').slice(0,180),p_referrer_domain:referrer,p_device_type:analyticsDevice()});if(result.error)throw result.error}catch(e){console.warn('Page analytics could not be recorded:',e.message);window.__CR_PAGE_VIEW_RECORDED=false}}
async function touchCrowRulesPresence(){const client=db();if(!client)return;try{const r=await client.rpc('podcasting_touch_live_presence',{p_session_id:liveVisitorId(),p_role:'guest',p_page_path:analyticsPagePath()});if(r.error)throw r.error}catch(e){console.warn('Live presence refresh unavailable:',e.message)}}
let audienceChannel=null,audienceRole='guest',audienceObserver=null;
function audiencePagePath(){return analyticsPagePath()}
function audienceStyles(){
 if(document.getElementById('cr-live-audience-styles'))return;
 const s=document.createElement('style');s.id='cr-live-audience-styles';s.textContent=`
.cr-live-audience{display:flex;align-items:center;justify-content:center;gap:9px;flex-wrap:wrap;width:100%;padding:8px 16px;background:linear-gradient(90deg,#100e12,#24131a 48%,#100e12);border-top:1px solid rgba(190,45,70,.25);border-bottom:1px solid rgba(190,45,70,.25);color:#f4edf0;font:600 11px/1.3 Inter,system-ui,sans-serif;letter-spacing:.045em}
.cr-live-audience .cr-audience-total{color:#f3c879;font-weight:800}
.cr-live-audience .cr-audience-role{display:inline-flex;align-items:center;gap:5px;color:#e7dce1}
.cr-live-audience .cr-audience-role b{color:#fff;font-variant-numeric:tabular-nums}
.cr-live-audience .cr-audience-dot{width:6px;height:6px;border-radius:50%;background:#e33b58;box-shadow:0 0 9px #e33b58;display:inline-block}
.cr-live-audience .cr-audience-page{margin-left:4px;padding:4px 8px;border:1px solid rgba(243,200,121,.35);border-radius:999px;color:#f3c879}
.cr-live-audience [data-audience-status]{color:#9e9298;font-size:9px;text-transform:uppercase}
@media(max-width:680px){.cr-live-audience{gap:7px;padding:9px 8px;font-size:10px}.cr-live-audience .cr-audience-page{width:100%;text-align:center;margin:0}}
`;document.head.appendChild(s);
}
function mountLiveAudience(){
 const h=$('[data-header]');if(!h)return;
 audienceStyles();
 let bar=h.querySelector('[data-live-audience]');
 if(!bar){bar=document.createElement('div');bar.className='cr-live-audience';bar.dataset.liveAudience='';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');bar.innerHTML='<span class="cr-audience-dot" aria-hidden="true"></span><span class="cr-audience-total"><b data-audience-total>—</b> ONLINE</span><span class="cr-audience-role">CREATORS <b data-audience-creators>—</b></span><span class="cr-audience-role">LISTENERS <b data-audience-listeners>—</b></span><span class="cr-audience-role">GUESTS <b data-audience-guests>—</b></span><span class="cr-audience-role">VISITORS <b data-audience-unverified>—</b></span><span class="cr-audience-page">THIS PAGE <b data-audience-page>—</b></span><span data-audience-status>Connecting live</span>';}
 const navInner=h.querySelector('.cr-nav-inner');
 if(navInner){if(bar.parentElement!==h||bar.previousElementSibling!==navInner)navInner.insertAdjacentElement('afterend',bar)}
 else if(bar.parentElement!==h)h.appendChild(bar);
}
function renderLiveAudience(){
 const h=$('[data-header]'),bar=h?.querySelector('[data-live-audience]');if(!bar||!audienceChannel)return;
 const state=audienceChannel.presenceState(),rows=[];
 Object.values(state||{}).forEach(entries=>(entries||[]).forEach(x=>{if(x&&x.session_id)rows.push(x)}));
 const counts={creator:0,listener:0,guest:0,unverified:0},page=audiencePagePath();let onPage=0;
 rows.forEach(x=>{const role=['creator','listener','guest'].includes(x.role)?x.role:'unverified';counts[role]++;if(x.page_path===page)onPage++});
 const put=(key,value)=>{const el=bar.querySelector('[data-audience-'+key+']');if(el)el.textContent=Number(value).toLocaleString()};
 put('total',rows.length);put('creators',counts.creator);put('listeners',counts.listener);put('guests',counts.guest);put('unverified',counts.unverified);put('page',onPage);
 const status=bar.querySelector('[data-audience-status]');if(status)status.textContent='LIVE · Supabase';
}
async function resolveAudienceRole(){
 try{
  // Public visitors may not have an auth session; getSession handles that safely.
  const {data,error}=await db().auth.getSession();if(error)throw error;
  const currentUser=data.session?.user;
  if(!currentUser)return 'guest';
  const member=await db().from('members').select('role').eq('user_id',currentUser.id).maybeSingle();
  if(member.error)throw member.error;
  if(!member.data)return 'unverified';
  const role=String(member.data.role||'').trim().toLowerCase();
  if(['creator','host','podcaster'].includes(role))return 'creator';
  if(role==='listener')return 'listener';
  return 'unverified';
 }catch(e){console.warn('Audience role lookup failed; marking role unverified.',e.message);return 'unverified'}
}
async function refreshAudienceIdentity(){
 audienceRole=await resolveAudienceRole();
 if(audienceChannel&&audienceChannel.state==='joined'){
  try{await audienceChannel.track({session_id:liveVisitorId(),role:audienceRole,page_path:audiencePagePath(),online_at:new Date().toISOString()});renderLiveAudience()}
  catch(e){console.warn('Live audience identity refresh unavailable:',e.message)}
 }
}
async function startLiveAudience(){
 if(!db()||audienceChannel)return;
 mountLiveAudience();
 const sessionId=liveVisitorId();if(!sessionId)return;
 if(!audienceObserver){const h=$('[data-header]');if(h)audienceObserver=new MutationObserver(()=>mountLiveAudience());if(h)audienceObserver.observe(h,{childList:true,subtree:true})}
 audienceRole=await resolveAudienceRole();mountLiveAudience();
 audienceChannel=db().channel('cr-podcasting-live-audience-v1',{config:{presence:{key:sessionId}}});
 audienceChannel.on('presence',{event:'sync'},renderLiveAudience);
 audienceChannel.on('presence',{event:'join'},renderLiveAudience);
 audienceChannel.on('presence',{event:'leave'},renderLiveAudience);
 audienceChannel.subscribe(async status=>{
  if(status==='SUBSCRIBED'){
   try{await audienceChannel.track({session_id:sessionId,role:audienceRole,page_path:audiencePagePath(),online_at:new Date().toISOString()});renderLiveAudience()}
   catch(e){console.warn('Live audience tracking unavailable:',e.message)}
  }
 });
 if(!audienceObserver){audienceObserver=new MutationObserver(()=>mountLiveAudience());const h=$('[data-header]');if(h)audienceObserver.observe(h,{childList:true,subtree:true})}

}



let notificationChannel=null,notificationUserId=null;
async function refreshNotificationCount(){
 const badge=$('[data-notification-count]');if(!badge||!db())return;
 try{const {data,error}=await db().auth.getSession();if(error)throw error;const current=data.session?.user;
 if(!current){badge.hidden=true;badge.textContent='0';if(notificationChannel){db().removeChannel(notificationChannel);notificationChannel=null}notificationUserId=null;return}
 if(notificationUserId!==current.id){if(notificationChannel)db().removeChannel(notificationChannel);notificationUserId=current.id;
 notificationChannel=db().channel('cr-header-notifications-'+current.id).on('postgres_changes',{event:'*',schema:'public',table:'podcast_listener_notifications',filter:'user_id=eq.'+current.id},()=>refreshNotificationCount()).subscribe()}
 const q=await db().from('podcast_listener_notifications').select('id',{count:'exact',head:true}).eq('user_id',current.id).is('read_at',null);if(q.error)throw q.error;
 const count=q.count||0;badge.textContent=count>99?'99+':String(count);badge.hidden=count===0;badge.setAttribute('aria-label',count+' unread notifications');
 }catch(e){console.warn('Notification count unavailable:',e.message)}
}
async function checkConnection(){const badge=$('[data-db-status]');if(!db()){if(badge)badge.textContent='Database unavailable';return}try{const {error}=await db().from('podcasts').select('id').limit(1);if(error)throw error;if(badge){badge.textContent='Supabase connected';badge.classList.add('connected')}}catch(e){console.warn(e);if(badge){badge.textContent='Connection issue';badge.classList.add('error')}}}
function showCard(s){const shareUrl=location.origin+BASE+'share/show/'+encodeURIComponent(s.id)+'/';return '<article class="card show-card"><a class="art art-large" href="'+urlFor('show',s.id)+'">'+(s.artwork_url?'<img src="'+esc(s.artwork_url)+'" alt="'+esc(s.title)+' artwork">':'CR')+'</a><div class="meta">'+esc(s.category||'Podcast')+'</div><h3><a href="'+urlFor('show',s.id)+'">'+esc(s.title)+'</a></h3><p>'+esc(s.description||'')+'</p><p class="small cr-play-count"><strong data-show-play-count="'+esc(s.id)+'">'+Number(s.total_plays||0).toLocaleString()+'</strong> audio plays</p><div class="cr-sitewide-share-actions"><a class="btn secondary" href="'+urlFor('show',s.id)+'">Explore show</a><button class="btn secondary" type="button" data-cr-share-url="'+esc(shareUrl)+'" data-cr-share-title="'+esc(s.title)+'" data-cr-share-text="'+esc(s.title+' | CrowRules Podcasting')+'">Share show</button></div></article>'}
async function home(){const el=$('[data-shows]');if(!el)return;try{await loadShows();el.innerHTML=shows.length?shows.slice(0,4).map(showCard).join(''):'<div class="empty">No published shows yet. Check back soon.</div>'}catch(e){el.innerHTML='<div class="empty">The show directory is temporarily unavailable.</div>'}}
function renderPasswordRecoveryForm(el=$('[data-auth]')){
 if(!el)return;
 el.innerHTML='<div class="panel auth-panel" style="max-width:580px;margin:auto"><span class="eyebrow">ACCOUNT SECURITY</span><h2>Choose a new password</h2><p class="muted">Your reset link has been verified. Create a new password for your CrowRules account.</p><form data-password-recovery novalidate><div class="field"><label for="new-password">New password</label><input id="new-password" name="new_password" type="password" autocomplete="new-password" minlength="12" required></div><div class="field" style="margin-top:12px"><label for="confirm-password">Confirm new password</label><input id="confirm-password" name="confirm_password" type="password" autocomplete="new-password" minlength="12" required></div><div class="actions" style="margin-top:18px"><button class="primary" type="submit">Update password</button><a class="button button-secondary" href="'+BASE+'account/">Cancel</a></div><p class="form-message" data-password-recovery-message role="status" aria-live="polite"></p></form></div>';
}
async function finalizeOAuthMembership(){
 const requestedRole=String(sessionStorage.getItem('cr_oauth_signup_role')||'').toLowerCase()==='creator'?'Creator':'Listener';
 const requestedName=String(sessionStorage.getItem('cr_signup_display_name')||user.user_metadata?.full_name||user.user_metadata?.name||'').trim().slice(0,60);
 const acceptedAt=String(sessionStorage.getItem('cr_oauth_terms_accepted_at')||'');
 const termsVersion=String(sessionStorage.getItem('cr_oauth_terms_version')||'2026-12-28-v1');
 const {data:member,error:memberError}=await db().from('members').select('role').eq('user_id',user.id).maybeSingle();
 if(memberError)throw memberError;
 const currentRole=String(member?.role||'').trim().toLowerCase();
 // Never overwrite an existing Listener, Creator, Host, or elevated membership.
 if(!member||currentRole==='member'){
  const metadata={app:'podcasting',creator_type:'podcasting',signup_role:requestedRole,...(requestedName?{display_name:requestedName}:{})};
  // OAuth providers return before the app can attach its membership metadata. Persist the
  // consent explicitly accepted on the sign-in screen so the database trigger can ledger it.
  if(acceptedAt){metadata.terms_accepted=true;metadata.terms_accepted_at=acceptedAt;metadata.terms_version=termsVersion;}
  const {error}=await db().auth.updateUser({data:metadata});
  if(error)throw error;
 }
 ['cr_oauth_signup_role','cr_signup_display_name','cr_oauth_terms_accepted_at','cr_oauth_terms_version'].forEach(key=>sessionStorage.removeItem(key));
}
async function startSocialOAuth(button){
 const message=$('[data-auth-message]');
 const provider=String(button?.dataset.oauth||'').toLowerCase();
 const providerNames={discord:'Discord',twitch:'Twitch',azure:'Microsoft',google:'Google'};
 const providerScopes={azure:'email',twitch:'user:read:email',google:'openid email profile'};
 try{
  if(!db()||!db().auth)throw Error('The secure sign-in service is unavailable. Refresh the page and try again.');
  if(!Object.prototype.hasOwnProperty.call(providerNames,provider))throw Error('This sign-in provider is not supported.');
  const consent=$('[data-signup-consent]');
  if(!consent?.checked){msg(message,'Please accept the Terms of Service and Privacy Policy before continuing with social sign-in.',true);consent?.focus();return;}
  const role=$('#signup-role')?.value==='Creator'?'Creator':'Listener';
  sessionStorage.setItem('cr_oauth_signup_role',role);
  sessionStorage.setItem('cr_signup_display_name',String($('#signup-display-name')?.value||'').trim().slice(0,60));
  sessionStorage.setItem('cr_oauth_terms_accepted_at',new Date().toISOString());
  sessionStorage.setItem('cr_oauth_terms_version','2026-12-28-v1');
  button.disabled=true;button.setAttribute('aria-busy','true');
  msg(message,'Connecting securely to '+providerNames[provider]+'…');
  const options={redirectTo:new URL(BASE+'auth/',location.origin).href};
  if(providerScopes[provider])options.scopes=providerScopes[provider];
  const {data,error}=await db().auth.signInWithOAuth({provider,options});
  if(error)throw error;
  if(data?.url){msg(message,'Opening '+providerNames[provider]+' sign-in…');location.assign(data.url);return;}
  msg(message,'The sign-in request was sent. If the provider page does not open, check your browser pop-up and redirect settings.');
 }catch(error){
  ['cr_oauth_signup_role','cr_signup_display_name','cr_oauth_terms_accepted_at','cr_oauth_terms_version'].forEach(key=>sessionStorage.removeItem(key));
  button.disabled=false;button.removeAttribute('aria-busy');
  msg(message,error?.message||'Sign-in could not be started. Please try again.',true);
  console.error('CrowRules social sign-in failed ('+provider+'):',error);
 }
}
function authRedirectError(){
 const query=new URLSearchParams(location.search);
 let rawHash=String(location.hash||'');if(rawHash.startsWith('#'))rawHash=rawHash.slice(1);if(rawHash.startsWith('?'))rawHash=rawHash.slice(1);
 const hash=new URLSearchParams(rawHash);
 const code=String(query.get('error_code')||hash.get('error_code')||'').toLowerCase(),type=String(query.get('error')||hash.get('error')||'').toLowerCase();
 if(/otp_expired|token_expired|invalid_token/.test(code))return 'This email link is invalid or has expired. Return to the sign-in page and request a fresh verification or password-reset email.';
 if(/email_not_confirmed/.test(code))return 'Your email address still needs to be confirmed. Use the newest verification email, or request another one below.';
 if(type==='access_denied')return 'The sign-in or verification request was not completed. You can try again or request a fresh email link.';
 if(type||code||query.has('error_description')||hash.has('error_description'))return 'We could not complete that sign-in or email verification link. Request a fresh link and try again.';
 return '';
}
async function authPage(){
 const el=$('[data-auth]');if(!el)return;
 try{await session()}catch(e){const redirectError=authRedirectError();el.innerHTML='<div class="panel auth-panel"><h2>We could not complete sign-in</h2><p class="form-message error">'+esc(redirectError||e.message)+'</p><a class="button button-secondary" href="'+BASE+'auth/">Return to sign in</a><button class="secondary" type="button" data-auth-retry>Try again</button></div>';return}
 const hashParams=new URLSearchParams(String(location.hash||'').replace(/^#/,'').replace(/^\?/,'') );
 if(hashParams.get('type')==='recovery')window.__CR_PASSWORD_RECOVERY=true;
 const params=new URLSearchParams(location.search);
 if(user&&(params.has('recovery')||window.__CR_PASSWORD_RECOVERY)){renderPasswordRecoveryForm(el);return;}
 if(user){
  const oauthRole=sessionStorage.getItem('cr_oauth_signup_role');
  if(oauthRole){
   try{await finalizeOAuthMembership()}
   catch(e){el.innerHTML='<div class="panel auth-panel"><h2>Finish setting up your membership</h2><p class="form-message error">'+esc(e.message||'We could not finish creating your membership.')+'</p><button class="secondary" type="button" data-auth-retry>Retry membership setup</button></div>';return}
  }
  const postSignup=sessionStorage.getItem('cr_post_signup_redirect');if(postSignup==='1'){sessionStorage.removeItem('cr_post_signup_redirect');location.replace(BASE+'referral/');return}
  location.replace(BASE+'account/');return
 }
 const notice=authRedirectError()||(params.has('verified')?'Your email is confirmed. You can now sign in.':params.has('recovery')?'That password-reset link is invalid or expired. Request a new reset email below.':'');
  el.innerHTML="<div class=\"panel auth-panel\" style=\"max-width:620px;margin:auto\"><div class=\"row\"><h2>Welcome to CrowRules</h2><span class=\"pill\">Free membership</span></div><p class=\"muted\">One account connects your listening identity, creator workspace and independent podcast community.</p><div class=\"cr-auth-social-heading\"><span>QUICK & SECURE SIGN-IN</span><p>Choose an account to continue</p></div><div class=\"oauth-grid\" aria-label=\"Sign in with a social account\"><button class=\"oauth-button\" type=\"button\" data-oauth=\"discord\" aria-label=\"Continue with Discord\"><span class=\"oauth-mark\" aria-hidden=\"true\">D</span><span class=\"oauth-label\">Continue with <strong>Discord</strong></span><span class=\"oauth-arrow\" aria-hidden=\"true\">↗</span></button><button class=\"oauth-button\" type=\"button\" data-oauth=\"twitch\" aria-label=\"Continue with Twitch\"><span class=\"oauth-mark\" aria-hidden=\"true\">T</span><span class=\"oauth-label\">Continue with <strong>Twitch</strong></span><span class=\"oauth-arrow\" aria-hidden=\"true\">↗</span></button><button class=\"oauth-button\" type=\"button\" data-oauth=\"azure\" aria-label=\"Continue with Microsoft\"><span class=\"oauth-mark\" aria-hidden=\"true\">M</span><span class=\"oauth-label\">Continue with <strong>Microsoft</strong></span><span class=\"oauth-arrow\" aria-hidden=\"true\">↗</span></button><button class=\"oauth-button\" type=\"button\" data-oauth=\"google\" aria-label=\"Continue with Google\"><span class=\"oauth-mark\" aria-hidden=\"true\">G</span><span class=\"oauth-label\">Continue with <strong>Google</strong></span><span class=\"oauth-arrow\" aria-hidden=\"true\">↗</span></button></div><p class=\"cr-auth-social-legal\">By continuing with a social account, you agree to the <a href=\"../legal/#terms\" target=\"_blank\" rel=\"noopener\">Terms of Service</a> and acknowledge the <a href=\"../legal/#privacy\" target=\"_blank\" rel=\"noopener\">Privacy Policy</a>. You’ll confirm your acceptance before being redirected.</p><div class=\"auth-divider\"><span>or use email</span></div><form data-email-auth novalidate><div class=\"field\"><label for=\"email\">Email address</label><input id=\"email\" name=\"email\" type=\"email\" autocomplete=\"email\" required placeholder=\"you@example.com\"></div><div class=\"field\" style=\"margin-top:12px\"><label for=\"signup-display-name\">Your name</label><input id=\"signup-display-name\" name=\"display_name\" type=\"text\" maxlength=\"60\" autocomplete=\"name\" placeholder=\"Name shown on your listener profile\"><small>Used to personalize your account. Required when creating an account.</small></div><div class=\"field\" style=\"margin-top:12px\"><label for=\"password\">Password</label><div style=\"display:flex;gap:8px\"><input id=\"password\" name=\"password\" type=\"password\" minlength=\"12\" autocomplete=\"current-password\" required style=\"flex:1;min-width:0\"><button class=\"secondary\" type=\"button\" data-toggle-password aria-label=\"Show password\">Show</button></div><small>New accounts and password resets require at least 12 characters. Existing passwords continue to work for sign-in.</small></div><div class=\"field\" style=\"margin-top:12px\"><label for=\"signup-role\">Creating an account as</label><select id=\"signup-role\"><option value=\"Listener\">Listener</option><option value=\"Creator\">Podcast creator</option></select></div><label class=\"small\" style=\"display:flex;gap:10px;align-items:flex-start;margin:18px 0\"><input id=\"signup-consent\" type=\"checkbox\" data-signup-consent style=\"margin-top:3px;flex:0 0 auto\"><span>I agree to the <a href=\"../legal/#terms\" target=\"_blank\" rel=\"noopener\">Terms of Service</a> and <a href=\"../legal/#privacy\" target=\"_blank\" rel=\"noopener\">Privacy Policy</a>. Required for email/password account creation and social sign-in.</span></label><div class=\"actions\"><button class=\"primary\" type=\"button\" data-login>Sign in</button><button class=\"secondary\" type=\"button\" data-signup>Create free account</button></div><div class=\"actions\" style=\"margin-top:10px\"><button class=\"secondary\" type=\"button\" data-reset-password>Forgot password?</button><button class=\"secondary\" type=\"button\" data-resend-verification>Resend verification email</button></div><div class=\"form-message\" data-auth-message role=\"status\" aria-live=\"polite\">"+esc(notice)+"</div></form><p class=\"small\" style=\"margin-top:16px\">Most accounts can sign in immediately after registration. If we ask you to verify your email, use the newest message sent to your inbox and check Spam/Junk if needed.</p></div>";
  // Bind directly after rendering so OAuth controls work even if another delegated handler is interrupted.
  el.querySelectorAll("[data-oauth]").forEach(button=>button.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();startSocialOAuth(button)}));
}

async function studio(){
 const el=$('[data-studio]');if(!el)return;
 try{
  await session();if(!user){el.innerHTML='<div class="panel"><h2>Sign in to your studio</h2><p>Create shows, upload audio and publish episodes from one place.</p><a class="btn" href="'+BASE+'auth/">Sign in / Create account</a></div>';return}
  const p=await getCreator();const q=await withTimeout(db().from('podcasts').select('id,title,slug,category,description,artwork_url,website_url,status,total_plays,author_name,language,copyright,explicit_content').eq('creator_id',creatorId).order('created_at',{ascending:false}),12000,'Show list loading');if(q.error)throw q.error;shows=q.data||[];
  const ids=shows.map(s=>s.id);let eps=[];if(ids.length){const r=await withTimeout(db().from('podcast_episodes').select('id,podcast_id,title,status,is_published,audio_url,video_url,youtube_video_id,artwork_url,thumbnail_url,created_at,season_number,episode_number,total_plays,play_count,published_at').in('podcast_id',ids).order('created_at',{ascending:false}),12000,'Episode list loading');if(r.error)throw r.error;eps=r.data||[]}
  el.innerHTML='<section class="studio-cinematic-hero"><div class="studio-hero-copy"><div class="eyebrow">CrowRules Creator Studio</div><h1>Make something worth hearing.</h1><p>From the first take to the next great episode, your creative universe starts here.</p><span class="studio-hero-tag">ONE COMPANY. ONE UNIVERSE.</span></div><div class="studio-hero-image" role="img" aria-label="A raven perched on a mossy branch in a shadowed forest"></div></section><div class="row"><div><div class="eyebrow">Creator workspace</div><h2>Welcome, '+esc(p.display_name||user.email)+'.</h2><p class="muted">Your shows, seasons, video and episode publishing.</p></div><button class="secondary" data-signout>Sign out</button></div><div class="grid stats" style="margin:20px 0"><div class="card"><div class="eyebrow">Your shows</div><h2>'+shows.length+'</h2></div><div class="card"><div class="eyebrow">Episodes</div><h2>'+eps.length+'</h2></div><div class="card"><div class="eyebrow">Published</div><h2>'+eps.filter(e=>e.is_published).length+'</h2></div></div><section class="cr-studio-toolstrip" aria-label="Creator workspace shortcuts"><a href="../studio/analytics/"><span>01</span><b>Creator Pulse</b><small>Performance & insights</small></a><a href="../studio/growth/"><span>02</span><b>Growth Center</b><small>Audience development</small></a><a href="../library/"><span>03</span><b>My Listening Nest</b><small>Preview the listener view</small></a></section><section class="cr-studio-library-tools"><label for="cr-studio-search">Production ledger search</label><input id="cr-studio-search" type="search" data-creator-search placeholder="Search your shows and episodes…" autocomplete="off"><span data-creator-filter-count>'+shows.length+' shows · '+eps.length+' episodes</span></section><section class="panel recording-panel" style="margin:18px 0"><div class="eyebrow">Creator recording booth</div><h2>Record audio or video</h2><p class="muted">Record an audio-only episode or use your camera and microphone for a video episode. Preview your take, then publish it directly to your selected show.</p><div class="cr-recording-steps"><span><b>1</b> Choose format</span><span><b>2</b> Record your episode</span><span><b>3</b> Preview and publish</span></div><div class="field"><label>Recording format</label><select data-record-mode><option value="audio">Audio episode · microphone only</option><option value="video">Video episode · camera + microphone</option></select><p class="small" data-record-mode-help>Audio recording uses your microphone. No camera permission is needed.</p></div><div class="form-grid"><div class="field"><label>Show</label><select data-record-show required>'+(shows.length?shows.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join(''):'<option value="">Create a show first</option>')+'</select></div><div class="field"><label>Episode title</label><input data-record-title maxlength="180" placeholder="Give this recording a title"></div><div class="field"><label>Season</label><input data-record-season type="number" min="0" value="1"></div><div class="field"><label>Episode number</label><input data-record-number type="number" min="1" placeholder="Optional"></div></div><div class="field"><label>Description (optional)</label><textarea data-record-description maxlength="4000" placeholder="What is this episode about?"></textarea></div><details class="cr-recording-extras"><summary>Optional production extras · intro music, outro music and music library</summary><section class="panel cr-studio-music-library" data-free-music-library style="margin:16px 0;padding:18px">\n<div class="eyebrow">FREE MUSIC LIBRARY · 492 TRACKS</div>\n<h3 style="margin:4px 0 8px">Choose an intro or outro track</h3>\n<p class="small">Explore a much larger catalog of instrumental music. Preview tracks, search by genre or mood, and download MP3 or lossless WAV files. After downloading, choose the file in the intro or outro upload fields below to mix it into your recording.</p>\n<div class="cr-studio-music-stats"><span><b>492</b> tracks</span><span><b>57</b> genres</span><span><b>CC0</b> license</span><span><b>MP3 + WAV</b> downloads</span></div>\n<div class="cr-studio-music-actions"><a class="primary" href="https://kaino.dev/library/music" target="_blank" rel="noopener noreferrer">Browse all 492 tracks ↗</a><a class="secondary" href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">Read CC0 license ↗</a></div>\n<details class="cr-studio-music-dropdown" data-kaino-music-dropdown style="margin:14px 0;border:1px solid rgba(190,35,65,.45);border-radius:12px;overflow:hidden"><summary style="cursor:pointer;padding:14px 16px;background:rgba(150,20,48,.16);font-weight:700">♫ Browse & listen to the Kaino music catalog <span class="small" style="font-weight:400">· open to preview and choose a track</span></summary>\n<div class="cr-kaino-music-app" data-kaino-music-app style="padding:14px"><p class="small">Loading Kaino’s live music catalog…</p></div>\n</details>\n<div class="cr-studio-music-licence"><b>License:</b> Kaino identifies its music as CC0 1.0 Universal (public-domain dedication), permitting commercial use without required attribution. Check the individual source page and license before publishing; the library provider notes that it cannot guarantee every track is free of resemblance to existing works.</div>\n<p class="small">The CrowRules recording mixer uses the audio file you select below. Downloading from the catalog does not automatically attach the track to your recording.</p>\n</section><div class="field"><label>Episode intro song (optional)</label><input data-record-intro type="file" accept="audio/*"><p class="small">Add a music bed or intro sting. It will be mixed into the beginning of your finished recording.</p><audio data-record-intro-preview controls hidden style="width:100%;margin-top:8px"></audio></div><div class="field"><label>Episode outro song (optional)</label><input data-record-outro type="file" accept="audio/*"><p class="small">The outro plays when you press Stop, and the recorder captures it before finishing the episode.</p><audio data-record-outro-preview controls hidden style="width:100%;margin-top:8px"></audio></div></details><div class="recording-status" data-record-status role="status" aria-live="polite">Microphone is ready when you are.</div><div class="recording-clock" data-record-clock>00:00</div><div class="actions recording-actions"><button class="primary" type="button" data-record-start '+(!shows.length?'disabled':'')+'>Start audio recording</button><button class="secondary" type="button" data-record-pause disabled>Pause</button><button class="secondary" type="button" data-record-resume disabled>Resume</button><button class="secondary" type="button" data-record-stop disabled>Stop</button><button class="primary" type="button" data-record-save disabled>Publish audio episode</button></div><video data-record-live-preview autoplay muted playsinline hidden aria-label="Live camera preview" style="width:100%;max-height:420px;object-fit:cover;background:#050507;margin-top:14px;border-radius:12px"></video><audio data-record-preview controls hidden style="width:100%;margin-top:14px"></audio><video data-record-video-preview controls playsinline hidden style="width:100%;max-height:420px;background:#050507;margin-top:14px;border-radius:12px"></video><p class="small">Microphone permission is requested only when you start. There is no CrowRules recording timer limit. Keep this browser tab open while recording; available device memory, browser stability, and storage capacity remain practical limits. Recordings stay in your browser until you choose Save as episode. Saving automatically publishes the finished episode to the selected show. Make sure your show and recording are ready for listeners.</p></section><div class="grid"><section class="panel"><div class="eyebrow">Shows</div><h2>Create a show</h2><form data-create-show class="stack"><div class="field"><label>Show title</label><input name="title" maxlength="150" required placeholder="Your podcast name"></div><div class="field"><label>Category</label><input name="category" maxlength="80" placeholder="Conversation, culture, stories…"></div><div class="field"><label>Description</label><textarea name="description" maxlength="2000" required placeholder="What is your show about?"></textarea></div><div class="field"><label>Show artwork (optional)</label><input name="artwork" type="file" accept="image/jpeg,image/png,image/webp"></div><button class="primary">Create show</button><div class="form-message" data-show-message></div></form></section><section class="panel"><div class="eyebrow">Episodes</div><h2>Create an episode</h2><form data-create-episode class="stack"><div class="field"><label>Show</label><select name="podcast_id" required>'+(shows.length?shows.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join(''):'<option value="">Create a show first</option>')+'</select></div><div class="field"><label>Episode title</label><input name="title" maxlength="180" required></div><div class="field"><label>Episode description</label><textarea name="description" maxlength="4000"></textarea></div><div class="form-grid"><div class="field"><label>Season</label><input name="season_number" type="number" min="0" value="1"></div><div class="field"><label>Episode number</label><input name="episode_number" type="number" min="1" placeholder="Optional"></div></div><div class="field"><label>Audio episode file (optional)</label><input name="audio" type="file" accept="audio/*"></div><div class="field"><label>Recorded video episode file (optional)</label><input name="video" type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v"><p class="small">Upload an MP4, WebM, or MOV recording. Audio and video files can be up to 50 GB per episode. Large files use resumable uploads with progress and automatic retries.</p></div><div class="field"><label>YouTube video URL (optional)</label><input name="youtube_url" type="url" placeholder="https://www.youtube.com/watch?v=…"><p class="small">Paste a YouTube watch, youtu.be, Shorts, or live URL. The video will appear on the episode page.</p></div><div class="field cr-episode-artwork-field"><label>Episode share image (optional)</label><input name="artwork" type="file" accept="image/jpeg,image/png,image/webp"><p class="small">Upload a custom image for Facebook and social previews (JPG, PNG or WebP; 10 MB max). If you do not upload one, you can use the YouTube thumbnail or your show artwork.</p><label class="check-row"><input type="checkbox" name="use_youtube_thumbnail" checked> Use the YouTube thumbnail automatically when a YouTube link is added</label></div><button class="primary" '+(!shows.length?'disabled':'')+'>Create episode</button><div class="form-message" data-episode-message></div><p class="small">Your episode is automatically published to the selected show after upload. If that show is still a draft, it will be published first.</p></form></section></div><section class="panel cr-studio-ledger" style="margin-top:18px"><div class="eyebrow">Production ledger</div><h2>Your shows and episodes</h2>'+(shows.length?shows.map(s=>'<article class="show-row cr-studio-entity-card cr-studio-show-card" data-creator-item data-kind="show" data-show-id="'+s.id+'" data-status="'+esc(s.status||'draft')+'" data-search-text="'+esc(s.title+' '+(s.category||''))+'"><div class="art cr-studio-card-art">' +(s.artwork_url?'<img src="'+esc(s.artwork_url)+'" alt="'+esc(s.title)+' artwork" loading="lazy">':'<span>CR</span>')+'</div><div class="row-main"><b>'+esc(s.title)+'</b><p>'+esc(s.category||'Podcast')+'</p></div><span class="pill">'+eps.filter(e=>e.podcast_id===s.id).length+' episodes</span><div class="cr-studio-card-actions"><button class="primary" type="button" data-manage-show="'+s.id+'">Manage show</button><button class="secondary" type="button" data-edit-show="'+s.id+'">Edit details</button><button class="secondary cr-danger-action" type="button" data-delete-show="'+s.id+'">Delete</button></div></article>').join(''):'<div class="empty">Your first show will appear here.</div>')+(eps.length?eps.map(e=>'<article class="episode-row cr-studio-entity-card cr-studio-episode-card" data-creator-item data-kind="episode" data-show-id="'+e.podcast_id+'" data-status="'+(e.is_published?'published':esc(e.status||'draft'))+'" data-published="'+(e.is_published?'true':'false')+'" data-media-type="'+(e.youtube_video_id||e.video_url?'video':e.audio_url?'audio':'none')+'" data-season="'+esc(e.season_number??1)+'" data-created-at="'+esc(e.created_at||'')+'" data-search-text="'+esc(e.title+' '+(shows.find(s=>s.id===e.podcast_id)?.title||'Show'))+'"><div class="art">♫</div><div class="row-main"><b>'+esc(e.title)+'</b><p>'+esc(shows.find(s=>s.id===e.podcast_id)?.title||'Show')+' · Season '+esc(e.season_number??1)+'</p></div><div class="cr-studio-card-actions"><button class="secondary" type="button" data-edit-episode="'+e.id+'">Edit</button><button class="secondary cr-danger-action" type="button" data-delete-episode="'+e.id+'">Delete</button></div></article>').join(''):'')+'</section><div class="form-message" data-studio-message></div>';
 }catch(e){el.innerHTML='<div class="panel"><h2>Creator access needed</h2><p>'+esc(e.message)+'</p><a class="btn secondary" href="'+BASE+'auth/">Account</a></div>'}
}
async function createShow(form){
 const fd=new FormData(form),title=String(fd.get('title')).trim(),file=fd.get('artwork');let artworkUrl=null;
 if(file?.size){const path=user.id+'/shows/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const up=await db().storage.from('cr-podcast-artwork').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;artworkUrl=db().storage.from('cr-podcast-artwork').getPublicUrl(path).data.publicUrl}
 const {error}=await db().from('podcasts').insert({creator_id:creatorId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),category:String(fd.get('category')||'').trim()||'Podcast',description:String(fd.get('description')||'').trim(),artwork_url:artworkUrl,status:'draft'});if(error)throw error;await studio();msg($('[data-studio-message]'),'Show created. Add seasons and episodes to your show.');
}
async function openShowDashboard(id){
 const host=$('[data-studio]'),show=shows.find(item=>item.id===id);if(!host||!show)throw Error('Show not found in your creator workspace.');
 const prior=$('[data-show-dashboard]',host);if(prior)prior.remove();
 const result=await db().from('podcast_episodes').select('id,podcast_id,title,description,status,is_published,is_active,access_level,season_number,episode_number,total_plays,play_count,published_at,created_at,audio_url,video_url,youtube_video_id,duration_seconds,media_asset_id,rss_audio_url,artwork_url,thumbnail_url').eq('podcast_id',id).order('season_number',{ascending:true}).order('episode_number',{ascending:true});
 if(result.error)throw result.error;
 const items=result.data||[],published=items.filter(ep=>ep.is_published||ep.status==='published'),plays=items.reduce((n,ep)=>n+Number(ep.total_plays||ep.play_count||0),0),seasons=[...new Set(items.map(ep=>Number(ep.season_number??1)))].sort((a,b)=>a-b);
 const [settingsResult,submissionsResult]=await Promise.all([
  db().from('podcast_distribution_settings').select('podcast_id,distribution_enabled,selected_directories,consented_at,revoked_at').eq('podcast_id',id).maybeSingle(),
  db().from('podcast_distribution_submissions').select('podcast_id,directory,status,listing_url,submitted_at,last_checked_at,notes,updated_at').eq('podcast_id',id)
 ]);
 if(settingsResult.error)throw settingsResult.error;
 if(submissionsResult.error)throw submissionsResult.error;
 distributionSettings=settingsResult.data?[settingsResult.data]:[];
 distributionSubmissions=submissionsResult.data||[];
 const feed=show.rss_url||'https://cevylpnoexugwgygvtgu.supabase.co/functions/v1/podcast-rss-feed?show='+encodeURIComponent(show.slug||show.id);
 const rssPublished=items.filter(ep=>ep.status==='published'&&ep.is_published===true&&ep.is_active===true&&ep.access_level==='free');
  const isLikelyAudioCandidate=ep=>{
   if(ep.media_asset_id)return true;
   const raw=String(ep.rss_audio_url||ep.audio_url||'').trim();
   try{
    const parsed=new URL(raw),host=parsed.hostname.toLowerCase();
    if(parsed.protocol!=='https:')return false;
    const videoHosts=['youtube.com','youtu.be','vimeo.com','twitch.tv','dailymotion.com','dai.ly','tiktok.com','facebook.com','fb.watch','instagram.com','streamable.com'];
    return !videoHosts.some(domain=>host===domain||host.endsWith('.'+domain));
   }catch{return false}
  };
  const rssAudio=rssPublished.filter(isLikelyAudioCandidate);
 const missingDuration=rssAudio.filter(ep=>!Number(ep.duration_seconds)||Number(ep.duration_seconds)<=0);
 const videoOnly=rssPublished.filter(ep=>!rssAudio.includes(ep)&&!!(ep.video_url||ep.youtube_video_id));
 const unsupported=rssAudio.filter(ep=>!ep.rss_audio_url&&/\.(?:webm|wav|ogg)(?:[?#]|$)/i.test(String(ep.audio_url||'')));
 const rssChecks=[[!!String(show.description||'').trim(),'Show description is present','Add a clear public show description.'],[!!String(show.author_name||'').trim(),'Author / publisher name is present','Add an author or publisher name in show settings.'],[!!show.artwork_url,'Show artwork is available','Upload square show artwork in show settings.'],[!!String(show.language||'').trim(),'Show language is specified','Set the show language in show settings.'],[!!String(show.category||'').trim(),'Show category is specified','Choose a category in show settings.'],[rssAudio.length>0,'At least one published audio episode is available','Publish an episode with a hosted audio file; video-only episodes are not included in the audio RSS feed.']];
 const rssReady=rssChecks.filter(x=>x[0]).length;
 const metadataCandidates=rssAudio.filter(ep=>!Number(ep.duration_seconds)||!String(ep.description||'').trim()||(!ep.rss_audio_url&&/\.(?:webm|wav|ogg)(?:[?#]|$)/i.test(String(ep.audio_url||'')))||!!ep.rss_audio_url);
 const metadataRepair=metadataCandidates.length?'<section id="cr-episode-metadata-repair" class="cr-show-dashboard-section"><div class="eyebrow">CATALOG MAINTENANCE</div><h3>Bulk episode metadata repair</h3><p class="small">Fill in missing metadata and, where needed, upload a separate MP3 or M4A copy for podcast directories. Upload an already-converted file; CrowRules keeps the original episode recording unchanged. Publishing status and artwork are not changed.</p><form data-bulk-episode-metadata data-show-id="'+esc(id)+'" class="stack"><div class="cr-metadata-repair-list">'+metadataCandidates.map(ep=>'<article class="cr-show-episode cr-metadata-repair-item"><div><b>'+esc(ep.episode_number?'Episode '+ep.episode_number+' · ':'')+esc(ep.title)+'</b><p class="small">'+(Number(ep.duration_seconds)>0?'Duration already set':'Duration missing')+' · '+(String(ep.description||'').trim()?'Description present':'Description missing')+'</p></div><input type="hidden" name="episode_id" value="'+esc(ep.id)+'">'+(!Number(ep.duration_seconds)?'<div class="field"><label>Duration (seconds)</label><input id="duration_'+esc(ep.id)+'" type="number" name="duration_'+esc(ep.id)+'" min="1" max="86400" step="1" inputmode="numeric" placeholder="e.g. 1845"><button class="secondary" type="button" data-detect-episode-duration data-url="'+esc(ep.audio_url||'')+'" data-target="duration_'+esc(ep.id)+'">Detect from recording</button></div>':'')+(!String(ep.description||'').trim()?'<div class="field"><label>Episode description</label><textarea name="description_'+esc(ep.id)+'" maxlength="4000" rows="2" placeholder="Write a short summary for podcast apps"></textarea></div>':'')+((!ep.rss_audio_url&&/\.(?:webm|wav|ogg)(?:[?#]|$)/i.test(String(ep.audio_url||'')))||!!ep.rss_audio_url?'<div class="field"><label>'+(ep.rss_audio_url?'Replace alternate podcast audio copy (MP3 or M4A)':'Separate podcast audio copy (MP3 or M4A)')+'</label>'+(ep.rss_audio_url?'<p class="small">An alternate RSS audio copy is already attached. Choose a new MP3/M4A file only if you want to replace it.</p>':'')+'<input type="file" name="rss_audio_file_'+esc(ep.id)+'" accept=".mp3,.m4a,audio/mpeg,audio/mp4"><p class="small">'+(ep.rss_audio_url?'The current alternate remains active unless the replacement upload succeeds.':'Upload an MP3/M4A copy. The original recording remains available on the episode page.')+'</p></div>':'')+'</article>').join('')+'</div><div class="form-message" data-bulk-metadata-message></div><div class="actions"><button class="primary" type="submit">Save metadata updates</button></div></form></section>':'<section id="cr-episode-metadata-repair" class="cr-show-dashboard-section"><div class="eyebrow">CATALOG MAINTENANCE</div><h3>Episode metadata</h3><p class="small">No missing duration or episode description fields were found in eligible published audio episodes.</p></section>';
 const rssReadiness='<section id="cr-show-rss-readiness" class="cr-show-dashboard-section cr-rss-readiness"><div class="eyebrow">PRE-SUBMISSION CHECK</div><h3>RSS feed readiness</h3><p class="small">A practical check of the show details and published catalog used by the CrowRules RSS feed. This is a preparation aid, not a guarantee of acceptance by Apple, Spotify or another directory.</p><div class="cr-show-dashboard-stats"><article><strong>'+rssReady+'/'+rssChecks.length+'</strong><span>Core checks passed</span></article><article><strong>'+rssAudio.length+'</strong><span>Potential audio items</span></article><article><strong>'+missingDuration.length+'</strong><span>Missing durations</span></article><article><strong>'+videoOnly.length+'</strong><span>Video-only items excluded</span></article></div><ul class="cr-rss-checklist">'+rssChecks.map(x=>'<li class="'+(x[0]?'is-ready':'is-warning')+'"><b>'+(x[0]?'✓ ':'! ')+esc(x[1])+'</b>'+(x[0]?'':'<span>'+esc(x[2])+'</span>')+'</li>').join('')+'</ul>'+(missingDuration.length?'<p class="small"><b>Duration review:</b> '+missingDuration.length+' published audio item(s) are missing duration metadata. Replacing the media file in the episode editor will recalculate it.</p>':'')+(unsupported.length?'<p class="small"><b>Format review:</b> '+unsupported.length+' audio item(s) use WebM, WAV or OGG. Some directories may prefer MP3 or M4A; consider providing a widely supported format.</p>':'')+(videoOnly.length?'<p class="small"><b>Video catalog:</b> '+videoOnly.length+' video-only item(s) are not audio enclosures in the podcast RSS feed.</p>':'')+'<p class="small">Audio candidates are checked against show publishing rules and common video-host URLs. The feed service also checks each remote file’s actual content type before including it. Directory-specific requirements can change; verify the live feed before submission.</p></section>';
 const groups=seasons.length?seasons.map(season=>{const list=items.filter(ep=>Number(ep.season_number??1)===season);return '<section class="cr-show-season" id="cr-season-'+season+'"><div class="row"><div><div class="eyebrow">SEASON '+season+'</div><h3>'+list.length+' '+(list.length===1?'episode':'episodes')+'</h3></div><button class="secondary" type="button" data-new-show-episode="'+id+'" data-season="'+season+'">Add to season</button></div>'+(list.length?list.map(ep=>'<article class="cr-show-episode"><div><b>'+esc(ep.episode_number?'Episode '+ep.episode_number+' · ':'')+esc(ep.title)+'</b><p class="small">'+(ep.is_published||ep.status==='published'?'Published':'Draft')+' · '+Number(ep.total_plays||ep.play_count||0).toLocaleString()+' plays</p></div><button class="secondary" type="button" data-edit-episode="'+ep.id+'">Edit episode</button></article>').join(''):'<p class="small">No episodes in this season yet.</p>')+'</section>'}).join(''):'<div class="cr-show-empty">No seasons yet. Create your first episode and assign it to Season 1.</div>';
 const panel=document.createElement('section');panel.className='panel cr-show-dashboard';panel.dataset.showDashboard='';
 panel.innerHTML='<div class="row cr-show-dashboard-head"><div><div class="eyebrow">CROWRULES CREATOR STUDIO · SHOW MANAGEMENT</div><h2>'+esc(show.title)+'</h2><p class="muted">'+esc(show.category||'Podcast')+' · '+(show.status==='published'?'Published':'Draft')+'</p></div><button class="secondary" type="button" data-close-show-dashboard>Close dashboard</button></div><div class="cr-show-dashboard-stats"><article><strong>'+items.length+'</strong><span>Total episodes</span></article><article><strong>'+published.length+'</strong><span>Published episodes</span></article><article><strong>'+seasons.length+'</strong><span>Seasons</span></article><article><strong>'+Number(show.total_plays||plays).toLocaleString()+'</strong><span>Show plays</span></article></div><nav class="cr-show-dashboard-nav"><a href="#cr-show-seasons">Seasons & episodes</a><a href="#cr-episode-metadata-repair">Metadata repair</a><a href="#cr-show-rss-readiness">RSS readiness</a><a href="#cr-show-rss">RSS distribution</a><a href="#cr-show-settings">Show settings</a><a href="../studio/analytics/">Creator Pulse analytics ↗</a></nav><section id="cr-show-seasons" class="cr-show-dashboard-section"><div class="row"><div><div class="eyebrow">YOUR CATALOG</div><h3>Seasons & episodes</h3><p class="small">Episodes are organized by their season and episode numbers.</p></div><button class="primary" type="button" data-new-show-episode="'+id+'" data-season="1">Create episode</button></div>'+groups+'</section>'+metadataRepair+rssReadiness+'<section id="cr-show-rss" class="cr-show-dashboard-section"><div class="eyebrow">DISTRIBUTION</div><h3>Your show RSS feed</h3><p class="small">Share this feed with podcast directories. New published episodes are delivered through the feed automatically.</p><div class="cr-show-feed-row"><input readonly value="'+esc(feed)+'" aria-label="Show RSS feed URL"><button class="secondary" type="button" data-copy-show-feed="'+esc(feed)+'">Copy feed URL</button></div><p><a href="'+esc(feed)+'" target="_blank" rel="noopener noreferrer">Open RSS feed ↗</a> · <a href="../rss/">Distribution center & directory guidance ↗</a></p><p class="small">Directory approvals and listing status are managed by each directory. CrowRules does not automatically submit or approve directory listings.</p></section><section id="cr-show-settings" class="cr-show-dashboard-section"><div class="eyebrow">SHOW CONTROL</div><h3>Show settings</h3><p class="small">Update your show identity, artwork, description, category and publishing status.</p><button class="primary" type="button" data-dashboard-edit-show="'+id+'">Open show settings</button></section>';
 host.appendChild(panel);panel.scrollIntoView({behavior:'smooth',block:'start'});
}
async function inspectPodcastArtwork(file){
 if(!file?.size)return null;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Artwork must be a JPG, PNG or WebP image.');
 if(file.size>10*1024*1024)throw Error('Artwork must be 10 MB or smaller.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('The selected artwork could not be read as an image.'));image.src=url});
  const {naturalWidth:width,naturalHeight:height}=image;
  if(width!==height)throw Error('Podcast show artwork must be square. Your image is '+width+' × '+height+'.');
  if(width<1400||height<1400||width>3000||height>3000)throw Error('For major podcast directories, artwork must be between 1400 × 1400 and 3000 × 3000 pixels. Your image is '+width+' × '+height+'.');
  return {width,height,type:file.type};
 }finally{URL.revokeObjectURL(url)}
}
async function openShowEditor(id){
 const host=$('[data-studio]'),show=shows.find(item=>item.id===id);if(!host||!show)throw Error('Show not found in your creator workspace.');
 const prior=$('[data-show-editor]',host);if(prior)prior.remove();
 const panel=document.createElement('section');panel.className='panel cr-show-editor';panel.dataset.showEditor='';
 panel.innerHTML='<div class="row"><div><div class="eyebrow">SHOW MANAGEMENT</div><h2>Edit your show</h2><p class="muted">Manage the complete public identity and publishing status of this show.</p></div><button class="secondary" type="button" data-close-show-editor>Close</button></div><form data-edit-show-form data-id="'+esc(show.id)+'" class="stack"><div class="cr-show-editor-artwork"><div class="art">'+(show.artwork_url?'<img data-show-art-preview src="'+esc(show.artwork_url)+'" alt="Current show artwork">':'<span data-show-art-placeholder>CR</span>')+'</div><div class="field"><label>Show artwork</label><input name="artwork" type="file" accept="image/jpeg,image/png,image/webp"><p class="small">Upload a new square JPG, PNG or WebP image. Leave blank to keep the current artwork.</p><label class="check-row"><input type="checkbox" name="remove_artwork"> Remove current artwork</label></div></div><div class="field"><label>Show title</label><input name="title" maxlength="150" required value="'+esc(show.title)+'"></div><div class="form-grid"><div class="field"><label>Category</label><input name="category" maxlength="80" value="'+esc(show.category||'Podcast')+'"></div><div class="field"><label>Publishing status</label><select name="status"><option value="draft" '+(show.status==='draft'?'selected':'')+'>Draft · hidden from public listings</option><option value="published" '+(show.status==='published'?'selected':'')+'>Published · visible to listeners</option></select></div></div><div class="form-grid"><div class="field"><label>Author / publisher name</label><input name="author_name" maxlength="160" value="'+esc(show.author_name||'')+'" placeholder="Host or publishing company"></div><div class="field"><label>Language code</label><input name="language" maxlength="12" value="'+esc(show.language||'en-us')+'" placeholder="en-us" required><p class="small">Use a valid language code such as en-us or en-gb.</p></div></div><div class="field"><label>Subcategory (optional)</label><input name="subcategory" maxlength="80" value="'+esc(show.subcategory||'')+'" placeholder="A more specific topic"></div><div class="field"><label>Copyright notice (optional)</label><input name="copyright" maxlength="200" value="'+esc(show.copyright||'')+'" placeholder="© 2027 Your name or company"></div><label class="check-row"><input type="checkbox" name="explicit_content" '+(show.explicit_content?'checked':'')+'> This show contains explicit content</label><div class="field"><label>Show description</label><textarea name="description" maxlength="2000" required>'+esc(show.description||'')+'</textarea><p class="small">This description appears on your public show page and helps listeners understand what your podcast is about.</p></div><div class="field"><label>Website URL (optional)</label><input name="website_url" type="url" inputmode="url" maxlength="500" placeholder="https://yourwebsite.com" value="'+esc(show.website_url||'')+'"><p class="small">Add or change the website linked from your public show page. Leave blank to remove the website link.</p></div><div class="field"><label>Public show address</label><input value="'+esc(show.slug||'')+'" readonly><p class="small">The show address is kept stable so existing RSS feed links and bookmarks are not broken.</p></div><div class="form-message" data-show-edit-message></div><div class="actions"><button class="primary" type="submit">Save all show changes</button><button class="secondary" type="button" data-close-show-editor>Cancel</button></div></form>';
 host.appendChild(panel);panel.scrollIntoView({behavior:'smooth',block:'start'});
 const file=panel.querySelector('[name="artwork"]');file.addEventListener('change',()=>{const chosen=file.files?.[0];if(!chosen)return;if(!['image/jpeg','image/png','image/webp'].includes(chosen.type)){file.value='';msg(panel.querySelector('[data-show-edit-message]'),'Choose a JPG, PNG or WebP image.',true);return}const url=URL.createObjectURL(chosen);let img=panel.querySelector('[data-show-art-preview]');if(!img){img=document.createElement('img');img.dataset.showArtPreview='';panel.querySelector('.cr-show-editor-artwork .art').replaceChildren(img)}img.src=url;img.alt='New show artwork preview'});
}
async function saveShowEdit(form){
 const id=form.dataset.id,show=shows.find(item=>item.id===id);if(!show)throw Error('This show is no longer available in your creator workspace.');
 const fd=new FormData(form),title=String(fd.get('title')||'').trim(),category=String(fd.get('category')||'').trim()||'Podcast',description=String(fd.get('description')||'').trim(),authorName=String(fd.get('author_name')||'').trim(),language=String(fd.get('language')||'en-us').trim(),subcategory=String(fd.get('subcategory')||'').trim(),copyright=String(fd.get('copyright')||'').trim(),explicitContent=fd.get('explicit_content')==='on',websiteRaw=String(fd.get('website_url')||'').trim(),status=String(fd.get('status')||'draft'),file=fd.get('artwork'),removeArtwork=fd.get('remove_artwork')==='on';
 if(!title)throw Error('Show title is required.');if(!description)throw Error('Show description is required.');
 if(!['draft','published'].includes(status))throw Error('Choose a valid publishing status.');
 let websiteUrl=null;if(websiteRaw){let parsed;try{parsed=new URL(websiteRaw)}catch{throw Error('Enter a complete website address, such as https://example.com.')}if(!['http:','https:'].includes(parsed.protocol))throw Error('Website URL must begin with http:// or https://.');websiteUrl=parsed.href;}
 if(file?.size)await inspectPodcastArtwork(file);
 if(status==='published'&&file?.size&&!['image/jpeg','image/png'].includes(file.type))throw Error('For directory-ready published shows, use JPG or PNG artwork. WebP remains available for draft previews.');
 if(!language)throw Error('Choose a show language.');
 let artworkUrl=removeArtwork?null:show.artwork_url||null,uploadedPath=null;
 if(file?.size){uploadedPath=user.id+'/shows/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const up=await db().storage.from('cr-podcast-artwork').upload(uploadedPath,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;artworkUrl=db().storage.from('cr-podcast-artwork').getPublicUrl(uploadedPath).data.publicUrl}
 const patch={title,category,subcategory:subcategory||null,description,author_name:authorName||null,language,copyright:copyright||null,explicit_content:explicitContent,website_url:websiteUrl,artwork_url:artworkUrl,status};
 if(status==='published'&&show.status!=='published')patch.published_at=new Date().toISOString();
 const {data,error}=await db().from('podcasts').update(patch).eq('id',id).eq('creator_id',creatorId).select('id').maybeSingle();
 if(error){if(uploadedPath)await db().storage.from('cr-podcast-artwork').remove([uploadedPath]);throw error}
 if(!data){if(uploadedPath)await db().storage.from('cr-podcast-artwork').remove([uploadedPath]);throw Error('The show could not be updated. Check that you still have creator access to it.')}
 await studio();msg($('[data-studio-message]'),'Show updated. Your title, author, language, copyright, description, website URL, artwork and publishing status have been saved.');
}
async function ensureShowPublished(podcastId){
 const show=shows.find(item=>item.id===podcastId);if(!show)throw Error('Choose one of your shows.');
 if(show.status==='published')return;
 const {error}=await db().from('podcasts').update({status:'published',published_at:new Date().toISOString()}).eq('id',podcastId).eq('creator_id',creatorId);
 if(error)throw error;show.status='published';
}

async function removePodcastStorageObject(publicUrl,allowedBuckets=['crowrules-podcast-published','cr-podcast-artwork']){
 if(!publicUrl)return false;
 try{
  const parsed=new URL(publicUrl),marker='/storage/v1/object/public/',pos=parsed.pathname.indexOf(marker);
  if(pos<0||!parsed.hostname.endsWith('.supabase.co'))return false;
  const parts=parsed.pathname.slice(pos+marker.length).split('/'),bucket=decodeURIComponent(parts.shift()),key=parts.map(decodeURIComponent).join('/');
  if(!allowedBuckets.includes(bucket)||!key)return false;
  const {error}=await db().storage.from(bucket).remove([key]);
  if(error){console.warn('Podcast media cleanup needs review:',error.message);return false}
  return true;
 }catch(error){console.warn('Podcast media cleanup skipped:',error);return false}
}
async function uploadEpisodeArtwork(file,podcastId){
 if(!file?.size)return null;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type||''))throw Error('Episode artwork must be a JPG, PNG, or WebP image.');
 if(file.size>10*1024*1024)throw Error('Episode artwork must be 10 MB or smaller.');
 const name=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
 const path=user.id+'/'+podcastId+'/episode-artwork/'+crypto.randomUUID()+'-'+name;
 const {error}=await db().storage.from('cr-podcast-artwork').upload(path,file,{contentType:file.type,upsert:false});
 if(error)throw error;
 return {url:db().storage.from('cr-podcast-artwork').getPublicUrl(path).data.publicUrl,path};
}
async function readMediaDuration(file){
 if(!file?.size)return null;
 const url=URL.createObjectURL(file),media=document.createElement(/^video\//i.test(file.type||'')?'video':'audio');
 return await new Promise(resolve=>{
  let settled=false;
  const finish=value=>{if(settled)return;settled=true;media.removeAttribute('src');media.load?.();URL.revokeObjectURL(url);resolve(Number.isFinite(value)&&value>0?Math.round(value):null)};
  const timer=setTimeout(()=>finish(null),12000);
  media.preload='metadata';
  media.onloadedmetadata=()=>{clearTimeout(timer);finish(media.duration)};
  media.onerror=()=>{clearTimeout(timer);finish(null)};
  media.src=url;
 });
}
async function createEpisode(form){
 const fd=new FormData(form),audioFile=fd.get('audio'),videoFile=fd.get('video'),artworkFile=fd.get('artwork'),useYoutubeThumbnail=fd.get('use_youtube_thumbnail')==='on',podcastId=String(fd.get('podcast_id')),title=String(fd.get('title')).trim(),youtubeUrl=String(fd.get('youtube_url')||'').trim(),videoId=youtubeId(youtubeUrl);
 if(!title)throw Error('Episode title is required.');
 if(!audioFile?.size&&!videoFile?.size&&!videoId)throw Error('Add an audio file, a video file, or a valid YouTube URL.');
 if(audioFile?.size&&videoFile?.size)throw Error('Choose either an audio file or a video file for this episode. You can also add a YouTube link.');
 if(videoFile?.size&&videoId)throw Error('Choose either a hosted video file or a YouTube link, not both.');
 if(youtubeUrl&&!videoId)throw Error('That YouTube URL is not recognized. Paste a standard YouTube, youtu.be, Shorts, or live URL.');
 const file=videoFile?.size?videoFile:audioFile;
 if(file?.size>50*1024*1024*1024)throw Error('Media file must be 50 GB or smaller.');
 if(!shows.some(s=>s.id===podcastId))throw Error('Choose one of your shows.');
 const publishStatus=String(fd.get('publish_status')||'draft');if(!['draft','published'].includes(publishStatus))throw Error('Choose whether to save this episode as a draft or publish it.');
 const isVideo=!!videoFile?.size;let mediaUrl=null,path=null,uploadedArtwork=null;
 const durationSeconds=file?.size?await readMediaDuration(file):null;
 try{
  uploadedArtwork=artworkFile?.size?await uploadEpisodeArtwork(artworkFile,podcastId):null;
  if(file?.size){path=user.id+'/'+podcastId+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');mediaUrl=await uploadPodcastMedia(path,file,(sent,total)=>msg($('[data-episode-message]',form),'Uploading '+Math.round(sent/total*100)+'%'))}
  const youtubeArtwork=(!uploadedArtwork&&useYoutubeThumbnail&&videoId)?'https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg':null,shareArtwork=uploadedArtwork?.url||youtubeArtwork;
  const row={podcast_id:podcastId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),description:String(fd.get('description')||'').trim(),season_number:Number(fd.get('season_number')||1),episode_number:fd.get('episode_number')?Number(fd.get('episode_number')):null,audio_url:isVideo?null:mediaUrl,video_url:videoId?youtubeUrl:(isVideo?mediaUrl:null),youtube_video_id:videoId,duration_seconds:durationSeconds,artwork_url:shareArtwork,thumbnail_url:shareArtwork,status:publishStatus,is_published:publishStatus==='published',is_active:publishStatus==='published',production_stage:publishStatus==='published'?'published':'editing',published_at:publishStatus==='published'?new Date().toISOString():null,access_level:'free'};
  if(publishStatus==='published')await ensureShowPublished(podcastId);
  const {error}=await db().from('podcast_episodes').insert(row);if(error)throw error;
 }catch(error){
  const cleanup=[];
  if(path)cleanup.push(db().storage.from('crowrules-podcast-published').remove([path]));
  if(uploadedArtwork?.path)cleanup.push(db().storage.from('cr-podcast-artwork').remove([uploadedArtwork.path]));
  const results=await Promise.allSettled(cleanup);
  results.forEach(result=>{if(result.status==='rejected'||result.value?.error)console.warn('Episode upload cleanup needs review:',result.status==='rejected'?result.reason:result.value.error)});
  throw error;
 }
 await studio();msg($('[data-studio-message]'),publishStatus==='published'?'Episode published successfully to '+(shows.find(s=>s.id===podcastId)?.title||'your selected show')+'. It is now available to listeners.':'Episode saved as a draft. It is not visible to listeners. Publish it when it is ready.');
}

async function detectRemoteMediaDuration(url){
 if(!url)throw Error('This episode has no direct audio file URL to inspect.');
 const parsed=new URL(url,location.href);
 if(parsed.protocol!=='https:'&&parsed.origin!==location.origin)throw Error('Only secure media URLs can be inspected.');
 return await new Promise((resolve,reject)=>{
  const media=document.createElement('audio');let settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;media.removeAttribute('src');media.load();error?reject(error):resolve(value)};
  const timeout=setTimeout(()=>finish(Error('The recording duration could not be read. Enter it manually or check the original file.')),18000);
  media.preload='metadata';
  media.onloadedmetadata=()=>{clearTimeout(timeout);const seconds=Math.round(media.duration);if(!Number.isFinite(seconds)||seconds<1||seconds>86400)return finish(Error('The recording returned an invalid duration. Enter it manually.'));finish(null,seconds)};
  media.onerror=()=>{clearTimeout(timeout);finish(Error('Your browser could not read this recording’s duration. Enter it manually; the original file was not changed.'))};
  media.src=parsed.href;media.load();
 });
}

async function saveBulkEpisodeMetadata(form){
 const showId=form.dataset.showId,fd=new FormData(form),ids=fd.getAll('episode_id');
 if(!showId||!ids.length)throw Error('No episode metadata rows were found.');
 const updates=[];
 for(const id of ids){
  const patch={updated_at:new Date().toISOString()};
  const duration=String(fd.get('duration_'+id)||'').trim();
  const description=String(fd.get('description_'+id)||'').trim();
  const alternate=fd.get('rss_audio_file_'+id);
  if(duration){const seconds=Number(duration);if(!Number.isInteger(seconds)||seconds<1||seconds>86400)throw Error('Enter each duration as whole seconds between 1 and 86,400.');patch.duration_seconds=seconds;}
  if(description)patch.description=description;
  if(alternate?.size){
   const ext=String(alternate.name||'').split('.').pop().toLowerCase();
   if(!['mp3','m4a'].includes(ext)||!(alternate.type==='audio/mpeg'||alternate.type==='audio/mp4'||alternate.type==='audio/x-m4a'||alternate.type==='application/octet-stream'||!alternate.type))throw Error('Alternate podcast audio must be an MP3 or M4A file.');
   if(alternate.size>2*1024*1024*1024)throw Error('The alternate audio file must be 2 GB or smaller.');
   patch.__rss_audio_file=alternate;
  }
  if(Object.keys(patch).length>1)updates.push({id,patch});
 }
 if(!updates.length)throw Error('Enter metadata or choose an MP3/M4A alternate audio file before saving.');
 let saved=0;
 for(const item of updates){
  const patch={...item.patch};delete patch.__rss_audio_file;let uploadedPath=null;
  try{
   if(item.patch.__rss_audio_file){
    const originalFile=item.patch.__rss_audio_file;
    const ext=String(originalFile.name||'').split('.').pop().toLowerCase();
    const canonicalType=ext==='mp3'?'audio/mpeg':ext==='m4a'?'audio/mp4':'';
    if(!canonicalType)throw Error('Alternate podcast audio must use an MP3 or M4A file extension.');
    const file=new File([originalFile],originalFile.name,{type:canonicalType,lastModified:originalFile.lastModified||Date.now()});
    uploadedPath=user.id+'/'+showId+'/'+crypto.randomUUID()+'-rss-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    patch.rss_audio_url=await uploadPodcastMedia(uploadedPath,file);
   }
   const result=await db().from('podcast_episodes').update(patch).eq('id',item.id).eq('podcast_id',showId).select('id');
   if(result.error)throw result.error;
   if(!result.data?.length)throw Error('An episode could not be updated. Check your creator permissions and try again.');
   saved++;
  }catch(error){
   if(uploadedPath){const cleanup=await db().storage.from('crowrules-podcast-published').remove([uploadedPath]);if(cleanup.error)console.warn('Alternate audio upload cleanup needs review:',cleanup.error);}
   throw error;
  }
 }
 await openShowDashboard(showId);
 const notice=$('[data-studio-message]');if(notice)msg(notice,saved+' episode '+(saved===1?'was':'were')+' updated. Original recordings and publishing status were preserved.');
}

function episodeHasRssAudio(episode){
 const candidates=[episode?.rss_audio_url,episode?.audio_url].filter(Boolean);
 if(episode?.media_asset_id)return true;
 return candidates.some(value=>{
  try{
   const url=new URL(value);
   if(url.protocol!=='https:')return false;
   const host=url.hostname.toLowerCase();
   if(host==='youtube.com'||host.endsWith('.youtube.com')||host==='youtu.be'||host.endsWith('.youtu.be')||host==='vimeo.com'||host.endsWith('.vimeo.com')||host==='twitch.tv'||host.endsWith('.twitch.tv')||host==='facebook.com'||host.endsWith('.facebook.com')||host==='instagram.com'||host.endsWith('.instagram.com')||host==='tiktok.com'||host.endsWith('.tiktok.com'))return false;
   return !/\\.(mp4|m4v|mov|webm)(?:$|[?#])/i.test(url.pathname+url.search);
  }catch{return false}
 });
}
async function openEpisodeEditor(id){
 const host=$('[data-studio]');if(!host)return;
 const q=await db().from('podcast_episodes').select('id,podcast_id,title,description,status,is_published,is_active,published_at,season_number,episode_number,audio_url,rss_audio_url,media_asset_id,duration_seconds,video_url,youtube_video_id,artwork_url,thumbnail_url,show_notes,transcript,chapters,is_explicit,tags').eq('id',id).maybeSingle();
 if(q.error)throw q.error;if(!q.data)throw Error('Episode not found or you do not have permission to edit it.');
 const e=q.data;
 const chapterText=(Array.isArray(e.chapters)?e.chapters:[]).map(ch=>{const n=Number(ch.start_time??ch.start??0),h=Math.floor(n/3600),m=Math.floor((n%3600)/60),s=Math.floor(n%60);return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+' | '+String(ch.title||'Chapter')}).join('\n');
 let panel=$('[data-episode-editor]',host);if(panel)panel.remove();
 host.insertAdjacentHTML('beforeend',`<section class="panel episode-editor" data-episode-editor><div class="row"><div><div class="eyebrow">Episode editor</div><h2>Edit episode</h2></div><button class="secondary" type="button" data-close-editor>Close</button></div><form data-edit-episode-form data-id="${esc(e.id)}" class="stack"><div class="field"><label>Episode title</label><input name="title" maxlength="180" required value="${esc(e.title)}"></div><div class="field"><label>Publishing status</label><select name="publish_status"><option value="draft" ${e.status==='draft'?'selected':''}>Draft · hidden from listeners</option><option value="published" ${e.status==='published'?'selected':''}>Published · available to listeners</option><option value="archived" ${e.status==='archived'?'selected':''}>Archived · removed from public listings</option></select><p class="small">Changing a draft to Published makes it available to listeners immediately. Episodes without a supported audio file can still be published as video, but they will not appear in the public audio RSS feed.</p></div><div class="field"><label>Description</label><textarea name="description" maxlength="4000">${esc(e.description||'')}</textarea></div><div class="form-grid"><div class="field"><label>Season</label><input name="season_number" type="number" min="0" value="${esc(e.season_number??1)}"></div><div class="field"><label>Episode number</label><input name="episode_number" type="number" min="1" value="${esc(e.episode_number??'')}"></div></div><div class="field"><label>YouTube or hosted video URL</label><input name="youtube_url" type="url" value="${esc(e.video_url||'')}" placeholder="YouTube link or hosted MP4/WebM URL"></div><div class="field"><label>Replace audio file (optional)</label><input name="audio" type="file" accept="audio/*"><p class="small">Leave blank to keep the current audio.</p></div><div class="field"><label>Replace video file (optional)</label><input name="video" type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v"><p class="small">Leave blank to keep the current video.</p></div><div class="field cr-episode-artwork-field"><label>Episode share image</label><input name="artwork" type="file" accept="image/jpeg,image/png,image/webp"><p class="small">Upload a custom share image (JPG, PNG or WebP; 10 MB max). Leave blank to keep the current image.</p><label class="check-row"><input type="checkbox" name="use_youtube_thumbnail" ${((e.artwork_url||e.thumbnail_url)===('https://i.ytimg.com/vi/'+youtubeId(e.youtube_video_id||e.video_url)+'/hqdefault.jpg')||(!(e.artwork_url||e.thumbnail_url)&&!!youtubeId(e.youtube_video_id||e.video_url)))?'checked':''}> Use the YouTube thumbnail automatically</label>${(e.artwork_url||e.thumbnail_url)?'<div class="cr-episode-artwork-preview"><img src="'+esc(e.artwork_url||e.thumbnail_url)+'" alt="Current episode share artwork"></div>':''}</div><div class="field"><label>Show notes</label><textarea name="show_notes" maxlength="12000">${esc(e.show_notes||'')}</textarea></div><div class="field"><label>Transcript</label><textarea name="transcript" maxlength="100000">${esc(e.transcript||'')}</textarea></div><div class="field"><label>Episode chapters</label><textarea name="chapters" rows="5" maxlength="12000" placeholder="00:00:00 | Introduction&#10;00:02:15 | Main topic">${esc(chapterText)}</textarea><p class="small">Optional. One chapter per line: HH:MM:SS | Chapter title. Use timestamps from the actual recording.</p></div><label class="check-row"><input type="checkbox" name="is_explicit" ${e.is_explicit?'checked':''}> Contains explicit content</label><div class="form-message" data-edit-message></div><div class="actions"><button class="primary">Save episode changes</button></div></form></section>`);

 panel=$('[data-episode-editor]',host);panel.scrollIntoView({behavior:'smooth',block:'start'});
}
async function saveEpisodeEdit(form){
 const id=form.dataset.id,fd=new FormData(form),title=String(fd.get('title')||'').trim(),youtubeUrl=String(fd.get('youtube_url')||'').trim(),videoId=youtubeId(youtubeUrl),audioFile=fd.get('audio'),videoFile=fd.get('video'),artworkFile=fd.get('artwork'),useYoutubeThumbnail=fd.get('use_youtube_thumbnail')==='on';
 const file=videoFile?.size?videoFile:audioFile;
 if(audioFile?.size&&videoFile?.size)throw Error('Replace either audio or video in one save, not both.');
 if(youtubeUrl&&!videoId&&!/^https:\/\//i.test(youtubeUrl))throw Error('Enter a valid YouTube URL or secure hosted video URL.');
 if(!title)throw Error('Episode title is required.');
 if(youtubeUrl&&!videoId&&!/^https:\/\//i.test(youtubeUrl))throw Error('Enter a valid YouTube URL or secure hosted video URL.');
 const season=Number(fd.get('season_number')||0),number=fd.get('episode_number')?Number(fd.get('episode_number')):null;
 if(!Number.isInteger(season)||season<0|| (number!==null&&(!Number.isInteger(number)||number<1)))throw Error('Season and episode numbers must be valid whole numbers.');
 const publishStatus=String(fd.get('publish_status')||'draft');if(!['draft','published','archived'].includes(publishStatus))throw Error('Choose a valid episode publishing status.');const chapterRows=String(fd.get('chapters')||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);const chapters=chapterRows.map((line,index)=>{const split=line.indexOf('|');if(split<0)throw Error('Chapter '+(index+1)+' must use HH:MM:SS | Chapter title.');const stamp=line.slice(0,split).trim(),title=line.slice(split+1).trim(),parts=stamp.split(':');if(!title||title.length>200||![2,3].includes(parts.length)||parts.some(part=>!/^\d+$/.test(part)))throw Error('Chapter '+(index+1)+' needs a valid timestamp and a title of 1–200 characters.');const nums=parts.map(Number);if((parts.length===3&&(nums[1]>59||nums[2]>59))||(parts.length===2&&nums[1]>59))throw Error('Chapter '+(index+1)+' has an invalid timestamp.');return {start_time:parts.length===3?nums[0]*3600+nums[1]*60+nums[2]:nums[0]*60+nums[1],title}});if(chapters.some((ch,i)=>i>0&&ch.start_time<=chapters[i-1].start_time))throw Error('Chapter timestamps must be in strictly increasing order.');
 const patch={title,description:String(fd.get('description')||'').trim(),status:publishStatus,is_published:publishStatus==='published',is_active:publishStatus==='published',production_stage:publishStatus==='published'?'published':publishStatus==='archived'?'review':'editing',published_at:publishStatus==='published'?new Date().toISOString():null,season_number:season,episode_number:number,video_url:youtubeUrl||null,youtube_video_id:videoId,show_notes:String(fd.get('show_notes')||'').trim()||null,transcript:String(fd.get('transcript')||'').trim()||null,chapters,is_explicit:fd.get('is_explicit')==='on',updated_at:new Date().toISOString()};
 let uploadedPath=null,uploadedArtworkPath=null,previousEpisode=null;
 try{
  const previous=await db().from('podcast_episodes').select('podcast_id,audio_url,rss_audio_url,media_asset_id,duration_seconds,video_url,artwork_url,thumbnail_url').eq('id',id).maybeSingle();if(previous.error)throw previous.error;if(!previous.data)throw Error('Episode not found.');previousEpisode=previous.data;
  if(publishStatus==='published')await ensureShowPublished(previousEpisode.podcast_id);
  if(artworkFile?.size){const uploaded=await uploadEpisodeArtwork(artworkFile,previousEpisode.podcast_id);uploadedArtworkPath=uploaded.path;patch.artwork_url=uploaded.url;patch.thumbnail_url=uploaded.url}else if(useYoutubeThumbnail){if(!videoId)throw Error('Add a valid YouTube URL to use its thumbnail, or upload a custom episode image.');const imageUrl='https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg';patch.artwork_url=imageUrl;patch.thumbnail_url=imageUrl}
  if(file?.size){
   patch.duration_seconds=await readMediaDuration(file);
   if(file.size>50*1024*1024*1024)throw Error('Media file must be 50 GB or smaller.');
   uploadedPath=user.id+'/'+previousEpisode.podcast_id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
   const mediaUrl=await uploadPodcastMedia(uploadedPath,file);
   if(videoFile?.size){patch.video_url=mediaUrl;patch.youtube_video_id=null}else{patch.audio_url=mediaUrl}
  }
  const {error}=await db().from('podcast_episodes').update(patch).eq('id',id);if(error)throw error;
  const latest=await db().from('podcast_episodes').select('audio_url,video_url,artwork_url,thumbnail_url').eq('id',id).maybeSingle();
  if(latest.error)console.warn('Episode saved, but current media references could not be refreshed for cleanup:',latest.error.message);
  else if(previousEpisode){
   const current=latest.data||{};
   for(const previousUrl of [previousEpisode.audio_url,previousEpisode.video_url])if(previousUrl&&previousUrl!==current.audio_url&&previousUrl!==current.video_url)await removePodcastStorageObject(previousUrl,['crowrules-podcast-published']);
   for(const previousUrl of [previousEpisode.artwork_url,previousEpisode.thumbnail_url])if(previousUrl&&previousUrl!==current.artwork_url&&previousUrl!==current.thumbnail_url)await removePodcastStorageObject(previousUrl,['cr-podcast-artwork']);
  }
 }catch(error){
  const cleanup=[];
  if(uploadedPath)cleanup.push(db().storage.from('crowrules-podcast-published').remove([uploadedPath]));
  if(uploadedArtworkPath)cleanup.push(db().storage.from('cr-podcast-artwork').remove([uploadedArtworkPath]));
  const results=await Promise.allSettled(cleanup);
  results.forEach(result=>{if(result.status==='rejected'||result.value?.error)console.warn('Episode edit upload cleanup needs review:',result.status==='rejected'?result.reason:result.value.error)});
  throw error;
 }
 await studio();const rssReady=episodeHasRssAudio({audio_url:patch.audio_url??previousEpisode?.audio_url,rss_audio_url:patch.rss_audio_url??previousEpisode?.rss_audio_url,media_asset_id:patch.media_asset_id??previousEpisode?.media_asset_id});const durationKnown=Number(patch.duration_seconds??previousEpisode?.duration_seconds)>0;const baseMessage=publishStatus==='published'?'Episode updated and published. It is available to listeners.':publishStatus==='archived'?'Episode archived and removed from public listings.':'Episode updated and saved as a draft. It is hidden from listeners.';msg($('[data-studio-message]'),baseMessage+(publishStatus==='published'&&!rssReady?' This episode has no supported audio enclosure and will not be included in the audio RSS feed.':publishStatus==='published'&&!durationKnown?' Audio duration is not recorded; no duration has been invented.':''));
}

function setRecordStatus(text,isError=false){const el=$('[data-record-status]');if(el){el.textContent=text;el.classList.toggle('error',isError)}}
function updateRecordClock(){const total=recordingElapsed+(mediaRecorder&&mediaRecorder.state==='recording'?(Date.now()-recordingStartedAt):0);const sec=Math.floor(total/1000),m=String(Math.floor(sec/60)).padStart(2,'0'),s=String(sec%60).padStart(2,'0');const clock=$('[data-record-clock]');if(clock)clock.textContent=m+':'+s}
function releaseRecordingStream(){if(recordingStream){recordingStream.getTracks().forEach(t=>t.stop());recordingStream=null}}
async function startRecording(){
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('This browser does not support in-browser recording. Try a current version of Chrome, Edge, or Firefox over HTTPS.');
 if(mediaRecorder&&mediaRecorder.state!=='inactive')throw Error('A recording is already in progress.');
 recordingChunks=[];recordingBlob=null;if(recordingUrl){URL.revokeObjectURL(recordingUrl);recordingUrl=null}
 const audioPreview=$('[data-record-preview]'),videoPreview=$('[data-record-video-preview]');
 [audioPreview,videoPreview].forEach(p=>{if(p){p.pause();p.removeAttribute('src');p.hidden=true}});
 recordingMode=$('[data-record-mode]')?.value==='video'?'video':'audio';
 recordingStream=await navigator.mediaDevices.getUserMedia(recordingMode==='video'?{audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'}}:{audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
 const livePreview=$('[data-record-live-preview]');if(livePreview){livePreview.hidden=recordingMode!=='video';livePreview.muted=true;livePreview.srcObject=recordingMode==='video'?new MediaStream(recordingStream.getVideoTracks()):null;if(recordingMode==='video')await livePreview.play().catch(()=>{});}
 const introFile=$('[data-record-intro]')?.files?.[0]||null,outroFile=$('[data-record-outro]')?.files?.[0]||null;
 recordingIntroUrl=introFile?URL.createObjectURL(introFile):null;recordingOutroUrl=outroFile?URL.createObjectURL(outroFile):null;
 recordingIntroAudio=introFile?new Audio(recordingIntroUrl):null;recordingOutroAudio=outroFile?new Audio(recordingOutroUrl):null;
 recordingAudioContext=new (window.AudioContext||window.webkitAudioContext)();await recordingAudioContext.resume();recordingMixDestination=recordingAudioContext.createMediaStreamDestination();
 recordingMicSource=recordingAudioContext.createMediaStreamSource(new MediaStream(recordingStream.getAudioTracks()));recordingMicSource.connect(recordingMixDestination);
 if(recordingIntroAudio){recordingIntroAudio.preload='auto';recordingAudioContext.createMediaElementSource(recordingIntroAudio).connect(recordingMixDestination);recordingIntroAudio.volume=1}
 if(recordingOutroAudio){recordingOutroAudio.preload='auto';recordingAudioContext.createMediaElementSource(recordingOutroAudio).connect(recordingMixDestination);recordingOutroAudio.volume=1}
 const candidates=recordingMode==='video'?['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4']:['audio/webm;codecs=opus','audio/webm','audio/mp4'];
 const mime=candidates.find(t=>MediaRecorder.isTypeSupported(t));
 const mixedStream=new MediaStream([...recordingMixDestination.stream.getAudioTracks(),...(recordingMode==='video'?recordingStream.getVideoTracks():[])]);
 mediaRecorder=mime?new MediaRecorder(mixedStream,{mimeType:mime}):new MediaRecorder(mixedStream);
 mediaRecorder.ondataavailable=e=>{if(e.data&&e.data.size)recordingChunks.push(e.data)};
 mediaRecorder.onerror=e=>{setRecordStatus(e.error?.message||'Recording failed.',true);releaseRecordingStream()};
 mediaRecorder.onstop=()=>{
  recordingBlob=new Blob(recordingChunks,{type:mediaRecorder.mimeType||(recordingMode==='video'?'video/webm':'audio/webm')});const live=$('[data-record-live-preview]');if(live){live.pause();live.srcObject=null;live.hidden=true}releaseRecordingStream();
  [recordingIntroAudio,recordingOutroAudio].forEach(a=>{if(a){a.pause();a.removeAttribute('src');a.load()}});recordingIntroAudio=recordingOutroAudio=null;
  if(recordingAudioContext){recordingAudioContext.close().catch(()=>{});recordingAudioContext=null}recordingMixDestination=recordingMicSource=null;[recordingIntroUrl,recordingOutroUrl].forEach(u=>{if(u)URL.revokeObjectURL(u)});recordingIntroUrl=recordingOutroUrl=null;recordingOutroPending=false;
  if(recordingUrl)URL.revokeObjectURL(recordingUrl);recordingUrl=URL.createObjectURL(recordingBlob);
  const preview=recordingMode==='video'?videoPreview:audioPreview;
  if(preview){preview.src=recordingUrl;preview.hidden=false;if(recordingMode==='audio'){preview.addEventListener('play',()=>{const shared=window.CRGlobalPlayer;if(!shared?.audio||!shared.dock)return;preview.pause();shared.setTrack({title:'Recording preview',show:'Creator Studio',url:recordingUrl});shared.audio.src=recordingUrl;shared.dock.hidden=false;shared.dock.classList.remove('is-collapsed');shared.dock.classList.add('is-visible');shared.dock.inert=false;shared.dock.setAttribute('aria-hidden','false');if(shared.launcher)shared.launcher.hidden=true;shared.audio.play().catch(error=>{console.warn('Use the sitewide player to start the recording preview:',error);shared.dock.querySelector('[data-global-status]').textContent='Tap Play to preview your recording'})},{once:true})}}
  const save=$('[data-record-save]');if(save)save.disabled=!recordingBlob||!recordingBlob.size;
  const publishButton=$('[data-record-save]');if(publishButton)publishButton.textContent='Save recording';setRecordStatus('Your recording is ready. Preview it, then save as a draft or deliberately publish when ready.');
  if(recordingTimer){clearInterval(recordingTimer);recordingTimer=null}updateRecordClock();
  const start=$('[data-record-start]'),pause=$('[data-record-pause]'),resume=$('[data-record-resume]'),stop=$('[data-record-stop]');
  if(start)start.disabled=false;if(pause)pause.disabled=true;if(resume)resume.disabled=true;if(stop)stop.disabled=true;const modeSelect=$('[data-record-mode]');if(modeSelect)modeSelect.disabled=false;
 };
 mediaRecorder.start(1000);recordingStartedAt=Date.now();recordingElapsed=0;recordingTimer=setInterval(updateRecordClock,250);
 if(recordingIntroAudio){recordingIntroAudio.currentTime=0;recordingIntroAudio.play().catch(()=>setRecordStatus('Recording started. Your browser blocked intro playback; check the intro audio preview and try again.',true))}
 const start=$('[data-record-start]'),pause=$('[data-record-pause]'),resume=$('[data-record-resume]'),stop=$('[data-record-stop]');
 if(start)start.disabled=true;if(pause)pause.disabled=false;if(resume)resume.disabled=true;if(stop)stop.disabled=false;
 const modeSelect=$('[data-record-mode]');if(modeSelect)modeSelect.disabled=true;const saveButton=$('[data-record-save]');if(saveButton)saveButton.textContent='Save recording';setRecordStatus(recordingMode==='video'?'Video recording is live. Your camera preview is shown below.':'Audio recording is live. Speak naturally; you can pause or stop when finished.');
}
function pauseRecording(){if(!mediaRecorder||mediaRecorder.state!=='recording')return;recordingElapsed+=Date.now()-recordingStartedAt;recordingIntroAudio?.pause();recordingOutroAudio?.pause();mediaRecorder.pause();if(recordingTimer){clearInterval(recordingTimer);recordingTimer=null}updateRecordClock();$('[data-record-pause]').disabled=true;$('[data-record-resume]').disabled=false;setRecordStatus('Recording paused.')}
function resumeRecording(){if(!mediaRecorder||mediaRecorder.state!=='paused')return;mediaRecorder.resume();if(recordingIntroAudio&&recordingIntroAudio.currentTime<(recordingIntroAudio.duration||0))recordingIntroAudio.play().catch(()=>{});if(recordingOutroPending&&recordingOutroAudio)recordingOutroAudio.play().catch(()=>{});recordingStartedAt=Date.now();recordingTimer=setInterval(updateRecordClock,250);$('[data-record-pause]').disabled=false;$('[data-record-resume]').disabled=true;setRecordStatus('Recording…')}
function stopRecording(){if(!mediaRecorder||mediaRecorder.state==='inactive'||recordingOutroPending)return;if(mediaRecorder.state==='recording')recordingElapsed+=Date.now()-recordingStartedAt;if(recordingOutroAudio&&recordingOutroAudio.src){recordingOutroPending=true;recordingIntroAudio?.pause();recordingOutroAudio.currentTime=0;const finish=()=>{recordingOutroAudio?.removeEventListener('ended',finish);recordingOutroPending=false;if(mediaRecorder&&mediaRecorder.state!=='inactive')mediaRecorder.stop();setRecordStatus('Finishing recording…')};recordingOutroAudio.addEventListener('ended',finish,{once:true});recordingOutroAudio.play().then(()=>setRecordStatus('Recording your outro…')).catch(()=>{recordingOutroPending=false;mediaRecorder.stop();setRecordStatus('Could not play the outro; finishing recording without it.',true)});return}mediaRecorder.stop();setRecordStatus('Finishing recording…')}
async function saveRecording(){
 const podcastId=$('[data-record-show]')?.value,title=$('[data-record-title]')?.value.trim(),season=Number($('[data-record-season]')?.value||1),number=$('[data-record-number]')?.value,description=$('[data-record-description]')?.value.trim()||'';
 if(!recordingBlob?.size)throw Error('Record and stop an episode before saving.');
 if(!podcastId||!shows.some(s=>s.id===podcastId))throw Error('Choose one of your shows.');
 if(!title)throw Error('Enter an episode title.');
 if(!Number.isInteger(season)||season<0)throw Error('Season must be zero or higher.');
 const publishStatus=String($('[data-record-publish-status]')?.value||'draft');if(!['draft','published'].includes(publishStatus))throw Error('Choose whether to save this recording as a draft or publish it.');
  const button=$('[data-record-save]');if(button)button.disabled=true;
 const isVideo=recordingMode==='video',mime=recordingBlob.type|| (isVideo?'video/webm':'audio/webm'),ext=mime.includes('mp4')?'mp4':mime.includes('quicktime')?'mov':mime.includes('webm')?'webm':mime.includes('ogg')?'ogg':'m4a',path=user.id+'/'+podcastId+'/'+crypto.randomUUID()+'-recording.'+ext;
 try{
  setRecordStatus('Uploading your '+(isVideo?'video':'audio')+' recording…');
  const mediaUrl=await uploadPodcastMedia(path,recordingBlob,(sent,total)=>setRecordStatus('Uploading '+(isVideo?'video':'audio')+' · '+Math.round(sent/total*100)+'%'));
  if(publishStatus==='published')await ensureShowPublished(podcastId);
  const row={podcast_id:podcastId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),description,season_number:season,episode_number:number?Number(number):null,audio_url:isVideo?null:mediaUrl,video_url:isVideo?mediaUrl:null,status:publishStatus,is_published:publishStatus==='published',is_active:publishStatus==='published',production_stage:publishStatus==='published'?'published':'editing',published_at:publishStatus==='published'?new Date().toISOString():null,access_level:'free'};
  if(publishStatus==='published')await ensureShowPublished(podcastId);
  const {error}=await db().from('podcast_episodes').insert(row);
  if(error){await db().storage.from('crowrules-podcast-published').remove([path]);throw error}
  recordingBlob=null;recordingChunks=[];if(recordingUrl){URL.revokeObjectURL(recordingUrl);recordingUrl=null}
  await studio();msg($('[data-studio-message]'),publishStatus==='published'?(isVideo?'Video':'Audio')+' episode published successfully to '+(shows.find(s=>s.id===podcastId)?.title||'your selected show')+'. It is now available to listeners.':(isVideo?'Video':'Audio')+' recording saved as a draft. It is not visible to listeners.');
 }catch(e){if(button)button.disabled=false;setRecordStatus(e.message,true);throw e}
}


async function loadHostDirectory(){
 const host=$('[data-host-directory]');if(!host)return;
 try{
  const cr=await fetchAllPages(()=>db().from('creators').select('id,name,display_name,bio,avatar_url,slug,is_featured,role,discipline').eq('is_active',true).order('is_featured',{ascending:false}).order('display_name',{ascending:true}));
  const creators=cr||[],ids=creators.map(x=>x.id);let showsBy={};
  if(ids.length){const sr=await fetchAllPages(()=>db().from('podcasts').select('id,creator_id,title,description,category,artwork_url,total_plays').in('creator_id',ids).eq('status','published').order('total_plays',{ascending:false}));(sr||[]).forEach(s=>(showsBy[s.creator_id]||(showsBy[s.creator_id]=[])).push(s))}
  const active=creators.filter(x=>{const n=String(x.display_name||x.name||'').trim().toLowerCase();return n!=='test account'&&n!=='crowrules'&&n!=='finallytalkradio'&&n!=='jason riehle'&&x.id!=='3a4a94cd-f947-4642-b2f4-b870ac4c0432'});
  const count=active.length;
  const ranked=[...active].sort((a,b)=>{
   const aShows=showsBy[a.id]||[],bShows=showsBy[b.id]||[];
   const aPlays=aShows.reduce((n,s)=>n+Number(s.total_plays||0),0),bPlays=bShows.reduce((n,s)=>n+Number(s.total_plays||0),0);
   return bShows.length-aShows.length||bPlays-aPlays||Number(!!b.is_featured)-Number(!!a.is_featured)||(a.display_name||a.name||'').localeCompare(b.display_name||b.name||'');
  });
  const isHome=location.pathname.replace(/\/+$/,'')===BASE.replace(/\/+$/,'');
  const visible=isHome?ranked.slice(0,3):ranked;
  const countLabel=isHome?'Showing '+Math.min(3,count)+' of '+count.toLocaleString()+' active hosts':' '+count.toLocaleString()+' '+(count===1?'host':'hosts')+' in the CrowRules network';
  host.innerHTML=count?'<div class="cr-host-directory-count"><strong>'+countLabel+'</strong></div><div class="cr-host-grid">'+visible.map(x=>hostCard(x,showsBy[x.id]||[])).join('')+'</div>':'<div class="cr-host-directory-count"><strong>0</strong> hosts in the CrowRules network</div><div class="empty">Host profiles are being prepared. Check back soon.</div>';
 }catch(e){host.innerHTML='<div class="empty">Host profiles are temporarily unavailable: '+esc(e.message)+'</div>'}
}
function hostCard(c,items){
 const name=c.display_name||c.name||'CrowRules Host',id=c.id;
 return '<article class="cr-host-card"><a class="cr-host-avatar" href="'+urlFor('host',id)+'">'+(c.avatar_url?'<img loading="lazy" src="'+esc(c.avatar_url)+'" alt="'+esc(name)+'">':'<span>'+esc(name.split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase())+'</span>')+'</a><div class="cr-host-card-copy">'+(c.is_featured?'<span class="cr-host-featured">FEATURED HOST</span>':'<span class="cr-host-kicker">CROWRULES HOST</span>')+'<h2><a href="'+urlFor('host',id)+'">'+esc(name)+'</a></h2><p>'+esc(c.bio||'Independent podcast host and creator on the CrowRules network.')+'</p><div class="cr-host-meta">'+items.length+' published '+(items.length===1?'show':'shows')+'</div><a class="cr-host-open" href="'+urlFor('host',id)+'">View host profile →</a></div></article>';
}
const hostBadgeStyles=()=>{if(document.getElementById('cr-host-badge-styles'))return;const style=document.createElement('style');style.id='cr-host-badge-styles';style.textContent='.cr-host-badges{margin:30px 0 36px;padding:26px;border:1px solid var(--cr-line);border-radius:20px;background:linear-gradient(145deg,rgba(112,20,38,.14),rgba(12,14,20,.94))}.cr-host-badges .cr-host-section-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:20px}.cr-host-badge-count{font-size:11px;letter-spacing:.12em;color:var(--cr-muted);white-space:nowrap}.cr-host-badge-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}.cr-host-badge-card{display:flex;align-items:center;gap:14px;min-width:0;padding:16px;border:1px solid var(--cr-line);border-radius:14px;background:rgba(255,255,255,.035)}.cr-host-badge-icon{display:grid;place-items:center;flex:0 0 54px;width:54px;height:54px;border-radius:15px;background:rgba(160,32,54,.16);font-size:28px}.cr-host-badge-copy{min-width:0}.cr-host-badge-copy b{display:block;color:var(--cr-text,#fff)}.cr-host-badge-copy p{margin:5px 0;color:var(--cr-muted);font-size:13px}.cr-host-badge-copy small{color:var(--cr-muted);font-size:11px}.cr-host-badge-empty{margin-top:8px}@media(max-width:600px){.cr-host-badges{padding:18px}.cr-host-badge-grid{grid-template-columns:1fr}}';document.head.appendChild(style)};
async function hostDetail(){
 const host=$('[data-host-detail]');if(!host)return;hostBadgeStyles();
 const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose a host from the <a href="'+BASE+'hosts/">host directory</a>.</div>';return}
 try{
  const cr=await db().from('creators').select('id,name,display_name,bio,avatar_url,slug,role,discipline,is_featured,member_id').eq('id',id).eq('is_active',true).maybeSingle();
  if(cr.error)throw cr.error;if(!cr.data)throw Error('This host profile could not be found.');
  const p=cr.data,name=p.display_name||p.name||'CrowRules Host';
  const sr=await fetchAllPages(()=>db().from('podcasts').select('id,title,description,category,artwork_url,total_plays,created_at').eq('creator_id',id).eq('status','published').order('total_plays',{ascending:false}));
  const showIds=sr.map(s=>s.id);let eps=[];
  if(showIds.length)eps=await fetchAllPages(()=>db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,published_at,total_plays,play_count,video_url,youtube_video_id,artwork_url,thumbnail_url').in('podcast_id',showIds).eq('status','published').eq('is_published',true).eq('is_active',true).order('published_at',{ascending:false}));
  const plays=sr.reduce((n,s)=>n+Number(s.total_plays||0),0),avatar=p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="'+esc(name)+'">':'<span>'+esc(name.split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase())+'</span>';
  const authState=await db().auth.getSession(),viewer=authState.data?.session?.user;let canEditAvatar=false;
  if(viewer){const member=await db().from('members').select('id').eq('user_id',viewer.id).maybeSingle();canEditAvatar=!member.error&&member.data?.id===p.member_id}
  const avatarEditor=canEditAvatar?'<div class="cr-avatar-editor"><label for="cr-host-avatar-file">Update your profile photo</label><input id="cr-host-avatar-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif"><button class="btn primary" type="button" data-host-avatar-upload>Upload avatar</button><p class="form-message" data-host-avatar-message aria-live="polite">JPG, PNG, WebP or GIF · Max 5 MB</p></div>':'';

  let earnedBadges=[];
  if(p.member_id){
   const memberResult=await db().from('members').select('user_id').eq('id',p.member_id).maybeSingle();
   if(memberResult.error)console.warn('Host badge member lookup unavailable:',memberResult.error);
   const badgeUserId=memberResult.data?.user_id;
   if(badgeUserId){
    const assignmentResult=await db().from('podcast_badge_assignments').select('badge_key,awarded_at,is_public,note').eq('target_type','profile').eq('target_id',badgeUserId).eq('is_public',true).order('awarded_at',{ascending:false});
    if(assignmentResult.error)console.warn('Admin-assigned host badges unavailable:',assignmentResult.error);
    else{
     const assignments=assignmentResult.data||[],keys=[...new Set(assignments.map(b=>b.badge_key).filter(Boolean))];
     if(keys.length){
      const catalogResult=await db().from('podcast_badge_catalog').select('badge_key,name,description,icon,image_url,category,scope').in('badge_key',keys).eq('is_active',true);
      if(catalogResult.error)console.warn('Host badge catalog unavailable:',catalogResult.error);
      else{
       const catalog=new Map((catalogResult.data||[]).map(b=>[b.badge_key,b]));
       earnedBadges=assignments.map(b=>({...catalog.get(b.badge_key),...b})).filter(b=>b.name||b.badge_key);
      }
     }
    }
   }
  }
  const badgeSection='<section class="cr-host-badges"><div class="cr-host-section-head"><div><span class="cr-host-kicker">CREATOR RECOGNITION</span><h2>Badges earned</h2><p class="small muted">Milestones and special recognition awarded to this creator.</p></div><span class="cr-host-badge-count">'+earnedBadges.length+' '+(earnedBadges.length===1?'BADGE':'BADGES')+'</span></div>'+(earnedBadges.length?'<div class="cr-host-badge-grid">'+earnedBadges.map(b=>'<article class="cr-host-badge-card"><div class="cr-host-badge-icon">'+esc(b.icon||'🏅')+'</div><div class="cr-host-badge-copy"><b>'+esc(b.name||b.badge_key)+'</b><p>'+esc(b.description||'CrowRules creator achievement.')+'</p><small>Earned '+(b.awarded_at?new Date(b.awarded_at).toLocaleDateString():'')+'</small></div></article>').join('')+'</div>':'<div class="empty cr-host-badge-empty">No badges have been awarded yet. Creator milestones and special recognition will appear here.</div>')+'</section>';
  host.innerHTML='<section class="cr-host-hero"><div class="cr-host-profile-avatar">'+avatar+'</div><div><span class="cr-host-kicker">CROWRULES HOST PROFILE</span><h1>'+esc(name)+'</h1>'+(p.discipline?'<p class="cr-host-discipline">'+esc(p.discipline)+'</p>':'')+'<p class="cr-host-bio">'+esc(p.bio||'An independent voice in the CrowRules Podcasting universe.')+'</p><div class="cr-host-stats"><span><b>'+sr.length+'</b> Published shows</span><span><b>'+eps.length+'</b> Published episodes</span><span><b>'+plays.toLocaleString()+'</b> Show plays</span><span><b data-host-follow-count>—</b> Followers</span></div><div class="cr-host-follow-wrap"><button class="btn primary" type="button" data-host-follow>＋ Follow host</button><p class="small muted">Get CrowRules notifications when this host releases new episodes and announcements.</p><p class="form-message" data-host-follow-message aria-live="polite"></p></div>'+avatarEditor+'</div></section>'+badgeSection+'<section class="cr-host-content"><div class="cr-host-section-head"><div><span class="cr-host-kicker">THE SHOWS</span><h2>Hosted series</h2></div></div>'+(sr.length?'<div class="show-grid">'+sr.map(showCard).join('')+'</div>':'<div class="empty">No published shows yet.</div>')+'<div class="cr-host-section-head"><div><span class="cr-host-kicker">LATEST RELEASES</span><h2>Recent episodes</h2></div></div>'+(eps.length?'<div class="stack">'+eps.slice(0,12).map(e=>episodeRow(e,sr.find(s=>s.id===e.podcast_id)?.title||name,sr.find(s=>s.id===e.podcast_id)?.artwork_url)).join('')+'</div>':'<div class="empty">No published episodes yet.</div>')+'</section>';
 const followBtn=host.querySelector('[data-host-follow]'),followCount=host.querySelector('[data-host-follow-count]'),followMsg=host.querySelector('[data-host-follow-message]');
  const countResult=await db().from('creator_follows').select('id',{count:'exact',head:true}).eq('creator_id',id);if(!countResult.error&&followCount)followCount.textContent=Number(countResult.count||0).toLocaleString();
  const syncFollow=async()=>{const sessionResult=await db().auth.getSession();const current=sessionResult.data?.session?.user;if(!current){followBtn.textContent='Sign in to follow';followBtn.dataset.requiresAuth='true';return false}const state=await db().from('creator_follows').select('id').eq('creator_id',id).eq('user_id',current.id).maybeSingle();if(state.error)throw state.error;followBtn.textContent=state.data?'✓ Following':'＋ Follow host';followBtn.dataset.following=state.data?'true':'false';return !!state.data};
  await syncFollow();followBtn?.addEventListener('click',async()=>{if(followBtn.dataset.requiresAuth==='true'){location.href=BASE+'auth/';return}followBtn.disabled=true;try{const sessionResult=await db().auth.getSession(),current=sessionResult.data?.session?.user;if(!current){location.href=BASE+'auth/';return}if(followBtn.dataset.following==='true'){const result=await db().from('creator_follows').delete().eq('creator_id',id).eq('user_id',current.id);if(result.error)throw result.error;followMsg.textContent='You unfollowed '+name+'.'}else{const result=await db().from('creator_follows').insert({creator_id:id,user_id:current.id});if(result.error&&result.error.code!=='23505')throw result.error;followMsg.textContent='You are following '+name+'. New episode notifications will appear in your CrowRules Notifications.'}await syncFollow();const count=await db().from('creator_follows').select('id',{count:'exact',head:true}).eq('creator_id',id);if(!count.error&&followCount)followCount.textContent=Number(count.count||0).toLocaleString()}catch(err){followMsg.textContent=err.message}finally{followBtn.disabled=false}});
  const avatarFile=$('#cr-host-avatar-file'),avatarUpload=host.querySelector('[data-host-avatar-upload]'),avatarMessage=host.querySelector('[data-host-avatar-message]');
  avatarUpload?.addEventListener('click',async()=>{const file=avatarFile?.files?.[0];if(!file){avatarMessage.textContent='Choose an image first.';return}if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)){avatarMessage.textContent='Choose a JPG, PNG, WebP or GIF image.';return}if(file.size>5*1024*1024){avatarMessage.textContent='Image must be 5 MB or smaller.';return}avatarUpload.disabled=true;avatarMessage.textContent='Uploading your avatar…';try{const session=await db().auth.getSession(),current=session.data?.session?.user;if(!current){location.href=BASE+'auth/';return}const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[file.type],path=current.id+'/'+id+'/'+crypto.randomUUID()+'.'+ext;const uploaded=await db().storage.from('creator-avatars').upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});if(uploaded.error)throw uploaded.error;const publicUrl=db().storage.from('creator-avatars').getPublicUrl(path).data.publicUrl;const saved=await db().rpc('podcasting_update_creator_avatar',{p_creator_id:id,p_avatar_url:publicUrl});if(saved.error)throw saved.error;const frame=host.querySelector('.cr-host-profile-avatar');if(frame)frame.innerHTML='<img src="'+esc(publicUrl)+'" alt="'+esc(name)+'">';avatarMessage.textContent='Profile photo updated successfully.';avatarFile.value=''}catch(err){avatarMessage.textContent=err.message||'Avatar upload failed.'}finally{avatarUpload.disabled=false}});

 }catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}

async function showsPage(){const host=$('[data-show-directory]');if(!host)return;try{await loadShows();host.innerHTML=shows.length?'<div class="show-grid">'+shows.map(showCard).join('')+'</div>':'<div class="empty">No published shows yet.</div>'}catch(e){host.textContent=e.message}}
async function refreshEpisodeDownloadCounts(ids,root){if(!ids?.length||!root)return;try{const {data,error}=await db().rpc('cr_get_episode_download_counts',{p_episode_ids:ids});if(error)throw error;Object.entries(data||{}).forEach(([id,count])=>root.querySelectorAll('[data-download-count="'+id+'"]').forEach(el=>el.textContent=Number(count||0).toLocaleString()))}catch(error){console.warn('Episode download totals unavailable:',error)}}
async function episodesPage(){const host=$('[data-episode-directory]');if(!host)return;try{const data=await fetchAllPages(()=>db().from('podcast_episodes').select('id,podcast_id,title,description,audio_url,video_url,youtube_video_id,artwork_url,thumbnail_url,published_at,duration_seconds,season_number,episode_number,total_plays,play_count').eq('status','published').eq('is_published',true).eq('is_active',true).order('published_at',{ascending:false}).order('id',{ascending:false}));const ids=[...new Set((data||[]).map(x=>x.podcast_id))];let names={},showArts={};if(ids.length){const q=await db().from('podcasts').select('id,title,artwork_url').in('id',ids);if(q.error)throw q.error;(q.data||[]).forEach(s=>{names[s.id]=s.title;showArts[s.id]=s.artwork_url})}host.innerHTML=data?.length?data.map(e=>{const showTitle=names[e.podcast_id]||'CrowRules Podcasting';const art=episodeArtwork(e,showArts[e.podcast_id]);const playable=!!(e.audio_url&&!youtubeId(e.audio_url));return '<article class="episode-row"><div class="art">'+(art?'<img src="'+esc(art)+'" alt="'+esc(e.title)+' artwork" loading="lazy" style="width:100%;height:100%;object-fit:cover">':'♫')+'</div><div class="row-main"><b>'+esc(e.title)+'</b><p><a href="'+urlFor('show',e.podcast_id)+'">'+esc(showTitle)+'</a> · Season '+esc(e.season_number??1)+(e.episode_number?' · Episode '+esc(e.episode_number):'')+'</p><p>'+esc(e.description||'')+'</p><p class="small">Plays: <strong data-episode-play-count="'+esc(e.id)+'">'+Number(e.total_plays??e.play_count??0).toLocaleString()+'</strong> · Downloads: <strong data-download-count="'+esc(e.id)+'">—</strong></p></div>'+(playable?'<a class="btn secondary" href="'+esc(e.audio_url)+'" data-episode-download="'+esc(e.id)+'">↓ Download audio</a><button class="btn primary" type="button" data-directory-play data-episode-id="'+esc(e.id)+'" data-podcast-id="'+esc(e.podcast_id)+'" data-episode-title="'+esc(e.title)+'" data-show-title="'+esc(showTitle)+'" data-audio-url="'+esc(e.audio_url)+'" data-duration="'+esc(e.duration_seconds||'')+'">▶ Play</button>':(e.video_url||e.youtube_video_id)?'<span class="pill">Video episode</span>':'<span class="pill">No audio available</span>')+'<a class="btn secondary" href="'+urlFor('episode',e.id)+'">Open episode</a></article>'}).join(''):'<div class="empty">No published episodes yet.</div>';refreshEpisodeDownloadCounts((data||[]).filter(e=>e.audio_url&&!youtubeId(e.audio_url)).map(e=>e.id),host)}catch(e){host.textContent=e.message}}

async function rankingsPage(){
 const host=$('[data-rankings]');if(!host)return;
 const base=BASE;
 const fmt=n=>Number(n||0).toLocaleString();
 const safeLink=(href,label)=>'<a href="'+href+'">'+esc(label)+'</a>';
 try{
  const [sr,er,pr,submitted]=await Promise.all([
   db().from('podcasts').select('id,title,category,total_plays,author_name,creator_id,artwork_url,published_at').eq('status','published').order('total_plays',{ascending:false,nullsFirst:false}).limit(200),
   db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,total_plays,play_count,published_at,artwork_url,thumbnail_url,audio_url,video_url,youtube_video_id').eq('status','published').eq('is_published',true).eq('is_active',true).order('total_plays',{ascending:false,nullsFirst:false}).order('play_count',{ascending:false,nullsFirst:false}).limit(80),
   db().from('neverending_projects').select('id,title,public_description,genre,visibility,status,podcast_episode_id,episode_id,segment_count,total_duration_seconds,published_at,cover_image_path').eq('visibility','public').order('published_at',{ascending:false,nullsFirst:false}).limit(30),
   db().from('rss_submissions').select('podcast_id,show_title,created_at').eq('status','approved').not('podcast_id','is',null).order('created_at',{ascending:false}).limit(200)
  ]);
  if(sr.error)throw sr.error;if(er.error)throw er.error;
  const shows=sr.data||[],episodes=er.data||[],projects=(pr.error?[]:(pr.data||[])).filter(p=>['published','completed','active'].includes(String(p.status||'').toLowerCase()));
  const submittedIds=[...new Set((submitted.error?[]:(submitted.data||[])).map(x=>x.podcast_id).filter(Boolean))];
  const submittedShows=submittedIds.map(id=>shows.find(show=>show.id===id)).filter(Boolean);
  const ids=[...new Set(episodes.map(e=>e.podcast_id))];let names={};
  if(ids.length){const q=await db().from('podcasts').select('id,title').in('id',ids);if(q.error)throw q.error;(q.data||[]).forEach(s=>names[s.id]=s.title)}
  const recentCut=Date.now()-30*86400000;
  const recent=episodes.filter(e=>e.published_at&&new Date(e.published_at).getTime()>=recentCut).sort((x,y)=>Number(y.total_plays??y.play_count??0)-Number(x.total_plays??x.play_count??0));
  const hosts={};shows.forEach(s=>{const name=(s.author_name||'').trim();if(!name)return;const k=s.creator_id||name.toLowerCase();if(!hosts[k])hosts[k]={name,creatorId:s.creator_id||null,plays:0,shows:0,showId:s.id};hosts[k].plays+=Number(s.total_plays||0);hosts[k].shows++});
  const topHosts=Object.values(hosts).sort((x,y)=>y.plays-x.plays||y.shows-x.shows).slice(0,20);
  const card=(r,kind,i)=>{const isShow=kind==='show',isHost=kind==='host',isProject=kind==='crowtinuous';const title=isHost?r.name:r.title;const href=isHost?(r.creatorId?urlFor('host',r.creatorId):urlFor('show',r.showId)):isShow?urlFor('show',r.id):isProject?(r.podcast_episode_id||r.episode_id?urlFor('episode',r.podcast_episode_id||r.episode_id):base+'neverending/'):urlFor('episode',r.id);const art=isShow?r.artwork_url:isProject?r.cover_image_path:episodeArtwork(r);const meta=isHost?r.shows+' show'+(r.shows===1?'':'s')+' · '+fmt(r.plays)+' plays':isShow?(r.category||'Podcast show'):isProject?'Crowtinuous · '+(r.genre||'Community-created'):(names[r.podcast_id]||'CrowRules Podcasting')+' · '+(r.published_at?new Date(r.published_at).toLocaleDateString():'');const count=isHost?r.plays:isProject?Number(r.segment_count||0):Number(r.total_plays??r.play_count??0);const unit=isHost?'plays':isProject?'segments':'plays';return '<article class="rk-title-card"><a class="rk-art" href="'+href+'">'+(art?'<img loading="lazy" src="'+esc(art)+'" alt="">':'<span>CR</span>')+'<i>#'+(i+1)+'</i></a><div class="rk-card-copy"><div class="rk-card-meta">'+esc(meta)+'</div><h3>'+safeLink(href,title)+'</h3><div class="rk-card-foot"><b>'+fmt(count)+'</b><span>'+unit+'</span></div></div></article>'};
  const rail=(id,title,kicker,rows,kind,empty)=>'<section class="rk-rail" id="'+id+'"><div class="rk-rail-heading"><div><span>'+kicker+'</span><h2>'+title+'</h2></div><small>'+rows.length+' '+(rows.length===1?'title':'titles')+'</small></div><div class="rk-track">'+(rows.length?rows.map((r,i)=>card(r,kind,i)).join(''):'<p class="rk-empty">'+empty+'</p>')+'</div></section>';
  const featured=episodes[0]||shows[0];
  host.innerHTML='<div class="rk-topbar"><div><span class="rk-kicker">CROWRULES ORIGINAL CHARTS</span><h1>The Rankings</h1><p>Discover the voices, shows and episodes moving the CrowRules universe.</p></div><nav aria-label="Ranking categories"><a href="#rk-hosts">Hosts</a><a href="#rk-shows">Shows</a><a href="#rk-submitted">Community submissions</a><a href="#rk-episodes">Episodes</a><a href="#rk-crowtinuous">Crowtinuous</a><a href="#rk-trending">Trending</a></nav></div>'+
   (featured?'<section class="rk-featured"><div class="rk-featured-copy"><span class="rk-kicker">THE CHARTS · FEATURED</span><h2>'+esc(featured.title)+'</h2><p>Explore the voices and stories listeners are discovering across CrowRules Podcasting.</p><a class="rk-watch" href="'+(featured.podcast_id?urlFor('episode',featured.id):urlFor('show',featured.id))+'">EXPLORE NOW ↗</a></div><div class="rk-featured-art">'+(featured.artwork_url||featured.thumbnail_url?'<img src="'+esc(featured.artwork_url||featured.thumbnail_url)+'" alt="">':'<span>CR</span>')+'</div></section>':'')+
   '<div class="rk-chart-note">Rankings are based on recorded platform play totals. Trending is a 30-day release window ranked by available play totals; it is not a real-time velocity score. Host totals combine plays across published shows sharing the same public host name.</div>'+
   rail('rk-hosts','Top Hosts','THE VOICES',topHosts,'host','Host names appear when published shows have a host name listed.')+
   rail('rk-shows','Top Shows','MOST PLAYED SHOWS',shows.slice(0,25),'show','No published shows yet.')+
   rail('rk-submitted','Approved Community Submissions','INDEPENDENT SHOWS · APPROVED RSS SUBMISSIONS',submittedShows.slice(0,25),'show','Approved community-submitted podcasts will appear here after review.')+
   rail('rk-episodes','Top Episodes','MOST PLAYED EPISODES',episodes.slice(0,25),'episode','No published episodes yet.')+
   rail('rk-crowtinuous','Top Crowtinuous Episodes','THE NEVER-ENDING UNIVERSE',projects,'crowtinuous','Public Crowtinuous projects will appear here when published.')+
   rail('rk-trending','Trending Now','NEW & DISCOVERING · LAST 30 DAYS',recent.slice(0,25),'episode','No published episodes from the last 30 days yet.')+
   '<section class="rk-extra"><div><span class="rk-kicker">MORE TO DISCOVER</span><h2>Explore the whole universe</h2><p>Find new voices, follow shows, and discover the next episode worth pressing play on.</p></div><a href="'+base+'shows/">Browse all shows ↗</a><a href="'+base+'episodes/">Latest episodes ↗</a><a href="'+base+'neverending/">Enter Crowtinuous ↗</a></section>';
 }catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
function updateCrowRulesSeo({title,description,url,image,type='WebPage',schema}){const put=(selector,attr,value)=>{let el=document.head.querySelector(selector);if(!el){el=document.createElement('meta');if(selector.startsWith('meta[property='))el.setAttribute('property',selector.match(/"([^"]+)"/)[1]);else el.setAttribute('name',selector.match(/"([^"]+)"/)[1]);document.head.appendChild(el)}el.setAttribute(attr,value)};document.title=title;let canonical=document.head.querySelector('link[rel="canonical"]');if(!canonical){canonical=document.createElement('link');canonical.rel='canonical';document.head.appendChild(canonical)}canonical.href=url;put('meta[name="description"]','content',description);put('meta[name="robots"]','content','index,follow');put('meta[property="og:type"]','content','article');put('meta[property="og:site_name"]','content','CrowRules Podcasting');put('meta[property="og:title"]','content',title);put('meta[property="og:description"]','content',description);put('meta[property="og:url"]','content',url);put('meta[property="og:image"]','content',image||BASE+'assets/images/crowrules-app-icon.svg');put('meta[name="twitter:card"]','content','summary_large_image');put('meta[name="twitter:title"]','content',title);put('meta[name="twitter:description"]','content',description);let ld=document.getElementById('cr-dynamic-seo-schema');if(!ld){ld=document.createElement('script');ld.id='cr-dynamic-seo-schema';ld.type='application/ld+json';document.head.appendChild(ld)}ld.textContent=JSON.stringify(schema||{'@context':'https://schema.org','@type':type,'name':title,'description':description,'url':url,'image':image||BASE+'assets/images/crowrules-app-icon.svg','publisher':{'@type':'Organization','name':'CrowRules Entertainment','url':BASE}})}
async function showDetail(){const host=$('[data-show-detail]');if(!host)return;const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose a show from the <a href="'+BASE+'shows/">show directory</a>.</div>';return}
try{const q=await db().from('podcasts').select('id,title,slug,category,description,artwork_url,author_name,creator_id,website_url,trailer_url,total_plays').eq('id',id).eq('status','published').maybeSingle();if(q.error)throw q.error;if(!q.data)throw Error('This show could not be found or is not published.');const s=q.data;const showUrl=location.origin+location.pathname+'?id='+encodeURIComponent(s.id);const showShareUrl=location.origin+BASE+'share/show/'+encodeURIComponent(s.id)+'/';const showShareText=s.title+' | CrowRules Podcasting';const showDescription=String(s.description||('Discover '+s.title+' on CrowRules Podcasting. Explore episodes, follow the show and listen to independent voices.')).slice(0,300);updateCrowRulesSeo({title:s.title+' | Podcast Show on CrowRules Podcasting',description:showDescription,url:showUrl,image:s.artwork_url,type:'PodcastSeries',schema:{'@context':'https://schema.org','@type':'PodcastSeries','name':s.title,'description':showDescription,'url':showUrl,'image':s.artwork_url||BASE+'assets/images/crowrules-app-icon.svg','genre':s.category||'Podcast','author':s.author_name?{'@type':'Person','name':s.author_name}:undefined,'publisher':{'@type':'Organization','name':'CrowRules Entertainment','url':BASE}}});const eps=await fetchAllPages(()=>db().from('podcast_episodes').select('id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,artwork_url,thumbnail_url,published_at,duration_seconds,total_plays,play_count').eq('podcast_id',id).eq('status','published').eq('is_published',true).eq('is_active',true).order('season_number',{ascending:false}).order('episode_number',{ascending:true}).order('published_at',{ascending:false}).order('id',{ascending:false}));const seasons=[...new Set(eps.map(e=>e.season_number??1))].sort((a,b)=>b-a);
host.innerHTML='<section class="show-hero">'+(s.artwork_url?'<img class="show-cover" src="'+esc(s.artwork_url)+'" alt="'+esc(s.title)+' artwork">':'<div class="show-cover art">CR</div>')+'<div><div class="eyebrow">'+esc(s.category||'Podcast')+'</div><h1>'+esc(s.title)+'</h1><p>'+esc(s.description||'')+'</p><p class="small cr-play-count"><strong data-show-play-count="'+esc(s.id)+'">'+Number(s.total_plays||0).toLocaleString()+'</strong> total audio plays</p>'+(s.creator_id?'<p class="small">Hosted by <a href="'+urlFor('host',s.creator_id)+'">'+esc(s.author_name||'View host profile')+'</a></p>':(s.author_name?'<p class="small">Hosted by '+esc(s.author_name)+'</p>':''))+(s.website_url?'<a href="'+esc(s.website_url)+'" target="_blank" rel="noopener">Show website</a>':'')+'</div></section><section class="cr-episode-share-panel cr-show-share-panel"><div><span class="cr-episode-share-kicker">PASS THE SHOW ALONG</span><h2>Share this show</h2><p>Give this series its own link and branded social preview.</p></div><div class="cr-episode-share-actions"><button type="button" class="btn primary" data-copy-show-share>Copy show link</button><button type="button" class="btn secondary" data-native-show-share>Share…</button><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(showShareUrl)+'">Facebook ↗</a><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text='+encodeURIComponent(showShareText)+'&url='+encodeURIComponent(showShareUrl)+'">X ↗</a><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://api.whatsapp.com/send?text='+encodeURIComponent(showShareText+' '+showShareUrl)+'">WhatsApp ↗</a></div><p class="cr-episode-share-status" data-show-share-status role="status" aria-live="polite">The share page includes this show’s artwork, title, and description.</p></section><div class="row section-head"><div><div class="eyebrow">The archive</div><h2>Seasons & episodes</h2></div><span class="pill">'+eps.length+' episodes</span></div>'+(seasons.length?seasons.map(n=>'<section class="season-block"><h2>Season '+(n===0?'Specials':esc(n))+'</h2>'+eps.filter(e=>(e.season_number??1)===n).map(e=>episodeRow(e,s.title,s.artwork_url)).join('')+'</section>').join(''):'<div class="empty">Episodes for this show are coming soon.</div>')+'<section data-review-target="show" data-review-id="'+esc(s.id)+'"></section>';const showShareStatus=host.querySelector('[data-show-share-status]');const copyShowShare=host.querySelector('[data-copy-show-share]');if(copyShowShare)copyShowShare.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(showShareUrl);copyShowShare.textContent='✓ Link copied';if(showShareStatus)showShareStatus.textContent='Show link copied. Share it anywhere.'}catch(error){if(showShareStatus)showShareStatus.textContent='Copy was blocked by your browser. Use the Facebook, X or WhatsApp links instead.'}});const nativeShowShare=host.querySelector('[data-native-show-share]');if(nativeShowShare){if(!navigator.share)nativeShowShare.hidden=true;else nativeShowShare.addEventListener('click',async()=>{try{await navigator.share({title:showShareText,text:showDescription,url:showShareUrl})}catch(error){if(error.name!=='AbortError'&&showShareStatus)showShareStatus.textContent='Sharing could not be opened on this device. You can copy the link instead.'}})}refreshEpisodeDownloadCounts(eps.filter(e=>e.audio_url&&!youtubeId(e.audio_url)).map(e=>e.id),host);
}catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}}
function episodeRow(e,showTitle='CrowRules Podcasting',showArtwork=null){const playable=!!(e.audio_url&&!youtubeId(e.audio_url)),art=episodeArtwork(e,showArtwork),shareUrl=location.origin+BASE+'share/'+encodeURIComponent(e.id)+'/';return '<article class="episode-row"><div class="art">'+(art?'<img src="'+esc(art)+'" alt="'+esc(e.title)+' artwork" loading="lazy" style="width:100%;height:100%;object-fit:cover">':'♫')+'</div><div class="row-main"><b>'+esc(e.title)+'</b><p>Episode '+esc(e.episode_number||'—')+' · '+(e.published_at?new Date(e.published_at).toLocaleDateString():'')+((e.youtube_video_id||e.video_url)?' · Video':'')+'</p><p>'+esc(e.description||'')+'</p><p class="small">Plays: <strong data-episode-play-count="'+esc(e.id)+'">'+Number(e.total_plays??e.play_count??0).toLocaleString()+'</strong> · Downloads: <strong data-download-count="'+esc(e.id)+'">—</strong></p></div>'+(playable?'<a class="btn secondary" href="'+esc(e.audio_url)+'" data-episode-download="'+esc(e.id)+'">↓ Download audio</a><button class="btn secondary" type="button" data-queue-add="'+esc(e.audio_url)+'" data-queue-title="'+esc(e.title)+'" data-queue-show="'+esc(showTitle)+'">Add to queue</button>':'')+'<a class="btn secondary" href="'+urlFor('episode',e.id)+'">View episode</a><button class="btn secondary" type="button" data-cr-share-url="'+esc(shareUrl)+'" data-cr-share-title="'+esc(e.title)+'" data-cr-share-text="'+esc(e.title+' · '+showTitle+' | CrowRules Podcasting')+'">Share episode</button></article>'}

function wireEpisodeListening(audio,episode,showTitle){
 if(!audio)return;
 audio.__crEpisode=episode;audio.__crShowTitle=showTitle;
 if(audio.dataset.listeningWired)return;audio.dataset.listeningWired='1';
 let sessionId=null,started=false,timer=null,lastSent=0,activeEpisodeId=episode.id;
 const send=async type=>{if(!sessionId)return;const active=audio.__crEpisode||episode,activeShow=audio.__crShowTitle||showTitle,position=Math.max(0,Math.floor(audio.currentTime||0)),duration=Number.isFinite(audio.duration)?Math.floor(audio.duration):(active.duration_seconds||null);
  if(type==='progress'&&position-lastSent<12)return;lastSent=position;
  try{const {error}=await db().rpc('cr_record_episode_listening',{p_episode_id:active.id,p_session_id:sessionId,p_event_type:type,p_position_seconds:position,p_duration_seconds:duration});if(error)console.warn('Listening analytics event was not saved:',error.message);else if(type==='start'){document.querySelectorAll('[data-episode-play-count="'+active.id+'"]').forEach(el=>{const next=(Number(el.textContent.replace(/[^0-9]/g,''))||0)+1;el.textContent=next.toLocaleString()});document.querySelectorAll('[data-show-play-count="'+active.podcast_id+'"]').forEach(el=>{const next=(Number(el.textContent.replace(/[^0-9]/g,''))||0)+1;el.textContent=next.toLocaleString()})}}catch(error){console.warn('Listening analytics unavailable:',error)}
  if(window.CRMyNest){const completed=type==='ended'||(duration>0&&position>=duration*.90);window.CRMyNest.saveProgress({episodeId:active.id,podcastId:active.podcast_id,title:active.title,show:activeShow,url:active.audio_url,position,duration,completed}).catch(error=>console.warn('My Nest progress was not saved:',error))}
 };
 const stop=()=>{if(timer){clearInterval(timer);timer=null}};
 audio.addEventListener('play',()=>{const active=audio.__crEpisode||episode;if(activeEpisodeId!==active.id){activeEpisodeId=active.id;started=false;sessionId=null;lastSent=0}if(!started){sessionId=analyticsUuid();started=true;send('start')}if(!timer)timer=setInterval(()=>send('progress'),15000)});
 audio.addEventListener('pause',()=>{stop();if(!audio.ended&&started)send('pause')});
 audio.addEventListener('ended',()=>{stop();if(started)send('ended');started=false;sessionId=null;const active=audio.__crEpisode||episode;if(window.CRMyNest?.advanceQueue)window.CRMyNest.advanceQueue(active.id).catch(error=>console.warn('Could not advance listening queue:',error))});
 audio.addEventListener('timeupdate',()=>{if(started&&audio.currentTime-lastSent>=30)send('progress')});
 const resume=Number(new URLSearchParams(location.search).get('resume')||0);
 if(resume>0)audio.addEventListener('loadedmetadata',()=>{if(Number.isFinite(audio.duration))audio.currentTime=Math.min(resume,Math.max(0,audio.duration-1))},{once:true});
}


const GLOBAL_PLAYER_KEY='cr-global-player-v1';
function resolvePodcastAudioUrl(value){
 const raw=String(value||'').trim();if(!raw)return '';
 try{
  const parsed=new URL(raw,location.origin),match=parsed.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
  if(match){const bucket=decodeURIComponent(match[1]),path=decodeURIComponent(match[2]);return db().storage.from(bucket).getPublicUrl(path).data.publicUrl}
  const prefix='crowrules-podcast-published/';
  if(raw.startsWith(prefix))return db().storage.from(prefix.slice(0,-1)).getPublicUrl(raw.slice(prefix.length)).data.publicUrl;
  return raw;
 }catch{return raw}
}
let globalPlayer=null,globalEpisode=null,globalQueueCache=[];
function readPlayerState(){try{return JSON.parse(sessionStorage.getItem(GLOBAL_PLAYER_KEY)||'null')}catch{return null}}
function savePlayerState(){if(!globalPlayer||!globalPlayer.audio.src||!globalEpisode)return;try{if(globalPlayer.audio.src.startsWith('blob:')){sessionStorage.removeItem(GLOBAL_PLAYER_KEY);return}sessionStorage.setItem(GLOBAL_PLAYER_KEY,JSON.stringify({episode:globalEpisode,src:globalPlayer.audio.src,position:globalPlayer.audio.currentTime||0,rate:globalPlayer.audio.playbackRate||1,paused:globalPlayer.audio.paused,title:globalEpisode.title,show:globalEpisode.showTitle||'CrowRules Podcasting'}))}catch{}}
function playerArtwork(url,title){const art=globalPlayer?.dock.querySelector('[data-global-art]');if(!art)return;art.innerHTML=url?'<img src="'+esc(url)+'" alt="'+esc(title||'Episode')+' artwork">':'<span>CR</span>'}
function updateMediaSession(){if(!('mediaSession'in navigator)||!globalEpisode)return;try{navigator.mediaSession.metadata=new MediaMetadata({title:globalEpisode.title||'CrowRules Podcasting',artist:globalEpisode.showTitle||'CrowRules Podcasting',album:'CrowRules Podcasting',artwork:globalEpisode.artwork_url?[{src:globalEpisode.artwork_url,sizes:'512x512',type:'image/jpeg'}]:[]});navigator.mediaSession.setActionHandler('play',()=>globalPlayer?.audio.play());navigator.mediaSession.setActionHandler('pause',()=>globalPlayer?.audio.pause());navigator.mediaSession.setActionHandler('seekbackward',d=>{if(globalPlayer)globalPlayer.audio.currentTime=Math.max(0,globalPlayer.audio.currentTime-(d.seekOffset||15))});navigator.mediaSession.setActionHandler('seekforward',d=>{if(globalPlayer)globalPlayer.audio.currentTime=Math.min(globalPlayer.audio.duration||Infinity,globalPlayer.audio.currentTime+(d.seekOffset||30))});navigator.mediaSession.setActionHandler('previoustrack',()=>playerPrevious());navigator.mediaSession.setActionHandler('nexttrack',()=>playerNext())}catch(e){console.warn('Media session controls unavailable',e)}}
async function playerQueue(){
 const host=globalPlayer?.dock.querySelector('[data-global-queue-list]');if(!host)return;
 host.innerHTML='<p class="cr-player-queue-empty">Loading your queue…</p>';
 try{const q=window.CRMyNest?await window.CRMyNest.getQueue():[];globalQueueCache=q;globalPlayer.dock.querySelector('[data-global-queue-count]').textContent=q.length;const ids=q.map(x=>x.episode_id);if(!ids.length){host.innerHTML='<p class="cr-player-queue-empty">Your queue is empty. Add an episode from its page or My Nest.</p>';return}
 const {data,error}=await db().from('podcast_episodes').select('id,podcast_id,title,duration_seconds,artwork_url,audio_url').in('id',ids);if(error)throw error;const rows=ids.map(id=>(data||[]).find(e=>e.id===id)).filter(e=>e&&e.audio_url&&!youtubeId(e.audio_url)&&/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aif|aiff|webm)(?:[?#].*)?$/i.test(e.audio_url));
 host.innerHTML=rows.length?rows.map((e,i)=>{const qi=q.find(x=>x.episode_id===e.id);return '<div class="cr-player-queue-row"><span class="cr-player-queue-number">'+(i+1)+'</span><div class="cr-player-queue-copy"><b>'+esc(e.title)+'</b><small>'+Math.round((e.duration_seconds||0)/60)+' min</small></div><button type="button" data-global-play-queue="'+esc(e.id)+'" aria-label="Play '+esc(e.title)+'">▶</button><button type="button" data-global-move-queue="'+esc(qi.id)+'" data-direction="-1" aria-label="Move up" '+(i===0?'disabled':'')+'>↑</button><button type="button" data-global-move-queue="'+esc(qi.id)+'" data-direction="1" aria-label="Move down" '+(i===rows.length-1?'disabled':'')+'>↓</button><button type="button" data-global-remove-queue="'+esc(qi.id)+'" aria-label="Remove '+esc(e.title)+'">×</button></div>'}).join(''):'<p class="cr-player-queue-empty">No playable audio files are attached to the episodes in your queue.</p>';
 }catch(e){host.innerHTML='<p class="cr-player-queue-empty">'+esc(e.message||'Could not load queue.')+'</p>'}
}
async function playQueuedEpisode(episodeId){
 if(!db()||!globalPlayer)throw Error('The listening player is not ready.');
 const {data:e,error}=await db().from('podcast_episodes').select('id,podcast_id,title,duration_seconds,artwork_url,audio_url').eq('id',episodeId).eq('status','published').eq('is_published',true).eq('is_active',true).maybeSingle();
 if(error)throw error;if(!e?.audio_url||youtubeId(e.audio_url))throw Error('This queued episode does not have a playable audio file.');
 const {data:show}=await db().from('podcasts').select('title,artwork_url').eq('id',e.podcast_id).maybeSingle();
 const p=globalPlayer,a=p.audio,meta={id:e.id,podcast_id:e.podcast_id,title:e.title,audio_url:resolvePodcastAudioUrl(e.audio_url),duration_seconds:e.duration_seconds||null,showTitle:show?.title||'CrowRules Podcasting',artwork_url:e.artwork_url||show?.artwork_url||null};
 a.pause();a.src=meta.audio_url;a.load();a.currentTime=0;globalEpisode=meta;window.CRGlobalEpisode=meta;
 p.dock.querySelector('[data-global-title]').textContent=meta.title;p.dock.querySelector('[data-global-show]').textContent=meta.showTitle;p.dock.querySelector('[data-global-open-episode]').disabled=!meta.id;p.dock.querySelector('[data-global-status]').textContent='Loading next episode…';playerArtwork(meta.artwork_url,meta.title);p.dock.hidden=false;p.launcher.hidden=true;p.dock.classList.add('is-visible');p.dock.classList.remove('is-collapsed');p.dock.inert=false;p.dock.setAttribute('aria-hidden','false');
 wireEpisodeListening(a,meta,meta.showTitle);updateMediaSession();savePlayerState();
 await window.CRMyNest.removeQueue(episodeId);await playerQueue();try{await a.play();p.dock.querySelector('[data-global-status]').textContent='Now playing · Queue advanced'}catch(err){p.dock.querySelector('[data-global-status]').textContent='Episode ready — press Play to start';throw err}
}
async function playerNext(){
 try{const q=window.CRMyNest?await window.CRMyNest.getQueue():[];if(!q.length){if(globalPlayer)globalPlayer.dock.querySelector('[data-global-status]').textContent='Queue is empty';return}await playQueuedEpisode(q[0].episode_id)}
 catch(e){console.warn('Could not play next queued episode',e);if(globalPlayer)globalPlayer.dock.querySelector('[data-global-status]').textContent=e.message||'Could not load next episode'}
}
async function playerPrevious(){
 if(!globalPlayer)return;const a=globalPlayer.audio;
 if(a.currentTime>8){a.currentTime=0;return}
 try{const h=window.CRMyNest?await window.CRMyNest.getHistory():[];const prior=h.find(x=>(x.episodeId||x.id)!==globalEpisode?.id);if(prior){location.href=BASE+'episode/?id='+encodeURIComponent(prior.episodeId||prior.id)+'&resume='+Math.floor(prior.position||prior.position_seconds||0)}else a.currentTime=0}catch{a.currentTime=0}
}
function setupGlobalPlayer(){
 if(globalPlayer)return globalPlayer;
 const dock=document.createElement('aside');dock.className='cr-global-player is-compact';dock.id='cr-global-player';dock.setAttribute('aria-label','CrowRules global listening player');
 dock.innerHTML='<div class="cr-global-player-inner"><div class="cr-global-player-brand"><div class="cr-global-player-art" data-global-art><span>CR</span></div><div class="cr-global-player-copy"><strong data-global-title>Nothing playing</strong><span data-global-show>Choose an episode to start listening</span><small data-global-status>Ready when you are</small></div></div><div class="cr-global-player-center"><audio data-global-audio preload="metadata" aria-label="CrowRules episode audio"></audio><div class="cr-player-progress"><span data-global-elapsed>0:00</span><input type="range" min="0" max="1000" value="0" data-global-seek aria-label="Seek through episode"><span data-global-duration>0:00</span></div><div class="cr-player-transport"><button type="button" data-global-prev aria-label="Previous episode">|◀</button><button type="button" data-global-back aria-label="Back 15 seconds">−15s</button><button type="button" data-global-forward aria-label="Forward 30 seconds">+30s</button><button type="button" data-global-next aria-label="Next episode">▶|</button><label>Speed <select data-global-speed aria-label="Playback speed"><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label><label>Volume <input type="range" min="0" max="1" step="0.05" value="1" data-global-volume aria-label="Player volume"></label><label>Sleep <select data-global-sleep aria-label="Sleep timer"><option value="0">Off</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option><option value="end">End of episode</option></select></label></div></div><div class="cr-global-player-actions"><button type="button" data-global-resume disabled aria-label="Play or pause episode">Play</button><button type="button" data-global-expand aria-expanded="false">Controls</button><button type="button" data-global-share aria-label="Share the currently playing episode">Share</button><button type="button" data-global-open-episode disabled>Episode</button><button type="button" data-global-queue-toggle aria-expanded="false">Queue <span data-global-queue-count>0</span></button><button type="button" data-global-close aria-label="Collapse player">−</button></div><section class="cr-player-queue" data-global-queue hidden><div class="cr-player-queue-head"><b>Up next</b><a href="'+BASE+'library/">Open My Nest</a></div><div data-global-queue-list></div></section></div>';
 document.body.appendChild(dock);dock.hidden=true;
 const launcher=document.createElement('button');launcher.type='button';launcher.className='cr-global-player-reopen';launcher.textContent='♫ Player';launcher.setAttribute('aria-label','Open listening player');launcher.hidden=true;document.body.appendChild(launcher);
 const audio=dock.querySelector('[data-global-audio]'),resume=dock.querySelector('[data-global-resume]'),speed=dock.querySelector('[data-global-speed]'),seek=dock.querySelector('[data-global-seek]'),volume=dock.querySelector('[data-global-volume]'),sleep=dock.querySelector('[data-global-sleep]');let sleepTimer=null;
 globalPlayer={dock,audio,resume,launcher};
 const openPlayer=()=>{dock.hidden=false;dock.classList.remove('is-collapsed');dock.classList.add('is-visible','is-compact');dock.classList.remove('is-expanded');dock.inert=false;dock.setAttribute('aria-hidden','false');launcher.hidden=true;try{sessionStorage.removeItem('cr_global_player_collapsed')}catch{}};
 launcher.addEventListener('click',()=>{openPlayer();resume.focus()});
 window.CRGlobalPlayer={audio,dock,setTrack(item){if(!item)return;const meta={id:item.id||item.episode_id||null,podcast_id:item.podcast_id||null,title:item.title||'Now playing',audio_url:item.audio_url||item.url||audio.currentSrc||audio.src,duration_seconds:item.duration_seconds||null,showTitle:item.showTitle||item.show||'CrowRules Podcasting',artwork_url:item.artwork_url||null};globalEpisode=meta;window.CRGlobalEpisode=meta;dock.hidden=false;dock.classList.remove('is-collapsed');dock.classList.add('is-visible');dock.inert=false;dock.setAttribute('aria-hidden','false');launcher.hidden=true;try{sessionStorage.removeItem('cr_global_player_collapsed')}catch{};dock.querySelector('[data-global-title]').textContent=meta.title;dock.querySelector('[data-global-show]').textContent=meta.showTitle;dock.querySelector('[data-global-open-episode]').disabled=!meta.id;playerArtwork(meta.artwork_url,meta.title);if(meta.id&&meta.podcast_id)wireEpisodeListening(audio,meta,meta.showTitle);updateMediaSession();savePlayerState()}};
 if(window.CRMyNest)window.CRMyNest.getQueue().then(q=>{dock.querySelector('[data-global-queue-count]').textContent=q.length}).catch(()=>{});
 const status=dock.querySelector('[data-global-status]');
 const clock=n=>{n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
 speed.addEventListener('change',()=>{audio.playbackRate=Number(speed.value)||1;savePlayerState()});
 audio.addEventListener('play',()=>{resume.textContent='Pause';resume.disabled=false;resume.setAttribute('aria-label','Pause episode');status.textContent='Now playing';savePlayerState()});
 audio.addEventListener('waiting',()=>{status.textContent='Buffering episode audio…';resume.disabled=true});
 audio.addEventListener('stalled',()=>{status.textContent='The audio stream stalled. Waiting for the connection…'});
 audio.addEventListener('canplay',()=>{audio.dataset.crRetryNeeded='false';status.textContent=audio.paused?'Audio ready':'Now playing';resume.disabled=false;resume.textContent=audio.paused?'Play':'Pause'});
 audio.addEventListener('error',()=>{const code=audio.error?.code;audio.dataset.crRetryNeeded='true';status.textContent='Audio could not load'+(code?' (media error '+code+')':'')+'. Check the episode file or connection, then choose Retry audio.';resume.disabled=false;resume.textContent='Retry audio';resume.setAttribute('aria-label','Retry episode audio')});
 audio.addEventListener('pause',()=>{resume.textContent='Play';resume.disabled=false;resume.setAttribute('aria-label','Play episode');status.textContent='Paused';savePlayerState()});
 audio.addEventListener('timeupdate',()=>{dock.querySelector('[data-global-elapsed]').textContent=clock(audio.currentTime);dock.querySelector('[data-global-duration]').textContent=clock(audio.duration);if(seek)seek.value=audio.duration?String(Math.round(audio.currentTime/audio.duration*1000)):'0';savePlayerState()});
 audio.addEventListener('loadedmetadata',()=>{dock.querySelector('[data-global-duration]').textContent=clock(audio.duration);if(seek)seek.value=audio.duration?String(Math.round(audio.currentTime/audio.duration*1000)):'0';audio.dataset.crRetryNeeded='false'});
 audio.addEventListener('ratechange',savePlayerState);
 seek?.addEventListener('input',()=>{if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=(Number(seek.value)/1000)*audio.duration});volume?.addEventListener('input',()=>{audio.volume=Number(volume.value)});dock.querySelector('[data-global-back]')?.addEventListener('click',()=>{audio.currentTime=Math.max(0,audio.currentTime-15)});dock.querySelector('[data-global-forward]')?.addEventListener('click',()=>{audio.currentTime=Math.min(audio.duration||Infinity,audio.currentTime+30)});sleep?.addEventListener('change',()=>{if(sleepTimer)clearTimeout(sleepTimer);sleepTimer=null;if(sleep.value==='end'){status.textContent='Playback will pause at the end of this episode.';return}const minutes=Number(sleep.value);if(minutes>0){status.textContent='Sleep timer set for '+minutes+' minutes.';sleepTimer=setTimeout(()=>{audio.pause();sleep.value='0';sleepTimer=null;status.textContent='Sleep timer ended. Playback paused.'},minutes*60000)}else status.textContent=audio.paused?'Paused':'Now playing'});audio.addEventListener('ended',()=>{if(sleep?.value==='end'){audio.pause();sleep.value='0';status.textContent='Episode finished. Sleep timer complete.';return}status.textContent='Episode finished';playerNext();});audio.addEventListener('volumechange',()=>{if(volume)volume.value=String(audio.volume)});resume.addEventListener('click',async()=>{try{if(audio.dataset.crRetryNeeded==='true'){status.textContent='Retrying audio stream…';audio.load()}if(audio.paused){await audio.play()}else audio.pause()}catch(e){resume.textContent='Play';resume.disabled=false;status.textContent='Playback did not start. '+(e?.message||'Press Play to try again.');console.warn('CrowRules audio playback could not start:',e)}});
 // Keyboard shortcuts are active only when the player exists and focus is not in an editable control.
 document.addEventListener('keydown',ev=>{
  if(ev.defaultPrevented||ev.altKey||ev.ctrlKey||ev.metaKey)return;
  const target=ev.target,tag=target?.tagName?.toLowerCase();
  if(target?.isContentEditable||['input','textarea','select'].includes(tag))return;
  if(!dock.classList.contains('is-visible')||dock.classList.contains('is-collapsed'))return;
  if(ev.code==='Space'){ev.preventDefault();resume.click()}
  else if(ev.key==='ArrowLeft'&&audio.src){ev.preventDefault();audio.currentTime=Math.max(0,audio.currentTime-15)}
  else if(ev.key==='ArrowRight'&&audio.src){ev.preventDefault();audio.currentTime=Math.min(audio.duration||Infinity,audio.currentTime+30)}
  else if(ev.key.toLowerCase()==='m'&&audio.src){audio.muted=!audio.muted;status.textContent=audio.muted?'Muted':'Audio on'}
 });
 audio.addEventListener('ended',()=>{if(sleep?.value==='end'){audio.pause();sleep.value='0';status.textContent='Episode finished. Sleep timer complete.';return}status.textContent='Episode finished';});
 dock.querySelector('[data-global-share]').addEventListener('click',async()=>{if(!globalEpisode)return;const url=BASE+'episode/?id='+encodeURIComponent(globalEpisode.id||'');const shareUrl=new URL(url,location.origin).href;try{if(navigator.share)await navigator.share({title:globalEpisode.title||'CrowRules Podcasting',text:'Listen on CrowRules Podcasting',url:shareUrl});else{await navigator.clipboard.writeText(shareUrl);status.textContent='Episode link copied to clipboard.'}}catch(error){if(error.name!=='AbortError')status.textContent='Could not share automatically. Episode: '+shareUrl}});
 dock.querySelector('[data-global-open-episode]').addEventListener('click',()=>{if(globalEpisode?.id)location.href=BASE+'episode/?id='+encodeURIComponent(globalEpisode.id)});
 dock.querySelector('[data-global-prev]').addEventListener('click',playerPrevious);
 dock.querySelector('[data-global-next]').addEventListener('click',playerNext);
 dock.querySelector('[data-global-expand]').addEventListener('click',ev=>{const expanded=dock.classList.toggle('is-expanded');dock.classList.toggle('is-compact',!expanded);ev.currentTarget.setAttribute('aria-expanded',String(expanded));ev.currentTarget.textContent=expanded?'Less':'Controls'});
 dock.querySelector('[data-global-queue-toggle]').addEventListener('click',async ev=>{const panel=dock.querySelector('[data-global-queue]'),open=panel.hidden;panel.hidden=!open;ev.currentTarget.setAttribute('aria-expanded',String(open));if(open)await playerQueue()});
 dock.querySelector('[data-global-queue-list]').addEventListener('click',async ev=>{const play=ev.target.closest('[data-global-play-queue]'),remove=ev.target.closest('[data-global-remove-queue]'),move=ev.target.closest('[data-global-move-queue]');try{if(play){await playQueuedEpisode(play.dataset.globalPlayQueue)}else if(remove){await window.CRMyNest.removeQueue(remove.dataset.globalRemoveQueue);await playerQueue()}else if(move){await window.CRMyNest.moveQueue(move.dataset.globalMoveQueue,Number(move.dataset.direction)||0);await playerQueue()}}catch(e){status.textContent=e.message||'Queue action failed'}});
 dock.querySelector('[data-global-close]').addEventListener('click',()=>{dock.classList.add('is-collapsed');dock.inert=true;dock.setAttribute('aria-hidden','true');launcher.hidden=false;try{sessionStorage.setItem('cr_global_player_collapsed','1')}catch{};dock.querySelector('[data-global-queue]').hidden=true;dock.querySelector('[data-global-queue-toggle]').setAttribute('aria-expanded','false');launcher.focus()});
 const saved=readPlayerState();
 if(saved?.src){dock.hidden=false;globalEpisode=saved.episode||null;window.CRGlobalEpisode=globalEpisode;audio.src=saved.src;audio.playbackRate=Number(saved.rate)||1;speed.value=String(audio.playbackRate);dock.querySelector('[data-global-title]').textContent=saved.title||saved.episode?.title||'Continue listening';dock.querySelector('[data-global-show]').textContent=saved.show||saved.episode?.showTitle||'CrowRules Podcasting';playerArtwork(saved.episode?.artwork_url,saved.title);dock.querySelector('[data-global-open-episode]').disabled=!globalEpisode?.id;dock.classList.add('is-visible');try{if(sessionStorage.getItem('cr_global_player_collapsed')==='1'){dock.classList.add('is-collapsed');dock.inert=true;dock.setAttribute('aria-hidden','true');launcher.hidden=false}}catch{}audio.addEventListener('loadedmetadata',()=>{if(audio.src===saved.src&&saved.position>0)audio.currentTime=Math.min(saved.position,Math.max(0,audio.duration-1));resume.disabled=false;resume.textContent='Resume';status.textContent='Ready to continue'},{once:true});if(globalEpisode){wireEpisodeListening(audio,globalEpisode,globalEpisode.showTitle||saved.show||'CrowRules Podcasting');updateMediaSession()}if(saved.paused===false){audio.addEventListener('loadedmetadata',()=>{if(saved.position>0&&audio.currentTime<saved.position)audio.currentTime=Math.min(saved.position,Math.max(0,audio.duration-1));audio.play().then(()=>{status.textContent='Resumed playback'}).catch(()=>{resume.disabled=false;resume.textContent='Tap to resume';status.textContent='Your episode is ready. Tap Resume to continue.'})},{once:true})}}
 return globalPlayer;
}
function attachGlobalEpisode(audio,episode,showTitle){
 const p=setupGlobalPlayer(),audioUrl=resolvePodcastAudioUrl(episode.audio_url||audio.currentSrc||audio.src),meta={id:episode.id,podcast_id:episode.podcast_id,title:episode.title,audio_url:audioUrl,duration_seconds:episode.duration_seconds||null,showTitle,artwork_url:episode.artwork_url||episode.show_artwork_url||null};
 if(p.audio.src!==audioUrl){p.audio.pause();p.audio.dataset.crRetryNeeded='false';p.audio.src=audioUrl;p.audio.load();p.audio.currentTime=audio.currentTime||0;p.dock.querySelector('[data-global-elapsed]').textContent='0:00';p.dock.querySelector('[data-global-duration]').textContent='—:—';const seek=p.dock.querySelector('[data-global-seek]');if(seek)seek.value='0'}
 p.dock.hidden=false;p.launcher.hidden=true;p.dock.classList.remove('is-collapsed');p.dock.inert=false;p.dock.setAttribute('aria-hidden','false');try{sessionStorage.removeItem('cr_global_player_collapsed')}catch{};globalEpisode=meta;window.CRGlobalEpisode=meta;p.dock.querySelector('[data-global-title]').textContent=episode.title||'Now playing';p.dock.querySelector('[data-global-show]').textContent=showTitle||'CrowRules Podcasting';p.dock.classList.add('is-visible');p.dock.setAttribute('aria-hidden','false');playerArtwork(meta.artwork_url,episode.title);p.dock.querySelector('[data-global-status]').textContent='Ready to listen';
 const speed=p.dock.querySelector('[data-global-speed]');speed.value=String(p.audio.playbackRate||1);wireEpisodeListening(p.audio,meta,showTitle);updateMediaSession();
 audio.pause();audio.hidden=true;audio.insertAdjacentHTML('afterend','<p class="small cr-player-dock-hint">Your episode is ready in the CrowRules player below. Use the dock to control playback and your queue. Audio is streamed from CrowRules Supabase Storage.</p>');
 savePlayerState();if(window.CRCrowRulesPlayer?.add)window.CRCrowRulesPlayer.add({url:audioUrl,title:meta.title,show:showTitle,id:meta.id,podcast_id:meta.podcast_id,duration_seconds:meta.duration_seconds,artwork_url:meta.artwork_url});
}
async function episodeDetail(){const host=$('[data-episode-detail]');if(!host)return;const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose an episode from the <a href="'+BASE+'episodes/">episode directory</a>.</div>';return}
const queryWithTimeout=(query,label)=>{let timer;return Promise.race([query,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out. Check your connection and try again.')),15000)})]).finally(()=>clearTimeout(timer))};
try{if(!db())throw Error('The podcast database client did not load. Refresh the page and try again.');const q=await queryWithTimeout(db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,published_at,duration_seconds,show_notes,transcript,artwork_url,thumbnail_url,total_plays,play_count').eq('id',id).eq('status','published').eq('is_published',true).eq('is_active',true).maybeSingle(),'Episode lookup');if(q.error)throw q.error;if(!q.data)throw Error('This episode could not be found or is not published.');const e=q.data;const s=await queryWithTimeout(db().from('podcasts').select('id,title,creator_id,artwork_url').eq('id',e.podcast_id).eq('status','published').maybeSingle(),'Show lookup');if(s.error)throw s.error;const title=s.data?.title||'CrowRules Podcasting';e.show_artwork_url=s.data?.artwork_url||null;const episodeUrl=location.origin+location.pathname+'?id='+encodeURIComponent(e.id);const episodeDescription=String(e.description||('Listen to '+e.title+' from '+title+' on CrowRules Podcasting.')).slice(0,300);const episodeArtwork=e.artwork_url||e.thumbnail_url||((youtubeId(e.youtube_video_id||e.video_url))?'https://i.ytimg.com/vi/'+youtubeId(e.youtube_video_id||e.video_url)+'/hqdefault.jpg':null)||e.show_artwork_url;const shareUrl=location.origin+BASE+'share/'+encodeURIComponent(e.id)+'/';const shareText=e.title+' · '+title+' | CrowRules Podcasting';const shareMarkup='<section class="cr-episode-share-panel"><div><span class="cr-episode-share-kicker">PASS THE STORY ALONG</span><h2>Share this episode</h2><p>Share the episode link with its own artwork and preview.</p></div><div class="cr-episode-share-actions"><button type="button" class="btn primary" data-copy-episode-share>Copy share link</button><button type="button" class="btn secondary" data-native-episode-share>Share…</button><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(shareUrl)+'">Facebook ↗</a><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text='+encodeURIComponent(shareText)+'&url='+encodeURIComponent(shareUrl)+'">X ↗</a><a class="btn secondary" target="_blank" rel="noopener noreferrer" href="https://api.whatsapp.com/send?text='+encodeURIComponent(shareText+' '+shareUrl)+'">WhatsApp ↗</a></div><p class="cr-episode-share-status" data-episode-share-status role="status" aria-live="polite">The share link opens this episode with a social preview image.</p></section>';updateCrowRulesSeo({title:e.title+' | '+title+' | CrowRules Podcasting',description:episodeDescription,url:episodeUrl,image:episodeArtwork,type:'PodcastEpisode',schema:{'@context':'https://schema.org','@type':'PodcastEpisode','name':e.title,'description':episodeDescription,'url':episodeUrl,'datePublished':e.published_at||undefined,'episodeNumber':e.episode_number||undefined,'partOfSeries':{'@type':'PodcastSeries','name':title,'url':location.origin+BASE+'show/?id='+encodeURIComponent(e.podcast_id)},'image':episodeArtwork||BASE+'assets/images/crowrules-app-icon.svg','associatedMedia':e.audio_url?{'@type':'MediaObject','contentUrl':e.audio_url,'encodingFormat':'audio/mpeg'}:undefined,'publisher':{'@type':'Organization','name':'CrowRules Entertainment','url':BASE}}});
host.innerHTML='<div class="eyebrow"><a href="'+urlFor('show',e.podcast_id)+'">'+esc(title)+'</a> · Season '+esc(e.season_number??1)+' · Episode '+esc(e.episode_number||'—')+'</div>'+(episodeArtwork?'<div class="cr-episode-feature-art"><img src="'+esc(episodeArtwork)+'" alt="'+esc(e.title)+' episode artwork"></div>':'')+'<h1 class="detail-title">'+esc(e.title)+'</h1><p class="muted">'+(e.published_at?new Date(e.published_at).toLocaleDateString():'')+'</p><p class="small cr-play-count"><strong data-episode-play-count="'+esc(e.id)+'">'+Number(e.total_plays??e.play_count??0).toLocaleString()+'</strong> audio plays</p>'+(e.youtube_video_id||youtubeId(e.audio_url||'')?videoEmbed(e.youtube_video_id||youtubeId(e.audio_url),e.id): (e.video_url?'<div class="video-frame"><video controls playsinline preload="metadata" src="'+esc(e.video_url)+'"></video></div>':''))+(e.audio_url&&!youtubeId(e.audio_url)&&/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aif|aiff|webm)(?:[?#].*)?$/i.test(e.audio_url)?'<div class="panel episode-audio"><div class="eyebrow">Listen to the episode</div><audio class="episode-listener" controls preload="metadata" src="'+esc(e.audio_url)+'"></audio><div class="nx-player-controls"><label>Playback speed <select data-playback-speed><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option><option value="0.75">0.75×</option></select></label><label>Sleep timer <select data-sleep-timer><option value="0">Off</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option><option value="end">End of episode</option></select></label></div><p class="small listening-privacy-note">CrowRules uses a random, pseudonymous playback-session ID for creator listening insights. If you are signed in, My Nest separately saves your playback progress to your account so you can resume across devices. Precise location is not collected for these features.</p><p class="small">Plays: <strong>'+Number(e.total_plays??e.play_count??0).toLocaleString()+'</strong> · Downloads: <strong data-download-count="'+esc(e.id)+'">—</strong></p><p class="cr-episode-audio-actions"><button type="button" class="btn secondary" data-copy-timestamp>Copy link at current time</button> <a class="btn secondary" href="'+esc(e.audio_url)+'" data-episode-download="'+esc(e.id)+'">↓ Download audio</a></p></div>':'')+'<p class="nx-episode-actions"><button type="button" class="btn secondary" data-save-episode>♡ Save to My Nest</button> <button type="button" class="btn secondary" data-queue-episode>＋ Add to queue</button> <button type="button" class="btn secondary" data-follow-show>＋ Follow show</button>'+(s.data?.creator_id?'<button type="button" class="btn secondary" data-follow-creator>♡ Favorite creator</button>':'')+'</p>'+shareMarkup+'<section class="panel episode-description"><h2>About this episode</h2><p>'+esc(e.description||'')+'</p>'+(e.show_notes?'<h3>Show notes</h3><p>'+esc(e.show_notes)+'</p>':'')+'</section><section class="cr-episode-transcript" data-episode-transcript>'+(e.transcript?'<details><summary>Read episode transcript</summary><div class="cr-episode-readable-text">'+esc(e.transcript)+'</div></details>':'')+'</section><section class="cr-episode-related" data-episode-related><div class="cr-episode-related-head"><div><span class="nx-eyebrow">KEEP LISTENING</span><h2>More from '+esc(title)+'</h2><p>More episodes from this show.</p></div><a class="btn secondary" href="'+urlFor('show',e.podcast_id)+'">View show</a></div><div class="cr-episode-related-grid"><p class="small">Finding more episodes…</p></div></section><section data-review-target="episode" data-review-id="'+esc(e.podcast_id)+'" data-review-episode-id="'+esc(e.id)+'"></section><p><a class="btn secondary" href="'+urlFor('show',e.podcast_id)+'">Back to '+esc(title)+'</a></p>';const relatedHost=host.querySelector('[data-episode-related]');if(relatedHost){try{const related=await queryWithTimeout(db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,published_at,duration_seconds,artwork_url,thumbnail_url,youtube_video_id,video_url').eq('podcast_id',e.podcast_id).eq('status','published').eq('is_published',true).eq('is_active',true).neq('id',e.id).order('published_at',{ascending:false}).limit(6),'Related episodes');const grid=relatedHost.querySelector('.cr-episode-related-grid');if(grid){const rows=related.data||[];grid.innerHTML=rows.length?rows.map(item=>'<a class="cr-episode-related-card" href="'+urlFor('episode',item.id)+'"><span class="cr-episode-related-art">'+episodeArtworkMarkup(item,e.show_artwork_url,item.title)+'</span><span class="cr-episode-related-copy"><small>SEASON '+esc(item.season_number??1)+' · EPISODE '+esc(item.episode_number||'—')+'</small><b>'+esc(item.title)+'</b><span>'+(item.published_at?new Date(item.published_at).toLocaleDateString():'Listen now')+'</span></span><span class="cr-episode-related-arrow">↗</span></a>').join(''):'<p class="small">This show has no other published episodes yet. Check back for new releases.</p>'}}catch(error){const grid=relatedHost.querySelector('.cr-episode-related-grid');if(grid)grid.innerHTML='<p class="small">Related episodes are temporarily unavailable. You can still browse the show.</p>';console.warn('Related episodes unavailable:',error)}}const shareStatus=host.querySelector('[data-episode-share-status]');const copyShare=host.querySelector('[data-copy-episode-share]');if(copyShare)copyShare.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(shareUrl);copyShare.textContent='✓ Link copied';if(shareStatus)shareStatus.textContent='Share link copied. Paste it into Facebook or anywhere you want to share.'}catch(error){if(shareStatus)shareStatus.textContent='Copy was blocked by your browser. Use the Facebook, X or WhatsApp share links instead.'}});const nativeShare=host.querySelector('[data-native-episode-share]');if(nativeShare){if(!navigator.share)nativeShare.hidden=true;else nativeShare.addEventListener('click',async()=>{try{await navigator.share({title:shareText,text:episodeDescription,url:shareUrl})}catch(error){if(error.name!=='AbortError'&&shareStatus)shareStatus.textContent='Sharing could not be opened on this device. You can copy the link instead.'}})}wireEpisodeVideoViews(host,e);if(e.audio_url&&!youtubeId(e.audio_url))refreshEpisodeDownloadCounts([e.id],host);const listenerAudio=host.querySelector('.episode-listener');if(listenerAudio){attachGlobalEpisode(listenerAudio,e,title);const startAt=Math.max(0,Number(new URLSearchParams(location.search).get('t'))||0);if(startAt){const globalAudio=setupGlobalPlayer().audio;const seekToEpisodeTime=()=>{if(Number.isFinite(globalAudio.duration)&&globalAudio.duration>0)globalAudio.currentTime=Math.min(startAt,Math.max(0,globalAudio.duration-1))};if(globalAudio.readyState>=1)seekToEpisodeTime();else globalAudio.addEventListener('loadedmetadata',seekToEpisodeTime,{once:true})}let sleepTimeout=null;const speed=host.querySelector('[data-playback-speed]');if(speed)speed.addEventListener('change',()=>{const p=setupGlobalPlayer();p.audio.playbackRate=Number(speed.value)||1;p.dock.querySelector('[data-global-speed]').value=String(p.audio.playbackRate)});const sleep=host.querySelector('[data-sleep-timer]');if(sleep)sleep.addEventListener('change',()=>{if(sleepTimeout)clearTimeout(sleepTimeout);if(sleep.value==='end'){setupGlobalPlayer().audio.addEventListener('ended',()=>setupGlobalPlayer().audio.pause(),{once:true})}else if(Number(sleep.value)>0)sleepTimeout=setTimeout(()=>setupGlobalPlayer().audio.pause(),Number(sleep.value)*60000)})}const timestampButton=host.querySelector('[data-copy-timestamp]');if(timestampButton)timestampButton.addEventListener('click',async()=>{const current=Math.floor(setupGlobalPlayer().audio.currentTime||0);const timestampUrl=location.origin+location.pathname+'?id='+encodeURIComponent(e.id)+'&t='+current;try{await navigator.clipboard.writeText(timestampUrl);timestampButton.textContent='✓ Timestamp link copied';const status=host.querySelector('[data-episode-share-status]');if(status)status.textContent='Copied a link that opens this episode at '+Math.floor(current/60)+':'+String(current%60).padStart(2,'0')+'.'}catch(error){const status=host.querySelector('[data-episode-share-status]');if(status)status.textContent='Clipboard access is unavailable. Current episode time: '+Math.floor(current/60)+':'+String(current%60).padStart(2,'0')+'.'}});const queueButton=host.querySelector('[data-queue-episode]');if(queueButton&&window.CRMyNest)queueButton.addEventListener('click',async()=>{queueButton.disabled=true;try{await window.CRMyNest.addQueue(e.id);queueButton.textContent='✓ Added to queue'}catch(err){alert(err.message);queueButton.disabled=false}});const followButton=host.querySelector('[data-follow-show]');if(followButton&&window.CRMyNest){try{const follows=await window.CRMyNest.getShowFollows();const followed=follows.some(x=>x.podcast_id===e.podcast_id);followButton.textContent=followed?'✓ Following show':'＋ Follow show';followButton.addEventListener('click',async()=>{followButton.disabled=true;try{const on=await window.CRMyNest.toggleShowFollow(e.podcast_id);followButton.textContent=on?'✓ Following show':'＋ Follow show'}catch(err){alert(err.message)}finally{followButton.disabled=false}})}catch(err){console.warn('Show follow state unavailable',err)}}const creatorFollowButton=host.querySelector('[data-follow-creator]');if(creatorFollowButton&&s.data?.creator_id&&window.CRMyNest){try{const follows=await window.CRMyNest.getCreatorFollows();const followed=follows.some(x=>x.creator_id===s.data.creator_id);creatorFollowButton.textContent=followed?'♥ Favorite creator':'♡ Favorite creator';creatorFollowButton.addEventListener('click',async()=>{creatorFollowButton.disabled=true;try{const on=await window.CRMyNest.toggleCreatorFollow(s.data.creator_id);creatorFollowButton.textContent=on?'♥ Favorite creator':'♡ Favorite creator'}catch(err){alert(err.message)}finally{creatorFollowButton.disabled=false}})}catch(err){console.warn('Creator follow state unavailable',err)}}const saveButton=host.querySelector('[data-save-episode]');if(saveButton&&window.CRMyNest){try{const saved=await window.CRMyNest.getSaved();saveButton.textContent=(saved.episodes||[]).some(x=>x.id===e.id)?'♥ Saved to My Nest':'♡ Save to My Nest';saveButton.addEventListener('click',async()=>{saveButton.disabled=true;try{const on=await window.CRMyNest.toggleSaved('episode',e.id,{title:e.title,show:title,url:e.audio_url||''});saveButton.textContent=on?'♥ Saved to My Nest':'♡ Save to My Nest'}catch(err){alert(err.message)}finally{saveButton.disabled=false}})}catch(err){console.warn('My Nest save state unavailable',err)}}
}catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}}
document.addEventListener('input',e=>{const input=e.target.closest('[data-creator-search]');if(!input)return;const query=input.value.trim().toLowerCase(),items=[...document.querySelectorAll('[data-creator-item]')];let shown=0;items.forEach(item=>{const match=!query||(item.dataset.searchText||item.textContent).toLowerCase().includes(query);item.hidden=!match;if(match)shown++});const count=$('[data-creator-filter-count]');if(count)count.textContent=shown+' matching production item'+(shown===1?'':'s')});
document.addEventListener('submit',async e=>{const f=e.target;if(f.matches('[data-create-show]')||f.matches('[data-create-episode]')||f.matches('[data-edit-episode-form]')||f.matches('[data-edit-show-form]')||f.matches('[data-bulk-episode-metadata]')){e.preventDefault();const b=$('button.primary',f);if(b)b.disabled=true;try{if(f.matches('[data-create-show]'))await createShow(f);else if(f.matches('[data-create-episode]'))await createEpisode(f);else if(f.matches('[data-edit-show-form]'))await saveShowEdit(f);else if(f.matches('[data-bulk-episode-metadata]'))await saveBulkEpisodeMetadata(f);else await saveEpisodeEdit(f)}catch(err){msg($('[data-show-message]',f)||$('[data-episode-message]',f)||$('[data-edit-message]',f)||$('[data-show-edit-message]',f)||$('[data-bulk-metadata-message]',f),err.message,true)}finally{if(b&&document.contains(b))b.disabled=false}}});

document.addEventListener('keydown',e=>{
 if(e.key!=='Enter'||e.defaultPrevented||e.target?.tagName==='TEXTAREA')return;
 const form=e.target?.closest?.('[data-email-auth]');
 if(form&&(e.target.id==='email'||e.target.id==='password')){e.preventDefault();form.querySelector('[data-login]')?.click()}
});
document.addEventListener('submit',async e=>{
 const recovery=e.target?.closest?.('[data-password-recovery]');
 if(!recovery)return;
 e.preventDefault();
 const message=recovery.querySelector('[data-password-recovery-message]'),password=recovery.elements.new_password?.value||'',confirm=recovery.elements.confirm_password?.value||'',button=recovery.querySelector('[type="submit"]');
 if(password.length<12){msg(message,'Use a password with at least 12 characters.',true);recovery.elements.new_password?.focus();return}
 if(password!==confirm){msg(message,'The passwords do not match. Please try again.',true);recovery.elements.confirm_password?.focus();return}
 if(button){button.disabled=true;button.setAttribute('aria-busy','true')}
 try{
  const {data,error:sessionError}=await db().auth.getSession();if(sessionError)throw sessionError;
  if(!data.session)throw Error('Your password-reset session has expired. Request a new reset email and use the newest link.');
  const {error}=await db().auth.updateUser({password});if(error)throw error;
  window.__CR_PASSWORD_RECOVERY=false;msg(message,'Your password has been updated. Taking you to your Account Center…');
  setTimeout(()=>location.replace(BASE+'account/'),1200);
 }catch(error){msg(message,error.message||'Your password could not be updated. Request a new reset email and try again.',true)}
 finally{if(button){button.disabled=false;button.removeAttribute('aria-busy')}}
});
document.addEventListener('click',async e=>{
 const detectDuration=e.target.closest('[data-detect-episode-duration]');if(detectDuration){e.preventDefault();const target=document.getElementById(detectDuration.dataset.target),original=detectDuration.textContent;detectDuration.disabled=true;detectDuration.textContent='Reading…';try{const seconds=await detectRemoteMediaDuration(detectDuration.dataset.url);if(!target)throw Error('The duration field is no longer available.');target.value=String(seconds);target.dispatchEvent(new Event('input',{bubbles:true}));detectDuration.textContent='Detected · '+seconds+' sec';}catch(error){const form=detectDuration.closest('form');msg(form?.querySelector('[data-bulk-metadata-message]'),error.message,true);detectDuration.textContent=original;}finally{detectDuration.disabled=false;}return;}
 const shareControl=e.target.closest('[data-cr-share-url]');if(shareControl){e.preventDefault();const shareUrl=shareControl.dataset.crShareUrl,shareTitle=shareControl.dataset.crShareTitle||'CrowRules Podcasting',shareText=shareControl.dataset.crShareText||shareTitle;try{if(navigator.share){await navigator.share({title:shareTitle,text:shareText,url:shareUrl})}else{await navigator.clipboard.writeText(shareUrl);const original=shareControl.textContent;shareControl.textContent='✓ Link copied';setTimeout(()=>{if(document.contains(shareControl))shareControl.textContent=original},2200)}}catch(error){if(error.name!=='AbortError'){try{await navigator.clipboard.writeText(shareUrl);shareControl.textContent='✓ Link copied'}catch(copyError){alert('Copy this share link: '+shareUrl)}}}return}
 const downloadLink=e.target.closest('[data-episode-download]');if(downloadLink){e.preventDefault();const episodeId=downloadLink.dataset.episodeDownload,originalText=downloadLink.textContent;downloadLink.textContent='Preparing download…';downloadLink.setAttribute('aria-busy','true');const record=()=>db().rpc('cr_record_episode_download',{p_episode_id:episodeId,p_session_id:crypto.randomUUID()}).then(({data,error})=>{if(error)throw error;const counter=document.querySelector('[data-download-count="'+episodeId+'"]');if(counter)counter.textContent=Number(data||0).toLocaleString()}).catch(error=>console.warn('Could not record episode download:',error));(async()=>{try{const response=await fetch(downloadLink.href,{mode:'cors'});if(!response.ok)throw Error('Audio file could not be downloaded.');const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),filename=decodeURIComponent(new URL(downloadLink.href).pathname.split('/').pop()||('crowrules-episode-'+episodeId));const anchor=document.createElement('a');anchor.href=objectUrl;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);await record()}catch(error){console.warn('Direct audio download fallback:',error);window.open(downloadLink.href,'_blank','noopener');await record()}finally{downloadLink.textContent=originalText;downloadLink.removeAttribute('aria-busy')}})();return}
 const retry=e.target.closest('[data-auth-retry]');if(retry){authPage();return}
 const toggle=e.target.closest('[data-toggle-password]');if(toggle){const field=$('#password');if(field){const show=field.type==='password';field.type=show?'text':'password';toggle.textContent=show?'Hide':'Show';toggle.setAttribute('aria-label',show?'Hide password':'Show password')}return}
 const authAction=e.target.closest('[data-login],[data-signup],[data-reset-password],[data-resend-verification]');
 if(authAction){
  const email=$('#email')?.value.trim()||'',password=$('#password')?.value||'',message=$('[data-auth-message]');
  const emailInput=$('#email'),validEmail=!!emailInput?.checkValidity();
  if(!validEmail){msg(message,'Enter a valid email address first.',true);$('#email')?.focus();return}
  const original=authAction.textContent;authAction.disabled=true;authAction.setAttribute('aria-busy','true');
  try{
   const redirectTo=new URL(BASE+'auth/',location.origin).href;
   if(authAction.hasAttribute('data-reset-password')){
    const {error}=await db().auth.resetPasswordForEmail(email,{redirectTo:new URL(BASE+'auth/',location.origin).href});if(error)throw error;
    msg(message,'If an account exists for '+email+', a password reset email has been sent. Check Spam/Junk too.');
   }else if(authAction.hasAttribute('data-resend-verification')){
    const {error}=await db().auth.resend({type:'signup',email,options:{emailRedirectTo:redirectTo}});if(error)throw error;
    msg(message,'A new verification email has been requested for '+email+'. Use the newest message and check Spam/Junk.');
   }else if(authAction.hasAttribute('data-login')){
    if(!password){msg(message,'Enter your password to sign in.',true);return}
    const {data,error}=await db().auth.signInWithPassword({email,password});
    if(error){if(/email not confirmed|email_not_confirmed/i.test(error.message||''))throw Error('Your email has not been verified yet. Check your inbox or use “Resend verification email” below.');throw error}
    if(data.session)location.replace(BASE+'account/');
   }else{
    if(password.length<12){msg(message,'Use a password with at least 12 characters.',true);return}
    const displayName=String($('#signup-display-name')?.value||'').trim().slice(0,60);
    if(!displayName){msg(message,'Enter the name you would like displayed on your CrowRules account.',true);$('#signup-display-name')?.focus();return}
    if(!$('#signup-consent')?.checked){msg(message,'Please accept the Terms of Service and Privacy Policy before creating your account.',true);$('#signup-consent')?.focus();return}
    const role=$('#signup-role')?.value==='Creator'?'Creator':'Listener',acceptedAt=new Date().toISOString();
    const {data,error}=await db().auth.signUp({email,password,options:{data:{app:'podcasting',signup_role:role,creator_type:'podcasting',display_name:displayName,terms_accepted:true,terms_accepted_at:acceptedAt,terms_version:'2026-12-28-v1',referral_code:(new URLSearchParams(location.search).get('ref')||'').trim().toUpperCase()||null},emailRedirectTo:redirectTo}});
    if(error)throw error;
    if(data.session)location.replace(BASE+'account/');
    else msg(message,'Account request received. We sent the newest verification link to '+email+'. Open that message to activate your account, then return here to sign in. If it does not arrive, check Spam/Junk or request a new verification email.');
   }
  }catch(x){msg(message,x.message||'That request could not be completed. Please try again.',true)}
  finally{authAction.disabled=false;authAction.removeAttribute('aria-busy');authAction.textContent=original}
  return
 }
 if(e.target.closest('[data-signout]')){await db().auth.signOut();location.href=BASE;return}
 const copyRss=e.target.closest('[data-copy-rss]');if(copyRss){try{const value=copyRss.dataset.copyRss;if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(value);else{const field=document.createElement('textarea');field.value=value;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();const copied=document.execCommand('copy');field.remove();if(!copied)throw Error('Clipboard access is unavailable in this browser.')}msg($('[data-studio-message]'),'RSS feed copied. You can paste it into any podcast directory.')}catch(x){msg($('[data-studio-message]'),x.message,true)}return}
 const saveDistribution=e.target.closest('[data-save-distribution]');if(saveDistribution){const panel=saveDistribution.closest('[data-distribution-panel]');if(!panel)return;const enabled=!!panel.querySelector('[data-dist-enabled]')?.checked,selected=[...panel.querySelectorAll('[data-dist-directory]:checked')].map(x=>x.value),consent=!!panel.querySelector('[data-dist-consent]')?.checked,status=panel.querySelector('[data-dist-status]');saveDistribution.disabled=true;saveDistribution.textContent='Saving…';try{if(enabled&&!consent)throw Error('Please check the explicit authorization box before enabling distribution.');if(enabled&&!selected.length)throw Error('Select at least one podcast directory.');const payload={podcast_id:panel.dataset.podcastId,distribution_enabled:enabled,selected_directories:selected,updated_at:new Date().toISOString()};if(enabled){payload.consent_version='2026-12-14-v1';payload.consented_at=new Date().toISOString();payload.consented_by=user.id;payload.revoked_at=null}else{payload.revoked_at=new Date().toISOString()}const {error}=await db().from('podcast_distribution_settings').upsert(payload,{onConflict:'podcast_id'});if(error)throw error;await studio();msg($('[data-studio-message]'),enabled?'Distribution authorization saved. Automated submissions are not active until directory integrations are connected.':'Distribution disabled for this show.');}catch(x){if(status)status.textContent=x.message;else alert(x.message)}finally{if(document.contains(saveDistribution)){saveDistribution.disabled=false;saveDistribution.textContent='Save distribution preferences'}}return}
 const saveDistStatus=e.target.closest('[data-save-dist-status]');if(saveDistStatus){const panel=saveDistStatus.closest('[data-distribution-panel]'),directory=saveDistStatus.dataset.saveDistStatus,record=saveDistStatus.closest('[data-dist-record]');if(!panel||!record)return;const status=record.querySelector('[data-dist-status-select]')?.value||'not_started',listing=record.querySelector('[data-dist-listing]')?.value.trim()||null,verified=record.querySelector('[data-dist-verified]')?.value||'',notes=record.querySelector('[data-dist-notes]')?.value.trim()||null;saveDistStatus.disabled=true;saveDistStatus.textContent='Saving…';try{if(!panel.querySelector('[data-dist-enabled]')?.checked)throw Error('Enable and authorize distribution for this show first.');if(![...panel.querySelectorAll('[data-dist-directory]:checked')].some(x=>x.value===directory))throw Error('This directory is no longer selected.');if(listing){const parsed=new URL(listing);if(parsed.protocol!=='https:')throw Error('Public listing URLs must use HTTPS.')}if(status==='listed'&&(!listing||!verified))throw Error('To mark a show as listed, add its public HTTPS listing URL and the date you last checked it.');if(notes&&notes.length>1000)throw Error('Directory notes must be 1,000 characters or fewer.');const previous=distributionSubmissions.find(x=>x.podcast_id===panel.dataset.podcastId&&x.directory===directory);const payload={podcast_id:panel.dataset.podcastId,directory,status,listing_url:listing,last_checked_at:verified?new Date(verified+'T12:00:00.000Z').toISOString():null,notes,submitted_at:previous?.submitted_at||(['submitted','pending_review','listed'].includes(status)?new Date().toISOString():null),updated_by:user.id,updated_at:new Date().toISOString()};const {error}=await db().from('podcast_distribution_submissions').upsert(payload,{onConflict:'podcast_id,directory'});if(error)throw error;await studio();msg($('[data-studio-message]'),'Directory status saved.')}catch(x){msg($('[data-studio-message]'),x.message,true)}finally{if(document.contains(saveDistStatus)){saveDistStatus.disabled=false;saveDistStatus.textContent='Save status'}}return}
 const submitIndex=e.target.closest('[data-submit-podcast-index]');if(submitIndex){const panel=submitIndex.closest('[data-distribution-panel]');if(!panel)return;if(!confirm('Submit this show’s public RSS feed to Podcast Index? This adds the feed to a public directory and cannot be undone through the Podcast Index API.'))return;submitIndex.disabled=true;submitIndex.textContent='Submitting…';try{const {data,error}=await db().functions.invoke('podcast-distribution-submit',{body:{podcast_id:panel.dataset.podcastId,confirm:true}});if(error)throw new Error(data?.error||error.message||'Podcast Index submission failed.');if(data?.error)throw new Error(data.error);await studio();msg($('[data-studio-message]'),data?.listing_url?'Podcast Index listing saved.':'Podcast Index accepted the submission request.')}catch(x){msg($('[data-studio-message]'),x.message,true)}finally{if(document.contains(submitIndex)){submitIndex.disabled=false;submitIndex.textContent='Submit to Podcast Index'}}return}
 if(e.target.closest('[data-close-show-editor]')){const editor=$('[data-show-editor]');if(editor)editor.remove();return}
 const del=e.target.closest('[data-delete-episode]');if(del){const id=del.dataset.deleteEpisode;if(!confirm('Delete this episode permanently? It will be removed from your show and public listings. This cannot be undone.'))return;del.disabled=true;del.textContent='Deleting…';try{const check=await db().from('podcast_episodes').select('id,podcast_id,audio_url,video_url,artwork_url,thumbnail_url').eq('id',id).maybeSingle();if(check.error)throw check.error;if(!check.data||!shows.some(s=>s.id===check.data.podcast_id))throw Error('Episode not found in your creator workspace.');const gone=await db().from('podcast_episodes').delete().eq('id',id).eq('podcast_id',check.data.podcast_id);if(gone.error)throw gone.error;for(const assetUrl of [check.data.audio_url,check.data.video_url])await removePodcastStorageObject(assetUrl,['crowrules-podcast-published']);
   for(const assetUrl of [check.data.artwork_url,check.data.thumbnail_url])await removePodcastStorageObject(assetUrl,['cr-podcast-artwork']);await studio();msg($('[data-studio-message]'),'Episode deleted from your creator workspace.')}catch(x){alert(x.message);del.disabled=false;del.textContent='Delete'}return}
 const manageShow=e.target.closest('[data-manage-show]');if(manageShow){try{await openShowDashboard(manageShow.dataset.manageShow)}catch(x){alert(x.message)}return}
 const dashboardEdit=e.target.closest('[data-dashboard-edit-show]');if(dashboardEdit){const panel=$('[data-show-dashboard]');if(panel)panel.remove();try{await openShowEditor(dashboardEdit.dataset.dashboardEditShow)}catch(x){alert(x.message)}return}
 const closeDashboard=e.target.closest('[data-close-show-dashboard]');if(closeDashboard){const panel=$('[data-show-dashboard]');if(panel)panel.remove();return}
 const newShowEpisode=e.target.closest('[data-new-show-episode]');if(newShowEpisode){const form=$('[data-create-episode]'),select=form?.querySelector('[name="podcast_id"]'),season=form?.querySelector('[name="season_number"]');if(select)select.value=newShowEpisode.dataset.newShowEpisode;if(season)season.value=newShowEpisode.dataset.season||'1';form?.scrollIntoView({behavior:'smooth',block:'center'});form?.querySelector('[name="title"]')?.focus();return}
 const copyFeed=e.target.closest('[data-copy-show-feed]');if(copyFeed){const value=copyFeed.dataset.copyShowFeed;try{await navigator.clipboard.writeText(value);copyFeed.textContent='Copied!';setTimeout(()=>copyFeed.textContent='Copy feed URL',1800)}catch(x){window.prompt('Copy your RSS feed URL:',value)}return}
 const editShow=e.target.closest('[data-edit-show]');if(editShow){try{await openShowEditor(editShow.dataset.editShow)}catch(x){alert(x.message)}return}
 const deleteShow=e.target.closest('[data-delete-show]');if(deleteShow){const show=shows.find(s=>s.id===deleteShow.dataset.deleteShow);if(!show)return;const linked=eps.filter(ep=>ep.podcast_id===show.id).length;if(linked){alert('Delete this show’s episodes first. A show with episodes cannot be deleted.');return}if(!confirm('Delete “'+show.title+'” permanently? This cannot be undone.'))return;deleteShow.disabled=true;try{const {error}=await db().from('podcasts').delete().eq('id',show.id).eq('creator_id',creatorId);if(error)throw error;await studio()}catch(x){alert(x.message);deleteShow.disabled=false}return}
 const edit=e.target.closest('[data-edit-episode]');if(edit){try{await openEpisodeEditor(edit.dataset.editEpisode)}catch(x){alert(x.message)}return}
 if(e.target.closest('[data-close-editor]')){const ed=$('[data-episode-editor]');if(ed)ed.remove();return}

 document.addEventListener('change',e=>{const mode=e.target.closest('[data-record-mode]');if(!mode)return;const help=$('[data-record-mode-help]'),start=$('[data-record-start]'),save=$('[data-record-save]');const video=mode.value==='video';if(help)help.textContent=video?'Video uses your camera and microphone. Allow camera and microphone access when your browser asks.':'Audio recording uses your microphone only. No camera permission is needed.';if(start)start.textContent=video?'Start video recording':'Start audio recording';if(save)save.textContent='Save recording';});
document.addEventListener('change',e=>{const introInput=e.target.closest('[data-record-intro]'),outroInput=e.target.closest('[data-record-outro]');if(!introInput&&!outroInput)return;const input=introInput||outroInput,preview=$(introInput?'[data-record-intro-preview]':'[data-record-outro-preview]');if(!preview)return;if(preview.dataset.objectUrl)URL.revokeObjectURL(preview.dataset.objectUrl);const file=input.files?.[0];if(file){const url=URL.createObjectURL(file);preview.src=url;preview.dataset.objectUrl=url;preview.hidden=false}else{preview.removeAttribute('src');preview.hidden=true}});
 const rs=e.target.closest('[data-record-start]');if(rs){try{await startRecording()}catch(x){setRecordStatus(x.message,true);alert(x.message)}return}
 const rp=e.target.closest('[data-record-pause]');if(rp){pauseRecording();return}
 const rr=e.target.closest('[data-record-resume]');if(rr){resumeRecording();return}
 const rt=e.target.closest('[data-record-stop]');if(rt){stopRecording();return}
 const rsave=e.target.closest('[data-record-save]');if(rsave){try{await saveRecording()}catch(x){alert(x.message)}return}
 const directoryPlay=e.target.closest('[data-directory-play]');if(directoryPlay){document.dispatchEvent(new CustomEvent('cr:play-local',{detail:{url:directoryPlay.dataset.audioUrl,title:directoryPlay.dataset.episodeTitle,show:directoryPlay.dataset.showTitle||'CrowRules Podcasting',id:directoryPlay.dataset.episodeId,podcast_id:directoryPlay.dataset.podcastId,duration_seconds:Number(directoryPlay.dataset.duration)||null,autoplay:true}}));return}const preview=e.target.closest('[data-preview]');if(preview){const row=preview.closest('.episode-row');document.dispatchEvent(new CustomEvent('cr:play-local',{detail:{url:preview.dataset.preview,title:preview.dataset.title||row?.querySelector('.row-main b')?.textContent||'Episode preview',show:preview.dataset.show||'CrowRules Podcasting',autoplay:true}}))}
});

async function loadPersistentRouteScripts(parsed,target){
 const scripts=[...parsed.querySelectorAll('script[src]')];
 for(const node of scripts){
  const raw=node.getAttribute('src')||'',src=new URL(raw,target.href).href;
  if(/\/assets\/js\/(?:app|supabase-client|episode-bootstrap|studio-bootstrap)\.js(?:\?|$)/.test(src)||/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/.test(src))continue;
  if([...document.scripts].some(existing=>existing.src===src))continue;
  await new Promise(resolve=>{
   const script=document.createElement('script');
   if(node.type)script.type=node.type;
   script.src=src;
   script.onload=resolve;
   script.onerror=()=>{console.warn('A page enhancement script could not load:',src);resolve()};
   document.body.appendChild(script);
  });
 }
}
async function navigateWithPersistentAudio(url,replace=false){
 const target=new URL(url,location.href);
 if(target.origin!==location.origin||!target.pathname.startsWith(BASE))return false;
 // Creator Studio has a staged bootstrap and DOM observers. Load it as a full page
 // so its required modules bind to the newly-created workspace instead of a replaced DOM.
 if(/\/studio(?:\/|$)/.test(target.pathname))return false;
 try{
  const response=await fetch(target.href,{headers:{'X-Requested-With':'CrowRules-Persistent-Navigation'}});
  if(!response.ok)throw Error('Page request failed: '+response.status);
  const html=await response.text(),parsed=new DOMParser().parseFromString(html,'text/html');
  const nextMain=parsed.querySelector('main'),currentMain=document.querySelector('main');
  if(!nextMain||!currentMain)return false;
  const playerNode=globalPlayer?.dock||null;
  if(playerNode)playerNode.remove();
  currentMain.replaceWith(nextMain);
  if(playerNode)document.body.appendChild(playerNode);
  await loadPersistentRouteScripts(parsed,target);
  document.title=parsed.title||document.title;
  if(replace)history.replaceState({crPersistent:true},'',target.href);
  else history.pushState({crPersistent:true},'',target.href);
  header();mountLiveAudience();
  home();authPage();studio();showsPage();loadHostDirectory();hostDetail();episodesPage();rankingsPage();showDetail();episodeDetail();
  window.__CR_PAGE_VIEW_RECORDED=false;
  recordCrowRulesPageView();updateLiveVisitors();touchCrowRulesPresence();
  if(audienceChannel&&audienceChannel.state==='joined'){
   audienceChannel.track({session_id:liveVisitorId(),role:audienceRole,page_path:audiencePagePath(),online_at:new Date().toISOString()}).then(renderLiveAudience).catch(()=>{});
  }
  window.scrollTo(0,0);
  return true;
 }catch(error){console.warn('Persistent page navigation fell back to a normal page load:',error);return false}
}
function initPersistentAudioNavigation(){
 if(window.__CR_PERSISTENT_NAV_READY)return;
 window.__CR_PERSISTENT_NAV_READY=true;
 document.addEventListener('click',async event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest('a[href]');
  if(!link||link.target&&link.target!=='_self'||link.hasAttribute('download'))return;
  const target=new URL(link.href,location.href);
  if(target.origin!==location.origin||!target.pathname.startsWith(BASE)||target.hash&&target.pathname===location.pathname&&target.search===location.search)return;
  if(!globalPlayer?.audio||!globalPlayer.audio.currentSrc)return;
  event.preventDefault();
  const moved=await navigateWithPersistentAudio(target.href);
  if(!moved)location.href=target.href;
 });
 window.addEventListener('popstate',async()=>{
  const moved=await navigateWithPersistentAudio(location.href,true);
  if(!moved)location.reload();
 });
 window.addEventListener('pagehide',savePlayerState);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')savePlayerState()});
}
function initCrowRulesApp(){
 if(window.__CR_APP_INITIALIZED)return;
 window.__CR_APP_INITIALIZED=true;
 const safe=(name,fn)=>{try{fn()}catch(error){console.error('CrowRules startup module failed: '+name,error)}};
 [
  ['favicon',ensureSitewideFavicon],['header',header],['live audience mount',mountLiveAudience],
  ['live audience start',startLiveAudience],['global player',setupGlobalPlayer],
  ['persistent audio navigation',initPersistentAudioNavigation]
 ].forEach(([name,fn])=>safe(name,fn));
 setTimeout(()=>safe('live audience remount',mountLiveAudience),0);
 if(!window.supabase||!db())console.error('CrowRules Podcasting: Supabase client is unavailable; page data cannot load.');
 safe('notification count',refreshNotificationCount);
 if(db())safe('auth state listener',()=>db().auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY'){window.__CR_PASSWORD_RECOVERY=true;const recoveryHost=$('[data-auth]');if(recoveryHost)renderPasswordRecoveryForm(recoveryHost)}setTimeout(()=>{safe('notification refresh',refreshNotificationCount);safe('audience identity refresh',refreshAudienceIdentity)},0)}));
 [
  ['connection status',checkConnection],['live visitor update',updateLiveVisitors],
  ['page view tracking',recordCrowRulesPageView],['home page',home],['authentication page',authPage],
  ['creator studio',studio],['shows directory',showsPage],['host directory',loadHostDirectory],
  ['host detail',hostDetail],['episodes directory',episodesPage],['rankings',rankingsPage],
  ['show detail',showDetail],['episode detail',episodeDetail]
 ].forEach(([name,fn])=>safe(name,fn));
 setInterval(()=>{safe('live visitor update',updateLiveVisitors);safe('presence heartbeat',touchCrowRulesPresence)},20000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initCrowRulesApp,{once:true});else initCrowRulesApp();
})();