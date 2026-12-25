(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>Number(v||0).toLocaleString(),when=v=>v?new Date(v).toLocaleString():'—';
const PERIODS={day:{label:'Today',days:1},week:{label:'7 days',days:7},month:{label:'30 days',days:30},year:{label:'12 months',days:365},all_time:{label:'All time',days:0}};
let client=null,host=null,period='day',liveTimer=null,refreshing=false,emailScope='all';
let badgeCatalogCache=[],badgeMembersCache=[],badgeShowsCache=[],badgeAssignmentsCache=[],badgeEditingKey=null;
function setText(sel,value){const el=$(sel,host);if(el)el.textContent=value}
function setHTML(sel,value){const el=$(sel,host);if(el)el.innerHTML=value}
function rangeFor(key){const end=new Date(),start=new Date(end);if(key==='day')start.setHours(0,0,0,0);else if(key==='week')start.setDate(start.getDate()-6);else if(key==='month')start.setDate(start.getDate()-29);else if(key==='year')start.setDate(start.getDate()-364);else start.setTime(0);return {p_from:start.toISOString(),p_to:end.toISOString()}}
async function rpc(name,args){const r=await client.rpc(name,args||{});if(r.error)throw r.error;return r.data}
async function safeRpc(name,args){try{return await rpc(name,args)}catch(e){console.warn('Admin analytics '+name,e);return null}}
function tableRows(rows,columns,empty){if(!rows||!rows.length)return '<tr><td colspan="'+columns.length+'" class="cr-admin-empty">'+esc(empty||'No records for this period.')+'</td></tr>';return rows.map(row=>'<tr>'+columns.map(c=>'<td>'+esc(typeof c==='function'?c(row):(row[c]??'—'))+'</td>').join('')+'</tr>').join('')}
function periodButtons(selector,active){return ['day','week','month','year','all_time'].map(k=>'<button type="button" class="cr-admin-period '+(active===k?'is-active':'')+'" data-'+selector+'="'+k+'">'+PERIODS[k].label+'</button>').join('')}
function stat(value,label,detail){return '<article class="cr-admin-stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</article>'}
function pageLabel(path){return String(path||'/').replace(/^\/podcasting\//,'/').replace(/\/item\//,' · ')}

let visitorMap=null,visitorMapLayer=null;
function initVisitorMap(){
 const el=$('[data-admin-live-map]',host);if(!el)return;
 if(!window.L){el.innerHTML='<div class="cr-admin-map-fallback">The live map library could not load. Visitor counts remain available in the live city list.</div>';return}
 if(visitorMap)return;
 visitorMap=window.L.map(el,{scrollWheelZoom:false,worldCopyJump:true,preferCanvas:true}).setView([25,5],2);
 window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:10,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(visitorMap);
 visitorMapLayer=window.L.layerGroup().addTo(visitorMap);
}
function renderVisitorMap(cities,unlocated,history){
 const el=$('[data-admin-live-map]',host);if(!el)return;
 initVisitorMap();if(!visitorMap)return;
 visitorMapLayer.clearLayers();
 const valid=x=>x&&x.latitude!==null&&x.latitude!==undefined&&x.longitude!==null&&x.longitude!==undefined&&Number.isFinite(Number(x.latitude))&&Number.isFinite(Number(x.longitude))&&Number(x.latitude)>=-90&&Number(x.latitude)<=90&&Number(x.longitude)>=-180&&Number(x.longitude)<=180;
 const key=x=>[x.city||'',x.region||'',x.country_code||''].join('|').toLowerCase();
 const combined=new Map();
 (history?.cities||[]).filter(valid).forEach(x=>combined.set(key(x),{...x,active:0,sessions:Number(x.sessions||0),unique_visitors:Number(x.unique_visitors||0)}));
 (cities||[]).filter(valid).forEach(x=>{const k=key(x),prior=combined.get(k)||{...x,sessions:0,unique_visitors:0};combined.set(k,{...prior,...x,active:Number(x.active||0),sessions:Number(prior.sessions||0),unique_visitors:Number(prior.unique_visitors||0)});});
 const points=[...combined.values()];
 const maxActive=Math.max(0,...points.map(x=>Number(x.active||0)));
 points.forEach(x=>{
  const active=Number(x.active||0),historyCount=Number(x.unique_visitors||0);
  const live=active>0,topCity=live&&active===maxActive;
  const radius=live?Math.min(25,8+Math.sqrt(active)*4):7;
  const color=topCity?'#d6ad62':live?'#38c982':'#8b929d';
  const fill=topCity?'#c99435':live?'#159b68':'#69717d';
  window.L.circleMarker([Number(x.latitude),Number(x.longitude)],{radius,weight:topCity?3:live?2.5:1.5,color,opacity:.98,fillColor:fill,fillOpacity:live?.88:.38})
   .bindPopup('<strong>'+esc(x.city||'Approximate location')+'</strong><br>'+esc([x.region,x.country_code].filter(Boolean).join(', '))+'<br><b>'+fmt(active)+'</b> active now'+(topCity?'<br><b>Most active city right now</b>':'')+'<br>'+fmt(x.sessions||0)+' historical sessions<br>'+fmt(historyCount)+' historical unique visitors')
   .addTo(visitorMapLayer);
 });
 setText('[data-admin-map-located]',fmt(points.reduce((n,x)=>n+Number(x.active||0),0))+' active visitors across '+fmt(points.length)+' saved city dots');
 setText('[data-admin-map-history]',fmt(history?.total_clusters??points.length)+' city clusters retained · all-time history');
 setText('[data-admin-map-unlocated]',fmt(unlocated||0)+' live visitors without a usable location');
 if(points.length)visitorMap.fitBounds(window.L.latLngBounds(points.map(x=>[Number(x.latitude),Number(x.longitude)])),{padding:[35,35],maxZoom:5});
 else visitorMap.setView([25,5],2);
 requestAnimationFrame(()=>visitorMap.invalidateSize());
}

function renderLive(data,peak,history){
 const active=Number(data?.active_total||0),byPage=data?.by_page||[],cities=data?.by_city||[],regions=data?.by_region||[],countries=data?.by_country||[];
 renderVisitorMap(cities,data?.unlocated||0,history);
 setText('[data-admin-live-total]',fmt(active));setText('[data-admin-peak]',fmt(peak?.peak_simultaneous||0));setText('[data-admin-peak-date]',peak?.peak_recorded_at?'Peak recorded '+when(peak.peak_recorded_at):'Peak record will build as traffic arrives');
 setHTML('[data-admin-live-pages]',byPage.length?byPage.map(x=>'<div class="cr-admin-live-row"><div><b>'+esc(pageLabel(x.page_path))+'</b><small>'+esc(x.page_path||'/')+'</small></div><strong>'+fmt(x.active)+'</strong></div>').join(''):'<p class="cr-admin-muted">No active sessions detected in the last 90 seconds.</p>');
 setHTML('[data-admin-live-places]',cities.length?cities.slice(0,8).map(x=>'<div class="cr-admin-live-row"><div><b>'+esc(x.city||'Unknown city')+'</b><small>'+esc([x.region,x.country_code].filter(Boolean).join(', ')||'Location unavailable')+'</small></div><strong>'+fmt(x.active)+'</strong></div>').join(''):'<p class="cr-admin-muted">No located live visitors at this moment.</p>');
 setText('[data-admin-live-updated]','Updated '+new Date().toLocaleTimeString());
}
async function loadLive(){const [live,peak,history]=await Promise.all([safeRpc('podcasting_admin_live_activity'),safeRpc('podcasting_admin_get_live_peak'),safeRpc('podcasting_admin_historical_map')]);renderLive(live||{},peak||{},history||{});}
function renderTraffic(data,metrics){
 const pages=data?.pages||[],totals=data?.totals||{},m=metrics||{};
 setText('[data-admin-traffic-total]',fmt(totals.page_views??m.page_views));setText('[data-admin-traffic-unique]',fmt(totals.unique_visitors??m.unique_visitors));setText('[data-admin-traffic-sessions]',fmt(totals.sessions??m.sessions));
 const max=Math.max(1,...pages.map(x=>Number(x.page_views||0)));
 setHTML('[data-admin-top-pages]',pages.length?pages.map((x,i)=>'<div class="cr-admin-rank-row"><span class="cr-admin-rank">'+String(i+1).padStart(2,'0')+'</span><div class="cr-admin-rank-main"><b>'+esc(x.page_title||pageLabel(x.page_path))+'</b><small>'+esc(x.page_path||'/')+'</small><div class="cr-admin-meter"><i style="width:'+Math.max(2,Math.min(100,Number(x.page_views||0)/max*100))+'%"></i></div></div><div class="cr-admin-rank-value"><strong>'+fmt(x.page_views)+'</strong><small>'+fmt(x.unique_visitors)+' visitors</small></div></div>').join(''):'<p class="cr-admin-muted">No page-view records found for this range.</p>');
 const daily=m.daily||[];const maxDay=Math.max(1,...daily.map(x=>Number(x.page_views||0)));
 setHTML('[data-admin-daily-chart]',daily.length?daily.map(x=>'<div class="cr-admin-chart-col" title="'+esc(x.visit_day)+' · '+fmt(x.page_views)+' views"><div class="cr-admin-chart-bar" style="height:'+Math.max(3,Number(x.page_views||0)/maxDay*100)+'%"></div><small>'+esc(String(x.visit_day||'').slice(5))+'</small></div>').join(''):'<p class="cr-admin-muted">Daily trend data is not available.</p>');
 setText('[data-admin-traffic-period-label]',PERIODS[period].label+' performance');
}
async function loadTraffic(){const days=PERIODS[period].days,r=rangeFor(period);const [pages,metrics]=await Promise.all([safeRpc('podcasting_admin_top_pages',{p_days:days,p_limit:25}),safeRpc('podcasting_admin_page_view_metrics',{p_from:r.p_from,p_to:r.p_to,p_limit:20})]);renderTraffic(pages||{},metrics||{});}
function renderGeo(data){
 const cities=data?.cities||[],regions=data?.regions||[],countries=data?.countries||[];
 setHTML('[data-admin-cities]',tableRows(cities,[r=>r.city||'—',r=>r.region||'—',r=>r.country_code||'—',r=>fmt(r.sessions)],'No city-level records yet.'));
 setHTML('[data-admin-regions]',tableRows(regions,[r=>r.region||'—',r=>r.country_code||'—',r=>fmt(r.sessions)],'No state or region records yet.'));
 setHTML('[data-admin-countries]',tableRows(countries,[r=>r.country_code||'—',r=>fmt(r.sessions)],'No country-level records yet.'));
}
async function loadGeo(){const data=await safeRpc('podcasting_admin_location_rankings',{p_period:period});renderGeo(data||{});}
async function loadRecent(){const rows=await safeRpc('podcasting_admin_recent_page_views',{p_limit:30});setHTML('[data-admin-recent]',tableRows(rows||[],[r=>r.page_title||pageLabel(r.page_path),r=>r.city||'Unknown',r=>r.region||'—',r=>r.country_name||r.country_code||'—',r=>r.device_type||'—',r=>when(r.created_at)],'No recent page views yet.'));}
async function loadDownloadAnalytics(){
 const root=$('[data-admin-download-top]',host);if(!root)return;
 setText('[data-admin-download-updated]','Refreshing download analytics…');
 try{
  const q=await client.from('podcast_episodes').select('id,title,podcast_id,audio_url,published_at').eq('status','published').eq('is_published',true).eq('is_active',true).not('audio_url','is',null).neq('audio_url','').order('published_at',{ascending:false}).limit(2000);
  if(q.error)throw q.error;
  const episodes=q.data||[],ids=episodes.map(x=>x.id);
  let counts={};
  if(ids.length){const result=await client.rpc('cr_get_episode_download_counts',{p_episode_ids:ids});if(result.error)throw result.error;counts=result.data||{}}
  const showIds=[...new Set(episodes.map(x=>x.podcast_id).filter(Boolean))];let showNames={};
  if(showIds.length){const shows=await client.from('podcasts').select('id,title').in('id',showIds);if(shows.error)throw shows.error;(shows.data||[]).forEach(x=>showNames[x.id]=x.title)}
  const rows=episodes.map(e=>({...e,downloads:Number(counts[e.id]||0)})).sort((a,b)=>b.downloads-a.downloads||String(b.published_at||'').localeCompare(String(a.published_at||'')));
  const total=rows.reduce((n,x)=>n+x.downloads,0),downloaded=rows.filter(x=>x.downloads>0).length;
  setHTML('[data-admin-download-stats]',[
   stat(fmt(total),'Total downloads','Recorded audio download requests'),
   stat(fmt(episodes.length),'Published audio episodes','Available to download'),
   stat(fmt(downloaded),'Episodes downloaded','At least one recorded request')
  ].join(''));
  setHTML('[data-admin-download-top]',rows.length?rows.slice(0,30).map((x,i)=>'<div class="cr-admin-live-row"><div><b>#'+(i+1)+' · '+esc(x.title||'Untitled episode')+'</b><small>'+esc(showNames[x.podcast_id]||'CrowRules Podcasting')+' · '+(x.published_at?esc(when(x.published_at)):'Publication date unavailable')+'</small></div><strong>'+fmt(x.downloads)+' downloads</strong></div>').join(''):'<p class="cr-admin-muted">No published audio episodes are available yet.</p>');
  setText('[data-admin-download-updated]','Updated '+new Date().toLocaleString());
 }catch(error){
  setHTML('[data-admin-download-top]','<p class="cr-admin-muted">Download analytics unavailable: '+esc(error.message)+'</p>');
  setText('[data-admin-download-updated]','Check the download-tracking database migration and permissions.');
  throw error;
 }
}
async function loadOverview(){
 const keys=['day','week','month','year','all_time'];
 const requests=[safeRpc('podcasting_admin_stats')].concat(keys.map(key=>safeRpc('podcasting_admin_page_view_metrics',{p_from:rangeFor(key).p_from,p_to:rangeFor(key).p_to,p_limit:1})));
 const results=await Promise.all(requests),stats=results[0]||{},o=stats.overview||{},periodRows=results.slice(1);
 setHTML('[data-admin-overview-stats]',[
  stat(fmt(o.podcasts),'Shows',fmt(o.published_podcasts)+' published'),
  stat(fmt(o.episodes),'Episodes',fmt(o.published_episodes)+' published'),
  stat(fmt(o.creators),'Creators','Active network'),
  stat(fmt(Number(o.podcast_plays||0)+Number(o.episode_plays||0)),'Plays','Across shows and episodes'),
  stat(fmt(o.follows),'Follows',fmt(o.unique_followers)+' unique followers'),
  stat(fmt(o.creator_badges_awarded),'Badges awarded',fmt(o.badge_definitions)+' badge definitions'),
  stat(fmt(o.comments),'Comments',fmt(o.approved_comments)+' approved'),
  stat(fmt(o.live_channels),'Live channels',fmt(o.active_live_channels)+' active')
 ].join(''));
 setHTML('[data-admin-visitor-periods]',keys.map((key,i)=>stat(fmt(periodRows[i]?.unique_visitors),PERIODS[key].label,'Unique visitor-days')).join(''));
 const days=(periodRows[2]?.daily||[]).slice().sort((a,b)=>Number(b.page_views||0)-Number(a.page_views||0)).slice(0,5);
 setHTML('[data-admin-busy-days]',days.map(x=>'<div class="cr-admin-live-row"><b>'+esc(x.visit_day)+'</b><span>'+fmt(x.page_views)+' page views</span></div>').join('')||'<p class="cr-admin-muted">Daily page-view records will appear here.</p>');
}
async function loadEngagement(){
 const data=await rpc('podcasting_admin_sitewide_engagement');
 const tracked=value=>value?'Tracking since '+when(value):'No events recorded yet';
 setHTML('[data-admin-engagement-stats]',[
  stat(fmt(data.page_views),'Sitewide page views',tracked(data.page_tracking_since)),
  stat(fmt(data.unique_visitors),'Unique visitors','Distinct first-party visitor IDs'),
  stat(fmt(data.listening_sessions),'Audio listens','Unique episode / browser listening sessions · '+tracked(data.listen_tracking_since)),
  stat(fmt(data.completed_listens),'Completed listens','Reached 90% or playback ended'),
  stat(fmt(data.video_views),'Video views','Deduplicated video-start sessions · '+tracked(data.video_tracking_since))
 ].join(''));
 const rows=data.top_episodes||[];
 setHTML('[data-admin-engagement-top]',rows.length?rows.map((x,i)=>'<div class="cr-admin-live-row"><div><b>#'+(i+1)+' · '+esc(x.episode_title||'Untitled episode')+'</b><small>'+esc(x.show_title||'CrowRules Podcasting')+' · '+fmt(x.completed_listens)+' completed</small></div><div class="cr-admin-rank-value"><strong>'+fmt(x.listens)+' listens</strong><small>'+fmt(x.video_views)+' video views</small></div></div>').join(''):'<p class="cr-admin-muted">No published episodes have recorded listening sessions yet.</p>');
 setText('[data-admin-engagement-updated]','Updated '+new Date().toLocaleString());
}
function badgeTargetOptions(){
 const type=$('[name="badge_target_type"]',host)?.value||'profile';
 const query=String($('[name="badge-recipient-search"]',host)?.value||'').trim().toLowerCase();
 const rows=type==='show'?badgeShowsCache:badgeMembersCache;
 const filtered=rows.filter(x=>{
  const label=type==='show'?x.title:(x.display_name||[x.first_name,x.last_name].filter(Boolean).join(' ')||x.username||'Member');
  const terms=[label,x.username,x.email,x.user_id,x.id].filter(Boolean).join(' ').toLowerCase();
  return !query||terms.includes(query);
 });
 return '<option value="">Choose '+(type==='show'?'a show':'a member')+'…</option>'+filtered.map(x=>{
  const label=type==='show'?x.title:(x.display_name||[x.first_name,x.last_name].filter(Boolean).join(' ')||x.username||'Member');
  const id=type==='show'?x.id:x.user_id;
  return id?'<option value="'+esc(id)+'">'+esc(label)+' · '+esc(String(id).slice(0,8))+'</option>':'';
 }).join('');
}
function renderBadgeTargetOptions(){
 const select=$('[name="badge_target_id"]',host);if(!select)return;
 const previous=select.value;select.innerHTML=badgeTargetOptions();
 if(previous&&select.querySelector('option[value="'+CSS.escape(previous)+'"]'))select.value=previous;
 const search=$('[name="badge-recipient-search"]',host);
 const count=badgeTargetOptions().match(/<option value=/g)||[];
 setText('[data-admin-recipient-count]',fmt(Math.max(0,count.length-1))+' matching recipients');
}
function updateBadgeEligibility(){
 const type=$('[name="badge_target_type"]',host)?.value||'profile';
 const key=$('[name="badge_award_key"]',host)?.value||'';
 const badge=badgeCatalogCache.find(x=>x.badge_key===key);
 const button=$('[data-badge-award-submit]',host);
 const hint=$('[data-admin-award-hint]',host);
 const compatible=!badge||badge.scope==='any'||(type==='profile'&&badge.scope==='creator')||(type==='show'&&badge.scope==='podcast');
 if(button)button.disabled=!compatible;
 if(hint)hint.textContent=compatible?'Choose a recipient and award the selected recognition.':(type==='profile'?'This badge is for shows or episodes, not member profiles.':'This badge is for member profiles or episodes, not shows.');
}
function renderBadgeAwards(rows){
 const labels=new Map();
 badgeMembersCache.forEach(x=>labels.set(x.user_id,x.display_name||[x.first_name,x.last_name].filter(Boolean).join(' ')||x.username||'Member'));
 badgeShowsCache.forEach(x=>labels.set(x.id,x.title||'Show'));
 setHTML('[data-admin-badge-awards]',rows.length?rows.map(x=>'<div class="cr-admin-live-row cr-admin-badge-award"><div><b>'+esc(x.badge_key)+'</b><small>'+esc(x.target_type)+' · '+esc(labels.get(x.target_id)||String(x.target_id).slice(0,8))+' · '+esc(x.note||'Awarded')+' · '+(x.is_public?'Public':'Private')+'</small></div><div class="cr-admin-badge-award-actions"><small>'+esc(when(x.awarded_at))+'</small><button type="button" class="cr-btn alt" data-badge-revoke="'+esc(x.id)+'">Revoke</button></div></div>').join(''):'<p class="cr-admin-muted">No badge assignments found.</p>');
}
async function loadBadges(){
 const [catalog,assignments,memberDirectory,shows]=await Promise.all([
  client.from('podcast_badge_catalog').select('id,badge_key,name,description,category,icon,image_url,scope,is_active,display_order').order('display_order').order('name').limit(250),
  client.from('podcast_badge_assignments').select('id,badge_key,target_type,target_id,note,awarded_at,is_public').order('awarded_at',{ascending:false}).limit(100),
  memberRequest('list').catch(error=>({members:[],error:error.message})),
  client.from('podcasts').select('id,title').order('title').limit(500)
 ]);
 const catalogRows=catalog.error?[]:(catalog.data||[]);
 const assignmentRows=assignments.error?[]:(assignments.data||[]);
 badgeCatalogCache=catalogRows;badgeAssignmentsCache=assignmentRows;
 badgeMembersCache=memberDirectory.members||[];badgeShowsCache=shows.error?[]:(shows.data||[]);
 setText('[data-admin-badge-count]',fmt(catalogRows.length));
 setText('[data-admin-awarded-count]',fmt(assignmentRows.length));
 setHTML('[data-admin-badge-catalog]',catalogRows.length?catalogRows.map(x=>'<article class="cr-admin-badge"><span>'+esc(x.icon||'✦')+'</span><div class="cr-admin-badge-copy"><b>'+esc(x.name)+'</b><small>'+esc(x.category||x.scope||'Network badge')+' · '+(x.is_active?'Active':'Inactive')+' · '+esc(x.badge_key)+'</small><p>'+esc(x.description||'')+'</p><div class="cr-admin-badge-meta"><small>Scope: '+esc(x.scope)+' · Order: '+fmt(x.display_order)+'</small><div><button type="button" class="cr-btn alt" data-badge-edit="'+esc(x.badge_key)+'">Edit</button><button type="button" class="cr-btn alt" data-badge-toggle="'+esc(x.badge_key)+'">'+(x.is_active?'Deactivate':'Activate')+'</button></div></div></div></article>').join(''):'<p class="cr-admin-muted">'+(catalog.error?esc(catalog.error.message):'No badge definitions found.')+'</p>');
 if(catalog.error)setText('[data-admin-badge-result]','Catalog could not be loaded: '+catalog.error.message);
 const badgeSelect=$('[name="badge_award_key"]',host);
 if(badgeSelect)badgeSelect.innerHTML='<option value="">Choose a badge…</option>'+catalogRows.filter(x=>x.is_active).map(x=>'<option value="'+esc(x.badge_key)+'">'+esc(x.icon||'✦')+' '+esc(x.name)+'</option>').join('');
 renderBadgeTargetOptions();
 renderBadgeAwards(assignmentRows);
 updateBadgeEligibility();
 if(assignments.error)setText('[data-admin-award-result]','Award history could not be loaded: '+assignments.error.message);
 if(memberDirectory.error)setText('[data-admin-award-result]','Member directory unavailable: '+memberDirectory.error);
 else if(!badgeMembersCache.length)setText('[data-admin-award-result]','No member profiles are available to receive badges yet.');
}
function resetBadgeEditor(){
 const form=$('[data-admin-badge-form]',host);if(!form)return;
 form.reset();badgeEditingKey=null;
 form.querySelector('[name="badge_key"]').readOnly=false;
 form.querySelector('[data-badge-form-title]').textContent='Create a badge';
 form.querySelector('[data-badge-save]').textContent='Create badge';
 form.querySelector('[data-badge-cancel]').hidden=true;
 form.querySelector('[name="scope"]').value='creator';
 form.querySelector('[name="is_active"]').checked=true;
 form.querySelector('[name="display_order"]').value='100';
 setText('[data-admin-badge-result]','Create a new badge definition or edit an existing one.');
}
function editBadge(key){
 const badge=badgeCatalogCache.find(x=>x.badge_key===key);if(!badge)return;
 const form=$('[data-admin-badge-form]',host);if(!form)return;
 badgeEditingKey=key;
 for(const field of ['badge_key','name','description','category','icon','image_url','scope','display_order'])form.elements[field].value=badge[field]??'';
 form.elements.is_active.checked=!!badge.is_active;
 form.elements.badge_key.readOnly=true;
 form.querySelector('[data-badge-form-title]').textContent='Edit badge · '+badge.name;
 form.querySelector('[data-badge-save]').textContent='Save badge changes';
 form.querySelector('[data-badge-cancel]').hidden=false;
 setText('[data-admin-badge-result]','Editing '+badge.badge_key+'. The badge key is locked to protect existing awards.');
 form.scrollIntoView({behavior:'smooth',block:'center'});
}
async function saveBadgeDefinition(ev){
 ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),key=String(fd.get('badge_key')||'').trim().toLowerCase();
 const name=String(fd.get('name')||'').trim(),description=String(fd.get('description')||'').trim();
 const result=$('[data-admin-badge-result]',host),button=form.querySelector('[data-badge-save]');
 if(!/^[a-z0-9][a-z0-9_]{1,79}$/.test(key)){result.textContent='Use a unique badge key with lowercase letters, numbers, and underscores.';return}
 if(!name){result.textContent='A badge name is required.';return}
 const payload={name,description,category:String(fd.get('category')||'').trim()||'Community',icon:String(fd.get('icon')||'✦').trim()||'✦',image_url:String(fd.get('image_url')||'').trim()||null,scope:String(fd.get('scope')||'creator'),is_active:form.elements.is_active.checked,display_order:Math.max(0,Math.min(100000,Number(fd.get('display_order')||0)))};
 if(!['creator','podcast','episode','any'].includes(payload.scope)){result.textContent='Choose a supported badge scope.';return}
 button.disabled=true;result.textContent='Saving badge definition…';
 try{
  const response=badgeEditingKey
   ?await client.from('podcast_badge_catalog').update(payload).eq('badge_key',badgeEditingKey).select('badge_key').maybeSingle()
   :await client.from('podcast_badge_catalog').insert({badge_key:key,...payload}).select('badge_key').single();
  if(response.error)throw response.error;
  if(!response.data)throw new Error('No badge record was updated. Check administrator access.');
  result.textContent=badgeEditingKey?'Badge updated successfully.':'Badge created successfully.';
  resetBadgeEditor();await loadBadges();
 }catch(e){result.textContent='Could not save badge: '+e.message}
 finally{button.disabled=false}
}
async function toggleBadge(key){
 const badge=badgeCatalogCache.find(x=>x.badge_key===key);if(!badge)return;
 const action=badge.is_active?'deactivate':'activate';
 if(!confirm(' '+(badge.is_active?'Deactivate':'Activate')+' "'+badge.name+'"? '+(badge.is_active?'Existing awards remain; this badge will no longer be available for new awards.':'This badge becomes available again.')))return;
 try{
  const {error}=await client.from('podcast_badge_catalog').update({is_active:!badge.is_active}).eq('badge_key',key);
  if(error)throw error;await loadBadges();setText('[data-admin-badge-result]','Badge '+action+'d.');
 }catch(e){setText('[data-admin-badge-result]','Could not '+action+' badge: '+e.message)}
}
async function awardBadge(ev){
 ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),badge_key=String(fd.get('badge_award_key')||''),target_type=String(fd.get('badge_target_type')||''),target_id=String(fd.get('badge_target_id')||''),note=String(fd.get('badge_award_note')||'').trim();
 const result=$('[data-admin-award-result]',host),button=form.querySelector('[data-badge-award-submit]');
 if(!badge_key||!target_type||!target_id){result.textContent='Choose a badge and recipient first.';return}
 const selectedBadge=badgeCatalogCache.find(x=>x.badge_key===badge_key);
 const compatible=!selectedBadge||selectedBadge.scope==='any'||(target_type==='profile'&&selectedBadge.scope==='creator')||(target_type==='show'&&selectedBadge.scope==='podcast');
 if(!compatible){result.textContent='That badge scope does not match the selected recipient type.';return}
 if(badgeAssignmentsCache.some(x=>x.badge_key===badge_key&&x.target_type===target_type&&x.target_id===target_id)){result.textContent='This recipient already has that badge. Revoke the existing award first if you need to re-award it.';return}
 if(!confirm('Award "'+(selectedBadge?.name||badge_key)+'" to the selected '+(target_type==='show'?'show':'member')+'?'))return;
 button.disabled=true;result.textContent='Recording badge award…';
 try{
  const {data:{user},error:userError}=await client.auth.getUser();if(userError||!user)throw new Error('Your administrator session has expired. Sign in again.');
  const {error}=await client.from('podcast_badge_assignments').insert({badge_key,target_type,target_id,note:note||('Awarded by CrowRules Podcasting for '+(selectedBadge?.name||badge_key)+'.'),is_public:target_type==='profile'?true:form.elements.badge_is_public.checked,awarded_by:user.id});
  if(error)throw error;
  result.textContent='Badge awarded successfully.';form.reset();renderBadgeTargetOptions();await loadBadges();
 }catch(e){result.textContent='Could not award badge: '+e.message}
 finally{button.disabled=false}
}
async function revokeBadge(id){
 if(!confirm('Revoke this badge assignment? This removes the award record.'))return;
 try{
  const {error}=await client.from('podcast_badge_assignments').delete().eq('id',id);
  if(error)throw error;await loadBadges();setText('[data-admin-award-result]','Badge assignment revoked.');
 }catch(e){setText('[data-admin-award-result]','Could not revoke badge: '+e.message)}
}
async function loadRankings(){
 const [shows,episodes,hosts,videoViews]=await Promise.all([
  client.from('podcast_rankings_period_live').select('podcast_id,podcast_title,author_name,ranking,listens,followers,movement_label').eq('period_type','all_time').order('ranking').limit(10),
  client.from('episode_rankings_period_live').select('episode_id,episode_title,podcast_title,ranking,listens,play_count,movement_label').eq('period_type','all_time').order('ranking').limit(10),
  client.from('host_rankings_period_live').select('host_key,host_name,ranking,listens,podcast_count,episode_count,movement_label').eq('period_type','all_time').order('ranking').limit(10),
  safeRpc('podcasting_admin_video_view_rankings')
 ]);
 const viewTotals=new Map((videoViews||[]).map(x=>[x.leaderboard_type+':'+x.entity_key,Number(x.video_views||0)]));
 const render=(rows,error,kind,keyField,type)=>rows&&rows.length?rows.map(x=>{
  const videoCount=viewTotals.get(type+':'+String(x[keyField]))||0;
  return '<div class="cr-admin-live-row"><div><b>#'+fmt(x.ranking)+' · '+esc(x.podcast_title||x.episode_title||x.host_name||'Creator')+'</b><small>'+esc(x.author_name||x.podcast_title||x.movement_label||kind)+'</small></div><div class="cr-admin-rank-value"><strong>'+fmt(x.listens)+' listens</strong><small>'+fmt(videoCount)+' video views</small></div></div>';
 }).join(''):'<p class="cr-admin-muted">'+(error?esc(error.message):'No all-time ranking data available.')+'</p>';
 setHTML('[data-admin-rank-shows]',render(shows.data,shows.error,'Show','podcast_id','show'));
 setHTML('[data-admin-rank-episodes]',render(episodes.data,episodes.error,'Episode','episode_id','episode'));
 setHTML('[data-admin-rank-hosts]',render(hosts.data,hosts.error,'Creator','host_key','creator'));
}

let moderationReports=[],moderationError=null;
function renderModeration(){
 const root=$('[data-admin-moderation]',host);if(!root)return;
 const q=String(root.querySelector('[data-moderation-search]')?.value||'').trim().toLowerCase();
 const rows=moderationReports.filter(r=>!q||[r.reason,r.status,r.reporter_name,r.reported_name,r.reporter_username,r.reported_username].some(v=>String(v||'').toLowerCase().includes(q)));
 const cards=moderationError?'<p class="cr-admin-error">Moderation queue unavailable: '+esc(moderationError)+'</p>':rows.length?rows.map(r=>'<article class="cr-admin-report-card" data-report-card="'+esc(r.id)+'"><div class="cr-admin-report-top"><div><span class="cr-admin-report-id">REPORT · '+esc(String(r.id).slice(0,8))+'</span><h4>'+esc(r.reason||'Community report')+'</h4><p>Reported by <b>'+esc(r.reporter_name||r.reporter_username||'Member')+'</b> · About <b>'+esc(r.reported_name||r.reported_username||'Member')+'</b></p><small>'+esc(when(r.created_at))+'</small></div><span class="cr-admin-report-status">'+esc(r.status||'open')+'</span></div><div class="cr-admin-report-controls"><label>Status<select data-report-status><option value="open" '+(r.status==='open'?'selected':'')+'>Open</option><option value="reviewing" '+(r.status==='reviewing'?'selected':'')+'>Reviewing</option><option value="resolved" '+(r.status==='resolved'?'selected':'')+'>Resolved</option><option value="dismissed" '+(r.status==='dismissed'?'selected':'')+'>Dismissed</option></select></label><label class="cr-admin-report-note">Moderator notes<textarea data-report-notes rows="2" maxlength="4000" placeholder="Add an internal resolution note…"></textarea></label><button type="button" class="cr-btn alt" data-report-save="'+esc(r.id)+'">Save review</button></div></article>').join(''):'<p class="cr-admin-muted">No reports match this filter.</p>';
 root.innerHTML='<div class="cr-admin-moderation-toolbar"><div><b>'+fmt(moderationReports.length)+' member reports</b><small>Review, document, and resolve member safety reports.</small></div><input type="search" data-moderation-search placeholder="Search reports, members, reasons…"></div><div class="cr-admin-report-list">'+cards+'</div><div class="cr-admin-audit-block"><div class="cr-admin-panel-head"><h4>Administrator activity</h4><span>Latest recorded actions</span></div><div data-admin-audit-list><p class="cr-admin-muted">Loading audit history…</p></div></div>';
 root.querySelector('[data-moderation-search]').addEventListener('input',()=>{const input=root.querySelector('[data-moderation-search]'),value=input.value;renderModeration();const next=root.querySelector('[data-moderation-search]');next.value=value;next.focus();next.setSelectionRange(value.length,value.length)});
}
async function loadModeration(){
 const root=$('[data-admin-moderation]',host);if(root)root.innerHTML='<p class="cr-admin-muted">Loading moderation reports and administrator activity…</p>';
 const [reports,analytics,audit]=await Promise.all([
  safeRpc('podcasting_admin_member_reports'),
  safeRpc('podcasting_admin_member_report_analytics'),
  safeRpc('podcasting_admin_audit_list',{p_limit:20,p_offset:0,p_action:null,p_actor:null})
 ]);
 moderationError=reports===null?'The moderation report service could not be reached.':null;moderationReports=Array.isArray(reports)?reports:[];
 renderModeration();
 const metrics=analytics||{},summary='<div class="cr-admin-stat-grid four">'+stat(fmt(metrics.open),'Open reports','Awaiting review')+stat(fmt(metrics.reviewing),'In review','Being investigated')+stat(fmt(metrics.resolved),'Resolved','Closed reports')+stat(fmt(metrics.created_7d),'New this week','Reports submitted')+'</div>';
 if(root)root.insertAdjacentHTML('afterbegin',summary);
 const auditRoot=root?.querySelector('[data-admin-audit-list]');
 if(auditRoot)auditRoot.innerHTML=Array.isArray(audit)&&audit.length?'<div class="cr-admin-audit-list">'+audit.map(a=>'<div class="cr-admin-audit-row"><div><b>'+esc(a.action||'Admin action')+'</b><small>'+esc([a.admin_email,a.entity_type,a.entity_id?String(a.entity_id).slice(0,8):''].filter(Boolean).join(' · '))+'</small></div><time>'+esc(when(a.created_at))+'</time></div>').join('')+'</div>':'<p class="cr-admin-muted">'+(audit===null?'Audit history is not available to this administrator session.':'No administrator actions have been recorded yet.')+'</p>';
}
async function saveModerationReport(button){
 const id=button.dataset.reportSave,card=button.closest('[data-report-card]');if(!id||!card)return;
 const status=card.querySelector('[data-report-status]').value,notes=card.querySelector('[data-report-notes]').value;
 if(!confirm('Save this moderation decision?'))return;
 button.disabled=true;button.textContent='Saving…';
 try{
  const {data,error}=await client.rpc('podcasting_admin_update_member_report',{report_id:id,new_status:status,notes:notes.trim()?notes:null});
  if(error)throw error;
  if(!data)throw new Error('The report update was not confirmed.');
  await loadModeration();
 }catch(e){button.disabled=false;button.textContent='Retry save';const note=card.querySelector('[data-report-notes]');if(note)note.setCustomValidity(e.message);alert('Could not save moderation decision: '+e.message)}
}

let memberCache=[],editingMember=null;
async function memberRequest(action,extra={}){
 const {data,error}=await client.functions.invoke('podcasting-admin-member-control',{body:{action,...extra}});
 if(error){
  let detail=data?.error||'';
  if(!detail&&error.context&&typeof error.context.json==='function'){
   try{const responseBody=await error.context.json();detail=responseBody?.error||''}catch{}
  }
  throw new Error(detail||error.message||'Member service request failed.');
 }
 if(!data?.ok)throw new Error(data?.error||'Member service request failed.');
 return data;
}
function renderMembers(rows){
 const body=$('[data-member-rows]',host);if(!body)return;
 setText('[data-member-count]',fmt(rows.length)+' member records');
 body.innerHTML=rows.length?rows.map(m=>'<tr><td><b>'+esc(m.display_name||[m.first_name,m.last_name].filter(Boolean).join(' ')||m.username||'Member')+'</b><small>'+esc(m.username?'@'+m.username:'')+'</small></td><td>'+esc(m.email||'—')+'</td><td><div class="cr-admin-role-stack">'+(Array.isArray(m.roles)&&m.roles.length?m.roles:[m.role||'Member']).map(role=>'<span class="cr-admin-role-chip">'+esc(role)+'</span>').join('')+'</div></td><td>'+esc(m.status||'—')+'</td><td>'+esc(m.membership_type||'Free')+'</td><td>'+fmt(m.points)+'</td><td>'+esc(when(m.last_active_at))+'</td><td><button type="button" class="cr-btn alt cr-admin-edit-member" data-edit-member="'+esc(m.id)+'">Edit</button></td></tr>').join(''):'<tr><td colspan="8" class="cr-admin-empty">No matching member records.</td></tr>';
}
async function loadMembers(){
 const body=$('[data-member-rows]',host);if(body)body.innerHTML='<tr><td colspan="8">Loading members from Supabase…</td></tr>';
 try{const data=await memberRequest('list');memberCache=data.members||[];filterMembers()}
 catch(e){if(body)body.innerHTML='<tr><td colspan="8">'+esc(e.message)+'</td></tr>';setText('[data-member-count]','Member directory unavailable')}
}
function filterMembers(){const q=String($('[data-member-search]',host)?.value||'').trim().toLowerCase();renderMembers(memberCache.filter(m=>!q||[m.display_name,m.first_name,m.last_name,m.username,m.email,m.role,m.secondary_role,...(m.roles||[]),m.status].some(v=>String(v||'').toLowerCase().includes(q))))}
function openMemberEditor(id){
 const m=memberCache.find(x=>x.id===id);if(!m)return;editingMember=m;
 const panel=$('[data-member-editor]',host),form=$('[data-member-form]',host);if(!panel||!form)return;
 form.elements.member_id.value=m.id;
 for(const key of ['first_name','last_name','display_name','username','role','secondary_role','status','membership_type','points','bio','suspension_reason'])if(form.elements[key])form.elements[key].value=m[key]??'';
 setText('[data-member-editor-title]','Edit '+(m.display_name||m.username||m.email||'member'));
 setText('[data-member-result]','');
 panel.hidden=false;panel.scrollIntoView({behavior:'smooth',block:'start'});
}
async function saveMember(ev){
 ev.preventDefault();const form=ev.currentTarget,button=$('[data-member-save]',host),result=$('[data-member-result]',host),fd=new FormData(form);
 const payload={member_id:String(fd.get('member_id')),first_name:fd.get('first_name'),last_name:fd.get('last_name'),display_name:fd.get('display_name'),username:fd.get('username'),membership_type:fd.get('membership_type'),points:Number(fd.get('points')||0),bio:fd.get('bio'),suspension_reason:fd.get('suspension_reason')};
 // Do not resend unchanged protected fields: the server correctly blocks self-role changes.
 const primaryRole=String(fd.get('role')||''),secondaryRole=String(fd.get('secondary_role')||'');
 if(!editingMember||primaryRole!==String(editingMember.role??'')||secondaryRole!==String(editingMember.secondary_role??'')){payload.role=primaryRole;payload.secondary_role=secondaryRole}
 if(payload.role&&payload.role===payload.secondary_role){result.textContent='Choose two different network roles.';return}
 if(!editingMember||String(fd.get('status'))!==String(editingMember.status??''))payload.status=fd.get('status');
 if(payload.status==='Suspended'&&!String(payload.suspension_reason||'').trim()){result.textContent='Enter a reason before suspending this member.';return}
 if(!confirm('Save these changes to this Supabase member account? Role and account status changes take effect immediately.'))return;
 button.disabled=true;button.textContent='Saving…';result.textContent='Updating member record and account access…';
 try{await memberRequest('update',payload);result.textContent='Member changes saved successfully.';await loadMembers();const panel=$('[data-member-editor]',host);if(panel)panel.hidden=true;editingMember=null}
 catch(e){result.textContent=e.message}
 finally{button.disabled=false;button.textContent='Save member changes'}
}
async function loadEmail(){
 const status=$('[data-admin-email-status]',host),campaigns=$('[data-admin-email-campaigns]',host),send=$('[data-admin-email-send]',host);
 if(status)status.textContent='Checking Brevo and eligible recipients…';
 const {data,error}=await client.functions.invoke('podcasting-admin-email-center',{body:{action:'status',audience_scope:emailScope}});
 if(error||!data?.ok){if(status)status.textContent=(data?.error||error?.message||'Email center unavailable.');if(campaigns)campaigns.innerHTML='';if(send)send.disabled=true;return}
 if(status)status.textContent=(data.provider_ready?'Provider ready · ':'Provider setup required · ')+data.provider+' · '+fmt(data.eligible_recipients)+' active members eligible (confirmed email; unsubscribed/opted-out addresses suppressed)'+(data.admin_email?' · Admin: '+data.admin_email:'');
 if(send)send.disabled=!data.provider_ready||!data.eligible_recipients;
 const rows=data.campaigns||[];
 if(campaigns)campaigns.innerHTML=rows.length?rows.map(x=>'<div class="cr-admin-campaign"><div><b>'+esc(x.subject)+'</b><small>'+esc(x.status)+' · '+esc(x.recipient_scope)+' · '+when(x.created_at)+'</small></div><div><strong>'+fmt(x.sent_count)+' / '+fmt(x.total_recipients)+'</strong><small>'+fmt(x.opened_count)+' opens · '+fmt(x.failed_count)+' failed</small></div></div>').join(''):'<p class="cr-admin-muted">No campaigns for this audience yet.</p>';
}
const PODCAST_EMAIL_THEMES={
 classic:{name:"CrowRules Signature",accent:"#c8202f",header_color:"#08090c",button_text:"Visit CrowRules Podcasting",caption:"ONE VOICE. MANY HOSTS.",description:"Black glass · crimson edge · warm gold"},
 studio:{name:"On-Air Studio",accent:"#b3263e",header_color:"#17131a",button_text:"Explore the Podcasting Studio",caption:"MADE FOR THE MIC.",description:"Graphite · deep crimson · studio glow"},
 pnw:{name:"Pacific Northwest Night",accent:"#168b88",header_color:"#071b27",button_text:"Explore the Network",caption:"VOICES FROM THE NORTHWEST.",description:"Midnight blue · evergreen teal · silver"},
 raven:{name:"Silver Raven",accent:"#8395a8",header_color:"#11151c",button_text:"Discover CrowRules Podcasting",caption:"ONE VOICE. MANY HOSTS.",description:"Obsidian · silver · crimson details"},
 gold:{name:"Golden Hour Broadcast",accent:"#b48743",header_color:"#211a13",button_text:"Enter the Podcasting Network",caption:"STORIES WORTH SHARING.",description:"Warm charcoal · champagne gold · ember"},
 waterfront:{name:"Tacoma Waterfront Cinema",accent:"#4c9db5",header_color:"#071722",button_text:"Explore Tacoma Stories",caption:"SOUNDTRACK OF THE SOUTH SOUND.",description:"Rainy waterfront · glass reflections · blue hour"},
 evergreen:{name:"Evergreen After Dark",accent:"#4f9874",header_color:"#0b1b17",button_text:"Enter the Conversation",caption:"ROOTED IN THE NORTHWEST.",description:"Deep forest · mist · emerald light"},
 mountain:{name:"Cascade Mountain Light",accent:"#8ba8c4",header_color:"#101b2a",button_text:"Discover More Stories",caption:"BIG VIEWS. REAL VOICES.",description:"Alpine peaks · glacier blue · silver"},
 rain:{name:"Rain City Noir",accent:"#8296aa",header_color:"#171c25",button_text:"Listen In",caption:"EVERY CITY HAS A STORY.",description:"Wet streets · cinematic shadows · neon"},
 sunset:{name:"Puget Sound Sunset",accent:"#d47a4c",header_color:"#25151a",button_text:"Explore the Network",caption:"WHERE THE DAY MEETS THE STORY.",description:"Copper sky · deep rose · warm horizon"},
 shoreline:{name:"Pacific Shoreline",accent:"#3b9b9c",header_color:"#092126",button_text:"Hear What is Happening",caption:"FROM THE WATERLINE.",description:"Pacific surf · sea glass · coastal light"},
 documentary:{name:"Documentary Focus",accent:"#ad9b79",header_color:"#1d1b18",button_text:"Watch the Stories Unfold",caption:"REAL PEOPLE. REAL PERSPECTIVES.",description:"Natural tones · editorial framing · documentary"},
 midnight:{name:"Midnight Broadcast",accent:"#8876c5",header_color:"#111025",button_text:"Tune Into CrowRules",caption:"THE NIGHT HAS A VOICE.",description:"Midnight violet · city lights · broadcast glow"},
 silver:{name:"Silver Screen Premiere",accent:"#a9b4c0",header_color:"#171a20",button_text:"Step Into the Premiere",caption:"A NEW STORY STARTS HERE.",description:"Monochrome cinema · polished silver · spotlight"},
 crimson:{name:"Crimson Spotlight",accent:"#e34a5c",header_color:"#210b12",button_text:"Join the Conversation",caption:"BOLD VOICES. NO SMALL STORIES.",description:"Theatre red · black velvet · dramatic light"}
};
function emailTheme(form){const t=PODCAST_EMAIL_THEMES[form?.querySelector('[name="email_theme"]')?.value||"classic"]||PODCAST_EMAIL_THEMES.classic;return {headline:String(form?.querySelector('[name="subject"]')?.value||"CrowRules Podcasting").trim(),greeting:"Hello {{name}},",button_text:t.button_text,button_url:"https://crowrulesentertainment-oss.github.io/podcasting/",accent:t.accent,header_color:t.header_color,hero_caption:t.caption,hero_image:String(form?.querySelector('[name="hero_image"]')?.value||"").trim()};}
function bindEmailTheme(form){if(!form)return;const select=form.querySelector('[name="email_theme"]'),preview=form.querySelector('[data-email-theme-preview]'),heroInput=form.querySelector('[name="hero_image"]');const paint=()=>{const t=PODCAST_EMAIL_THEMES[select?.value||"classic"]||PODCAST_EMAIL_THEMES.classic;const rawImage=String(heroInput?.value||"").trim(),hero=/^https:\/\//i.test(rawImage)?rawImage:"";if(preview){preview.style.background=t.header_color;preview.style.borderColor=t.accent;preview.innerHTML='<div style="display:flex;align-items:center;justify-content:center;gap:12px"><img src="https://crowrulesentertainment-oss.github.io/podcasting/assets/images/crowrules-app-icon.svg" alt="Raven emblem" width="42" height="42" style="width:42px;height:42px;object-fit:contain"><div style="text-align:left"><b style="color:#fff;letter-spacing:1px">CROWRULES PODCASTING</b><div style="color:#d8b45a;font-size:10px;letter-spacing:2px;margin-top:5px">ONE VOICE. MANY HOSTS.</div></div></div>'+(hero?'<img src="'+esc(hero)+'" alt="Cinematic email banner preview" style="display:block;width:100%;max-height:130px;object-fit:cover;margin:15px 0 0;border-radius:6px">':'')+'<div style="color:'+t.accent+';font-size:10px;letter-spacing:2px;margin:16px 0 12px">'+esc(t.description)+'</div><span style="display:inline-block;background:'+t.accent+';color:#fff;padding:9px 12px;border-radius:5px">'+esc(t.button_text)+'</span><div style="margin-top:12px;font-size:11px"><a style="color:#fff" href="https://crowrulesentertainment-oss.github.io/podcasting/">Open CrowRules Podcasting</a></div>';}};select?.addEventListener('change',paint);heroInput?.addEventListener('input',paint);paint();}

async function sendEmail(ev){
 ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),msg=$('[data-admin-email-result]',host),button=$('[data-admin-email-send]',host);
 if(!form.querySelector('[name=confirm]').checked){msg.textContent='Confirm the audience and message before sending.';return}
 const subject=String(fd.get('subject')||'').trim(),body=String(fd.get('body')||'').trim();
 if(subject.length<3||body.length<2){msg.textContent='Add a subject and message first.';return}
 if(!confirm('Send this email to ALL ACTIVE MEMBERS with confirmed email addresses? Explicitly unsubscribed or opted-out addresses will be suppressed. This sends real email and cannot be undone.'))return;
 button.disabled=true;button.textContent='Sending campaign…';msg.textContent='Sending through Brevo…';
 try{
  const {data,error}=await client.functions.invoke('podcasting-admin-email-center',{body:{action:'send',audience_scope:emailScope,subject,body,confirm_all:true,template:emailTheme(form)}});
  if(error||!data?.ok)throw new Error(data?.error||error?.message||'Campaign could not be sent.');
  msg.textContent='Campaign completed. Sent: '+fmt(data.sent)+' · Failed: '+fmt(data.failed)+' · Suppressed: '+fmt(data.suppressed)+'.';form.reset();await loadEmail();
 }catch(e){msg.textContent='Campaign error: '+e.message}
 finally{button.textContent='Send campaign';button.disabled=false}
}


async function searchIndividualEmailMembers(){
 const query=String($('[name="individual_member_search"]',host)?.value||'').trim();
 const select=$('[data-individual-email-recipient]',host),status=$('[data-individual-email-search-status]',host),button=$('[data-individual-email-search]',host);
 if(!select||!status)return;
 if(button)button.disabled=true;
 status.textContent='Connecting to the member directory…';
 select.innerHTML='<option value="">Loading member directory…</option>';
 try{
  const request=client.functions.invoke('podcasting-admin-member-email',{body:{action:'search_members',query}});
  const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error('Member directory timed out after 15 seconds. Check your administrator session, then select Search members to retry.')),15000));
  const {data,error}=await Promise.race([request,timeout]);
  if(error||!data?.ok)throw new Error(data?.error||error?.message||'Member search failed.');
  const rows=Array.isArray(data.members)?data.members:[];
  select.innerHTML='<option value="">Choose an individual member…</option>'+rows.map(m=>'<option value="'+esc(m.user_id)+'">'+esc(m.name)+' · '+esc(m.email)+' · '+esc(m.role)+'</option>').join('');
  status.textContent=rows.length?fmt(rows.length)+' members available. Search by name, username, or email.':'No eligible members found.';
 }catch(e){
  select.innerHTML='<option value="">Member list could not be loaded</option>';
  status.textContent='Member directory error: '+(e?.message||String(e));
 }finally{if(button)button.disabled=false}
}
async function sendIndividualEmail(ev){
 ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),msg=$('[data-individual-email-result]',host),button=$('[data-individual-email-send]',host),userId=String(form.querySelector('[data-individual-email-recipient]')?.value||''),subject=String(fd.get('subject')||'').trim(),body=String(fd.get('body')||'').trim();
 if(!userId){msg.textContent='Choose one member first.';return}
 if(!form.querySelector('[name=confirm_individual]').checked){msg.textContent='Confirm the recipient and message before sending.';return}
 if(subject.length<3||body.length<2){msg.textContent='Add a subject and message first.';return}
 const recipient=$('[data-individual-email-recipient] option:checked',host)?.textContent||'the selected member';
 if(!confirm('Send this private email to '+recipient+'? This sends one real email and cannot be undone. Use this for individual account or support correspondence, not bulk promotional messages.'))return;
 button.disabled=true;button.textContent='Sending…';msg.textContent='Sending private member email through Brevo…';
 try{
  const {data,error}=await client.functions.invoke('podcasting-admin-member-email',{body:{action:'send_individual',user_id:userId,subject,body,confirm_send:true,template:emailTheme(form)}});
  if(error||!data?.ok)throw new Error(data?.error||error?.message||'Email could not be sent.');
  msg.textContent='Email accepted by Brevo for '+data.email+'. It has been recorded in campaign history.';form.reset();await loadEmail();
 }catch(e){msg.textContent='Email error: '+e.message}
 finally{button.disabled=false;button.textContent='Send individual email'}
}

let contentShows=[],contentEpisodes=[],contentCreators=[];
const contentFields='id,title,slug,category,description,artwork_url,status,creator_id,author_name,website_url,trailer_url,published_at,created_at';
const episodeFields='id,podcast_id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,status,is_published,is_active,production_stage,published_at,created_at';
function managerStatus(message,error=false){const el=$('[data-content-manager-status]',host);if(el){el.textContent=message;el.classList.toggle('cr-admin-error',!!error)}}
function managerShowOptions(selected=''){return '<option value="">Choose a show…</option>'+contentShows.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selected?'selected':'')+'>'+esc(x.title)+'</option>').join('')}
function managerCreatorOptions(selected=''){return '<option value="">Choose creator…</option>'+contentCreators.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selected?'selected':'')+'>'+esc(x.display_name||x.name||'Creator')+'</option>').join('')}
function renderContentManager(){
 const showSearch=String($('[data-manager-show-search]',host)?.value||'').toLowerCase().trim();
 const episodeSearch=String($('[data-manager-episode-search]',host)?.value||'').toLowerCase().trim();
 const shows=contentShows.filter(x=>!showSearch||[x.title,x.category,x.status,x.author_name].some(v=>String(v||'').toLowerCase().includes(showSearch)));
 setHTML('[data-manager-shows]',shows.length?shows.map(x=>'<article class="cr-admin-content-row"><div class="cr-admin-content-main"><b>'+esc(x.title)+'</b><small>'+esc(x.category||'Podcast')+' · '+esc(x.status||'draft')+' · '+fmt(contentEpisodes.filter(e=>e.podcast_id===x.id).length)+' episodes</small><small>Creator: '+esc(contentCreators.find(c=>c.id===x.creator_id)?.display_name||contentCreators.find(c=>c.id===x.creator_id)?.name||'Creator')+'</small></div><div class="cr-admin-content-actions"><button class="cr-btn alt" type="button" data-manager-edit-show="'+esc(x.id)+'">Edit</button><button class="cr-btn alt" type="button" data-manager-show-status="'+esc(x.id)+'">'+(x.status==='published'?'Unpublish':'Publish')+'</button></div></article>').join(''):'<p class="cr-admin-muted">No matching shows.</p>');
 const eps=contentEpisodes.filter(x=>!episodeSearch||[x.title,x.description,contentShows.find(s=>s.id===x.podcast_id)?.title,x.status].some(v=>String(v||'').toLowerCase().includes(episodeSearch)));
 setHTML('[data-manager-episodes]',eps.length?eps.map(x=>'<article class="cr-admin-content-row"><div class="cr-admin-content-main"><b>'+esc(x.title)+'</b><small>'+esc(contentShows.find(s=>s.id===x.podcast_id)?.title||'Unknown show')+' · Season '+esc(x.season_number??1)+' · Episode '+esc(x.episode_number??'—')+'</small><small>'+esc(x.status||'draft')+' · '+(x.is_active?'Active':'Inactive')+'</small></div><div class="cr-admin-content-actions"><button class="cr-btn alt" type="button" data-manager-edit-episode="'+esc(x.id)+'">Edit</button><button class="cr-btn alt" type="button" data-manager-episode-status="'+esc(x.id)+'">'+(x.is_published?'Unpublish':'Publish')+'</button><button class="cr-btn alt" type="button" data-manager-delete-episode="'+esc(x.id)+'">Delete</button></div></article>').join(''):'<p class="cr-admin-muted">No matching episodes.</p>');
 const showId=$('[name="manager_season_show"]',host)?.value||'';
 const seasonRows=contentEpisodes.filter(e=>!showId||e.podcast_id===showId);
 const groups=new Map();seasonRows.forEach(e=>{const n=Number(e.season_number??1);if(!groups.has(n))groups.set(n,[]);groups.get(n).push(e)});
 const ordered=[...groups.entries()].sort((a,b)=>a[0]-b[0]);
 setHTML('[data-manager-seasons]',ordered.length?ordered.map(([n,rows])=>'<article class="cr-admin-season-row"><div><b>'+(n===0?'Specials':'Season '+n)+'</b><small>'+fmt(rows.length)+' episode'+(rows.length===1?'':'s')+' · '+esc(contentShows.find(x=>x.id===rows[0]?.podcast_id)?.title||'All shows')+'</small></div><form data-manager-move-season data-show-id="'+esc(showId||rows[0]?.podcast_id||'')+'" data-old-season="'+n+'"><label>Move to season #<input type="number" name="new_season" min="0" max="999" value="'+n+'" required></label><button class="cr-btn alt" type="submit">Move all episodes</button></form></article>').join(''):'<p class="cr-admin-muted">No seasons found for this show yet. Add episodes and assign a season number to create a season group.</p>');
}
async function loadContentManager(){
 managerStatus('Loading shows, episodes, and season groups…');
 try{
  const [shows,episodes,creators]=await Promise.all([
   client.from('podcasts').select(contentFields).order('created_at',{ascending:false}).limit(1000),
   client.from('podcast_episodes').select(episodeFields).order('created_at',{ascending:false}).limit(3000),
   client.from('creators').select('id,display_name,name,is_active').eq('is_active',true).order('display_name').limit(1000)
  ]);
  if(shows.error)throw shows.error;if(episodes.error)throw episodes.error;
  contentShows=shows.data||[];contentEpisodes=episodes.data||[];contentCreators=creators.error?[]:(creators.data||[]);
  const creatorSelect=$('[name="manager_creator_id"]',host);if(creatorSelect)creatorSelect.innerHTML=managerCreatorOptions();
  const showSelect=$('[name="manager_episode_show"]',host);if(showSelect)showSelect.innerHTML=managerShowOptions();
  const seasonSelect=$('[name="manager_season_show"]',host);if(seasonSelect){const old=seasonSelect.value;seasonSelect.innerHTML=managerShowOptions(old);if(old)seasonSelect.value=old}
  const editShowSelect=$('[name="manager_edit_show_id"]',host);if(editShowSelect)editShowSelect.innerHTML=managerShowOptions();
  const editEpisodeSelect=$('[name="manager_edit_episode_id"]',host);if(editEpisodeSelect)editEpisodeSelect.innerHTML='<option value="">Choose episode…</option>'+contentEpisodes.map(e=>'<option value="'+esc(e.id)+'">'+esc(e.title)+' · '+esc(contentShows.find(x=>x.id===e.podcast_id)?.title||'Show')+'</option>').join('');
  renderContentManager();managerStatus('Loaded '+fmt(contentShows.length)+' shows · '+fmt(contentEpisodes.length)+' episodes · season groups are managed through episode season numbers.');
 }catch(e){managerStatus('Content manager could not load: '+e.message,true)}
}
function editManagerShow(id){
 const x=contentShows.find(v=>v.id===id);if(!x)return;
 const f=$('[data-manager-show-edit-form]',host);if(!f)return;
 f.elements.show_id.value=x.id;for(const k of ['title','category','description','author_name','website_url','trailer_url','status'])if(f.elements[k])f.elements[k].value=x[k]??'';
 f.elements.creator_id.value=x.creator_id||'';managerStatus('Editing show: '+x.title);f.scrollIntoView({behavior:'smooth',block:'center'});
}
function editManagerEpisode(id){
 const x=contentEpisodes.find(v=>v.id===id);if(!x)return;
 const f=$('[data-manager-episode-edit-form]',host);if(!f)return;
 f.elements.episode_id.value=x.id;for(const k of ['podcast_id','title','description','season_number','episode_number','audio_url','video_url','status'])if(f.elements[k])f.elements[k].value=x[k]??'';
 f.elements.is_active.checked=x.is_active!==false;f.elements.is_published.checked=!!x.is_published;
 managerStatus('Editing episode: '+x.title);f.scrollIntoView({behavior:'smooth',block:'center'});
}
async function saveManagerShow(ev){
 ev.preventDefault();const f=ev.currentTarget,fd=new FormData(f),id=String(fd.get('show_id')||'').trim(),title=String(fd.get('title')||'').trim();
 if(!title){managerStatus('Show title is required.',true);return}
 const payload={title,category:String(fd.get('category')||'').trim()||'Podcast',description:String(fd.get('description')||'').trim(),author_name:String(fd.get('author_name')||'').trim()||null,website_url:String(fd.get('website_url')||'').trim()||null,trailer_url:String(fd.get('trailer_url')||'').trim()||null,status:'published',published_at:new Date().toISOString()};
 try{let q;if(id){q=await client.from('podcasts').update(payload).eq('id',id).select('id').maybeSingle()}else{const creator=String(fd.get('creator_id')||'');if(!creator)throw Error('Choose the creator who owns this show.');payload.creator_id=creator;payload.slug=title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)+'-'+crypto.randomUUID().slice(0,6);q=await client.from('podcasts').insert(payload).select('id').single()}if(q.error)throw q.error;if(!q.data)throw Error('No show record was changed. Verify administrator permissions.');f.reset();f.elements.show_id.value='';await loadContentManager();managerStatus(id?'Show updated and published.':'Show created and published automatically.');}catch(e){managerStatus('Show save failed: '+e.message,true)}
}
async function saveManagerEpisode(ev){
 ev.preventDefault();const f=ev.currentTarget,fd=new FormData(f),id=String(fd.get('episode_id')||'').trim(),title=String(fd.get('title')||'').trim(),podcast_id=String(fd.get('podcast_id')||'');
 const season=Number(fd.get('season_number')||0),number=fd.get('episode_number')?Number(fd.get('episode_number')):null,status='published';
 if(!title||!podcast_id){managerStatus('Choose a show and enter an episode title.',true);return}
 if(!Number.isInteger(season)||season<0||(number!==null&&(!Number.isInteger(number)||number<1))){managerStatus('Season and episode numbers must be whole numbers.',true);return}
 const video=String(fd.get('video_url')||'').trim(),audio=String(fd.get('audio_url')||'').trim();
 const payload={podcast_id,title,description:String(fd.get('description')||'').trim(),season_number:season,episode_number:number,audio_url:audio||null,video_url:video||null,status,is_published:true,is_active:true,production_stage:'published',published_at:new Date().toISOString()};
 if(!id&&!audio&&!video)throw managerStatus('Add an audio URL or video / YouTube URL before creating an episode.',true);
 if(id&&!confirm('Save these episode changes?'))return;
 try{let q;if(id)q=await client.from('podcast_episodes').update(payload).eq('id',id).select('id').maybeSingle();else q=await client.from('podcast_episodes').insert(payload).select('id').single();if(q.error)throw q.error;if(!q.data)throw Error('No episode record was changed. Verify administrator permissions.');f.reset();f.elements.episode_id.value='';await loadContentManager();managerStatus(id?'Episode updated and published.':'Episode created and published automatically.');}catch(e){managerStatus('Episode save failed: '+e.message,true)}
}
async function toggleManagerShow(id){const x=contentShows.find(v=>v.id===id);if(!x)return;const status=x.status==='published'?'draft':'published';if(!confirm((status==='published'?'Publish':'Unpublish')+' "'+x.title+'"?'))return;try{const patch={status};if(status==='published')patch.published_at=new Date().toISOString();const q=await client.from('podcasts').update(patch).eq('id',id);if(q.error)throw q.error;await loadContentManager();managerStatus('Show is now '+status+'.')}catch(e){managerStatus('Show status change failed: '+e.message,true)}}
async function toggleManagerEpisode(id){const x=contentEpisodes.find(v=>v.id===id);if(!x)return;const publish=!x.is_published;if(!confirm((publish?'Publish':'Unpublish')+' "'+x.title+'"?'))return;try{const q=await client.from('podcast_episodes').update({status:publish?'published':'draft',is_published:publish,is_active:true,production_stage:publish?'published':'draft',published_at:publish?new Date().toISOString():null}).eq('id',id);if(q.error)throw q.error;await loadContentManager();managerStatus('Episode '+(publish?'published':'unpublished')+'.')}catch(e){managerStatus('Episode status change failed: '+e.message,true)}}
async function deleteManagerEpisode(id){const x=contentEpisodes.find(v=>v.id===id);if(!x||!confirm('Permanently delete "'+x.title+'"? This removes its database record and cannot be undone. Media files are not automatically deleted.'))return;try{const q=await client.from('podcast_episodes').delete().eq('id',id);if(q.error)throw q.error;await loadContentManager();managerStatus('Episode deleted. Check storage separately if its media file should also be removed.')}catch(e){managerStatus('Episode deletion failed: '+e.message,true)}}
async function moveManagerSeason(ev){
 ev.preventDefault();const f=ev.currentTarget,old=Number(f.dataset.oldSeason),next=Number(new FormData(f).get('new_season')),show=f.dataset.showId;
 if(!Number.isInteger(next)||next<0||next>999){managerStatus('Enter a valid season number.',true);return}
 if(next===old){managerStatus('That is already the current season number.');return}
 const rows=contentEpisodes.filter(e=>e.podcast_id===show&&Number(e.season_number??1)===old);
 if(!rows.length)return managerStatus('No episodes were found in that season.',true);
 if(!confirm('Move all '+rows.length+' episodes from season '+old+' to season '+next+'?'))return;
 try{for(const episode of rows){const q=await client.from('podcast_episodes').update({season_number:next}).eq('id',episode.id);if(q.error)throw q.error}await loadContentManager();managerStatus('Moved '+rows.length+' episodes into season '+next+'.')}catch(e){managerStatus('Season move failed: '+e.message,true)}
}


let heroSlidesCache=[],heroEditingId=null;
function resetHeroEditor(){const f=$('[data-admin-hero-form]',host);if(!f)return;f.reset();f.elements.id.value='';f.elements.kicker.value='CROWRULES PODCASTING';f.elements.is_active.checked=true;heroEditingId=null;f.querySelector('[data-hero-form-heading]').textContent='Create a hero slide';f.querySelector('[data-hero-save]').textContent='Publish new slide';f.querySelector('[data-hero-cancel]').hidden=true;setText('[data-admin-hero-result]','Create a slide or choose an existing slide below to edit it.');}
function renderHeroSlides(){const root=$('[data-admin-hero-slides]',host);if(!root)return;root.innerHTML=heroSlidesCache.length?heroSlidesCache.map((x,i)=>'<article class="cr-admin-hero-row"><div class="cr-admin-hero-order"><b>'+String(i+1).padStart(2,'0')+'</b><span>ORDER</span></div><div class="cr-admin-hero-copy">'+(x.image_url?'<img src="'+esc(x.image_url)+'" alt="" loading="lazy">':'<span class="cr-admin-hero-no-image">CR</span>')+'<div><small>'+esc(x.kicker||'CROWRULES PODCASTING')+' · '+(x.is_active?'ACTIVE':'HIDDEN')+'</small><h4>'+esc(x.title)+'</h4><p>'+esc(x.overline||x.description||'No supporting copy')+'</p></div></div><div class="cr-admin-hero-actions"><button type="button" class="cr-btn alt" data-hero-up="'+esc(x.id)+'" '+(i===0?'disabled':'')+' aria-label="Move slide up">↑</button><button type="button" class="cr-btn alt" data-hero-down="'+esc(x.id)+'" '+(i===heroSlidesCache.length-1?'disabled':'')+' aria-label="Move slide down">↓</button><button type="button" class="cr-btn alt" data-hero-edit="'+esc(x.id)+'">Edit</button><button type="button" class="cr-btn alt" data-hero-toggle="'+esc(x.id)+'">'+(x.is_active?'Hide':'Publish')+'</button><button type="button" class="cr-btn alt" data-hero-delete="'+esc(x.id)+'">Delete</button></div></article>').join(''):'<p class="cr-admin-muted">No managed hero slides yet. Create the first one above.</p>';}
async function loadHeroSlides(){setText('[data-admin-hero-result]','Loading hero slides…');try{const q=await client.from('podcasting_home_hero_slides').select('id,kicker,overline,title,description,image_url,primary_label,primary_url,secondary_label,secondary_url,sort_order,is_active,source_index').order('sort_order',{ascending:true}).order('created_at',{ascending:true});if(q.error)throw q.error;const legacyExtraIds=new Set(['776837e0-480e-436d-aec6-9859f2756644','db75b17c-3ee4-4252-bd97-cc5e42bcb350']);heroSlidesCache=(q.data||[]).filter(slide=>{const sourceIndex=Number(slide.source_index);const isCurrentSeed=slide.source_index!==null&&Number.isInteger(sourceIndex)&&sourceIndex>=0&&sourceIndex<=8;const isNewlyCreated=slide.source_index===null&&!legacyExtraIds.has(slide.id);return isCurrentSeed||isNewlyCreated;});renderHeroSlides();setText('[data-admin-hero-result]','Loaded '+fmt(heroSlidesCache.length)+' current slides. New slides can still be created and arranged below.');}catch(e){setText('[data-admin-hero-result]','Could not load hero slides: '+e.message);const root=$('[data-admin-hero-slides]',host);if(root)root.innerHTML='<p class="cr-admin-error">Hero slide manager unavailable: '+esc(e.message)+'</p>';}}
function editHeroSlide(id){const x=heroSlidesCache.find(v=>v.id===id);if(!x)return;const f=$('[data-admin-hero-form]',host);heroEditingId=id;for(const k of ['id','kicker','overline','title','description','image_url','primary_label','primary_url','secondary_label','secondary_url'])f.elements[k].value=x[k]??'';f.elements.is_active.checked=!!x.is_active;f.querySelector('[data-hero-form-heading]').textContent='Edit hero slide';f.querySelector('[data-hero-save]').textContent='Save slide changes';f.querySelector('[data-hero-cancel]').hidden=false;setText('[data-admin-hero-result]','Editing slide: '+x.title);f.scrollIntoView({behavior:'smooth',block:'center'});}
function safeHeroUrl(value,label,required){const v=String(value||'').trim();if(!v){if(required)throw Error(label+' is required.');return '';}if(!/^https?:\/\//i.test(v)&&!/^\/(?!\/)/.test(v))throw Error(label+' must be an HTTPS/HTTP URL or a site-relative path.');return v;}
async function saveHeroSlide(ev){ev.preventDefault();const f=ev.currentTarget,fd=new FormData(f),title=String(fd.get('title')||'').trim(),result=$('[data-admin-hero-result]',host),button=f.querySelector('[data-hero-save]');if(!title){result.textContent='A slide title is required.';return;}let payload;try{payload={kicker:String(fd.get('kicker')||'').trim()||'CROWRULES PODCASTING',overline:String(fd.get('overline')||'').trim(),title,description:String(fd.get('description')||'').trim(),image_url:safeHeroUrl(fd.get('image_url'),'Background image URL',false),primary_label:String(fd.get('primary_label')||'').trim(),primary_url:safeHeroUrl(fd.get('primary_url'),'Primary button URL',false),secondary_label:String(fd.get('secondary_label')||'').trim(),secondary_url:safeHeroUrl(fd.get('secondary_url'),'Secondary button URL',false),is_active:f.elements.is_active.checked,updated_at:new Date().toISOString()};if(!!payload.primary_label!==!!payload.primary_url)throw Error('Provide both the primary button label and URL, or leave both blank.');if(!!payload.secondary_label!==!!payload.secondary_url)throw Error('Provide both the secondary button label and URL, or leave both blank.');}catch(e){result.textContent=e.message;return;}button.disabled=true;result.textContent='Saving hero slide…';try{let q;if(heroEditingId)q=await client.from('podcasting_home_hero_slides').update(payload).eq('id',heroEditingId).select('id').maybeSingle();else{payload.sort_order=heroSlidesCache.length?Math.max(...heroSlidesCache.map(x=>Number(x.sort_order)||0))+1:0;q=await client.from('podcasting_home_hero_slides').insert(payload).select('id').single();}if(q.error)throw q.error;if(!q.data)throw Error('No slide record was changed. Check administrator permissions.');const action=heroEditingId?'updated':'created';resetHeroEditor();await loadHeroSlides();setText('[data-admin-hero-result]','Hero slide '+action+'. Active slides appear on the public homepage after refresh.');}catch(e){result.textContent='Could not save hero slide: '+e.message;}finally{button.disabled=false;}}
async function saveHeroOrder(next){const stamp=new Date().toISOString();for(let i=0;i<next.length;i++){const q=await client.from('podcasting_home_hero_slides').update({sort_order:i+1,updated_at:stamp}).eq('id',next[i].id);if(q.error)throw q.error;}await loadHeroSlides();}
async function moveHeroSlide(id,direction){const i=heroSlidesCache.findIndex(x=>x.id===id),j=i+direction;if(i<0||j<0||j>=heroSlidesCache.length)return;const next=heroSlidesCache.slice(),[item]=next.splice(i,1);next.splice(j,0,item);setText('[data-admin-hero-result]','Saving new slide order…');try{await saveHeroOrder(next);setText('[data-admin-hero-result]','Slide order saved. The homepage will use this sequence.');}catch(e){setText('[data-admin-hero-result]','Could not rearrange slides: '+e.message);await loadHeroSlides();}}
async function setAllHeroSlides(active){const verb=active?'publish':'hide';if(!heroSlidesCache.length)return setText('[data-admin-hero-result]','There are no current slides to update.');if(!confirm((active?'Publish':'Hide')+' all '+heroSlidesCache.length+' current slides?'))return;setText('[data-admin-hero-result]',(active?'Publishing':'Hiding')+' current slides…');try{const stamp=new Date().toISOString();for(const slide of heroSlidesCache){const q=await client.from('podcasting_home_hero_slides').update({is_active:active,updated_at:stamp}).eq('id',slide.id);if(q.error)throw q.error;}await loadHeroSlides();setText('[data-admin-hero-result]','All '+heroSlidesCache.length+' current slides are now '+(active?'published':'hidden')+'.');}catch(e){setText('[data-admin-hero-result]','Could not '+verb+' all current slides: '+e.message);await loadHeroSlides();}}
async function toggleHeroSlide(id){const x=heroSlidesCache.find(v=>v.id===id);if(!x)return;try{const q=await client.from('podcasting_home_hero_slides').update({is_active:!x.is_active,updated_at:new Date().toISOString()}).eq('id',id);if(q.error)throw q.error;await loadHeroSlides();setText('[data-admin-hero-result]',x.is_active?'Slide hidden from the homepage.':'Slide published to the homepage.');}catch(e){setText('[data-admin-hero-result]','Could not change slide visibility: '+e.message);}}
async function deleteHeroSlide(id){const x=heroSlidesCache.find(v=>v.id===id);if(!x||!confirm('Permanently delete the hero slide "'+x.title+'"? This cannot be undone.'))return;try{const q=await client.from('podcasting_home_hero_slides').delete().eq('id',id);if(q.error)throw q.error;await loadHeroSlides();setText('[data-admin-hero-result]','Hero slide deleted.');}catch(e){setText('[data-admin-hero-result]','Could not delete hero slide: '+e.message);}}

function shell(role){
 host.innerHTML='<div class="cr-admin-shell"><div class="cr-admin-heading"><div><span class="cr-admin-eyebrow">CROWRULES PODCASTING · NETWORK OPERATIONS</span><h2>Mission Control</h2><p>Live audience intelligence, network performance, awards, and communications.</p></div><div class="cr-admin-heading-meta"><span class="cr-admin-live-pill"><i></i> LIVE MONITORING</span><small>Access: '+esc(role)+'</small><button type="button" class="cr-btn alt" data-admin-refresh>Refresh all data</button></div></div><nav class="cr-admin-nav"><a href="#admin-overview">Overview</a><a href="#admin-engagement">Listen & view counts</a><a href="#admin-downloads">Audio downloads</a><a href="#admin-live">Live traffic</a><a href="#admin-traffic">Page intelligence</a><a href="#admin-geo">Geography</a><a href="#admin-hero">Hero carousel</a><a href="#admin-content">Show & episode manager</a><a href="#admin-rankings">Rankings</a><a href="#admin-badges">Badges</a><a href="#admin-email">Email center</a><a href="#admin-members">Member control</a><a href="#admin-crowtinuous">Crowtinuous ideas</a><a href="#admin-moderation">Moderation</a></nav><section class="cr-admin-section" id="admin-overview"><div class="cr-admin-section-head"><div><span>01 / NETWORK</span><h3>Network overview</h3><p>Current platform footprint and visitor activity.</p></div></div><div class="cr-admin-stat-grid" data-admin-overview-stats><div class="cr-admin-skeleton"></div><div class="cr-admin-skeleton"></div><div class="cr-admin-skeleton"></div></div><h4 class="cr-admin-subhead">Unique visitors by period</h4><div class="cr-admin-stat-grid four" data-admin-visitor-periods></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Highest-traffic days</h4><span>Recent visitor records</span></div><div data-admin-busy-days></div></div></section><section class="cr-admin-section" id="admin-engagement"><div class="cr-admin-section-head"><div><span>02 / SITEWIDE ENGAGEMENT</span><h3>Listen & view counts</h3><p>All-time first-party counts across the entire CrowRules Podcasting website.</p></div><div><button type="button" class="cr-btn alt" data-admin-engagement-refresh>Refresh counts</button><span class="cr-admin-updated" data-admin-engagement-updated>Loading…</span></div></div><div class="cr-admin-stat-grid four" data-admin-engagement-stats><div class="cr-admin-skeleton"></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Most-listened episodes</h4><span>Top 20 · All time</span></div><div data-admin-engagement-top><p class="cr-admin-muted">Loading listening totals…</p></div></div><p class="cr-admin-privacy-note">Page views count recorded page loads across all site routes. Audio listens count one listening session per episode and browser session; completed listens require the player to reach 90% or report playback ended. Video views count deduplicated video-start sessions. These are recorded analytics, not estimates; earlier activity before each tracker was introduced is not backfilled.</p></section><section class="cr-admin-section" id="admin-downloads"><div class="cr-admin-section-head"><div><span>02 / AUDIO ANALYTICS</span><h3>Episode downloads</h3><p>Track recorded audio download requests across published episodes.</p></div><div><button type="button" class="cr-btn alt" data-admin-download-refresh>Refresh downloads</button><span class="cr-admin-updated" data-admin-download-updated>Loading…</span></div></div><div class="cr-admin-stat-grid three" data-admin-download-stats><div class="cr-admin-skeleton"></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Most-downloaded episodes</h4><span>Top 30 · All time</span></div><div data-admin-download-top><p class="cr-admin-muted">Loading download totals…</p></div></div><p class="cr-admin-privacy-note">Counts are unique download requests per episode and browser session ID. They measure initiated download actions, not verified completed file transfers. Repeat downloads in a new session count again.</p></section><section class="cr-admin-section" id="admin-live"><div class="cr-admin-section-head"><div><span>02 / REAL TIME</span><h3>Live visitor command</h3><p>Active sessions across the entire platform, broken down by page and approximate location.</p></div><span class="cr-admin-updated" data-admin-live-updated>Connecting…</span></div><div class="cr-admin-stat-grid three"><article class="cr-admin-stat cr-admin-stat-live"><strong data-admin-live-total>—</strong><span>Visitors online now</span></article><article class="cr-admin-stat"><strong data-admin-peak>—</strong><span>All-time simultaneous peak</span><small data-admin-peak-date>Peak history</small></article><article class="cr-admin-stat"><strong>90 sec</strong><span>Live session window</span><small>Heartbeat-based activity</small></article></div><div class="cr-admin-two-col"><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Visitors by page</h4><span>Live</span></div><div data-admin-live-pages></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Visitors by city</h4><span>Approximate</span></div><div data-admin-live-places></div></div></div><div class="cr-admin-panel cr-admin-map-panel"><div class="cr-admin-panel-head"><div><h4>Live visitor map</h4><span class="cr-admin-map-caption">Approximate city-level clusters · updates every 20 seconds</span></div><span class="cr-admin-map-live">LIVE</span></div><div class="cr-admin-map-meta"><span data-admin-map-located>Loading mapped visitors…</span><span data-admin-map-unlocated></span></div><div class="cr-admin-map-legend" aria-label="Map activity legend"><span><i class="is-online"></i> Online now</span><span><i class="is-top"></i> Most active city</span><span><i class="is-history"></i> Historical visitors</span></div><div class="cr-admin-live-map" data-admin-live-map role="img" aria-label="Map of approximate cities with active CrowRules Podcasting visitors"></div><p class="cr-admin-privacy-note">Map pins represent aggregated city locations, not exact visitor positions. Location may be unavailable or imprecise when visitors use VPNs, mobile networks, or privacy tools.</p></div></section><section class="cr-admin-section" id="admin-traffic"><div class="cr-admin-section-head"><div><span>03 / ANALYTICS</span><h3>Page intelligence</h3><p>Records of the most-visited pages, from individual days through all-time performance.</p></div></div><div class="cr-admin-periods" data-admin-period-controls>'+periodButtons('traffic-period',period)+'</div><div class="cr-admin-stat-grid three"><article class="cr-admin-stat"><strong data-admin-traffic-total>—</strong><span>Page views</span></article><article class="cr-admin-stat"><strong data-admin-traffic-unique>—</strong><span>Unique visitors</span></article><article class="cr-admin-stat"><strong data-admin-traffic-sessions>—</strong><span>Sessions</span></article></div><div class="cr-admin-two-col"><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Most visited pages</h4><span data-admin-traffic-period-label>Today</span></div><div data-admin-top-pages></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Daily traffic trend</h4><span>Page views</span></div><div class="cr-admin-chart" data-admin-daily-chart></div></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Recent page-view records</h4><span>Latest 30</span></div><div class="cr-admin-table-wrap"><table class="cr-admin-table"><thead><tr><th>Page</th><th>City</th><th>State / region</th><th>Country</th><th>Device</th><th>Viewed</th></tr></thead><tbody data-admin-recent><tr><td colspan="6">Loading recent traffic…</td></tr></tbody></table></div></div></section><section class="cr-admin-section" id="admin-geo"><div class="cr-admin-section-head"><div><span>04 / AUDIENCE MAP</span><h3>Geographic reach</h3><p>Visitor distribution by city, state or region, and country.</p></div></div><div class="cr-admin-periods" data-admin-geo-controls>'+periodButtons('geo-period',period)+'</div><div class="cr-admin-three-col"><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Top cities</h4><span>Sessions</span></div><div class="cr-admin-table-wrap"><table class="cr-admin-table"><thead><tr><th>City</th><th>State</th><th>Country</th><th>Visits</th></tr></thead><tbody data-admin-cities></tbody></table></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Top states / regions</h4><span>Sessions</span></div><div class="cr-admin-table-wrap"><table class="cr-admin-table"><thead><tr><th>State / region</th><th>Country</th><th>Visits</th></tr></thead><tbody data-admin-regions></tbody></table></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Top countries</h4><span>Sessions</span></div><div class="cr-admin-table-wrap"><table class="cr-admin-table"><thead><tr><th>Country</th><th>Visits</th></tr></thead><tbody data-admin-countries></tbody></table></div></div></div><p class="cr-admin-privacy-note">Location is approximate and IP-derived through the existing geolocation service. City-level results may be imprecise; visitors are not shown by name or IP address.</p></section><section class="cr-admin-section" id="admin-hero"><div class="cr-admin-section-head"><div><span>05 / HOMEPAGE EXPERIENCE</span><h3>Hero carousel updater</h3><p>Create, edit, publish, hide, delete, and arrange homepage hero slides. Managed slides appear after the built-in network banners.</p></div><button class="cr-btn alt" type="button" data-hero-reload>Reload slides</button></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4 data-hero-form-heading>Create a hero slide</h4><span>Changes publish to the public homepage when active.</span></div><form class="cr-admin-hero-form" data-admin-hero-form><input type="hidden" name="id"><label>Kicker<input name="kicker" maxlength="180" value="CROWRULES PODCASTING"></label><label>Overline<input name="overline" maxlength="220" placeholder="Short supporting headline"></label><label class="wide">Slide title<textarea name="title" rows="2" maxlength="240" required placeholder="Your story. Your show."></textarea></label><label class="wide">Description<textarea name="description" rows="3" maxlength="1200" placeholder="Tell visitors what this slide is about."></textarea></label><label class="wide">Background image URL<input name="image_url" type="url" maxlength="1000" placeholder="https://…"></label><label>Primary button label<input name="primary_label" maxlength="80" placeholder="Explore now"></label><label>Primary button URL<input name="primary_url" type="url" maxlength="1000" placeholder="https://… or /podcasting/studio/"></label><label>Secondary button label<input name="secondary_label" maxlength="80" placeholder="Learn more"></label><label>Secondary button URL<input name="secondary_url" type="url" maxlength="1000" placeholder="https://… or /podcasting/shows/"></label><label class="cr-admin-inline-check"><input type="checkbox" name="is_active" checked><span>Active · visible on homepage</span></label><div class="cr-admin-badge-actions"><button class="cr-btn" type="submit" data-hero-save>Publish new slide</button><button class="cr-btn alt" type="button" data-hero-cancel hidden>Cancel edit</button></div><p class="cr-admin-form-result wide" data-admin-hero-result role="status" aria-live="polite">Create a slide or choose an existing slide below to edit it.</p></form></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><div><h4>Slide order & publishing</h4><span>Use arrows to arrange the current slides. Changes save immediately.</span></div><div class="cr-admin-hero-bulk-actions"><button type="button" class="cr-btn" data-hero-publish-all>Publish all current slides</button><button type="button" class="cr-btn alt" data-hero-hide-all>Hide all current slides</button></div></div><div data-admin-hero-slides><p class="cr-admin-muted">Loading hero slides…</p></div></div></section><section class="cr-admin-section" id="admin-content"><div class="cr-admin-section-head"><div><span>05 / CONTENT OPERATIONS</span><h3>Show, episode & season manager</h3><p>Create and edit shows, publish or unpublish episodes, and organize season groups. Season groups use the existing episode season-number field.</p></div><button class="cr-btn alt" type="button" data-manager-reload>Reload content</button></div><p class="cr-admin-form-result" data-content-manager-status role="status" aria-live="polite">Loading content manager…</p><div class="cr-admin-two-col"><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Create / edit a show</h4><span>Assign an existing creator</span></div><form class="cr-admin-content-form" data-manager-show-edit-form><input type="hidden" name="show_id"><label>Show title<input name="title" maxlength="150" required></label><label>Creator<select name="creator_id"><option value="">Choose creator…</option></select></label><label>Category<input name="category" maxlength="80"></label><label>Status<select name="status"><option value="draft">Draft</option><option value="published">Published</option></select></label><label class="wide">Description<textarea name="description" rows="3" maxlength="4000"></textarea></label><label>Host / author name<input name="author_name" maxlength="180"></label><label>Website URL<input name="website_url" type="url"></label><label class="wide">Trailer URL<input name="trailer_url" type="url"></label><button class="cr-btn" type="submit">Save show</button></form></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Create / edit an episode</h4><span>Audio or video URL required</span></div><form class="cr-admin-content-form" data-manager-episode-edit-form><input type="hidden" name="episode_id"><label>Show<select name="podcast_id" required><option value="">Choose a show…</option></select></label><label>Episode title<input name="title" maxlength="180" required></label><label class="wide">Description<textarea name="description" rows="3" maxlength="4000"></textarea></label><label>Season number<input name="season_number" type="number" min="0" value="1" required></label><label>Episode number<input name="episode_number" type="number" min="1"></label><label class="wide">Audio URL<input name="audio_url" type="url" placeholder="https://…"></label><label class="wide">Video / YouTube URL<input name="video_url" type="url" placeholder="https://…"></label><label>Status<select name="status"><option value="draft">Draft</option><option value="published">Published</option></select></label><label class="cr-admin-inline-check"><input type="checkbox" name="is_published" checked><span>Visible to listeners</span></label><label class="cr-admin-inline-check"><input type="checkbox" name="is_active" checked><span>Active episode</span></label><button class="cr-btn" type="submit">Save episode</button></form></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Shows</h4><span>Search, edit, publish</span></div><input class="cr-admin-content-search" type="search" data-manager-show-search placeholder="Search shows…"><div data-manager-shows><p class="cr-admin-muted">Loading shows…</p></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Episodes</h4><span>Edit, publish, or delete</span></div><input class="cr-admin-content-search" type="search" data-manager-episode-search placeholder="Search episodes…"><div data-manager-episodes><p class="cr-admin-muted">Loading episodes…</p></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Season manager</h4><span>Group and move episodes by season</span></div><label class="cr-admin-season-filter">Show<select name="manager_season_show"><option value="">All shows</option></select></label><div data-manager-seasons><p class="cr-admin-muted">Loading season groups…</p></div><p class="cr-admin-privacy-note">Seasons are currently represented by the season_number stored on each episode; this manager does not create a separate season database table or empty season records.</p></div></section><section class="cr-admin-section" id="admin-rankings"><div class="cr-admin-section-head"><div><span>05 / LEADERBOARDS</span><h3>Network rankings</h3><p>All-time show, episode, and creator performance, including platform-recorded video plays.</p></div><a class="cr-btn alt" href="/podcasting/rankings/">Open public rankings</a></div><div class="cr-admin-three-col"><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Top shows</h4><span>All time</span></div><div data-admin-rank-shows></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Top episodes</h4><span>All time</span></div><div data-admin-rank-episodes></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Top creators</h4><span>All time</span></div><div data-admin-rank-hosts></div></div></div></section><section class="cr-admin-section" id="admin-badges"><div class="cr-admin-section-head"><div><span>06 / RECOGNITION</span><h3>Badge management</h3><p>Create and maintain badge definitions, award recognition, and review or revoke assignments.</p></div></div><div class="cr-admin-stat-grid two"><article class="cr-admin-stat"><strong data-admin-badge-count>—</strong><span>Badge definitions</span></article><article class="cr-admin-stat"><strong data-admin-awarded-count>—</strong><span>Recent assignments</span></article></div><div class="cr-admin-panel cr-admin-badge-manager"><div class="cr-admin-panel-head"><div><h4 data-badge-form-title>Create a badge</h4><span>Catalog changes are protected by administrator-only database policies.</span></div></div><form class="cr-admin-badge-form" data-admin-badge-form><label>Badge key<input name="badge_key" maxlength="80" required pattern="[a-z0-9][a-z0-9_]{1,79}" placeholder="community_builder"></label><label>Badge name<input name="name" maxlength="120" required placeholder="Community Builder"></label><label class="wide">Description<textarea name="description" rows="2" maxlength="1000" placeholder="What does this badge recognize?"></textarea></label><label>Category<input name="category" maxlength="80" placeholder="Community"></label><label>Icon / emoji<input name="icon" maxlength="32" placeholder="🏅"></label><label>Image URL<input name="image_url" type="url" maxlength="1000" placeholder="https://…"></label><label>Badge scope<select name="scope"><option value="creator">Creator / profile</option><option value="podcast">Show</option><option value="episode">Episode</option><option value="any">Any eligible target</option></select></label><label>Display order<input name="display_order" type="number" min="0" max="100000" step="1" value="100"></label><label class="cr-admin-badge-active"><input type="checkbox" name="is_active" checked><span>Active and available for new awards</span></label><div class="cr-admin-badge-actions"><button class="cr-btn" type="submit" data-badge-save>Create badge</button><button class="cr-btn alt" type="button" data-badge-cancel hidden>Cancel edit</button></div><p class="cr-admin-form-result wide" data-admin-badge-result role="status" aria-live="polite">Create a new badge definition or edit an existing one.</p></form></div><div class="cr-admin-two-col"><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Badge catalog</h4><span>Active and inactive definitions</span></div><div class="cr-admin-badge-grid" data-admin-badge-catalog><p class="cr-admin-muted">Loading badge catalog…</p></div></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Award a badge</h4><span>Manual recognition</span></div><form class="cr-admin-award-form" data-admin-award-form><label>Badge<select name="badge_award_key" required><option value="">Loading badges…</option></select></label><label>Recipient type<select name="badge_target_type"><option value="profile">Member profile</option><option value="show">Podcast show</option></select></label><label class="wide">Find a recipient<input name="badge-recipient-search" type="search" placeholder="Search name, username, or email…"></label><label>Recipient<select name="badge_target_id" required><option value="">Loading recipients…</option></select><small data-admin-recipient-count>Loading recipient list…</small></label><label>Reason / note<textarea name="badge_award_note" rows="3" maxlength="2000" placeholder="Optional recognition note…"></textarea></label><label class="cr-admin-badge-active"><input type="checkbox" name="badge_is_public" checked><span>Display this award publicly</span></label><button class="cr-btn" type="submit" data-badge-award-submit>Award badge</button><p class="cr-admin-muted" data-admin-award-hint>Choose a recipient and award the selected recognition.</p><p class="cr-admin-form-result" data-admin-award-result role="status" aria-live="polite"></p></form><div class="cr-admin-panel-head cr-admin-awards-head"><h4>Recent badge awards</h4><span>Latest 50 · Revoke if needed</span></div><div data-admin-badge-awards><p class="cr-admin-muted">Loading recent awards…</p></div></div></div></section><section class="cr-admin-section" id="admin-email"><div class="cr-admin-section-head"><div><span>07 / COMMUNICATIONS</span><h3>Email center</h3><p>Review eligible audiences, campaign history, delivery status, and send approved network messages.</p></div></div><div class="cr-admin-panel"><div class="cr-admin-email-status" data-admin-email-status>Checking Brevo…</div><div class="cr-admin-email-layout"><form class="cr-admin-email-form" data-admin-email-form><label>Audience<select name="audience"><option value="creators">Creators (marketing consent)</option><option value="listeners">Listeners (marketing consent)</option><option value="guests">Approved guests (marketing consent)</option><option value="newsletter">Confirmed newsletter subscribers</option><option value="all" selected>All active members (confirmed email; opt-outs suppressed)</option></select></label><label>Subject<input name="subject" maxlength="180" required placeholder="CrowRules Podcasting update"></label><label>Email theme<select name="email_theme"><option value="classic">CrowRules Signature · Black / Crimson / Gold</option><option value="studio">On-Air Studio · Graphite / Crimson</option><option value="pnw">Pacific Northwest Night · Midnight / Teal</option><option value="raven">Silver Raven · Obsidian / Silver / Crimson</option><option value="gold">Golden Hour Broadcast · Charcoal / Gold</option><option value="waterfront">Tacoma Waterfront Cinema</option><option value="evergreen">Evergreen After Dark</option><option value="mountain">Cascade Mountain Light</option><option value="rain">Rain City Noir</option><option value="sunset">Puget Sound Sunset</option><option value="shoreline">Pacific Shoreline</option><option value="documentary">Documentary Focus</option><option value="midnight">Midnight Broadcast</option><option value="silver">Silver Screen Premiere</option><option value="crimson">Crimson Spotlight</option></select></label><div data-email-theme-preview style="max-width:460px;padding:18px;border:3px solid #c8202f;border-radius:12px;background:#08090c;text-align:center;margin:8px 0 18px"></div><label class="wide">Custom hero image URL (optional override)<input name="hero_image" type="url" maxlength="1500" placeholder="https://…"><small>Leave blank to automatically rotate real-world Pacific Northwest scenery between emails. An HTTPS URL overrides the rotation.</small></label><p class="cr-admin-muted">Every theme includes a direct CrowRules Podcasting link and a return-to-site footer.</p><label>Message<textarea name="body" rows="7" maxlength="12000" required placeholder="Write your announcement…"></textarea></label><label class="cr-admin-confirm"><input type="checkbox" name="confirm" required><span>I reviewed the audience, subject, and message. I understand this sends real email and cannot be undone.</span></label><button class="cr-btn" type="submit" data-admin-email-send>Send campaign</button><p class="cr-admin-form-result" data-admin-email-result role="status" aria-live="polite"></p></form><div class="cr-admin-campaign-side"><div class="cr-admin-panel-head"><h4>Campaign history</h4><span>Selected audience</span></div><div data-admin-email-campaigns><p class="cr-admin-muted">Loading campaigns…</p></div></div></div><div class="cr-admin-panel" style="margin-top:18px"><div class="cr-admin-panel-head"><div><h4>Individual member email</h4><span>Private one-to-one account or support correspondence</span></div></div><form data-individual-email-form class="cr-admin-email-form"><label>Find a member<input name="individual_member_search" type="search" maxlength="100" placeholder="Name, username, email, or role"></label><button class="cr-btn alt" type="button" data-individual-email-search>Search members</button><p class="cr-admin-muted" data-individual-email-search-status>Loading active members with confirmed email addresses…</p><label>Recipient<select name="user_id" data-individual-email-recipient><option value="">Loading members…</option></select></label><label>Subject<input name="subject" maxlength="180" required placeholder="A message from CrowRules Podcasting"></label><label>Email theme<select name="email_theme"><option value="classic">CrowRules Signature · Black / Crimson / Gold</option><option value="studio">On-Air Studio · Graphite / Crimson</option><option value="pnw">Pacific Northwest Night · Midnight / Teal</option><option value="raven">Silver Raven · Obsidian / Silver / Crimson</option><option value="gold">Golden Hour Broadcast · Charcoal / Gold</option><option value="waterfront">Tacoma Waterfront Cinema</option><option value="evergreen">Evergreen After Dark</option><option value="mountain">Cascade Mountain Light</option><option value="rain">Rain City Noir</option><option value="sunset">Puget Sound Sunset</option><option value="shoreline">Pacific Shoreline</option><option value="documentary">Documentary Focus</option><option value="midnight">Midnight Broadcast</option><option value="silver">Silver Screen Premiere</option><option value="crimson">Crimson Spotlight</option></select></label><div data-email-theme-preview style="max-width:460px;padding:18px;border:3px solid #c8202f;border-radius:12px;background:#08090c;text-align:center;margin:8px 0 18px"></div><label class="wide">Cinematic hero image URL (optional)<input name="hero_image" type="url" maxlength="1500" placeholder="https://…"><small>Use a publicly accessible HTTPS photo or hosted banner. Leave blank for a clean branded header.</small></label><label>Message<textarea name="body" rows="6" maxlength="12000" required placeholder="Write a private message to this member…"></textarea></label><label class="cr-admin-confirm"><input type="checkbox" name="confirm_individual" required><span>I reviewed this individual recipient and message. This is a one-to-one administrative or support email, not a bulk promotional message.</span></label><button class="cr-btn" type="submit" data-individual-email-send>Send individual email</button><p class="cr-admin-form-result" data-individual-email-result role="status" aria-live="polite"></p></form></div></section><section class="cr-admin-section" id="admin-members"><div class="cr-admin-section-head"><div><span>08 / MEMBERSHIP OPERATIONS</span><h3>Member control</h3><p>Search the Supabase member directory, edit profiles, change network roles, and manage account status.</p></div><button type="button" class="cr-btn alt" data-member-reload>Reload members</button></div><div class="cr-admin-panel"><div class="cr-admin-member-toolbar"><label>Find a member<input type="search" data-member-search placeholder="Name, username, email, role…"></label><span data-member-count>Loading member records…</span></div><div class="cr-admin-table-wrap"><table class="cr-admin-table cr-admin-members-table"><thead><tr><th>Member</th><th>Email</th><th>Network roles</th><th>Status</th><th>Membership</th><th>Points</th><th>Last active</th><th></th></tr></thead><tbody data-member-rows><tr><td colspan="8">Loading member records…</td></tr></tbody></table></div></div><div class="cr-admin-panel cr-admin-member-editor" data-member-editor hidden><div class="cr-admin-panel-head"><div><h4 data-member-editor-title>Edit member</h4><span>Changes are saved to Supabase</span></div><button type="button" class="cr-btn alt" data-member-cancel>Close</button></div><form data-member-form class="cr-admin-member-form"><input type="hidden" name="member_id"><div class="cr-admin-member-grid"><label>First name<input name="first_name" maxlength="120"></label><label>Last name<input name="last_name" maxlength="120"></label><label>Display name<input name="display_name" maxlength="120"></label><label>Username<input name="username" maxlength="120"></label><label>Primary network role<select name="role"><option>Member</option><option>Listener</option><option>Creator</option><option>Host</option><option>Guest</option><option>Moderator</option></select></label><label>Additional network role (optional)<select name="secondary_role"><option value="">No second role</option><option>Member</option><option>Listener</option><option>Creator</option><option>Host</option><option>Guest</option><option>Moderator</option></select></label><label>Account status<select name="status"><option>Active</option><option>Pending</option><option>Suspended</option></select></label><label>Membership plan<select name="membership_type"><option>Free</option><option>Pro</option><option>Premium</option><option>Creator</option><option>Owner</option></select></label><label>Points<input name="points" type="number" min="0" max="100000000" step="1"></label><label class="wide">Bio<textarea name="bio" rows="4" maxlength="2000"></textarea></label><label class="wide">Suspension reason<input name="suspension_reason" maxlength="500" placeholder="Required when suspending a member"></label></div><div class="cr-admin-member-actions"><button class="cr-btn" type="submit" data-member-save>Save member changes</button><span data-member-result role="status" aria-live="polite"></span></div><p class="cr-admin-privacy-note">You can assign up to two selected network roles; Hosts and Creators automatically receive Listener access as an additional role. All roles are synchronized to the member-role index. Administrator access is managed separately and cannot be granted from this screen. Suspending a member also blocks Supabase sign-in; reactivating restores sign-in access.</p></form></div></section><section class="cr-admin-section" id="admin-crowtinuous"><div class="cr-admin-section-head"><div><span>08 / CROWTINUOUS COMMUNITY</span><h3>Crowtinuous live statistics</h3><p>Live community ideas and active episode metrics, shared with homepage banner seven.</p></div><button type="button" class="cr-btn alt" data-crowtinuous-stats-reload>Refresh statistics</button></div><div class="cr-admin-stat-grid three"><article class="cr-admin-stat cr-admin-stat-live"><strong data-admin-crowtinuous-ideas>—</strong><span>Ideas submitted · all statuses</span></article><article class="cr-admin-stat"><strong data-admin-crowtinuous-active>—</strong><span>Active episodes</span></article><article class="cr-admin-stat"><strong data-admin-crowtinuous-longest>—</strong><span>Longest episode</span><small data-admin-crowtinuous-longest-title>Loading episode details…</small></article></div><p class="cr-admin-updated" data-admin-crowtinuous-updated>Statistics loading…</p><div class="cr-admin-section-head"><div><span>08 / CROWTINUOUS COMMUNITY</span><h3>Crowtinuous idea approvals</h3><p>Review community-submitted topics before they appear on the public NeverEnding idea board.</p></div><button type="button" class="cr-btn alt" data-crowtinuous-reload>Refresh ideas</button></div><div class="cr-admin-stat-grid three"><article class="cr-admin-stat"><strong data-crowtinuous-pending>—</strong><span>Awaiting approval</span></article><article class="cr-admin-stat"><strong data-crowtinuous-approved>—</strong><span>Approved topics</span></article><article class="cr-admin-stat"><strong data-crowtinuous-rejected>—</strong><span>Rejected topics</span></article></div><div class="cr-admin-panel"><div class="cr-admin-panel-head"><h4>Pending community ideas</h4><span>Private until approved</span></div><div data-crowtinuous-ideas><p class="cr-admin-muted">Loading Crowtinuous ideas…</p></div><p class="cr-admin-form-result" data-crowtinuous-result role="status" aria-live="polite"></p></div></section><section class="cr-admin-section" id="admin-moderation"><div class="cr-admin-section-head"><div><span>08 / TRUST & SAFETY</span><h3>Moderation & awards</h3><p>Existing community moderation and award-management tools.</p></div></div><section class="cr-panel" data-admin-moderation><p>Loading moderation queue…</p></section><div class="cr-admin-panel"><h4>Platform operations</h4><p class="cr-admin-muted">Administrative access remains protected by the active CrowRules administrator record and the database&#39;s admin-only analytics functions.</p><a class="cr-btn alt" href="https://supabase.com/dashboard/project/cevylpnoexugwgygvtgu">Open Supabase control room</a></div></section><div class="cr-admin-footer">CROWRULES PODCASTING · ONE COMPANY. ONE UNIVERSE. <span data-admin-last-refresh></span></div></div>';
 host.querySelector('[data-admin-email-form]').addEventListener('submit',sendEmail);
 bindEmailTheme(host.querySelector('[data-admin-email-form]'));
 bindEmailTheme(host.querySelector('[data-individual-email-form]'));
 host.querySelector('[data-individual-email-search]').addEventListener('click',searchIndividualEmailMembers);
 host.querySelector('[data-individual-email-form]').addEventListener('submit',sendIndividualEmail);
 searchIndividualEmailMembers();
 host.querySelector('[data-member-search]').addEventListener('input',filterMembers);
 host.querySelector('[data-member-reload]').addEventListener('click',loadMembers);
 host.querySelector('[data-member-rows]').addEventListener('click',e=>{const b=e.target.closest('[data-edit-member]');if(b)openMemberEditor(b.dataset.editMember)});
 host.querySelector('[data-member-form]').addEventListener('submit',saveMember);
 host.querySelector('[data-admin-moderation]').addEventListener('click',e=>{const b=e.target.closest('[data-report-save]');if(b)saveModerationReport(b)});
 host.querySelector('[data-crowtinuous-reload]').addEventListener('click',loadCrowtinuousIdeas);
 host.querySelector('[data-crowtinuous-stats-reload]').addEventListener('click',loadCrowtinuousStats);
 host.querySelector('[data-crowtinuous-ideas]').addEventListener('click',e=>{const b=e.target.closest('[data-crowtinuous-review]');if(b)reviewCrowtinuousIdea(b.dataset.id,b.dataset.crowtinuousReview,b)});
 host.querySelector('[data-member-cancel]').addEventListener('click',()=>{host.querySelector('[data-member-editor]').hidden=true;editingMember=null});

 host.querySelector('[name=audience]').addEventListener('change',e=>{emailScope=e.target.value;loadEmail()});

 host.querySelector('[data-admin-badge-form]').addEventListener('submit',saveBadgeDefinition);
 host.querySelector('[data-badge-cancel]').addEventListener('click',resetBadgeEditor);
 host.querySelector('[data-admin-award-form]').addEventListener('submit',awardBadge);
 host.querySelector('[name="badge_target_type"]').addEventListener('change',()=>{renderBadgeTargetOptions();updateBadgeEligibility()});
 host.querySelector('[name="badge_award_key"]').addEventListener('change',updateBadgeEligibility);
 host.querySelector('[name="badge-recipient-search"]').addEventListener('input',renderBadgeTargetOptions);
 host.querySelector('[data-admin-badge-catalog]').addEventListener('click',e=>{const edit=e.target.closest('[data-badge-edit]'),toggle=e.target.closest('[data-badge-toggle]');if(edit)editBadge(edit.dataset.badgeEdit);if(toggle)toggleBadge(toggle.dataset.badgeToggle)});
 host.querySelector('[data-admin-badge-awards]').addEventListener('click',e=>{const revoke=e.target.closest('[data-badge-revoke]');if(revoke)revokeBadge(revoke.dataset.badgeRevoke)});

 host.querySelector('[data-admin-hero-form]').addEventListener('submit',saveHeroSlide);
 host.querySelector('[data-hero-cancel]').addEventListener('click',resetHeroEditor);
 host.querySelector('[data-hero-reload]').addEventListener('click',loadHeroSlides);
 host.querySelector('[data-admin-hero-slides]').addEventListener('click',e=>{const b=e.target.closest('[data-hero-up],[data-hero-down],[data-hero-edit],[data-hero-toggle],[data-hero-delete]');if(!b)return;if(b.dataset.heroUp)moveHeroSlide(b.dataset.heroUp,-1);else if(b.dataset.heroDown)moveHeroSlide(b.dataset.heroDown,1);else if(b.dataset.heroEdit)editHeroSlide(b.dataset.heroEdit);else if(b.dataset.heroToggle)toggleHeroSlide(b.dataset.heroToggle);else if(b.dataset.heroDelete)deleteHeroSlide(b.dataset.heroDelete)});
 host.querySelector('[data-hero-publish-all]').addEventListener('click',()=>setAllHeroSlides(true));
 host.querySelector('[data-hero-hide-all]').addEventListener('click',()=>setAllHeroSlides(false));
 host.querySelector('[data-admin-refresh]').addEventListener('click',refreshAll);
 host.querySelector('[data-admin-download-refresh]').addEventListener('click',loadDownloadAnalytics);
 host.querySelector('[data-admin-engagement-refresh]').addEventListener('click',loadEngagement);
 host.querySelector('[data-manager-reload]').addEventListener('click',loadContentManager);
 host.querySelector('[data-manager-show-edit-form]').addEventListener('submit',saveManagerShow);
 host.querySelector('[data-manager-episode-edit-form]').addEventListener('submit',saveManagerEpisode);
 host.querySelector('[name="manager_season_show"]').addEventListener('change',renderContentManager);
 host.querySelector('[data-manager-show-search]').addEventListener('input',renderContentManager);
 host.querySelector('[data-manager-episode-search]').addEventListener('input',renderContentManager);
 host.addEventListener('click',e=>{const a=e.target.closest('[data-manager-edit-show],[data-manager-edit-episode],[data-manager-show-status],[data-manager-episode-status],[data-manager-delete-episode]');if(!a)return;if(a.dataset.managerEditShow)editManagerShow(a.dataset.managerEditShow);else if(a.dataset.managerEditEpisode)editManagerEpisode(a.dataset.managerEditEpisode);else if(a.dataset.managerShowStatus)toggleManagerShow(a.dataset.managerShowStatus);else if(a.dataset.managerEpisodeStatus)toggleManagerEpisode(a.dataset.managerEpisodeStatus);else if(a.dataset.managerDeleteEpisode)deleteManagerEpisode(a.dataset.managerDeleteEpisode)});
 host.addEventListener('submit',e=>{if(e.target.matches('[data-manager-move-season]'))moveManagerSeason(e)});
 host.querySelectorAll('[data-traffic-period]').forEach(b=>b.addEventListener('click',()=>setPeriod(b.dataset.trafficPeriod)));
 host.querySelectorAll('[data-geo-period]').forEach(b=>b.addEventListener('click',()=>setPeriod(b.dataset.geoPeriod)));
}
async function setPeriod(key){period=key;host.querySelectorAll('[data-traffic-period],[data-geo-period]').forEach(b=>b.classList.toggle('is-active',b.dataset.trafficPeriod===key||b.dataset.geoPeriod===key));await Promise.all([loadTraffic(),loadGeo()]);}
async function loadCrowtinuousStats(){const fmtDuration=value=>{const n=Math.max(0,Math.floor(Number(value)||0));if(!n)return '—';const h=Math.floor(n/3600),m=Math.floor((n%3600)/60),s=n%60;return h?h+'h '+m+'m':m+'m '+s+'s'};try{const {data,error}=await client.rpc('crowtinuous_public_stats');if(error)throw error;setText('[data-admin-crowtinuous-ideas]',fmt(data?.submitted_ideas||0));setText('[data-admin-crowtinuous-active]',fmt(data?.active_episodes||0));setText('[data-admin-crowtinuous-longest]',fmtDuration(data?.longest_episode_seconds));setText('[data-admin-crowtinuous-longest-title]',data?.longest_episode_title||'No episode duration recorded yet');setText('[data-admin-crowtinuous-updated]','Last refreshed '+new Date().toLocaleTimeString());}catch(error){setText('[data-admin-crowtinuous-updated]','Crowtinuous statistics unavailable: '+error.message);throw error;}}
let crowtinuousIdeasCache=[];
async function loadCrowtinuousIdeas(){
 const root=$('[data-crowtinuous-ideas]',host);if(!root)return;
 root.innerHTML='<p class="cr-admin-muted">Loading pending community ideas…</p>';
 try{
  const [pending,approved,rejected]=await Promise.all([
   client.from('crowtinuous_ideas').select('id,title,description,category,submitter_name,submitter_user_id,created_at').eq('status','pending').order('created_at',{ascending:true}).limit(200),
   client.from('crowtinuous_ideas').select('id',{count:'exact',head:true}).eq('status','approved'),
   client.from('crowtinuous_ideas').select('id',{count:'exact',head:true}).eq('status','rejected')
  ]);
  if(pending.error)throw pending.error;if(approved.error)throw approved.error;if(rejected.error)throw rejected.error;
  crowtinuousIdeasCache=pending.data||[];
  setText('[data-crowtinuous-pending]',fmt(crowtinuousIdeasCache.length));setText('[data-crowtinuous-approved]',fmt(approved.count||0));setText('[data-crowtinuous-rejected]',fmt(rejected.count||0));
  root.innerHTML=crowtinuousIdeasCache.length?crowtinuousIdeasCache.map(x=>'<article class="cr-admin-crowtinuous-card" data-crowtinuous-card="'+esc(x.id)+'"><div class="cr-admin-report-top"><div><span class="cr-admin-report-id">'+esc(x.category||'Open conversation')+' · SUBMITTED '+esc(when(x.created_at))+'</span><h4>'+esc(x.title)+'</h4><p>'+esc(x.description)+'</p><small>Idea Starter: '+esc(x.submitter_name||'Community member')+(x.submitter_user_id?' · Registered member':' · Guest submission')+'</small></div><span class="cr-admin-report-status">Pending</span></div><label class="cr-admin-crowtinuous-note">Private moderator note<textarea rows="2" maxlength="500" data-crowtinuous-note placeholder="Optional note for the moderation record"></textarea></label><div class="cr-admin-crowtinuous-actions"><button type="button" class="cr-btn" data-crowtinuous-review="approve" data-id="'+esc(x.id)+'">Approve & publish</button><button type="button" class="cr-btn alt" data-crowtinuous-review="reject" data-id="'+esc(x.id)+'">Reject idea</button></div></article>').join(''):'<p class="cr-admin-muted">There are no community ideas waiting for approval.</p>';
 }catch(e){root.innerHTML='<div class="cr-admin-error">Crowtinuous approval queue could not load: '+esc(e.message)+'</div>';setText('[data-crowtinuous-result]','Check that the Crowtinuous admin-access migration has been applied.');}
}
async function reviewCrowtinuousIdea(id,decision,button){
 const card=button.closest('[data-crowtinuous-card]');if(!card)return;
 const result=$('[data-crowtinuous-result]',host),note=card.querySelector('[data-crowtinuous-note]')?.value.trim()||null;
 if(!confirm('Are you sure you want to '+(decision==='approve'?'approve and publish':'reject')+' this Crowtinuous idea?'))return;
 card.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{
  const {data:{user},error:userError}=await client.auth.getUser();if(userError)throw userError;if(!user)throw new Error('Your administrator session has expired. Sign in again.');
  const patch={status:decision==='approve'?'approved':'rejected',moderation_note:note,reviewed_by:user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()};
  const {data,error}=await client.from('crowtinuous_ideas').update(patch).eq('id',id).eq('status','pending').select('id');
  if(error)throw error;if(!data?.length)throw new Error('This idea was already reviewed or your account does not have permission.');
  result.textContent=decision==='approve'?'Idea approved and published on the Crowtinuous community board.':'Idea rejected. It will remain hidden from the public board.';await loadCrowtinuousIdeas();
 }catch(e){result.textContent='Could not save the moderation decision: '+e.message;card.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
async function refreshAll(){if(refreshing)return;refreshing=true;setText('[data-admin-last-refresh]','Refreshing…');try{const tasks=[loadOverview,loadEngagement,loadDownloadAnalytics,loadLive,loadTraffic,loadGeo,loadRecent,loadHeroSlides,loadContentManager,loadBadges,loadRankings,loadEmail,loadMembers,loadModeration,loadCrowtinuousIdeas,loadCrowtinuousStats];const results=await Promise.allSettled(tasks.map(fn=>fn()));const failed=results.filter(x=>x.status==='rejected').length;setText('[data-admin-last-refresh]','Last refreshed '+new Date().toLocaleTimeString()+(failed?' · '+failed+' section(s) need attention':''));}finally{refreshing=false;}}
async function mount(target){
 if(!target||target.dataset.adminDashboardMounted==='true')return;target.dataset.adminDashboardMounted='true';host=target;client=window.CRDB;
 if(!client){target.innerHTML='<div class="cr-panel">Supabase is not connected. Refresh this page and sign in again.</div>';return}
 try{
  const {data:{user},error:userError}=await client.auth.getUser();if(userError||!user)throw new Error('Sign in to access the administrator control room.');
  const {data:admin,error}=await client.from('cr_admins').select('role,is_active').eq('user_id',user.id).eq('is_active',true).maybeSingle();
  if(error)throw error;if(!admin||!['admin','owner','super_admin'].includes(String(admin.role||'').toLowerCase()))throw new Error('Administrator access required. This account does not have an active, authorized CrowRules administrator role.');
  shell(admin.role||'Administrator');await refreshAll();if(liveTimer)clearInterval(liveTimer);liveTimer=setInterval(loadLive,20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadLive()});
 }catch(e){target.innerHTML='<div class="cr-wrap cr-section"><div class="cr-panel"><h2>Administrator access required</h2><p>'+esc(e.message)+'</p><a class="cr-btn alt" href="/podcasting/auth/">Return to account</a></div></div>';target.dataset.adminDashboardMounted='false';}
}
window.CRAdminDashboard={mount};
})();