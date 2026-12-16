(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n||0).toLocaleString(),db=()=>window.CRDB,root=location.pathname.includes('/podcasting/')?'/podcasting/':'/';
let busy=false;
const metric=(label,value,note,icon)=>'<article class="cp-stat"><span class="cp-stat-icon" aria-hidden="true">'+icon+'</span><span class="cp-stat-label">'+label+'</span><strong>'+fmt(value)+'</strong><small>'+note+'</small></article>';
function render(data){
 const host=$('[data-analytics]'),t=data.totals||{},shows=data.shows||[],episodes=data.top_episodes||[];
 const totalPlays=Number(t.plays)||0,listenerCount=Number(t.listeners)||0,supporters=Number(t.active_supporters)||0,published=Number(t.published_episodes)||0;
 const leaders=[...shows].sort((a,b)=>(Number(b.total_plays)||0)-(Number(a.total_plays)||0));
 const leader=leaders[0],topEpisode=episodes[0];
 const cards='<div class="cp-stats">'+
 metric('Show play counters',totalPlays,'Cumulative counters stored on your shows','▶')+
 metric('Audience signals',listenerCount,'Show-level listener counters','◉')+
 metric('Published episodes',published,'Available to listeners','▣')+
 metric('Active supporters',supporters,'Active or trialing subscriptions','✦')+
 metric('Listening sessions',t.listening_sessions||0,'Recorded playback sessions on CrowRules','◉')+
 metric('Completed listens',t.completed_listens||0,'Sessions marked complete by the player','✓')+
 metric('Video views',t.video_views||0,'Recorded video starts on episode pages','▣')+
 '</div>';
 const insightItems=[];
 if(leader&&Number(leader.total_plays)>0)insightItems.push(['Your leading show',esc(leader.title),' has '+fmt(leader.total_plays)+' recorded plays. Keep its next release visible to your audience.']);
 if(topEpisode&&Number(topEpisode.plays)>0)insightItems.push(['Episode to revisit',esc(topEpisode.title),' leads your published episodes with '+fmt(topEpisode.plays)+' recorded plays.']);
 if(!published)insightItems.push(['Publish your first episode','Give listeners a starting point.',' Add a trailer or first episode from Creator Studio.']);
 if(!supporters)insightItems.push(['Build your supporter community','No active or trialing supporters are currently recorded.',' Invite listeners to follow your show and stay connected.']);
 if(!insightItems.length)insightItems.push(['Keep building','Your creator dashboard is ready.',' Review the show portfolio and use Growth Center to explore discovery activity.']);
 const insights='<section class="cp-panel cp-insights"><div class="cp-section-heading"><div><span class="cp-overline">YOUR NEXT MOVES</span><h2>Pulse highlights</h2></div><a href="'+root+'studio/growth/">Open Growth Center →</a></div><div class="cp-insight-grid">'+insightItems.slice(0,4).map((x,i)=>'<article><span class="cp-insight-number">0'+(i+1)+'</span><div><b>'+x[0]+'</b><p>'+x[1]+x[2]+'</p></div></article>').join('')+'</div></section>';
 const max=Math.max(1,...shows.map(s=>Number(s.total_plays)||0));
 const bars=leaders.length?leaders.slice(0,8).map(s=>'<div class="cp-bar-row"><span title="'+esc(s.title)+'">'+esc(s.title.length>22?s.title.slice(0,21)+'…':s.title)+'</span><div class="cp-track" role="img" aria-label="'+esc(s.title)+': '+fmt(s.total_plays)+' plays"><div class="cp-fill" style="width:'+Math.max(0,Math.min(100,(Number(s.total_plays||0)/max)*100))+'%"></div></div><b class="cp-count">'+fmt(s.total_plays)+'</b></div>').join(''):'<div class="cp-empty">Your show performance will appear here once your published shows record plays.</div>';
 const showList=leaders.length?leaders.map((s,i)=>'<article class="cp-show"><span class="cp-rank">'+(i+1)+'</span><div class="cp-show-main"><b>'+esc(s.title)+'</b><small>'+esc(s.category||'Podcast')+' · '+fmt(s.published_episode_count)+' published episodes · '+fmt(s.listening_sessions||0)+' listening sessions · '+fmt(s.completed_listens||0)+' completed · '+fmt(s.video_views||0)+' video views · '+fmt(s.active_supporters)+' supporters</small></div><strong class="cp-count">'+fmt(s.total_plays)+' <small>plays</small></strong></article>').join(''):'<div class="cp-empty">No shows are connected to this creator account yet. Start in Creator Studio.</div>';
 const epList=episodes.length?episodes.map((e,i)=>'<article class="cp-episode"><span class="cp-rank">'+(i+1)+'</span><div class="cp-episode-main"><b>'+esc(e.title)+'</b><small>'+(shows.find(s=>s.id===e.podcast_id)?.title||'Your show')+' · '+(e.season_number?'Season '+e.season_number+' · ':'')+(e.episode_number?'Episode '+e.episode_number:'Published episode')+'</small></div><strong class="cp-count">'+fmt(e.listening_sessions||0)+' <small>sessions</small></strong><small class="cp-episode-extra">'+fmt(e.completed_listens||0)+' completed · '+fmt(e.video_views||0)+' video views · '+(e.avg_progress_percent==null?'—':e.avg_progress_percent+'% avg. progress')+'</small></article>').join(''):'<div class="cp-empty">Your top published episodes will appear here as play counts are recorded.</div>';
 const quick='<section class="cp-panel cp-quick"><div class="cp-section-heading"><div><span class="cp-overline">CREATOR TOOLKIT</span><h2>Keep your show moving</h2></div></div><div class="cp-quick-grid"><a href="'+root+'studio/"><span>✦</span><b>Creator Studio</b><small>Publish and manage your shows</small><em>Open studio →</em></a><a href="'+root+'studio/growth/"><span>↗</span><b>Growth Center</b><small>Discovery, page views and retention</small><em>Explore growth →</em></a><a href="'+root+'rss/"><span>⌁</span><b>RSS & Distribution</b><small>Manage your show distribution</small><em>Manage feeds →</em></a><a href="'+root+'rankings/"><span>★</span><b>Network Rankings</b><small>See what listeners are enjoying</small><em>View rankings →</em></a></div></section>';
 host.innerHTML='<div class="cp-dashboard-intro"><div><span class="cp-overline">THE CREATOR OVERVIEW</span><h2>Your network at a glance</h2><p>One clear view of the shows you manage and the audience activity currently recorded on CrowRules.</p></div><span class="cp-live-dot">ACCOUNT SNAPSHOT</span></div>'+cards+insights+'<div class="cp-grid"><section class="cp-panel"><div class="cp-section-heading"><div><span class="cp-overline">PERFORMANCE</span><h2>Show play comparison</h2></div></div><div class="cp-bars">'+bars+'</div></section><section class="cp-panel"><div class="cp-section-heading"><div><span class="cp-overline">YOUR PORTFOLIO</span><h2>Managed shows</h2></div><span class="cp-count">'+fmt(shows.length)+' shows</span></div><div class="cp-show-list">'+showList+'</div></section></div><section class="cp-panel"><div class="cp-section-heading"><div><span class="cp-overline">LISTENER FAVORITES</span><h2>Top published episodes</h2></div><span class="cp-muted">Ranked by recorded listening sessions</span></div><div class="cp-episode-list">'+epList+'</div></section>'+quick+'<p class="cp-footnote">Metrics reflect platform counters currently recorded for shows and published episodes, plus active or trialing podcast subscriptions. Audience signals are show-level counters, not verified unique listeners. Plays are aggregate platform counters and may include repeat listening. These totals are not estimated earnings. For discovery impressions, show-page views, recommendation activity and recorded listening progress, open Growth Center. Snapshot refreshed '+new Date(data.generated_at||Date.now()).toLocaleString()+'.</p>';
}
async function loadAdminSitewide(){
 const slot=$('[data-sitewide-admin]');if(!slot)return;
 try{
  const {data:userData,error:userError}=await db().auth.getUser();if(userError||!userData.user)return;
  const {data:admin,error:adminError}=await db().from('cr_admins').select('role,is_active').eq('user_id',userData.user.id).eq('is_active',true).maybeSingle();
  if(adminError||!admin||!['admin','owner','super_admin'].includes(String(admin.role||'').toLowerCase()))return;
  const {data,error}=await db().rpc('podcasting_admin_sitewide_engagement');if(error)throw error;
  const top=(data.top_episodes||[]).slice(0,10);
  slot.innerHTML='<section class="cp-panel cp-admin-analytics"><div class="cp-section-heading"><div><span class="cp-overline">ADMINISTRATOR VIEW · ALL CREATOR ACCOUNTS</span><h2>Platform-wide engagement</h2><p>Verified sitewide totals from the protected Supabase analytics source also used in Administration.</p></div><span class="cp-live-dot">ALL TIME</span></div><div class="cp-stats cp-admin-stats">'+
   metric('Page views',data.page_views,'Recorded page-view events','▤')+
   metric('Unique visitors',data.unique_visitors,'Distinct visitor identifiers','◉')+
   metric('Listening sessions',data.listening_sessions,'Recorded player sessions','▶')+
   metric('Completed listens',data.completed_listens,'Sessions marked complete','✓')+
   metric('Video views',data.video_views,'Recorded video starts','▣')+
   '</div><div class="cp-section-heading"><div><span class="cp-overline">NETWORK LEADERS</span><h2>Top episodes by recorded activity</h2></div></div>'+
   (top.length?'<div class="cpi-table-wrap"><table class="cpi-table"><thead><tr><th>Episode</th><th>Show</th><th>Listens</th><th>Completed</th><th>Video views</th></tr></thead><tbody>'+top.map(e=>'<tr><td><b>'+esc(e.episode_title)+'</b></td><td>'+esc(e.show_title)+'</td><td>'+fmt(e.listens)+'</td><td>'+fmt(e.completed_listens)+'</td><td>'+fmt(e.video_views)+'</td></tr>').join('')+'</tbody></table></div>':'<div class="cp-empty">No published episode activity has been recorded yet.</div>')+
   '<p class="cp-footnote">Sitewide totals are all-time database event counts. Unique visitors are visitor IDs, not verified individuals. Data refreshed '+new Date(data.generated_at||Date.now()).toLocaleString()+'.</p></section>';
 }catch(e){slot.innerHTML='<section class="cp-panel"><h2>Platform-wide analytics unavailable</h2><p class="cp-muted">'+esc(e.message)+'</p></section>'}
}
async function load(){
 if(busy)return;busy=true;const host=$('[data-analytics]'),stamp=$('[data-updated]'),button=$('[data-refresh]');
 if(button){button.disabled=true;button.textContent='Refreshing…'}
 if(!db()){host.innerHTML='<div class="cp-empty">The podcast database is not available.</div>';busy=false;return}
 try{const {data:userData,error:userError}=await db().auth.getUser();if(userError)throw userError;if(!userData.user){host.innerHTML='<div class="cr-panel"><h2>Sign in to view Creator Pulse</h2><p>Your private show analytics are available to the account that manages the show.</p><a class="cr-btn" href="'+root+'auth/">Sign in</a></div>';stamp.textContent='';return}
 const {data,error}=await db().rpc('cr_creator_analytics');if(error)throw error;if(!data)throw Error('No analytics snapshot was returned.');render(data);await loadAdminSitewide();stamp.textContent='Updated '+new Date(data.generated_at||Date.now()).toLocaleString();
 }catch(e){host.innerHTML='<div class="cr-panel"><h2>Creator Pulse could not load</h2><p>'+esc(e.message)+'</p><p class="cp-muted">Check that the Creator Pulse analytics migration is applied and that you are signed in with a creator account.</p><button class="cr-btn alt" type="button" data-retry>Try again</button></div>';host.querySelector('[data-retry]')?.addEventListener('click',load)}
 finally{busy=false;if(button){button.disabled=false;button.textContent='Refresh data'}}
}
document.addEventListener('DOMContentLoaded',()=>{$('[data-refresh]')?.addEventListener('click',load);load()});
})();