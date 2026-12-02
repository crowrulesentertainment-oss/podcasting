(() => {
 const db=window.crSupabase, $=s=>document.querySelector(s);
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const fallback="https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=300&q=80";
 const state={period:"",type:"podcasts",rows:[],shows:new Map(),episodes:new Map()};
 const freshness=$("#rankingFreshness"),results=$("#rankingResults"),period=$("#rankingPeriod");
 const periodName=v=>({"1_day":"Daily","24_hours":"Daily","7_days":"Weekly","30_days":"Monthly","90_days":"Quarterly","365_days":"Yearly","all_time":"All time"}[v]||v.replaceAll("_"," "));
 const dateLabel=v=>v?new Date(v).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"";
 function showFreshness(date){if(!date){freshness.textContent="No ranking snapshots have been published yet. The charts will appear here when the ranking pipeline produces its first snapshot.";return}const age=Date.now()-new Date(date).getTime(),stale=age>48*60*60*1000;freshness.classList.toggle("is-stale",stale);freshness.textContent=(stale?"This chart snapshot is older than 48 hours. Treat these positions as historical, not live. ":"Latest available snapshot: ")+dateLabel(date)+"."}
 async function load(){if(!db){results.innerHTML='<p class="ranking-empty">The catalog connection is unavailable. Please refresh in a moment.</p>';return}
  results.innerHTML='<p class="catalog-state">Loading chart snapshots…</p>';
  const {data,error}=await db.from("podcast_ranking_chart_history").select("ranking_type,period_type,entity_type,entity_id,rank,score,metric_count,captured_at").order("captured_at",{ascending:false}).order("rank",{ascending:true}).limit(500);
  if(error){freshness.textContent="Rankings could not be loaded. Please try again later.";results.innerHTML='<p class="ranking-empty">Chart data is temporarily unavailable.</p>';console.error("Ranking query failed",error);return}
  state.rows=data||[];
  const periods=[...new Set(state.rows.map(x=>x.period_type))];
  period.innerHTML=periods.length?periods.map(x=>'<option value="'+esc(x)+'">'+esc(periodName(x))+'</option>').join(""):'<option value="">No published periods</option>';
  state.period=periods[0]||"";
  const podcastIds=[...new Set(state.rows.filter(x=>["show","podcast"].includes(x.entity_type)).map(x=>x.entity_id))];
  const episodeIds=[...new Set(state.rows.filter(x=>x.entity_type==="episode").map(x=>x.entity_id))];
  const [p,e]=await Promise.all([
   podcastIds.length?db.from("podcasts").select("id,title,slug,artwork_url").in("id",podcastIds):Promise.resolve({data:[]}),
   episodeIds.length?db.from("podcast_episodes").select("id,podcast_id,title,slug,artwork_url,thumbnail_url,status").in("id",episodeIds):Promise.resolve({data:[]})
  ]);
  state.shows=new Map((p.data||[]).map(x=>[x.id,x]));state.episodes=new Map((e.data||[]).map(x=>[x.id,x]));
  render();
 }
 function render(){if(!state.period){results.innerHTML='<p class="ranking-empty">No chart snapshots are available yet.</p>';showFreshness(null);return}
  const available=state.rows.filter(x=>x.period_type===state.period&&x.ranking_type===state.type);
  if(!available.length){results.innerHTML='<p class="ranking-empty">There are no '+esc(periodName(state.period).toLowerCase())+' '+esc(state.type)+' rankings yet. This period will appear once the ranking pipeline publishes it.</p>';showFreshness(null);return}
  const latest=available[0].captured_at,rows=available.filter(x=>x.captured_at===latest).sort((a,b)=>a.rank-b.rank);
  showFreshness(latest);
  const cards=rows.map(x=>{const item=x.entity_type==="episode"?state.episodes.get(x.entity_id):state.shows.get(x.entity_id);if(!item)return "";const title=item.title||"Untitled";const image=item.artwork_url||item.thumbnail_url||fallback;const href=x.entity_type==="episode"?"episode.html?id="+encodeURIComponent(item.id):"show.html?id="+encodeURIComponent(item.id);const metric=Number(x.metric_count)||0;const score=Number(x.score)||0;return '<article class="ranking-row"><div class="ranking-position">#'+x.rank+'</div><img class="ranking-art" src="'+esc(image)+'" alt="" loading="lazy" onerror="this.src=\''+fallback+'\'"><div class="ranking-copy"><h3><a href="'+href+'">'+esc(title)+'</a></h3><p>'+esc(x.entity_type==="episode"?"Episode":"Podcast")+' · '+metric.toLocaleString()+' tracked interactions</p>'+(x.entity_type==="episode"?'<button class="ranking-play" type="button" data-play-ranking="'+esc(item.id)+'">▶ Play episode</button>':'<a class="ranking-play" href="'+href+'">View podcast</a>')+'</div><div class="ranking-metrics">Score<br><strong>'+score.toLocaleString(undefined,{maximumFractionDigits:1})+'</strong></div></article>'}).filter(Boolean);
  results.innerHTML=cards.length?cards.join(""):'<p class="ranking-empty">No published catalog items match this snapshot.</p>';
  results.querySelectorAll("[data-play-ranking]").forEach(btn=>btn.addEventListener("click",async()=>{const e=state.episodes.get(btn.dataset.playRanking);if(!e)return;const {data:full}=await db.from("podcast_episodes").select("id,podcast_id,title,audio_url,video_url,artwork_url,thumbnail_url,media_asset_id").eq("id",e.id).maybeSingle();if(!full)return;const {data:p}=await db.from("podcasts").select("id,title,artwork_url").eq("id",full.podcast_id).maybeSingle();window.dispatchEvent(new CustomEvent("cr:play",{detail:{src:full.audio_url||"",privateMedia:!!full.media_asset_id,title:full.title,show:p?.title||"CrowRules Podcasting",episodeId:full.id,podcastId:full.podcast_id,artwork:full.artwork_url||full.thumbnail_url||p?.artwork_url||""}}))});
 }
 period?.addEventListener("change",()=>{state.period=period.value;render()});
 document.querySelectorAll("[data-ranking-type]").forEach(btn=>btn.addEventListener("click",()=>{state.type=btn.dataset.rankingType;document.querySelectorAll("[data-ranking-type]").forEach(b=>{const active=b===btn;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active))});render()}));
 load();
})();