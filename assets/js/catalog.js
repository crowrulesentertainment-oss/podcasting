(() => {
  const db=window.crSupabase;
  if(!db) return;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fallback="https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=900&q=80";
  const img=u=>u||fallback;
  const date=v=>v?new Date(v).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):"";
  const playable=url=>/^https?:\\/\\/.+\\.(mp3|m4a|wav|ogg|opus|aac|flac|webm)(\\?.*)?$/i.test(url||"");
  const card=(title,sub,image,tag,attrs="")=>'<article class="catalog-card" '+attrs+'><div class="catalog-image"><img src="'+esc(img(image))+'" alt="" loading="lazy" onerror="this.src=\''+fallback+'\'"><span>'+esc(tag)+'</span></div><div class="catalog-card-copy"><h3>'+esc(title)+'</h3><p>'+esc(sub||"Discover this CrowRules creator.")+'</p></div></article>';
  const state=(el,msg)=>{if(el)el.innerHTML='<p class="catalog-state">'+esc(msg)+'</p>';};
  async function home(){
    const se=document.getElementById("liveShowCatalog"),ee=document.getElementById("liveEpisodeCatalog"),ce=document.getElementById("liveCreatorCatalog");
    if(!se&&!ee&&!ce)return;
    state(se,"Loading the CrowRules catalog…");state(ee,"Loading recent episodes…");state(ce,"Loading creators…");
    const [s,p,e,c]=await Promise.all([
      db.from("shows").select("id,slug,title,category,description,image_url,thumbnail_url,is_featured,sort_order").eq("is_active",true).order("sort_order").limit(8),
      db.from("podcasts").select("id,slug,title,category,description,artwork_url,is_featured,author_name").eq("status","published").order("is_featured",{ascending:false}).order("updated_at",{ascending:false}).limit(12),
      db.from("podcast_episodes").select("id,podcast_id,slug,title,description,published_at,duration_seconds,audio_url,thumbnail_url,artwork_url,play_count").eq("status","published").order("published_at",{ascending:false}).limit(8),
      db.from("creators").select("id,slug,name,display_name,role,discipline,bio,avatar_url,is_featured,sort_order").eq("is_active",true).order("is_featured",{ascending:false}).order("sort_order").limit(8)
    ]);
    if(se)se.innerHTML=s.error?'<p class="catalog-state">Shows are temporarily unavailable.</p>':(s.data||[]).map(x=>card(x.title,x.description,x.image_url||x.thumbnail_url,x.category||"SHOW",'data-show-id="'+esc(x.id)+'"')).join("")||'<p class="catalog-state">No active shows yet.</p>';
    const pm=new Map((p.data||[]).map(x=>[x.id,x]));
    if(ee)ee.innerHTML=e.error?'<p class="catalog-state">Episodes are temporarily unavailable.</p>':(e.data||[]).map(x=>{const podcast=pm.get(x.podcast_id);return card(x.title,(podcast?.title||"Podcast")+" · "+date(x.published_at),x.artwork_url||x.thumbnail_url||podcast?.artwork_url,"NEW EPISODE",'data-episode-id="'+esc(x.id)+'" data-audio-src="'+esc(playable(x.audio_url)?x.audio_url:"")+'" data-show-title="'+esc(podcast?.title||"CrowRules Podcasting")+'"')}).join("")||'<p class="catalog-state">No published episodes yet.</p>';
    if(ce)ce.innerHTML=c.error?'<p class="catalog-state">Creators are temporarily unavailable.</p>':(c.data||[]).map(x=>card(x.display_name||x.name,x.bio,x.avatar_url,x.role||"CREATOR",'data-creator-id="'+esc(x.id)+'"')).join("")||'<p class="catalog-state">Creator profiles will appear here.</p>';
  }
  async function discover(){
    const root=document.getElementById("discoverResults"),input=document.getElementById("discoverSearch"),filter=document.getElementById("discoverCategory");
    if(!root)return;state(root,"Loading the catalog…");
    const [s,p,e,c]=await Promise.all([
      db.from("shows").select("id,slug,title,category,description,image_url,thumbnail_url").eq("is_active",true).order("sort_order"),
      db.from("podcasts").select("id,slug,title,category,description,artwork_url,author_name").eq("status","published").order("title"),
      db.from("podcast_episodes").select("id,podcast_id,slug,title,description,published_at,audio_url,thumbnail_url,artwork_url").eq("status","published").order("published_at",{ascending:false}).limit(60),
      db.from("creators").select("id,slug,name,display_name,role,discipline,bio,avatar_url").eq("is_active",true).order("name")
    ]);
    const pm=new Map((p.data||[]).map(x=>[x.id,x]));
    const items=[
      ...(s.data||[]).map(x=>({type:"show",title:x.title,desc:x.description,image:x.image_url||x.thumbnail_url,category:x.category||"show"})),
      ...(p.data||[]).map(x=>({type:"podcast",title:x.title,desc:x.description||x.author_name,image:x.artwork_url,category:x.category||"podcast"})),
      ...(e.data||[]).map(x=>({type:"episode",title:x.title,desc:pm.get(x.podcast_id)?.title||"Episode",image:x.artwork_url||x.thumbnail_url||pm.get(x.podcast_id)?.artwork_url,audio:playable(x.audio_url)?x.audio_url:"",show:pm.get(x.podcast_id)?.title})),
      ...(c.data||[]).map(x=>({type:"creator",title:x.display_name||x.name,desc:x.bio||x.discipline,image:x.avatar_url}))
    ];
    if(!items.length&&[s,p,e,c].some(x=>x.error)){state(root,"Catalog access is unavailable. Please check the project's Data API permissions.");return;}
    const render=()=>{
      const term=(input?.value||"").trim().toLowerCase(),cat=filter?.value||"all";
      const filtered=items.filter(x=>(cat==="all"||cat===x.type)&&(x.title+" "+(x.desc||"")+" "+(x.category||"")).toLowerCase().includes(term));
      root.innerHTML=filtered.map(x=>card(x.title,x.desc,x.image,x.type.toUpperCase(),x.type==="episode"?'data-episode-id="" data-audio-src="'+esc(x.audio||"")+'" data-show-title="'+esc(x.show||"CrowRules Podcasting")+'"':"")).join("")||'<p class="catalog-state">No matches. Try another search.</p>';
      const count=document.getElementById("discoverCount");if(count)count.textContent=filtered.length+" results";
    };
    input?.addEventListener("input",render);filter?.addEventListener("change",render);render();
  }
  document.addEventListener("click",ev=>{
    const item=ev.target.closest("[data-episode-id]");if(!item)return;
    const src=item.dataset.audioSrc;if(!src){ev.preventDefault();return;}
    ev.preventDefault();
    window.dispatchEvent(new CustomEvent("cr:play",{detail:{src,title:item.querySelector("h3")?.textContent||"Episode",show:item.dataset.showTitle||"CrowRules Podcasting"}}));
  });
  home();discover();
})();