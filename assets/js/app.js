(()=> {
const BASE=location.pathname.includes('/podcasting/')?'/podcasting/':'/';
const $=(s,r=document)=>r.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), slug=v=>String(v||'show').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'show', db=()=>window.CRDB;
let user=null,creatorId=null,shows=[];
let recordingStream=null,mediaRecorder=null,recordingAudioContext=null,recordingMixDestination=null,recordingMicSource=null,recordingIntroAudio=null,recordingOutroAudio=null,recordingIntroUrl=null,recordingOutroUrl=null,recordingOutroPending=false,recordingChunks=[],recordingBlob=null,recordingUrl=null,recordingTimer=null,recordingStartedAt=0,recordingElapsed=0,recordingMode='audio';
const msg=(el,t,b=false)=>{if(el){el.textContent=t;el.className='form-message'+(b?' error':'')}};
const withTimeout=(promise,ms,label)=>{let timer;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' timed out. Check your connection and reload the Studio.')),ms)})]).finally(()=>clearTimeout(timer))};
const urlFor=(path,id)=>BASE+path+'/?id='+encodeURIComponent(id);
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
function videoEmbed(id){return id?'<div class="video-frame"><iframe src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'" title="YouTube video player" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>':''}
async function session(){if(!db())throw Error('Database client did not load.');const {data,error}=await withTimeout(db().auth.getSession(),12000,'Account session check');if(error)throw error;user=data.session?.user||null;return user}
async function getCreator(){
 const m=await withTimeout(db().from('members').select('id,display_name,first_name,last_name').eq('user_id',user.id).maybeSingle(),12000,'Creator profile lookup');if(m.error)throw m.error;
 if(m.data){const c=await withTimeout(db().from('creators').select('id,display_name,name,is_active,created_at').eq('member_id',m.data.id).eq('is_active',true).order('created_at',{ascending:true}).limit(1).maybeSingle(),12000,'Creator access lookup');if(c.error)throw c.error;
 if(c.data){creatorId=c.data.id;return {display_name:c.data.display_name||c.data.name||m.data.display_name||[m.data.first_name,m.data.last_name].filter(Boolean).join(' ')||user.email}}}
 throw Error('Your account is signed in, but it does not have an active podcast creator profile. Choose Creator when creating a new account, or ask a CrowRules administrator to activate creator access.');
}
async function loadShows(){const {data,error}=await db().from('podcasts').select('id,title,slug,category,description,artwork_url,status,total_plays').eq('status','published').order('created_at',{ascending:false}).limit(60);if(error)throw error;shows=data||[];return shows}
async function fetchAllPages(makeQuery,pageSize=500){const rows=[];for(let from=0;;from+=pageSize){const {data,error}=await makeQuery().range(from,from+pageSize-1);if(error)throw error;const page=data||[];rows.push(...page);if(page.length<pageSize)break}return rows}
function header(){const h=$('[data-header]');if(h)h.innerHTML='<div class="shell nav"><a class="brand" href="'+BASE+'">CROWRULES <b>PODCASTING</b></a><nav class="links"><a href="'+BASE+'">Home</a><a href="'+BASE+'shows/">Shows</a><a href="'+BASE+'episodes/">Episodes</a><a href="'+BASE+'rankings/">Rankings</a><a href="'+BASE+'studio/">Creator Studio</a><a href="'+BASE+'auth/">Sign in</a><a href="'+BASE+'account/">Account Center</a><a class="cr-nav-notifications" href="'+BASE+'notifications/">Notifications <span data-notification-count hidden>0</span></a><a href="'+BASE+'messages/">Messages</a><a href="'+BASE+'community/">Community</a><a href="'+BASE+'clubs/">Creator Clubs</a><a href="'+BASE+'events/">Events</a><a href="'+BASE+'live/">Live Rooms</a><a href="'+BASE+'live/studio/">Live Studio</a><a href="'+BASE+'community/feed/">Feed</a></nav><span class="live-visitors" data-live-visitors role="status" aria-live="polite"><i></i><b>—</b> live visitors</span><span class="pill" data-db-status role="status" aria-live="polite">Connecting…</span></div>'}
function liveVisitorId(){try{let id=sessionStorage.getItem('cr_podcasting_tab_visitor_id');if(!id){id=crypto.randomUUID?crypto.randomUUID():([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));sessionStorage.setItem('cr_podcasting_tab_visitor_id',id)}return id}catch{return crypto.randomUUID?crypto.randomUUID():null}}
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
  const {data,error}=await db().auth.getUser();if(error)throw error;
  if(!data.user)return 'guest';
  const member=await db().from('members').select('role').eq('user_id',data.user.id).maybeSingle();
  if(member.error)throw member.error;
  if(!member.data)return 'unverified';
  const role=String(member.data.role||'').trim().toLowerCase();
  if(['creator','host','podcaster'].includes(role))return 'creator';
  if(role==='listener')return 'listener';
  return 'unverified';
 }catch(e){console.info('Audience role lookup unavailable; marking role unverified.',e.message);return 'unverified'}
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
 try{const {data,error}=await db().auth.getUser();if(error)throw error;const current=data.user;
 if(!current){badge.hidden=true;badge.textContent='0';if(notificationChannel){db().removeChannel(notificationChannel);notificationChannel=null}notificationUserId=null;return}
 if(notificationUserId!==current.id){if(notificationChannel)db().removeChannel(notificationChannel);notificationUserId=current.id;
 notificationChannel=db().channel('cr-header-notifications-'+current.id).on('postgres_changes',{event:'*',schema:'public',table:'podcast_listener_notifications',filter:'user_id=eq.'+current.id},()=>refreshNotificationCount()).subscribe()}
 const q=await db().from('podcast_listener_notifications').select('id',{count:'exact',head:true}).eq('user_id',current.id).is('read_at',null);if(q.error)throw q.error;
 const count=q.count||0;badge.textContent=count>99?'99+':String(count);badge.hidden=count===0;badge.setAttribute('aria-label',count+' unread notifications');
 }catch(e){console.warn('Notification count unavailable:',e.message)}
}
async function checkConnection(){const badge=$('[data-db-status]');if(!db()){if(badge)badge.textContent='Database unavailable';return}try{const {error}=await db().from('podcasts').select('id').limit(1);if(error)throw error;if(badge){badge.textContent='Supabase connected';badge.classList.add('connected')}}catch(e){console.warn(e);if(badge){badge.textContent='Connection issue';badge.classList.add('error')}}}
function showCard(s){return '<article class="card show-card"><a class="art art-large" href="'+urlFor('show',s.id)+'">'+(s.artwork_url?'<img src="'+esc(s.artwork_url)+'" alt="'+esc(s.title)+' artwork">':'CR')+'</a><div class="meta">'+esc(s.category||'Podcast')+'</div><h3><a href="'+urlFor('show',s.id)+'">'+esc(s.title)+'</a></h3><p>'+esc(s.description||'')+'</p><a class="btn secondary" href="'+urlFor('show',s.id)+'">Explore show</a></article>'}
async function home(){const el=$('[data-shows]');if(!el)return;try{await loadShows();el.innerHTML=shows.length?shows.slice(0,4).map(showCard).join(''):'<div class="empty">No published shows yet. Check back soon.</div>'}catch(e){el.innerHTML='<div class="empty">The show directory is temporarily unavailable.</div>'}}
async function authPage(){const el=$('[data-auth]');if(!el)return;try{await session()}catch(e){el.textContent=e.message;return}if(user){location.replace(BASE+'account/');return}
el.innerHTML='<div class="panel auth-panel" style="max-width:560px;margin:auto"><div class="row"><h2>Welcome to CrowRules</h2><span class="pill">One account</span></div><p class="muted">Sign in or create your account using a social account.</p><div class="oauth-grid"><button class="oauth-button" type="button" data-oauth="discord"><span class="oauth-mark">D</span>Continue with Discord</button><button class="oauth-button" type="button" data-oauth="twitch"><span class="oauth-mark">T</span>Continue with Twitch</button><button class="oauth-button" type="button" data-oauth="azure"><span class="oauth-mark">M</span>Continue with Microsoft</button><button class="oauth-button" type="button" data-oauth="google"><span class="oauth-mark">G</span>Continue with Google</button></div><div class="auth-divider"><span>or use email</span></div><div class="field"><label>Email</label><input id="email" type="email" autocomplete="email" required></div><div class="field" style="margin-top:12px"><label>Password</label><input id="password" type="password" minlength="8" autocomplete="current-password" required></div><div class="field" style="margin-top:12px"><label>Creating an account as</label><select id="signup-role"><option value="Listener">Listener</option><option value="Creator">Podcast creator</option></select></div><div class="actions"><button class="primary" data-login>Sign in</button><button class="secondary" data-signup>Create account</button></div><div class="form-message" data-auth-message role="status" aria-live="polite"></div></div>'}

async function studio(){
 const el=$('[data-studio]');if(!el)return;
 try{
  await session();if(!user){el.innerHTML='<div class="panel"><h2>Sign in to your studio</h2><p>Create shows, upload audio and publish episodes from one place.</p><a class="btn" href="'+BASE+'auth/">Sign in / Create account</a></div>';return}
  const p=await getCreator();const q=await withTimeout(db().from('podcasts').select('id,title,slug,category,description,status,total_plays').eq('creator_id',creatorId).order('created_at',{ascending:false}),12000,'Show list loading');if(q.error)throw q.error;shows=q.data||[];
  const ids=shows.map(s=>s.id);let eps=[];if(ids.length){const r=await withTimeout(db().from('podcast_episodes').select('id,podcast_id,title,status,is_published,audio_url,video_url,youtube_video_id,created_at,season_number,episode_number').in('podcast_id',ids).order('created_at',{ascending:false}),12000,'Episode list loading');if(r.error)throw r.error;eps=r.data||[]}
  el.innerHTML='<section class="studio-cinematic-hero"><div class="studio-hero-copy"><div class="eyebrow">CrowRules Creator Studio</div><h1>Make something worth hearing.</h1><p>From the first take to the next great episode, your creative universe starts here.</p><span class="studio-hero-tag">ONE COMPANY. ONE UNIVERSE.</span></div><div class="studio-hero-image" role="img" aria-label="A raven perched on a mossy branch in a shadowed forest"></div></section><div class="row"><div><div class="eyebrow">Creator workspace</div><h2>Welcome, '+esc(p.display_name||user.email)+'.</h2><p class="muted">Your shows, seasons, video and episode publishing.</p></div><button class="secondary" data-signout>Sign out</button></div><div class="grid stats" style="margin:20px 0"><div class="card"><div class="eyebrow">Your shows</div><h2>'+shows.length+'</h2></div><div class="card"><div class="eyebrow">Episodes</div><h2>'+eps.length+'</h2></div><div class="card"><div class="eyebrow">Published</div><h2>'+eps.filter(e=>e.is_published).length+'</h2></div></div><section class="cr-studio-toolstrip" aria-label="Creator workspace shortcuts"><a href="../studio/analytics/"><span>01</span><b>Creator Pulse</b><small>Performance & insights</small></a><a href="../studio/growth/"><span>02</span><b>Growth Center</b><small>Audience development</small></a><a href="../library/"><span>03</span><b>My Listening Nest</b><small>Preview the listener view</small></a></section><section class="cr-studio-library-tools"><label for="cr-studio-search">Production ledger search</label><input id="cr-studio-search" type="search" data-creator-search placeholder="Search your shows and episodes…" autocomplete="off"><span data-creator-filter-count>'+shows.length+' shows · '+eps.length+' episodes</span></section><section class="panel recording-panel" style="margin:18px 0"><div class="eyebrow">Creator recording booth</div><h2>Record audio or video</h2><p class="muted">Record an audio-only episode or use your camera and microphone for a video episode. Preview your take, then publish it directly to your selected show.</p><div class="field"><label>Recording format</label><select data-record-mode><option value="audio">Audio podcast</option><option value="video">Video podcast</option></select><p class="small">Video recording requires camera and microphone permission. Use a current browser over HTTPS.</p></div><div class="form-grid"><div class="field"><label>Show</label><select data-record-show required>'+(shows.length?shows.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join(''):'<option value="">Create a show first</option>')+'</select></div><div class="field"><label>Episode title</label><input data-record-title maxlength="180" placeholder="Give this recording a title"></div><div class="field"><label>Season</label><input data-record-season type="number" min="0" value="1"></div><div class="field"><label>Episode number</label><input data-record-number type="number" min="1" placeholder="Optional"></div></div><div class="field"><label>Description (optional)</label><textarea data-record-description maxlength="4000" placeholder="What is this episode about?"></textarea></div><section class="panel cr-studio-music-library" data-free-music-library style="margin:16px 0;padding:18px">\n<div class="eyebrow">FREE MUSIC LIBRARY · 492 TRACKS</div>\n<h3 style="margin:4px 0 8px">Choose an intro or outro track</h3>\n<p class="small">Explore a much larger catalog of instrumental music. Preview tracks, search by genre or mood, and download MP3 or lossless WAV files. After downloading, choose the file in the intro or outro upload fields below to mix it into your recording.</p>\n<div class="cr-studio-music-stats"><span><b>492</b> tracks</span><span><b>57</b> genres</span><span><b>CC0</b> license</span><span><b>MP3 + WAV</b> downloads</span></div>\n<div class="cr-studio-music-actions"><a class="primary" href="https://kaino.dev/library/music" target="_blank" rel="noopener noreferrer">Browse all 492 tracks ↗</a><a class="secondary" href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">Read CC0 license ↗</a></div>\n<details class="cr-studio-music-dropdown" style="margin:14px 0;border:1px solid rgba(190,35,65,.45);border-radius:12px;overflow:hidden"><summary style="cursor:pointer;padding:14px 16px;background:rgba(150,20,48,.16);font-weight:700">♫ Browse & listen to the Kaino music catalog <span class="small" style="font-weight:400">· open to preview and choose a track</span></summary>\n<div style="padding:14px"><p class="small">Open the catalog below, listen to previews, and download the song you want as MP3 or WAV. Then close this dropdown and select the downloaded file in the Intro Song or Outro Song field below. You can use either field—or both.</p>\n<div class="cr-studio-music-embed-wrap">\n<iframe class="cr-studio-music-embed" src="https://kaino.dev/library/music" title="Kaino free music catalog — preview and download tracks" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>\n</div>\n<p class="small cr-studio-music-fallback">If the catalog does not display here, <a href="https://kaino.dev/library/music" target="_blank" rel="noopener noreferrer">open Kaino’s music catalog in a new tab</a>. Preview and download your chosen MP3 or WAV, then return here and select it below.</p></div>\n</details>\n<div class="cr-studio-music-licence"><b>License:</b> Kaino identifies its music as CC0 1.0 Universal (public-domain dedication), permitting commercial use without required attribution. Check the individual source page and license before publishing; the library provider notes that it cannot guarantee every track is free of resemblance to existing works.</div>\n<p class="small">The CrowRules recording mixer uses the audio file you select below. Downloading from the catalog does not automatically attach the track to your recording.</p>\n</section><div class="field"><label>Episode intro song (optional)</label><input data-record-intro type="file" accept="audio/*"><p class="small">Add a music bed or intro sting. It will be mixed into the beginning of your finished recording.</p><audio data-record-intro-preview controls hidden style="width:100%;margin-top:8px"></audio></div><div class="field"><label>Episode outro song (optional)</label><input data-record-outro type="file" accept="audio/*"><p class="small">The outro plays when you press Stop, and the recorder captures it before finishing the episode.</p><audio data-record-outro-preview controls hidden style="width:100%;margin-top:8px"></audio></div><div class="recording-status" data-record-status role="status" aria-live="polite">Microphone is ready when you are.</div><div class="recording-clock" data-record-clock>00:00</div><div class="actions recording-actions"><button class="primary" type="button" data-record-start '+(!shows.length?'disabled':'')+'>Start recording</button><button class="secondary" type="button" data-record-pause disabled>Pause</button><button class="secondary" type="button" data-record-resume disabled>Resume</button><button class="secondary" type="button" data-record-stop disabled>Stop</button><button class="primary" type="button" data-record-save disabled>Publish episode</button></div><audio data-record-preview controls hidden style="width:100%;margin-top:14px"></audio><video data-record-video-preview controls playsinline hidden style="width:100%;max-height:420px;background:#050507;margin-top:14px;border-radius:12px"></video><p class="small">Microphone permission is requested only when you start. Recordings stay in your browser until you choose Save as episode. Saving automatically publishes the finished episode to the selected show. Make sure your show and recording are ready for listeners.</p></section><div class="grid"><section class="panel"><div class="eyebrow">Start here</div><h2>Create a show</h2><form data-create-show class="stack"><div class="field"><label>Show title</label><input name="title" maxlength="150" required placeholder="Your podcast name"></div><div class="field"><label>Category</label><input name="category" maxlength="80" placeholder="Conversation, culture, stories…"></div><div class="field"><label>Description</label><textarea name="description" maxlength="2000" required placeholder="What is your show about?"></textarea></div><div class="field"><label>Show artwork (optional)</label><input name="artwork" type="file" accept="image/jpeg,image/png,image/webp"></div><button class="primary">Create show</button><div class="form-message" data-show-message></div></form></section><section class="panel"><div class="eyebrow">Publish an episode</div><h2>Upload & publish</h2><form data-create-episode class="stack"><div class="field"><label>Show</label><select name="podcast_id" required>'+(shows.length?shows.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join(''):'<option value="">Create a show first</option>')+'</select></div><div class="field"><label>Episode title</label><input name="title" maxlength="180" required></div><div class="field"><label>Episode description</label><textarea name="description" maxlength="4000"></textarea></div><div class="form-grid"><div class="field"><label>Season</label><input name="season_number" type="number" min="0" value="1"></div><div class="field"><label>Episode number</label><input name="episode_number" type="number" min="1" placeholder="Optional"></div></div><div class="field"><label>Audio episode file (optional)</label><input name="audio" type="file" accept="audio/*"></div><div class="field"><label>Recorded video episode file (optional)</label><input name="video" type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v"><p class="small">Upload an MP4, WebM, or MOV recording. Video uploads are limited to 500 MB per episode.</p></div><div class="field"><label>YouTube video URL (optional)</label><input name="youtube_url" type="url" placeholder="https://www.youtube.com/watch?v=…"><p class="small">Paste a YouTube watch, youtu.be, Shorts, or live URL. The video will appear on the episode page.</p></div><button class="primary" '+(!shows.length?'disabled':'')+'>Upload & publish episode</button><div class="form-message" data-episode-message></div><p class="small">Your episode is automatically published to the selected show after upload. If that show is still a draft, it will be published first.</p></form></section></div><section class="panel" style="margin-top:18px"><div class="eyebrow">Production ledger</div><h2>Your shows and episodes</h2>'+(shows.length?shows.map(s=>'<div class="show-row" data-creator-item data-search-text="'+esc(s.title+' '+(s.category||'')+' '+s.status)+'"><a class="art" href="'+urlFor('show',s.id)+'">CR</a><div class="row-main"><b>'+esc(s.title)+'</b><p>'+esc(s.category||'Podcast')+' · '+esc(s.status)+'</p><a href="'+urlFor('show',s.id)+'">Open show page</a></div><span class="pill">'+eps.filter(e=>e.podcast_id===s.id).length+' episodes</span><button class="secondary" data-publish-show="'+s.id+'" '+(s.status==='published'?'disabled':'')+'>Publish show</button></div>').join(''):'<div class="empty">Your first show will appear here.</div>')+(eps.length?eps.map(e=>'<div class="episode-row" data-creator-item data-search-text="'+esc(e.title+' '+(shows.find(s=>s.id===e.podcast_id)?.title||'Show')+' '+(e.status||''))+'"><div class="art">♫</div><div class="row-main"><b>'+esc(e.title)+'</b><p>'+esc(shows.find(s=>s.id===e.podcast_id)?.title||'Show')+' · Season '+esc(e.season_number??1)+' · '+esc(e.status||'draft')+(e.youtube_video_id?' · YouTube':(e.video_url?' · Video':''))+'</p></div><a href="'+urlFor('episode',e.id)+'">Episode page</a>'+(e.audio_url?'<button class="secondary" data-preview="'+esc(e.audio_url)+'">Preview</button>':'')+'<button class="secondary" data-edit-episode="'+e.id+'">Edit</button><button class="secondary" data-publish-episode="'+e.id+'" '+(e.is_published?'disabled':'')+'>Publish episode</button><button class="secondary cr-danger-action" type="button" data-delete-episode="'+e.id+'">Delete</button></div>').join(''):'')+'</section><div class="form-message" data-studio-message></div>';
 }catch(e){el.innerHTML='<div class="panel"><h2>Creator access needed</h2><p>'+esc(e.message)+'</p><a class="btn secondary" href="'+BASE+'auth/">Account</a></div>'}
}
async function createShow(form){
 const fd=new FormData(form),title=String(fd.get('title')).trim(),file=fd.get('artwork');let artworkUrl=null;
 if(file?.size){const path=user.id+'/shows/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const up=await db().storage.from('cr-podcast-artwork').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;artworkUrl=db().storage.from('cr-podcast-artwork').getPublicUrl(path).data.publicUrl}
 const {error}=await db().from('podcasts').insert({creator_id:creatorId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),category:String(fd.get('category')||'').trim()||'Podcast',description:String(fd.get('description')||'').trim(),artwork_url:artworkUrl,status:'draft'});if(error)throw error;await studio();msg($('[data-studio-message]'),'Show created. Add seasons and episodes to your show.');
}
async function ensureShowPublished(podcastId){
 const show=shows.find(item=>item.id===podcastId);if(!show)throw Error('Choose one of your shows.');
 if(show.status==='published')return;
 const {error}=await db().from('podcasts').update({status:'published',published_at:new Date().toISOString()}).eq('id',podcastId).eq('creator_id',creatorId);
 if(error)throw error;show.status='published';
}

async function createEpisode(form){
 const fd=new FormData(form),audioFile=fd.get('audio'),videoFile=fd.get('video'),podcastId=String(fd.get('podcast_id')),title=String(fd.get('title')).trim(),youtubeUrl=String(fd.get('youtube_url')||'').trim(),videoId=youtubeId(youtubeUrl);
 if(!audioFile?.size&&!videoFile?.size&&!videoId)throw Error('Add an audio file, a video file, or a valid YouTube URL.');
 if(audioFile?.size&&videoFile?.size)throw Error('Choose either an audio file or a video file for this episode. You can also add a YouTube link.');
 if(videoFile?.size&&videoId)throw Error('Choose either a hosted video file or a YouTube link, not both.');
 if(youtubeUrl&&!videoId)throw Error('That YouTube URL is not recognized. Paste a standard YouTube, youtu.be, Shorts, or live URL.');
 const file=videoFile?.size?videoFile:audioFile;
 if(file?.size>500*1024*1024)throw Error('Media file must be 500 MB or smaller.');
 if(!shows.some(s=>s.id===podcastId))throw Error('Choose one of your shows.');
 const isVideo=!!videoFile?.size;let mediaUrl=null,path=null;
 if(file?.size){path=user.id+'/'+podcastId+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const up=await db().storage.from('crowrules-podcast-published').upload(path,file,{contentType:file.type||(isVideo?'video/mp4':'audio/mpeg'),upsert:false});if(up.error)throw up.error;mediaUrl=db().storage.from('crowrules-podcast-published').getPublicUrl(path).data.publicUrl}
 const row={podcast_id:podcastId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),description:String(fd.get('description')||'').trim(),season_number:Number(fd.get('season_number')||1),episode_number:fd.get('episode_number')?Number(fd.get('episode_number')):null,audio_url:isVideo?null:mediaUrl,video_url:videoId?youtubeUrl:(isVideo?mediaUrl:null),youtube_video_id:videoId,status:'published',is_published:true,is_active:true,production_stage:'published',published_at:new Date().toISOString(),access_level:'free'};
 await ensureShowPublished(podcastId);
 const {error}=await db().from('podcast_episodes').insert(row);if(error){if(path)await db().storage.from('crowrules-podcast-published').remove([path]);throw error}
 await studio();msg($('[data-studio-message]'),'Episode published successfully to '+(shows.find(s=>s.id===podcastId)?.title||'your selected show')+'. It is now available to listeners.');
}


async function openEpisodeEditor(id){
 const host=$('[data-studio]');if(!host)return;
 const q=await db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,show_notes,transcript,is_explicit,tags').eq('id',id).maybeSingle();
 if(q.error)throw q.error;if(!q.data)throw Error('Episode not found or you do not have permission to edit it.');
 const e=q.data;
 let panel=$('[data-episode-editor]',host);if(panel)panel.remove();
 host.insertAdjacentHTML('beforeend','<section class="panel episode-editor" data-episode-editor><div class="row"><div><div class="eyebrow">Episode editor</div><h2>Edit episode</h2></div><button class="secondary" type="button" data-close-editor>Close</button></div><form data-edit-episode-form data-id="'+esc(e.id)+'" class="stack"><div class="field"><label>Episode title</label><input name="title" maxlength="180" required value="'+esc(e.title)+'"></div><div class="field"><label>Description</label><textarea name="description" maxlength="4000">'+esc(e.description||'')+'</textarea></div><div class="form-grid"><div class="field"><label>Season</label><input name="season_number" type="number" min="0" value="'+esc(e.season_number??1)+'"></div><div class="field"><label>Episode number</label><input name="episode_number" type="number" min="1" value="'+esc(e.episode_number??'')+'"></div></div><div class="field"><label>YouTube or hosted video URL</label><input name="youtube_url" type="url" value="'+esc(e.video_url||'')+'" placeholder="YouTube link or hosted MP4/WebM URL"></div><div class="field"><label>Replace audio file (optional)</label><input name="audio" type="file" accept="audio/*"><p class="small">Leave blank to keep the current audio.</p></div><div class="field"><label>Replace video file (optional)</label><input name="video" type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v"><p class="small">Leave blank to keep the current video.</p></div><div class="field"><label>Show notes</label><textarea name="show_notes" maxlength="12000">'+esc(e.show_notes||'')+'</textarea></div><div class="field"><label>Transcript</label><textarea name="transcript" maxlength="100000">'+esc(e.transcript||'')+'</textarea></div><label class="check-row"><input type="checkbox" name="is_explicit" '+(e.is_explicit?'checked':'')+'> Contains explicit content</label><div class="form-message" data-edit-message></div><div class="actions"><button class="primary">Save episode changes</button></div></form></section>');
 panel=$('[data-episode-editor]',host);panel.scrollIntoView({behavior:'smooth',block:'start'});
}
async function saveEpisodeEdit(form){
 const id=form.dataset.id,fd=new FormData(form),title=String(fd.get('title')||'').trim(),youtubeUrl=String(fd.get('youtube_url')||'').trim(),videoId=youtubeId(youtubeUrl),audioFile=fd.get('audio'),videoFile=fd.get('video');
 const file=videoFile?.size?videoFile:audioFile;
 if(audioFile?.size&&videoFile?.size)throw Error('Replace either audio or video in one save, not both.');
 if(youtubeUrl&&!videoId&&!/^https:\/\//i.test(youtubeUrl))throw Error('Enter a valid YouTube URL or secure hosted video URL.');
 if(!title)throw Error('Episode title is required.');
 if(youtubeUrl&&!videoId&&!/^https:\/\//i.test(youtubeUrl))throw Error('Enter a valid YouTube URL or secure hosted video URL.');
 const season=Number(fd.get('season_number')||0),number=fd.get('episode_number')?Number(fd.get('episode_number')):null;
 if(!Number.isInteger(season)||season<0|| (number!==null&&(!Number.isInteger(number)||number<1)))throw Error('Season and episode numbers must be valid whole numbers.');
 const patch={title,description:String(fd.get('description')||'').trim(),season_number:season,episode_number:number,video_url:youtubeUrl||null,youtube_video_id:videoId,show_notes:String(fd.get('show_notes')||'').trim()||null,transcript:String(fd.get('transcript')||'').trim()||null,is_explicit:fd.get('is_explicit')==='on',updated_at:new Date().toISOString()};
 let uploadedPath=null;
 if(file?.size){
  if(file.size>500*1024*1024)throw Error('Media file must be 500 MB or smaller.');
  const old=await db().from('podcast_episodes').select('podcast_id').eq('id',id).maybeSingle();if(old.error)throw old.error;if(!old.data)throw Error('Episode not found.');
  uploadedPath=user.id+'/'+old.data.podcast_id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
  const up=await db().storage.from('crowrules-podcast-published').upload(uploadedPath,file,{contentType:file.type||'audio/mpeg',upsert:false});if(up.error)throw up.error;
  const mediaUrl=db().storage.from('crowrules-podcast-published').getPublicUrl(uploadedPath).data.publicUrl;
  if(videoFile?.size){patch.video_url=mediaUrl;patch.youtube_video_id=null}else{patch.audio_url=mediaUrl}
 }
 const {error}=await db().from('podcast_episodes').update(patch).eq('id',id);if(error){if(uploadedPath)await db().storage.from('crowrules-podcast-published').remove([uploadedPath]);throw error}
 await studio();msg($('[data-studio-message]'),'Episode updated successfully. Its public episode page and show listing now use the saved details.');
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
  recordingBlob=new Blob(recordingChunks,{type:mediaRecorder.mimeType||(recordingMode==='video'?'video/webm':'audio/webm')});releaseRecordingStream();
  [recordingIntroAudio,recordingOutroAudio].forEach(a=>{if(a){a.pause();a.removeAttribute('src');a.load()}});recordingIntroAudio=recordingOutroAudio=null;
  if(recordingAudioContext){recordingAudioContext.close().catch(()=>{});recordingAudioContext=null}recordingMixDestination=recordingMicSource=null;[recordingIntroUrl,recordingOutroUrl].forEach(u=>{if(u)URL.revokeObjectURL(u)});recordingIntroUrl=recordingOutroUrl=null;recordingOutroPending=false;
  if(recordingUrl)URL.revokeObjectURL(recordingUrl);recordingUrl=URL.createObjectURL(recordingBlob);
  const preview=recordingMode==='video'?videoPreview:audioPreview;
  if(preview){preview.src=recordingUrl;preview.hidden=false}
  const save=$('[data-record-save]');if(save)save.disabled=!recordingBlob||!recordingBlob.size;
  setRecordStatus('Recording ready. Preview it, then save it to your selected show.');
  if(recordingTimer){clearInterval(recordingTimer);recordingTimer=null}updateRecordClock();
  const start=$('[data-record-start]'),pause=$('[data-record-pause]'),resume=$('[data-record-resume]'),stop=$('[data-record-stop]');
  if(start)start.disabled=false;if(pause)pause.disabled=true;if(resume)resume.disabled=true;if(stop)stop.disabled=true;
 };
 mediaRecorder.start(1000);recordingStartedAt=Date.now();recordingElapsed=0;recordingTimer=setInterval(updateRecordClock,250);
 if(recordingIntroAudio){recordingIntroAudio.currentTime=0;recordingIntroAudio.play().catch(()=>setRecordStatus('Recording started. Your browser blocked intro playback; check the intro audio preview and try again.',true))}
 const start=$('[data-record-start]'),pause=$('[data-record-pause]'),resume=$('[data-record-resume]'),stop=$('[data-record-stop]');
 if(start)start.disabled=true;if(pause)pause.disabled=false;if(resume)resume.disabled=true;if(stop)stop.disabled=false;
 setRecordStatus(recordingMode==='video'?'Recording video… keep your camera framed and speak naturally.':'Recording audio… speak naturally. You can pause or stop when finished.');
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
 const button=$('[data-record-save]');if(button)button.disabled=true;
 const isVideo=recordingMode==='video',mime=recordingBlob.type|| (isVideo?'video/webm':'audio/webm'),ext=mime.includes('mp4')?'mp4':mime.includes('quicktime')?'mov':mime.includes('webm')?'webm':'m4a',path=user.id+'/'+podcastId+'/'+crypto.randomUUID()+'-recording.'+ext;
 try{
  setRecordStatus('Uploading your '+(isVideo?'video':'audio')+' recording…');
  const up=await db().storage.from('crowrules-podcast-published').upload(path,recordingBlob,{contentType:mime,upsert:false});if(up.error)throw up.error;
  const mediaUrl=db().storage.from('crowrules-podcast-published').getPublicUrl(path).data.publicUrl;
  const row={podcast_id:podcastId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),description,season_number:season,episode_number:number?Number(number):null,audio_url:isVideo?null:mediaUrl,video_url:isVideo?mediaUrl:null,status:'published',is_published:true,is_active:true,production_stage:'published',published_at:new Date().toISOString(),access_level:'free'};
  await ensureShowPublished(podcastId);
  const {error}=await db().from('podcast_episodes').insert(row);
  if(error){await db().storage.from('crowrules-podcast-published').remove([path]);throw error}
  recordingBlob=null;recordingChunks=[];if(recordingUrl){URL.revokeObjectURL(recordingUrl);recordingUrl=null}
  await studio();msg($('[data-studio-message]'),(isVideo?'Video':'Audio')+' episode published successfully to '+(shows.find(s=>s.id===podcastId)?.title||'your selected show')+'. It is now available to listeners.');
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
  host.innerHTML=count?'<div class="cr-host-directory-count"><strong>'+count.toLocaleString()+'</strong> '+(count===1?'host':'hosts')+' in the CrowRules network</div><div class="cr-host-grid">'+active.map(x=>hostCard(x,showsBy[x.id]||[])).join('')+'</div>':'<div class="cr-host-directory-count"><strong>0</strong> hosts in the CrowRules network</div><div class="empty">Host profiles are being prepared. Check back soon.</div>';
 }catch(e){host.innerHTML='<div class="empty">Host profiles are temporarily unavailable: '+esc(e.message)+'</div>'}
}
function hostCard(c,items){
 const name=c.display_name||c.name||'CrowRules Host',id=c.id;
 return '<article class="cr-host-card"><a class="cr-host-avatar" href="'+urlFor('host',id)+'">'+(c.avatar_url?'<img loading="lazy" src="'+esc(c.avatar_url)+'" alt="'+esc(name)+'">':'<span>'+esc(name.split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase())+'</span>')+'</a><div class="cr-host-card-copy">'+(c.is_featured?'<span class="cr-host-featured">FEATURED HOST</span>':'<span class="cr-host-kicker">CROWRULES HOST</span>')+'<h2><a href="'+urlFor('host',id)+'">'+esc(name)+'</a></h2><p>'+esc(c.bio||'Independent podcast host and creator on the CrowRules network.')+'</p><div class="cr-host-meta">'+items.length+' published '+(items.length===1?'show':'shows')+'</div><a class="cr-host-open" href="'+urlFor('host',id)+'">View host profile →</a></div></article>';
}
async function hostDetail(){
 const host=$('[data-host-detail]');if(!host)return;
 const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose a host from the <a href="'+BASE+'hosts/">host directory</a>.</div>';return}
 try{
  const cr=await db().from('creators').select('id,name,display_name,bio,avatar_url,slug,role,discipline,is_featured,member_id').eq('id',id).eq('is_active',true).maybeSingle();
  if(cr.error)throw cr.error;if(!cr.data)throw Error('This host profile could not be found.');
  const p=cr.data,name=p.display_name||p.name||'CrowRules Host';
  const sr=await fetchAllPages(()=>db().from('podcasts').select('id,title,description,category,artwork_url,total_plays,created_at').eq('creator_id',id).eq('status','published').order('total_plays',{ascending:false}));
  const showIds=sr.map(s=>s.id);let eps=[];
  if(showIds.length)eps=await fetchAllPages(()=>db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,published_at,total_plays,play_count').in('podcast_id',showIds).eq('status','published').eq('is_published',true).eq('is_active',true).order('published_at',{ascending:false}));
  const plays=sr.reduce((n,s)=>n+Number(s.total_plays||0),0),avatar=p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="'+esc(name)+'">':'<span>'+esc(name.split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase())+'</span>';
  const authState=await db().auth.getSession(),viewer=authState.data?.session?.user;let canEditAvatar=false;
  if(viewer){const member=await db().from('members').select('id').eq('user_id',viewer.id).maybeSingle();canEditAvatar=!member.error&&member.data?.id===p.member_id}
  const avatarEditor=canEditAvatar?'<div class="cr-avatar-editor"><label for="cr-host-avatar-file">Update your profile photo</label><input id="cr-host-avatar-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif"><button class="btn primary" type="button" data-host-avatar-upload>Upload avatar</button><p class="form-message" data-host-avatar-message aria-live="polite">JPG, PNG, WebP or GIF · Max 5 MB</p></div>':'';

  host.innerHTML='<section class="cr-host-hero"><div class="cr-host-profile-avatar">'+avatar+'</div><div><span class="cr-host-kicker">CROWRULES HOST PROFILE</span><h1>'+esc(name)+'</h1>'+(p.discipline?'<p class="cr-host-discipline">'+esc(p.discipline)+'</p>':'')+'<p class="cr-host-bio">'+esc(p.bio||'An independent voice in the CrowRules Podcasting universe.')+'</p><div class="cr-host-stats"><span><b>'+sr.length+'</b> Published shows</span><span><b>'+eps.length+'</b> Published episodes</span><span><b>'+plays.toLocaleString()+'</b> Show plays</span><span><b data-host-follow-count>—</b> Followers</span></div><div class="cr-host-follow-wrap"><button class="btn primary" type="button" data-host-follow>＋ Follow host</button><p class="small muted">Get CrowRules notifications when this host releases new episodes and announcements.</p><p class="form-message" data-host-follow-message aria-live="polite"></p></div>'+avatarEditor+'</div></section><section class="cr-host-content"><div class="cr-host-section-head"><div><span class="cr-host-kicker">THE SHOWS</span><h2>Hosted series</h2></div></div>'+(sr.length?'<div class="show-grid">'+sr.map(showCard).join('')+'</div>':'<div class="empty">No published shows yet.</div>')+'<div class="cr-host-section-head"><div><span class="cr-host-kicker">LATEST RELEASES</span><h2>Recent episodes</h2></div></div>'+(eps.length?'<div class="stack">'+eps.slice(0,12).map(e=>episodeRow(e,sr.find(s=>s.id===e.podcast_id)?.title||name)).join('')+'</div>':'<div class="empty">No published episodes yet.</div>')+'</section>';
 const followBtn=host.querySelector('[data-host-follow]'),followCount=host.querySelector('[data-host-follow-count]'),followMsg=host.querySelector('[data-host-follow-message]');
  const countResult=await db().from('creator_follows').select('id',{count:'exact',head:true}).eq('creator_id',id);if(!countResult.error&&followCount)followCount.textContent=Number(countResult.count||0).toLocaleString();
  const syncFollow=async()=>{const sessionResult=await db().auth.getSession();const current=sessionResult.data?.session?.user;if(!current){followBtn.textContent='Sign in to follow';followBtn.dataset.requiresAuth='true';return false}const state=await db().from('creator_follows').select('id').eq('creator_id',id).eq('user_id',current.id).maybeSingle();if(state.error)throw state.error;followBtn.textContent=state.data?'✓ Following':'＋ Follow host';followBtn.dataset.following=state.data?'true':'false';return !!state.data};
  await syncFollow();followBtn?.addEventListener('click',async()=>{if(followBtn.dataset.requiresAuth==='true'){location.href=BASE+'auth/';return}followBtn.disabled=true;try{const sessionResult=await db().auth.getSession(),current=sessionResult.data?.session?.user;if(!current){location.href=BASE+'auth/';return}if(followBtn.dataset.following==='true'){const result=await db().from('creator_follows').delete().eq('creator_id',id).eq('user_id',current.id);if(result.error)throw result.error;followMsg.textContent='You unfollowed '+name+'.'}else{const result=await db().from('creator_follows').insert({creator_id:id,user_id:current.id});if(result.error&&result.error.code!=='23505')throw result.error;followMsg.textContent='You are following '+name+'. New episode notifications will appear in your CrowRules Notifications.'}await syncFollow();const count=await db().from('creator_follows').select('id',{count:'exact',head:true}).eq('creator_id',id);if(!count.error&&followCount)followCount.textContent=Number(count.count||0).toLocaleString()}catch(err){followMsg.textContent=err.message}finally{followBtn.disabled=false}});
  const avatarFile=$('#cr-host-avatar-file'),avatarUpload=host.querySelector('[data-host-avatar-upload]'),avatarMessage=host.querySelector('[data-host-avatar-message]');
  avatarUpload?.addEventListener('click',async()=>{const file=avatarFile?.files?.[0];if(!file){avatarMessage.textContent='Choose an image first.';return}if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)){avatarMessage.textContent='Choose a JPG, PNG, WebP or GIF image.';return}if(file.size>5*1024*1024){avatarMessage.textContent='Image must be 5 MB or smaller.';return}avatarUpload.disabled=true;avatarMessage.textContent='Uploading your avatar…';try{const session=await db().auth.getSession(),current=session.data?.session?.user;if(!current){location.href=BASE+'auth/';return}const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[file.type],path=current.id+'/'+id+'/'+crypto.randomUUID()+'.'+ext;const uploaded=await db().storage.from('creator-avatars').upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});if(uploaded.error)throw uploaded.error;const publicUrl=db().storage.from('creator-avatars').getPublicUrl(path).data.publicUrl;const saved=await db().rpc('podcasting_update_creator_avatar',{p_creator_id:id,p_avatar_url:publicUrl});if(saved.error)throw saved.error;const frame=host.querySelector('.cr-host-profile-avatar');if(frame)frame.innerHTML='<img src="'+esc(publicUrl)+'" alt="'+esc(name)+'">';avatarMessage.textContent='Profile photo updated successfully.';avatarFile.value=''}catch(err){avatarMessage.textContent=err.message||'Avatar upload failed.'}finally{avatarUpload.disabled=false}});

 }catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}

async function showsPage(){const host=$('[data-show-directory]');if(!host)return;try{await loadShows();host.innerHTML=shows.length?'<div class="show-grid">'+shows.map(showCard).join('')+'</div>':'<div class="empty">No published shows yet.</div>'}catch(e){host.textContent=e.message}}
async function episodesPage(){const host=$('[data-episode-directory]');if(!host)return;try{const data=await fetchAllPages(()=>db().from('podcast_episodes').select('id,podcast_id,title,description,audio_url,video_url,youtube_video_id,published_at,duration_seconds,season_number,episode_number').eq('status','published').eq('is_published',true).eq('is_active',true).order('published_at',{ascending:false}).order('id',{ascending:false}));const ids=[...new Set((data||[]).map(x=>x.podcast_id))];let names={};if(ids.length){const q=await db().from('podcasts').select('id,title').in('id',ids);if(q.error)throw q.error;(q.data||[]).forEach(s=>names[s.id]=s.title)}host.innerHTML=data?.length?data.map(e=>{const showTitle=names[e.podcast_id]||'CrowRules Podcasting';const playable=!!(e.audio_url&&!youtubeId(e.audio_url));return '<article class="episode-row"><div class="art">♫</div><div class="row-main"><b>'+esc(e.title)+'</b><p><a href="'+urlFor('show',e.podcast_id)+'">'+esc(showTitle)+'</a> · Season '+esc(e.season_number??1)+(e.episode_number?' · Episode '+esc(e.episode_number):'')+'</p><p>'+esc(e.description||'')+'</p></div>'+(playable?'<button class="btn primary" type="button" data-directory-play data-episode-id="'+esc(e.id)+'" data-podcast-id="'+esc(e.podcast_id)+'" data-episode-title="'+esc(e.title)+'" data-show-title="'+esc(showTitle)+'" data-audio-url="'+esc(e.audio_url)+'" data-duration="'+esc(e.duration_seconds||'')+'">▶ Play</button>':(e.video_url||e.youtube_video_id)?'<span class="pill">Video episode</span>':'<span class="pill">No audio available</span>')+'<a class="btn secondary" href="'+urlFor('episode',e.id)+'">Open episode</a></article>'}).join(''):'<div class="empty">No published episodes yet.</div>'}catch(e){host.textContent=e.message}}

async function rankingsPage(){
 const host=$('[data-rankings]');if(!host)return;
 const base=BASE;
 const fmt=n=>Number(n||0).toLocaleString();
 const safeLink=(href,label)=>'<a href="'+href+'">'+esc(label)+'</a>';
 try{
  const [sr,er,pr]=await Promise.all([
   db().from('podcasts').select('id,title,category,total_plays,author_name,creator_id,artwork_url,published_at').eq('status','published').order('total_plays',{ascending:false,nullsFirst:false}).limit(60),
   db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,total_plays,play_count,published_at,artwork_url,thumbnail_url,audio_url,video_url,youtube_video_id').eq('status','published').eq('is_published',true).eq('is_active',true).order('total_plays',{ascending:false,nullsFirst:false}).order('play_count',{ascending:false,nullsFirst:false}).limit(80),
   db().from('neverending_projects').select('id,title,public_description,genre,visibility,status,podcast_episode_id,episode_id,segment_count,total_duration_seconds,published_at,cover_image_path').eq('visibility','public').order('published_at',{ascending:false,nullsFirst:false}).limit(30)
  ]);
  if(sr.error)throw sr.error;if(er.error)throw er.error;
  const shows=sr.data||[],episodes=er.data||[],projects=(pr.error?[]:(pr.data||[])).filter(p=>['published','completed','active'].includes(String(p.status||'').toLowerCase()));
  const ids=[...new Set(episodes.map(e=>e.podcast_id))];let names={};
  if(ids.length){const q=await db().from('podcasts').select('id,title').in('id',ids);if(q.error)throw q.error;(q.data||[]).forEach(s=>names[s.id]=s.title)}
  const recentCut=Date.now()-30*86400000;
  const recent=episodes.filter(e=>e.published_at&&new Date(e.published_at).getTime()>=recentCut).sort((x,y)=>Number(y.total_plays??y.play_count??0)-Number(x.total_plays??x.play_count??0));
  const hosts={};shows.forEach(s=>{const name=(s.author_name||'').trim();if(!name)return;const k=s.creator_id||name.toLowerCase();if(!hosts[k])hosts[k]={name,creatorId:s.creator_id||null,plays:0,shows:0,showId:s.id};hosts[k].plays+=Number(s.total_plays||0);hosts[k].shows++});
  const topHosts=Object.values(hosts).sort((x,y)=>y.plays-x.plays||y.shows-x.shows).slice(0,20);
  const card=(r,kind,i)=>{const isShow=kind==='show',isHost=kind==='host',isProject=kind==='crowtinuous';const title=isHost?r.name:r.title;const href=isHost?(r.creatorId?urlFor('host',r.creatorId):urlFor('show',r.showId)):isShow?urlFor('show',r.id):isProject?(r.podcast_episode_id||r.episode_id?urlFor('episode',r.podcast_episode_id||r.episode_id):base+'neverending/'):urlFor('episode',r.id);const art=isShow?r.artwork_url:isProject?r.cover_image_path:(r.artwork_url||r.thumbnail_url);const meta=isHost?r.shows+' show'+(r.shows===1?'':'s')+' · '+fmt(r.plays)+' plays':isShow?(r.category||'Podcast show'):isProject?'Crowtinuous · '+(r.genre||'Community-created'):(names[r.podcast_id]||'CrowRules Podcasting')+' · '+(r.published_at?new Date(r.published_at).toLocaleDateString():'');const count=isHost?r.plays:isProject?Number(r.segment_count||0):Number(r.total_plays??r.play_count??0);const unit=isHost?'plays':isProject?'segments':'plays';return '<article class="rk-title-card"><a class="rk-art" href="'+href+'">'+(art?'<img loading="lazy" src="'+esc(art)+'" alt="">':'<span>CR</span>')+'<i>#'+(i+1)+'</i></a><div class="rk-card-copy"><div class="rk-card-meta">'+esc(meta)+'</div><h3>'+safeLink(href,title)+'</h3><div class="rk-card-foot"><b>'+fmt(count)+'</b><span>'+unit+'</span></div></div></article>'};
  const rail=(id,title,kicker,rows,kind,empty)=>'<section class="rk-rail" id="'+id+'"><div class="rk-rail-heading"><div><span>'+kicker+'</span><h2>'+title+'</h2></div><small>'+rows.length+' '+(rows.length===1?'title':'titles')+'</small></div><div class="rk-track">'+(rows.length?rows.map((r,i)=>card(r,kind,i)).join(''):'<p class="rk-empty">'+empty+'</p>')+'</div></section>';
  const featured=episodes[0]||shows[0];
  host.innerHTML='<div class="rk-topbar"><div><span class="rk-kicker">CROWRULES ORIGINAL CHARTS</span><h1>The Rankings</h1><p>Discover the voices, shows and episodes moving the CrowRules universe.</p></div><nav aria-label="Ranking categories"><a href="#rk-hosts">Hosts</a><a href="#rk-shows">Shows</a><a href="#rk-episodes">Episodes</a><a href="#rk-crowtinuous">Crowtinuous</a><a href="#rk-trending">Trending</a></nav></div>'+
   (featured?'<section class="rk-featured"><div class="rk-featured-copy"><span class="rk-kicker">THE CHARTS · FEATURED</span><h2>'+esc(featured.title)+'</h2><p>Explore the voices and stories listeners are discovering across CrowRules Podcasting.</p><a class="rk-watch" href="'+(featured.podcast_id?urlFor('episode',featured.id):urlFor('show',featured.id))+'">EXPLORE NOW ↗</a></div><div class="rk-featured-art">'+(featured.artwork_url||featured.thumbnail_url?'<img src="'+esc(featured.artwork_url||featured.thumbnail_url)+'" alt="">':'<span>CR</span>')+'</div></section>':'')+
   '<div class="rk-chart-note">Rankings are based on recorded platform play totals. Trending is a 30-day release window ranked by available play totals; it is not a real-time velocity score. Host totals combine plays across published shows sharing the same public host name.</div>'+
   rail('rk-hosts','Top Hosts','THE VOICES',topHosts,'host','Host names appear when published shows have a host name listed.')+
   rail('rk-shows','Top Shows','MOST PLAYED SHOWS',shows.slice(0,25),'show','No published shows yet.')+
   rail('rk-episodes','Top Episodes','MOST PLAYED EPISODES',episodes.slice(0,25),'episode','No published episodes yet.')+
   rail('rk-crowtinuous','Top Crowtinuous Episodes','THE NEVER-ENDING UNIVERSE',projects,'crowtinuous','Public Crowtinuous projects will appear here when published.')+
   rail('rk-trending','Trending Now','NEW & DISCOVERING · LAST 30 DAYS',recent.slice(0,25),'episode','No published episodes from the last 30 days yet.')+
   '<section class="rk-extra"><div><span class="rk-kicker">MORE TO DISCOVER</span><h2>Explore the whole universe</h2><p>Find new voices, follow shows, and discover the next episode worth pressing play on.</p></div><a href="'+base+'shows/">Browse all shows ↗</a><a href="'+base+'episodes/">Latest episodes ↗</a><a href="'+base+'neverending/">Enter Crowtinuous ↗</a></section>';
 }catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
async function showDetail(){const host=$('[data-show-detail]');if(!host)return;const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose a show from the <a href="'+BASE+'shows/">show directory</a>.</div>';return}
try{const q=await db().from('podcasts').select('id,title,slug,category,description,artwork_url,author_name,creator_id,website_url,trailer_url,total_plays').eq('id',id).eq('status','published').maybeSingle();if(q.error)throw q.error;if(!q.data)throw Error('This show could not be found or is not published.');const s=q.data;const eps=await fetchAllPages(()=>db().from('podcast_episodes').select('id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,published_at,duration_seconds').eq('podcast_id',id).eq('status','published').eq('is_published',true).eq('is_active',true).order('season_number',{ascending:false}).order('episode_number',{ascending:true}).order('published_at',{ascending:false}).order('id',{ascending:false}));const seasons=[...new Set(eps.map(e=>e.season_number??1))].sort((a,b)=>b-a);
host.innerHTML='<section class="show-hero">'+(s.artwork_url?'<img class="show-cover" src="'+esc(s.artwork_url)+'" alt="'+esc(s.title)+' artwork">':'<div class="show-cover art">CR</div>')+'<div><div class="eyebrow">'+esc(s.category||'Podcast')+'</div><h1>'+esc(s.title)+'</h1><p>'+esc(s.description||'')+'</p>'+(s.creator_id?'<p class="small">Hosted by <a href="'+urlFor('host',s.creator_id)+'">'+esc(s.author_name||'View host profile')+'</a></p>':(s.author_name?'<p class="small">Hosted by '+esc(s.author_name)+'</p>':''))+(s.website_url?'<a href="'+esc(s.website_url)+'" target="_blank" rel="noopener">Show website</a>':'')+'</div></section><div class="row section-head"><div><div class="eyebrow">The archive</div><h2>Seasons & episodes</h2></div><span class="pill">'+eps.length+' episodes</span></div>'+(seasons.length?seasons.map(n=>'<section class="season-block"><h2>Season '+(n===0?'Specials':esc(n))+'</h2>'+eps.filter(e=>(e.season_number??1)===n).map(e=>episodeRow(e,s.title)).join('')+'</section>').join(''):'<div class="empty">Episodes for this show are coming soon.</div>')+'<section data-review-target="show" data-review-id="'+esc(s.id)+'"></section>';
}catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}}
function episodeRow(e,showTitle='CrowRules Podcasting'){return '<article class="episode-row"><div class="art">♫</div><div class="row-main"><b>'+esc(e.title)+'</b><p>Episode '+esc(e.episode_number||'—')+' · '+(e.published_at?new Date(e.published_at).toLocaleDateString():'')+((e.youtube_video_id||e.video_url)?' · Video':'')+'</p><p>'+esc(e.description||'')+'</p></div>'+(e.audio_url?'<button class="btn secondary" type="button" data-queue-add="'+esc(e.audio_url)+'" data-queue-title="'+esc(e.title)+'" data-queue-show="'+esc(showTitle)+'">Add to queue</button>':'')+'<a class="btn secondary" href="'+urlFor('episode',e.id)+'">View episode</a></article>'}

function wireEpisodeListening(audio,episode,showTitle){
 if(!audio)return;
 audio.__crEpisode=episode;audio.__crShowTitle=showTitle;
 if(audio.dataset.listeningWired)return;audio.dataset.listeningWired='1';
 const sessionId=crypto.randomUUID();let started=false,timer=null,lastSent=0;
 const send=async type=>{const active=audio.__crEpisode||episode,activeShow=audio.__crShowTitle||showTitle,position=Math.max(0,Math.floor(audio.currentTime||0)),duration=Number.isFinite(audio.duration)?Math.floor(audio.duration):(active.duration_seconds||null);
  if(type==='progress'&&position-lastSent<12)return;lastSent=position;
  try{const {error}=await db().rpc('cr_record_episode_listening',{p_episode_id:active.id,p_session_id:sessionId,p_event_type:type,p_position_seconds:position,p_duration_seconds:duration});if(error)console.warn('Listening analytics event was not saved:',error.message)}catch(error){console.warn('Listening analytics unavailable:',error)}
  if(window.CRMyNest){const completed=type==='ended'||(duration>0&&position>=duration*.90);window.CRMyNest.saveProgress({episodeId:active.id,podcastId:active.podcast_id,title:active.title,show:activeShow,url:active.audio_url,position,duration,completed}).catch(error=>console.warn('My Nest progress was not saved:',error))}
 };
 const stop=()=>{if(timer){clearInterval(timer);timer=null}};
 audio.addEventListener('play',()=>{if(!started){started=true;send('start')}if(!timer)timer=setInterval(()=>send('progress'),15000)});
 audio.addEventListener('pause',()=>{stop();if(!audio.ended&&started)send('pause')});
 audio.addEventListener('ended',()=>{stop();if(started)send('ended');const active=audio.__crEpisode||episode;if(window.CRMyNest?.advanceQueue)window.CRMyNest.advanceQueue(active.id).catch(error=>console.warn('Could not advance listening queue:',error))});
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
function savePlayerState(){if(!globalPlayer||!globalPlayer.audio.src||!globalEpisode)return;try{sessionStorage.setItem(GLOBAL_PLAYER_KEY,JSON.stringify({episode:globalEpisode,src:globalPlayer.audio.src,position:globalPlayer.audio.currentTime||0,rate:globalPlayer.audio.playbackRate||1,paused:globalPlayer.audio.paused,title:globalEpisode.title,show:globalEpisode.showTitle||'CrowRules Podcasting'}))}catch{}}
function playerArtwork(url,title){const art=globalPlayer?.dock.querySelector('[data-global-art]');if(!art)return;art.innerHTML=url?'<img src="'+esc(url)+'" alt="'+esc(title||'Episode')+' artwork">':'<span>CR</span>'}
function updateMediaSession(){if(!('mediaSession'in navigator)||!globalEpisode)return;try{navigator.mediaSession.metadata=new MediaMetadata({title:globalEpisode.title||'CrowRules Podcasting',artist:globalEpisode.showTitle||'CrowRules Podcasting',album:'CrowRules Podcasting',artwork:globalEpisode.artwork_url?[{src:globalEpisode.artwork_url,sizes:'512x512',type:'image/jpeg'}]:[]});navigator.mediaSession.setActionHandler('play',()=>globalPlayer?.audio.play());navigator.mediaSession.setActionHandler('pause',()=>globalPlayer?.audio.pause());navigator.mediaSession.setActionHandler('seekbackward',d=>{if(globalPlayer)globalPlayer.audio.currentTime=Math.max(0,globalPlayer.audio.currentTime-(d.seekOffset||15))});navigator.mediaSession.setActionHandler('seekforward',d=>{if(globalPlayer)globalPlayer.audio.currentTime=Math.min(globalPlayer.audio.duration||Infinity,globalPlayer.audio.currentTime+(d.seekOffset||30))});navigator.mediaSession.setActionHandler('previoustrack',()=>playerPrevious());navigator.mediaSession.setActionHandler('nexttrack',()=>playerNext())}catch(e){console.warn('Media session controls unavailable',e)}}
async function playerQueue(){
 const host=globalPlayer?.dock.querySelector('[data-global-queue-list]');if(!host)return;
 host.innerHTML='<p class="cr-player-queue-empty">Loading your queue…</p>';
 try{const q=window.CRMyNest?await window.CRMyNest.getQueue():[];globalQueueCache=q;globalPlayer.dock.querySelector('[data-global-queue-count]').textContent=q.length;const ids=q.map(x=>x.episode_id);if(!ids.length){host.innerHTML='<p class="cr-player-queue-empty">Your queue is empty. Add an episode from its page or My Nest.</p>';return}
 const {data,error}=await db().from('podcast_episodes').select('id,podcast_id,title,duration_seconds,artwork_url,audio_url').in('id',ids);if(error)throw error;const rows=(data||[]).map(e=>({e,q:q.find(x=>x.episode_id===e.id)})).filter(x=>x.e&&x.e.audio_url&&!youtubeId(x.e.audio_url)&&/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aif|aiff|webm)(?:[?#].*)?$/i.test(x.e.audio_url));
 host.innerHTML=rows.length?rows.map((x,i)=>'<div class="cr-player-queue-row"><span class="cr-player-queue-number">'+(i+1)+'</span><div class="cr-player-queue-copy"><b>'+esc(x.e.title)+'</b><small>'+Math.round((x.e.duration_seconds||0)/60)+' min</small></div><button type="button" data-global-play-queue="'+esc(x.e.id)+'" aria-label="Play '+esc(x.e.title)+'">▶</button><button type="button" data-global-remove-queue="'+esc(x.q.id)+'" aria-label="Remove '+esc(x.e.title)+'">×</button></div>').join(''):'<p class="cr-player-queue-empty">No playable audio files are attached to the episodes in your queue.</p>';
 }catch(e){host.innerHTML='<p class="cr-player-queue-empty">'+esc(e.message||'Could not load queue.')+'</p>'}
}
async function playerNext(){
 try{const q=window.CRMyNest?await window.CRMyNest.getQueue():[];if(!q.length){if(globalPlayer)globalPlayer.dock.querySelector('[data-global-status]').textContent='Queue is empty';return}
 const next=q[0];await window.CRMyNest.removeQueue(next.id);location.href=BASE+'episode/?id='+encodeURIComponent(next.episode_id);
 }catch(e){console.warn('Could not play next queued episode',e);if(globalPlayer)globalPlayer.dock.querySelector('[data-global-status]').textContent='Could not load next episode'}
}
async function playerPrevious(){
 if(!globalPlayer)return;const a=globalPlayer.audio;
 if(a.currentTime>8){a.currentTime=0;return}
 try{const h=window.CRMyNest?await window.CRMyNest.getHistory():[];const prior=h.find(x=>(x.episodeId||x.id)!==globalEpisode?.id);if(prior){location.href=BASE+'episode/?id='+encodeURIComponent(prior.episodeId||prior.id)+'&resume='+Math.floor(prior.position||prior.position_seconds||0)}else a.currentTime=0}catch{a.currentTime=0}
}
function setupGlobalPlayer(){
 if(globalPlayer)return globalPlayer;
 const dock=document.createElement('aside');dock.className='cr-global-player';dock.id='cr-global-player';dock.setAttribute('aria-label','CrowRules global listening player');
 dock.innerHTML='<div class="cr-global-player-inner"><div class="cr-global-player-brand"><div class="cr-global-player-art" data-global-art><span>CR</span></div><div class="cr-global-player-copy"><strong data-global-title>Nothing playing</strong><span data-global-show>Choose an episode to start listening</span><small data-global-status>Ready when you are</small></div></div><div class="cr-global-player-center"><audio data-global-audio controls preload="metadata"></audio><div class="cr-player-progress"><span data-global-elapsed>0:00</span><i><b data-global-progress></b></i><span data-global-duration>0:00</span></div><div class="cr-player-transport"><button type="button" data-global-prev aria-label="Previous episode">|◀</button><button type="button" data-global-next aria-label="Next episode">▶|</button><label>Speed <select data-global-speed aria-label="Playback speed"><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label></div></div><div class="cr-global-player-actions"><button type="button" data-global-resume disabled>Resume</button><button type="button" data-global-queue-toggle aria-expanded="false">Queue <span data-global-queue-count>0</span></button><button type="button" data-global-close aria-label="Dismiss mini player">×</button></div><section class="cr-player-queue" data-global-queue hidden><div class="cr-player-queue-head"><b>Up next</b><a href="'+BASE+'library/">Open My Nest</a></div><div data-global-queue-list></div></section></div>';
 document.body.appendChild(dock);dock.hidden=true;
 const audio=dock.querySelector('[data-global-audio]'),resume=dock.querySelector('[data-global-resume]'),speed=dock.querySelector('[data-global-speed]');
 globalPlayer={dock,audio,resume};
 window.CRGlobalPlayer={audio,dock,setTrack(item){if(!item)return;const meta={id:item.id||item.episode_id||null,podcast_id:item.podcast_id||null,title:item.title||'Now playing',audio_url:item.audio_url||item.url||audio.currentSrc||audio.src,duration_seconds:item.duration_seconds||null,showTitle:item.showTitle||item.show||'CrowRules Podcasting',artwork_url:item.artwork_url||null};globalEpisode=meta;window.CRGlobalEpisode=meta;dock.querySelector('[data-global-title]').textContent=meta.title;dock.querySelector('[data-global-show]').textContent=meta.showTitle;playerArtwork(meta.artwork_url,meta.title);if(meta.id&&meta.podcast_id)wireEpisodeListening(audio,meta,meta.showTitle);updateMediaSession();savePlayerState()}};
 if(window.CRMyNest)window.CRMyNest.getQueue().then(q=>{dock.querySelector('[data-global-queue-count]').textContent=q.length}).catch(()=>{});
 const status=dock.querySelector('[data-global-status]');
 const clock=n=>{n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
 speed.addEventListener('change',()=>{audio.playbackRate=Number(speed.value)||1;savePlayerState()});
 audio.addEventListener('play',()=>{resume.textContent='Playing';resume.disabled=true;status.textContent='Now playing';savePlayerState()});
 audio.addEventListener('waiting',()=>{status.textContent='Loading audio from Supabase Storage…'});
 audio.addEventListener('canplay',()=>{status.textContent='Audio ready';resume.disabled=false;resume.textContent='Resume'});
 audio.addEventListener('error',()=>{const code=audio.error?.code;status.textContent='Audio could not load from Supabase Storage'+(code?' (media error '+code+')':'')+'. Check that the episode file exists and is a supported audio format.';resume.disabled=false;resume.textContent='Retry audio'});
 audio.addEventListener('pause',()=>{resume.textContent='Resume';resume.disabled=false;status.textContent='Paused';savePlayerState()});
 audio.addEventListener('timeupdate',()=>{dock.querySelector('[data-global-elapsed]').textContent=clock(audio.currentTime);dock.querySelector('[data-global-duration]').textContent=clock(audio.duration);dock.querySelector('[data-global-progress]').style.width=(audio.duration?Math.min(100,audio.currentTime/audio.duration*100):0)+'%';savePlayerState()});
 audio.addEventListener('loadedmetadata',()=>{dock.querySelector('[data-global-duration]').textContent=clock(audio.duration)});
 audio.addEventListener('ratechange',savePlayerState);
 resume.addEventListener('click',async()=>{try{await audio.play()}catch(e){resume.textContent='Tap to resume';console.warn('Browser requires a user gesture to resume audio.',e)}});
 dock.querySelector('[data-global-prev]').addEventListener('click',playerPrevious);
 dock.querySelector('[data-global-next]').addEventListener('click',playerNext);
 dock.querySelector('[data-global-queue-toggle]').addEventListener('click',async ev=>{const panel=dock.querySelector('[data-global-queue]'),open=panel.hidden;panel.hidden=!open;ev.currentTarget.setAttribute('aria-expanded',String(open));if(open)await playerQueue()});
 dock.querySelector('[data-global-queue-list]').addEventListener('click',async ev=>{const play=ev.target.closest('[data-global-play-queue]'),remove=ev.target.closest('[data-global-remove-queue]');try{if(play){const episodeId=play.dataset.globalPlayQueue,queueItem=globalQueueCache.find(x=>x.episode_id===episodeId);if(!queueItem)throw Error('This queue item is no longer available. Refresh the queue and try again.');await window.CRMyNest.removeQueue(queueItem.id);location.href=BASE+'episode/?id='+encodeURIComponent(episodeId)}else if(remove){await window.CRMyNest.removeQueue(remove.dataset.globalRemoveQueue);await playerQueue();dock.querySelector('[data-global-queue-count]').textContent=globalQueueCache.length}}catch(e){status.textContent=e.message}});
 dock.querySelector('[data-global-close]').addEventListener('click',()=>{audio.pause();audio.removeAttribute('src');audio.load();globalEpisode=null;try{sessionStorage.removeItem(GLOBAL_PLAYER_KEY)}catch{}dock.classList.remove('is-visible');dock.hidden=true;dock.setAttribute('aria-hidden','true')});
 const saved=readPlayerState();
 if(saved?.src){dock.hidden=false;globalEpisode=saved.episode||null;window.CRGlobalEpisode=globalEpisode;audio.src=saved.src;audio.playbackRate=Number(saved.rate)||1;speed.value=String(audio.playbackRate);dock.querySelector('[data-global-title]').textContent=saved.title||saved.episode?.title||'Continue listening';dock.querySelector('[data-global-show]').textContent=saved.show||saved.episode?.showTitle||'CrowRules Podcasting';playerArtwork(saved.episode?.artwork_url,saved.title);dock.classList.add('is-visible');audio.addEventListener('loadedmetadata',()=>{if(audio.src===saved.src&&saved.position>0)audio.currentTime=Math.min(saved.position,Math.max(0,audio.duration-1));resume.disabled=false;resume.textContent='Resume';status.textContent='Ready to continue'},{once:true});if(globalEpisode){wireEpisodeListening(audio,globalEpisode,globalEpisode.showTitle||saved.show||'CrowRules Podcasting');updateMediaSession()}if(saved.paused===false){audio.addEventListener('loadedmetadata',()=>{if(saved.position>0&&audio.currentTime<saved.position)audio.currentTime=Math.min(saved.position,Math.max(0,audio.duration-1));audio.play().then(()=>{status.textContent='Resumed playback'}).catch(()=>{resume.disabled=false;resume.textContent='Tap to resume';status.textContent='Your episode is ready. Tap Resume to continue.'})},{once:true})}}
 return globalPlayer;
}
function attachGlobalEpisode(audio,episode,showTitle){
 const p=setupGlobalPlayer(),audioUrl=resolvePodcastAudioUrl(episode.audio_url||audio.currentSrc||audio.src),meta={id:episode.id,podcast_id:episode.podcast_id,title:episode.title,audio_url:audioUrl,duration_seconds:episode.duration_seconds||null,showTitle,artwork_url:episode.artwork_url||episode.show_artwork_url||null};
 if(p.audio.src!==audioUrl){p.audio.pause();p.audio.src=audioUrl;p.audio.load();p.audio.currentTime=audio.currentTime||0}
 p.dock.hidden=false;globalEpisode=meta;window.CRGlobalEpisode=meta;p.dock.querySelector('[data-global-title]').textContent=episode.title||'Now playing';p.dock.querySelector('[data-global-show]').textContent=showTitle||'CrowRules Podcasting';p.dock.classList.add('is-visible');p.dock.setAttribute('aria-hidden','false');playerArtwork(meta.artwork_url,episode.title);p.dock.querySelector('[data-global-status]').textContent='Ready to listen';
 const speed=p.dock.querySelector('[data-global-speed]');speed.value=String(p.audio.playbackRate||1);wireEpisodeListening(p.audio,meta,showTitle);updateMediaSession();
 audio.pause();audio.hidden=true;audio.insertAdjacentHTML('afterend','<p class="small cr-player-dock-hint">Your episode is ready in the CrowRules player below. Use the dock to control playback and your queue. Audio is streamed from CrowRules Supabase Storage.</p>');
 savePlayerState();if(window.CRCrowRulesPlayer?.add)window.CRCrowRulesPlayer.add({url:audioUrl,title:meta.title,show:showTitle,id:meta.id,podcast_id:meta.podcast_id,duration_seconds:meta.duration_seconds,artwork_url:meta.artwork_url});
}
async function episodeDetail(){const host=$('[data-episode-detail]');if(!host)return;const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose an episode from the <a href="'+BASE+'episodes/">episode directory</a>.</div>';return}
const queryWithTimeout=(query,label)=>{let timer;return Promise.race([query,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out. Check your connection and try again.')),15000)})]).finally(()=>clearTimeout(timer))};
try{if(!db())throw Error('The podcast database client did not load. Refresh the page and try again.');const q=await queryWithTimeout(db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,published_at,duration_seconds,show_notes,transcript,artwork_url').eq('id',id).eq('status','published').eq('is_published',true).eq('is_active',true).maybeSingle(),'Episode lookup');if(q.error)throw q.error;if(!q.data)throw Error('This episode could not be found or is not published.');const e=q.data;const s=await queryWithTimeout(db().from('podcasts').select('id,title,creator_id,artwork_url').eq('id',e.podcast_id).eq('status','published').maybeSingle(),'Show lookup');if(s.error)throw s.error;const title=s.data?.title||'CrowRules Podcasting';e.show_artwork_url=s.data?.artwork_url||null;
host.innerHTML='<div class="eyebrow"><a href="'+urlFor('show',e.podcast_id)+'">'+esc(title)+'</a> · Season '+esc(e.season_number??1)+' · Episode '+esc(e.episode_number||'—')+'</div><h1 class="detail-title">'+esc(e.title)+'</h1><p class="muted">'+(e.published_at?new Date(e.published_at).toLocaleDateString():'')+'</p>'+(e.youtube_video_id||youtubeId(e.audio_url||'')?videoEmbed(e.youtube_video_id||youtubeId(e.audio_url)): (e.video_url?'<div class="video-frame"><video controls playsinline preload="metadata" src="'+esc(e.video_url)+'"></video></div>':''))+(e.audio_url&&!youtubeId(e.audio_url)&&/\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aif|aiff|webm)(?:[?#].*)?$/i.test(e.audio_url)?'<div class="panel episode-audio"><div class="eyebrow">Listen to the episode</div><audio class="episode-listener" controls preload="metadata" src="'+esc(e.audio_url)+'"></audio><div class="nx-player-controls"><label>Playback speed <select data-playback-speed><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option><option value="0.75">0.75×</option></select></label><label>Sleep timer <select data-sleep-timer><option value="0">Off</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option><option value="end">End of episode</option></select></label></div><p class="small listening-privacy-note">CrowRules uses a random, pseudonymous playback-session ID for creator listening insights. If you are signed in, My Nest separately saves your playback progress to your account so you can resume across devices. Precise location is not collected for these features.</p></div>':'')+'<p class="nx-episode-actions"><button type="button" class="btn secondary" data-save-episode>♡ Save to My Nest</button> <button type="button" class="btn secondary" data-queue-episode>＋ Add to queue</button> <button type="button" class="btn secondary" data-follow-show>＋ Follow show</button>'+(s.data?.creator_id?'<button type="button" class="btn secondary" data-follow-creator>♡ Favorite creator</button>':'')+'</p><section class="panel episode-description"><h2>About this episode</h2><p>'+esc(e.description||'')+'</p>'+(e.show_notes?'<h3>Show notes</h3><p>'+esc(e.show_notes)+'</p>':'')+'</section><section data-review-target="episode" data-review-id="'+esc(e.podcast_id)+'" data-review-episode-id="'+esc(e.id)+'"></section><p><a class="btn secondary" href="'+urlFor('show',e.podcast_id)+'">Back to '+esc(title)+'</a></p>';const listenerAudio=host.querySelector('.episode-listener');if(listenerAudio){attachGlobalEpisode(listenerAudio,e,title);let sleepTimeout=null;const speed=host.querySelector('[data-playback-speed]');if(speed)speed.addEventListener('change',()=>{const p=setupGlobalPlayer();p.audio.playbackRate=Number(speed.value)||1;p.dock.querySelector('[data-global-speed]').value=String(p.audio.playbackRate)});const sleep=host.querySelector('[data-sleep-timer]');if(sleep)sleep.addEventListener('change',()=>{if(sleepTimeout)clearTimeout(sleepTimeout);if(sleep.value==='end'){setupGlobalPlayer().audio.addEventListener('ended',()=>setupGlobalPlayer().audio.pause(),{once:true})}else if(Number(sleep.value)>0)sleepTimeout=setTimeout(()=>setupGlobalPlayer().audio.pause(),Number(sleep.value)*60000)})}const queueButton=host.querySelector('[data-queue-episode]');if(queueButton&&window.CRMyNest)queueButton.addEventListener('click',async()=>{queueButton.disabled=true;try{await window.CRMyNest.addQueue(e.id);queueButton.textContent='✓ Added to queue'}catch(err){alert(err.message);queueButton.disabled=false}});const followButton=host.querySelector('[data-follow-show]');if(followButton&&window.CRMyNest){try{const follows=await window.CRMyNest.getShowFollows();const followed=follows.some(x=>x.podcast_id===e.podcast_id);followButton.textContent=followed?'✓ Following show':'＋ Follow show';followButton.addEventListener('click',async()=>{followButton.disabled=true;try{const on=await window.CRMyNest.toggleShowFollow(e.podcast_id);followButton.textContent=on?'✓ Following show':'＋ Follow show'}catch(err){alert(err.message)}finally{followButton.disabled=false}})}catch(err){console.warn('Show follow state unavailable',err)}}const creatorFollowButton=host.querySelector('[data-follow-creator]');if(creatorFollowButton&&s.data?.creator_id&&window.CRMyNest){try{const follows=await window.CRMyNest.getCreatorFollows();const followed=follows.some(x=>x.creator_id===s.data.creator_id);creatorFollowButton.textContent=followed?'♥ Favorite creator':'♡ Favorite creator';creatorFollowButton.addEventListener('click',async()=>{creatorFollowButton.disabled=true;try{const on=await window.CRMyNest.toggleCreatorFollow(s.data.creator_id);creatorFollowButton.textContent=on?'♥ Favorite creator':'♡ Favorite creator'}catch(err){alert(err.message)}finally{creatorFollowButton.disabled=false}})}catch(err){console.warn('Creator follow state unavailable',err)}}const saveButton=host.querySelector('[data-save-episode]');if(saveButton&&window.CRMyNest){try{const saved=await window.CRMyNest.getSaved();saveButton.textContent=(saved.episodes||[]).some(x=>x.id===e.id)?'♥ Saved to My Nest':'♡ Save to My Nest';saveButton.addEventListener('click',async()=>{saveButton.disabled=true;try{const on=await window.CRMyNest.toggleSaved('episode',e.id,{title:e.title,show:title,url:e.audio_url||''});saveButton.textContent=on?'♥ Saved to My Nest':'♡ Save to My Nest'}catch(err){alert(err.message)}finally{saveButton.disabled=false}})}catch(err){console.warn('My Nest save state unavailable',err)}}
}catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}}
document.addEventListener('input',e=>{const input=e.target.closest('[data-creator-search]');if(!input)return;const query=input.value.trim().toLowerCase(),items=[...document.querySelectorAll('[data-creator-item]')];let shown=0;items.forEach(item=>{const match=!query||(item.dataset.searchText||item.textContent).toLowerCase().includes(query);item.hidden=!match;if(match)shown++});const count=$('[data-creator-filter-count]');if(count)count.textContent=shown+' matching production item'+(shown===1?'':'s')});
document.addEventListener('submit',async e=>{const f=e.target;if(f.matches('[data-create-show]')||f.matches('[data-create-episode]')||f.matches('[data-edit-episode-form]')){e.preventDefault();const b=$('button.primary',f);if(b)b.disabled=true;try{if(f.matches('[data-create-show]'))await createShow(f);else if(f.matches('[data-create-episode]'))await createEpisode(f);else await saveEpisodeEdit(f)}catch(err){msg($('[data-show-message]',f)||$('[data-episode-message]',f)||$('[data-edit-message]',f),err.message,true)}finally{if(b&&document.contains(b))b.disabled=false}}});
document.addEventListener('click',async e=>{
 const oauth=e.target.closest('[data-oauth]');if(oauth){try{const role=$('#signup-role')?.value||'Listener';sessionStorage.setItem('cr_oauth_signup_role',role);const {error}=await db().auth.signInWithOAuth({provider:oauth.dataset.oauth,options:{redirectTo:location.origin+BASE+'auth/'}});if(error)throw error}catch(x){msg($('[data-auth-message]'),x.message,true)}return}
 const l=e.target.closest('[data-login],[data-signup]');if(l){const email=$('#email').value.trim(),password=$('#password').value;try{let r;if(l.hasAttribute('data-login'))r=await db().auth.signInWithPassword({email,password});else{const role=$('#signup-role')?.value||'Listener';r=await db().auth.signUp({email,password,options:{data:{app:'podcasting',signup_role:role,creator_type:'podcasting',display_name:email.split('@')[0]},emailRedirectTo:location.origin+BASE+'auth/'}})}if(r.error)throw r.error;if(r.data.session)location.reload();else msg($('[data-auth-message]'),'Account created. If email confirmation is enabled, confirm your email before signing in.')}catch(x){msg($('[data-auth-message]'),x.message,true)}return}
 if(e.target.closest('[data-signout]')){await db().auth.signOut();location.href=BASE;return}
 const del=e.target.closest('[data-delete-episode]');if(del){const id=del.dataset.deleteEpisode;if(!confirm('Delete this episode permanently? It will be removed from your show and public listings. This cannot be undone.'))return;del.disabled=true;del.textContent='Deleting…';try{const check=await db().from('podcast_episodes').select('id,podcast_id,audio_url').eq('id',id).maybeSingle();if(check.error)throw check.error;if(!check.data||!shows.some(s=>s.id===check.data.podcast_id))throw Error('Episode not found in your creator workspace.');const gone=await db().from('podcast_episodes').delete().eq('id',id).eq('podcast_id',check.data.podcast_id);if(gone.error)throw gone.error;if(check.data.audio_url){try{const u=new URL(check.data.audio_url),marker='/storage/v1/object/public/',pos=u.pathname.indexOf(marker);if(pos>=0){const parts=u.pathname.slice(pos+marker.length).split('/'),bucket=decodeURIComponent(parts.shift()),key=decodeURIComponent(parts.join('/'));if(['crowrules-podcast-published','podcasting'].includes(bucket)&&key){const clean=await db().storage.from(bucket).remove([key]);if(clean.error)console.warn('Episode deleted; storage cleanup needs review:',clean.error.message)}}}catch(storageError){console.warn('Episode deleted; storage cleanup skipped:',storageError)}}await studio();msg($('[data-studio-message]'),'Episode deleted from your creator workspace.')}catch(x){alert(x.message);del.disabled=false;del.textContent='Delete'}return}
 const edit=e.target.closest('[data-edit-episode]');if(edit){try{await openEpisodeEditor(edit.dataset.editEpisode)}catch(x){alert(x.message)}return}
 if(e.target.closest('[data-close-editor]')){const ed=$('[data-episode-editor]');if(ed)ed.remove();return}
 const ps=e.target.closest('[data-publish-show]');if(ps){try{const {error}=await db().from('podcasts').update({status:'published',published_at:new Date().toISOString()}).eq('id',ps.dataset.publishShow).eq('creator_id',creatorId);if(error)throw error;await studio()}catch(x){alert(x.message)}return}
 const pe=e.target.closest('[data-publish-episode]');if(pe){try{const {data:episode,error:readError}=await db().from('podcast_episodes').select('id,podcast_id').eq('id',pe.dataset.publishEpisode).maybeSingle();if(readError)throw readError;if(!episode)throw Error('Episode not found or you do not have permission to manage it.');const {data:parent,error:parentError}=await db().from('podcasts').select('status').eq('id',episode.podcast_id).maybeSingle();if(parentError)throw parentError;if(parent?.status!=='published')throw Error('Publish this show first, then publish its episodes.');const {error}=await db().from('podcast_episodes').update({status:'published',is_published:true,production_stage:'published',published_at:new Date().toISOString()}).eq('id',pe.dataset.publishEpisode);if(error)throw error;await studio()}catch(x){alert(x.message)}return}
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
  if(!globalPlayer?.audio||globalPlayer.audio.paused||!globalPlayer.audio.currentSrc)return;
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
function initCrowRulesApp(){if(window.__CR_APP_INITIALIZED)return;window.__CR_APP_INITIALIZED=true;header();mountLiveAudience();setTimeout(mountLiveAudience,0);startLiveAudience();setupGlobalPlayer();initPersistentAudioNavigation();if(!window.supabase||!db())console.error('CrowRules Podcasting: Supabase client is unavailable; page data cannot load.');refreshNotificationCount();if(db())db().auth.onAuthStateChange(()=>{setTimeout(()=>{refreshNotificationCount();refreshAudienceIdentity()},0)});checkConnection();updateLiveVisitors();recordCrowRulesPageView();setInterval(()=>{updateLiveVisitors();touchCrowRulesPresence()},20000);home();authPage();studio();showsPage();loadHostDirectory();hostDetail();episodesPage();rankingsPage();showDetail();episodeDetail()}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initCrowRulesApp,{once:true});else initCrowRulesApp();
})();