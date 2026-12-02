(() => {
 const db=window.crSupabase;
 const $=selector=>document.querySelector(selector);
 const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 const fallback="https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=300&q=80";
 const state={period:"",type:"podcasts",rows:[],metrics:new Map(),shows:new Map(),episodes:new Map()};
 const freshness=$("#rankingFreshness"),results=$("#rankingResults"),period=$("#rankingPeriod");
 const periodName=value=>({"1_day":"Daily","24_hours":"Daily","7_days":"Weekly","30_days":"Monthly","90_days":"Quarterly","365_days":"Yearly","all_time":"All time"}[value]||value.replaceAll("_"," "));
 const dateLabel=value=>value?new Date(value).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"";

 function showFreshness(timestamp){
  if(!timestamp){freshness.classList.remove("is-stale");freshness.textContent="No ranking snapshots have been published yet. Charts will appear when the ranking pipeline produces its first snapshot.";return}
  const age=Date.now()-new Date(timestamp).getTime(),stale=age>48*60*60*1000;
  freshness.classList.toggle("is-stale",stale);
  freshness.textContent=(stale?"This chart snapshot is older than 48 hours. Treat these positions as historical, not live. ":"Latest available snapshot: ")+dateLabel(timestamp)+".";
 }

 async function load(){
  if(!db){results.innerHTML='<p class="ranking-empty">The catalog connection is unavailable. Please refresh in a moment.</p>';return}
  results.innerHTML='<p class="catalog-state">Loading chart snapshots…</p>';
  const {data,error}=await db.from("podcast_ranking_chart_history")
   .select("ranking_type,period_type,entity_type,entity_id,rank,score,metric_count,captured_at")
   .order("captured_at",{ascending:false}).order("rank",{ascending:true}).limit(500);
  if(error){freshness.textContent="Rankings could not be loaded. Please try again later.";results.innerHTML='<p class="ranking-empty">Chart data is temporarily unavailable.</p>';console.error("Ranking query failed",error);return}
  state.rows=data||[];
  const {data:rankingMetrics,error:rankingMetricsError}=await db.from("podcast_rankings")
   .select("ranking_type,period_type,podcast_id,episode_id,plays,unique_listeners,followers,listening_seconds,score,rank,calculated_at")
   .order("calculated_at",{ascending:false}).limit(500);
  if(rankingMetricsError)console.warn("Detailed ranking metrics unavailable",rankingMetricsError);
  state.metrics=new Map((rankingMetrics||[]).map(row=>[
   row.ranking_type+":"+row.period_type+":"+(row.episode_id||row.podcast_id),row
  ]));
  const periods=[
   {value:"7_days",label:"Weekly"},
   {value:"30_days",label:"Monthly"},
   {value:"all_time",label:"All time"}
  ];
  period.innerHTML=periods.map(item=>'<option value="'+item.value+'">'+item.label+'</option>').join("");
  state.period=periods.find(item=>state.rows.some(row=>row.period_type===item.value))?.value||"7_days";
  period.value=state.period;
  const podcastIds=[...new Set(state.rows.filter(row=>["show","podcast"].includes(row.entity_type)).map(row=>row.entity_id))];
  const episodeIds=[...new Set(state.rows.filter(row=>row.entity_type==="episode").map(row=>row.entity_id))];
  const [podcasts,episodes]=await Promise.all([
   podcastIds.length?db.from("podcasts").select("id,title,slug,artwork_url").in("id",podcastIds):Promise.resolve({data:[]}),
   episodeIds.length?db.from("podcast_episodes").select("id,podcast_id,title,slug,artwork_url,thumbnail_url,status").in("id",episodeIds):Promise.resolve({data:[]})
  ]);
  state.shows=new Map((podcasts.data||[]).map(item=>[item.id,item]));
  state.episodes=new Map((episodes.data||[]).map(item=>[item.id,item]));
  render();
 }

 function render(){
  if(!state.period){results.innerHTML='<p class="ranking-empty">No chart snapshots are available yet.</p>';showFreshness(null);return}
  const available=state.rows.filter(row=>row.period_type===state.period&&row.ranking_type===state.type);
  if(!available.length){results.innerHTML='<p class="ranking-empty">There are no '+esc(periodName(state.period).toLowerCase())+' '+esc(state.type)+' rankings yet. This period will appear once the ranking pipeline publishes it.</p>';showFreshness(null);return}
  const latest=available[0].captured_at;
  const rows=available.filter(row=>row.captured_at===latest).sort((a,b)=>a.rank-b.rank);
  showFreshness(latest);
  const cards=rows.map(row=>{
   const item=row.entity_type==="episode"?state.episodes.get(row.entity_id):state.shows.get(row.entity_id);
   if(!item)return "";
   const title=item.title||"Untitled",art=item.artwork_url||item.thumbnail_url||fallback;
   const href=row.entity_type==="episode"?"episode.html?id="+encodeURIComponent(item.id):"show.html?id="+encodeURIComponent(item.id);
   const periodKey=state.period==="7_days"?"weekly":state.period==="30_days"?"monthly":"all_time";
   const stats=state.metrics.get(state.type+":"+periodKey+":"+item.id);
   const metric=Number(row.metric_count)||0,score=Number(row.score)||0;
   const metricLine=stats
    ? Number(stats.plays).toLocaleString()+" recorded plays · "+Number(stats.unique_listeners).toLocaleString()+" unique listeners · "+Math.round(Number(stats.listening_seconds)/60).toLocaleString()+" min listened"+(row.entity_type==="episode"?"":" · "+Number(stats.followers).toLocaleString()+" followers")
    : metric.toLocaleString()+" recorded plays";
   const action=row.entity_type==="episode"
    ?'<button class="ranking-play" type="button" data-play-ranking="'+esc(item.id)+'">▶ Play episode</button>'
    :'<a class="ranking-play" href="'+href+'">View podcast</a>';
   return '<article class="ranking-row"><div class="ranking-position">#'+row.rank+'</div><img class="ranking-art" src="'+esc(art)+'" alt="" loading="lazy" onerror="this.src=\''+fallback+'\'"><div class="ranking-copy"><h3><a href="'+href+'">'+esc(title)+'</a></h3><p>'+esc(row.entity_type==="episode"?"Episode":"Podcast")+' · '+esc(metricLine)+'</p>'+action+'</div><div class="ranking-metrics">Score<br><strong>'+score.toLocaleString(undefined,{maximumFractionDigits:1})+'</strong></div></article>';
  }).filter(Boolean);
  results.innerHTML=cards.length?cards.join(""):'<p class="ranking-empty">No published catalog items match this snapshot.</p>';
  results.querySelectorAll("[data-play-ranking]").forEach(button=>button.addEventListener("click",async()=>{
   const item=state.episodes.get(button.dataset.playRanking);
   if(!item)return;
   const {data:episode}=await db.from("podcast_episodes").select("id,podcast_id,title,audio_url,artwork_url,thumbnail_url,media_asset_id").eq("id",item.id).maybeSingle();
   if(!episode)return;
   const {data:podcast}=await db.from("podcasts").select("id,title,artwork_url").eq("id",episode.podcast_id).maybeSingle();
   window.dispatchEvent(new CustomEvent("cr:play",{detail:{
    src:episode.audio_url||"",privateMedia:!!episode.media_asset_id,title:episode.title,
    show:podcast?.title||"CrowRules Podcasting",episodeId:episode.id,podcastId:episode.podcast_id,
    artwork:episode.artwork_url||episode.thumbnail_url||podcast?.artwork_url||""
   }}));
  }));
 }

 period?.addEventListener("change",()=>{state.period=period.value;render()});
 document.querySelectorAll("[data-ranking-type]").forEach(button=>button.addEventListener("click",()=>{
  state.type=button.dataset.rankingType;
  document.querySelectorAll("[data-ranking-type]").forEach(tab=>{
   const active=tab===button;tab.classList.toggle("active",active);tab.setAttribute("aria-selected",String(active));
  });
  render();
 }));
 load();
})();