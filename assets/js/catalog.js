(() => {
  const db = window.crSupabase;
  if (!db) return;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fallback = "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=900&q=80";
  const image = (url) => url || fallback;
  const date = (v) => v ? new Date(v).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}) : "";
  const card = (title,sub,img,tag,action="") => `<article class="catalog-card" ${action}><div class="catalog-image"><img src="${esc(image(img))}" alt="" loading="lazy" onerror="this.src='${fallback}'"><span>${esc(tag)}</span></div><div class="catalog-card-copy"><h3>${esc(title)}</h3><p>${esc(sub || "Discover this CrowRules creator.")}</p></div></article>`;
  const state = (el,msg) => { if(el) el.innerHTML = `<p class="catalog-state">${esc(msg)}</p>`; };

  async function loadHome() {
    const showsEl=document.getElementById("liveShowCatalog");
    const episodesEl=document.getElementById("liveEpisodeCatalog");
    const creatorsEl=document.getElementById("liveCreatorCatalog");
    if (!showsEl && !episodesEl && !creatorsEl) return;
    if(showsEl) state(showsEl,"Loading the CrowRules catalog…");
    if(episodesEl) state(episodesEl,"Loading recent episodes…");
    if(creatorsEl) state(creatorsEl,"Loading creators…");
    const jobs = await Promise.all([
      db.from("shows").select("id,slug,title,category,description,image_url,thumbnail_url,is_featured,sort_order").eq("is_active",true).order("sort_order").limit(8),
      db.from("podcasts").select("id,slug,title,category,description,artwork_url,is_featured,author_name").eq("status","published").order("is_featured",{ascending:false}).order("updated_at",{ascending:false}).limit(8),
      db.from("podcast_episodes").select("id,podcast_id,slug,title,description,published_at,duration_seconds,audio_url,thumbnail_url,artwork_url,play_count").eq("status","published").order("published_at",{ascending:false}).limit(8),
      db.from("creators").select("id,slug,name,display_name,role,discipline,bio,avatar_url,is_featured,sort_order").eq("is_active",true).order("is_featured",{ascending:false}).order("sort_order").limit(8)
    ]);
    const [shows,podcasts,episodes,creators]=jobs;
    if(showsEl) showsEl.innerHTML = shows.error ? '<p class="catalog-state">Shows are temporarily unavailable.</p>' : (shows.data||[]).map(x=>card(x.title,x.description,x.image_url||x.thumbnail_url,x.category||"SHOW",`data-catalog-id="${esc(x.id)}"`)).join("") || '<p class="catalog-state">No active shows are available yet.</p>';
    const podcastMap=new Map((podcasts.data||[]).map(p=>[p.id,p]));
    if(episodesEl) episodesEl.innerHTML = episodes.error ? '<p class="catalog-state">Episodes are temporarily unavailable.</p>' : (episodes.data||[]).map(e=>{const p=podcastMap.get(e.podcast_id);return card(e.title,`${p?.title||"Podcast"} · ${date(e.published_at)}`,e.artwork_url||e.thumbnail_url||p?.artwork_url,"NEW EPISODE",`data-episode-id="${esc(e.id)}"`)}).join("") || '<p class="catalog-state">No published episodes are available yet.</p>';
    if(creatorsEl) creatorsEl.innerHTML = creators.error ? '<p class="catalog-state">Creators are temporarily unavailable.</p>' : (creators.data||[]).map(x=>card(x.display_name||x.name,x.bio,x.avatar_url,x.role||"CREATOR",`data-creator-id="${esc(x.id)}"`)).join("") || '<p class="catalog-state">Creator profiles will appear here.</p>';
  }

  async function loadDiscover() {
    const root=document.getElementById("discoverResults");
    const input=document.getElementById("discoverSearch");
    const filter=document.getElementById("discoverCategory");
    if(!root) return;
    state(root,"Loading shows, podcasts, episodes, and creators…");
    const [shows,podcasts,episodes,creators]=await Promise.all([
      db.from("shows").select("id,slug,title,category,description,image_url,thumbnail_url").eq("is_active",true).order("sort_order"),
      db.from("podcasts").select("id,slug,title,category,description,artwork_url,author_name").eq("status","published").order("title"),
      db.from("podcast_episodes").select("id,podcast_id,slug,title,description,published_at,thumbnail_url,artwork_url").eq("status","published").order("published_at",{ascending:false}).limit(50),
      db.from("creators").select("id,slug,name,display_name,role,discipline,bio,avatar_url").eq("is_active",true).order("name")
    ]);
    const podcastMap=new Map((podcasts.data||[]).map(p=>[p.id,p]));
    const items=[
      ...(shows.data||[]).map(x=>({type:"show",title:x.title,desc:x.description,img:x.image_url||x.thumbnail_url,category:x.category||"show",href:"#"})),
      ...(podcasts.data||[]).map(x=>({type:"podcast",title:x.title,desc:x.description||x.author_name,img:x.artwork_url,category:x.category||"podcast",href:"#"})),
      ...(episodes.data||[]).map(x=>({type:"episode",title:x.title,desc:podcastMap.get(x.podcast_id)?.title||"Episode",img:x.artwork_url||x.thumbnail_url||podcastMap.get(x.podcast_id)?.artwork_url,category:"episode",href:"#"})),
      ...(creators.data||[]).map(x=>({type:"creator",title:x.display_name||x.name,desc:x.bio||x.discipline,img:x.avatar_url,category:"creator",href:"#"}))
    ];
    const errors=[shows.error,podcasts.error,episodes.error,creators.error].filter(Boolean);
    if(errors.length && !items.length) { state(root,"Catalog access is not available yet. Check the Supabase Data API grants and RLS policies."); return; }
    function render(){
      const term=(input?.value||"").trim().toLowerCase();
      const cat=filter?.value||"all";
      const filtered=items.filter(x=>(cat==="all"||x.type===cat||x.category.toLowerCase()===cat)&&(x.title+" "+x.desc+" "+x.category).toLowerCase().includes(term));
      root.innerHTML=filtered.map(x=>card(x.title,x.desc,x.img,x.type.toUpperCase())).join("")||'<p class="catalog-state">No matches. Try another search.</p>';
      const count=document.getElementById("discoverCount"); if(count) count.textContent=filtered.length+" results";
    }
    input?.addEventListener("input",render); filter?.addEventListener("change",render); render();
  }
  loadHome(); loadDiscover();
})();