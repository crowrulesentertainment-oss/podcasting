import { supabase } from "./supabase-client.js";

const root=document.querySelector("[data-episode-detail]");
if(root){
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text??"");return el;};
  const safeUrl=value=>{try{const u=new URL(value);return u.protocol==="https:"?u.href:"";}catch{return "";}};
  const audioUrl=value=>{const url=safeUrl(value);return url&&/\.(mp3|m4a|aac|wav|ogg|opus|webm|flac)(?:$)/i.test(new URL(url).pathname)?url:"";};
  const videoUrl=value=>{const url=safeUrl(value);return url&&/\.(mp4|webm|ogv)(?:$)/i.test(new URL(url).pathname)?url:"";};
  const videoPage=value=>{const url=safeUrl(value);if(!url)return "";try{const u=new URL(url);return ["youtube.com","www.youtube.com","youtu.be","m.youtube.com","vimeo.com","www.vimeo.com"].includes(u.hostname)?url:"";}catch{return "";}};
  const id=new URLSearchParams(location.search).get("id");
  const error=message=>root.replaceChildren(make("div","cr-load-error",message));
  if(!/^[0-9a-f-]{36}$/i.test(id||""))error("This episode link is missing a valid episode identifier.");
  else (async()=>{
    const {data:episode,error:episodeError}=await supabase.from("podcast_public_episodes")
      .select("id,podcast_id,title,description,episode_number,season_number,published_at,duration_seconds,audio_url,video_url,thumbnail_url,status,access_level,is_explicit,tags")
      .eq("id",id).eq("status","published").not("published_at","is",null).maybeSingle();
    if(episodeError)throw episodeError;
    if(!episode){error("This episode is unavailable or is no longer published.");return;}
    const {data:show,error:showError}=await supabase.from("podcasts")
      .select("id,title,artwork_url,category,author_name,status")
      .eq("id",episode.podcast_id).eq("status","published").maybeSingle();
    if(showError)throw showError;
    if(!show){error("The show for this episode is unavailable.");return;}
    document.title=`${episode.title} — ${show.title} | CrowRules Podcasting`;
    const page=make("article","cr-episode-detail");
    const back=make("a","cr-episode-detail__back","← Back to "+show.title);back.href=`podcast.html?id=${encodeURIComponent(show.id)}`;page.append(back);
    const image=safeUrl(episode.thumbnail_url)||safeUrl(show.artwork_url);
    if(image){const img=make("img","cr-episode-detail__art");img.src=image;img.alt="";page.append(img);}
    page.append(make("p","cr-eyebrow",show.category||"CrowRules Podcast"));
    page.append(make("h1","",episode.title||"Untitled episode"));
    const meta=[show.title,show.author_name,episode.published_at?new Intl.DateTimeFormat(undefined,{dateStyle:"long"}).format(new Date(episode.published_at)):"",episode.duration_seconds?Math.floor(episode.duration_seconds/60)+" minutes":"",episode.is_explicit?"Explicit":""].filter(Boolean);
    const metaNode=make("div","cr-episode-detail__meta");meta.forEach(v=>metaNode.append(make("span","cr-badge",v)));page.append(metaNode);
    page.append(make("p","cr-episode-detail__description",episode.description||"Listen to this episode from the CrowRules network."));
    const a=audioUrl(episode.audio_url),v=videoUrl(episode.video_url),externalVideo=videoPage(episode.video_url);
    const actions=make("div","cr-episode-detail__actions");
    if(a||v){
      const play=make("button","cr-button cr-button--primary","▶ Listen now");play.type="button";
      play.addEventListener("click",()=>window.CrowRulesPlayer?.play({id:episode.id,podcast_id:show.id,title:episode.title,podcastTitle:show.title,artwork_url:image,audio_url:a,video_url:v}));
      actions.append(play);
    }
    if(externalVideo){const watch=make("a","cr-button cr-button--secondary","Watch video ↗");watch.href=externalVideo;watch.target="_blank";watch.rel="noopener noreferrer";actions.append(watch);}
    if(!a&&!v&&!externalVideo)page.append(make("p","cr-episode-detail__notice",episode.access_level&&episode.access_level!=="free"?"This episode requires access through its supported listening experience.":"A public media stream is not currently available for this episode."));
    if(actions.childElementCount)page.append(actions);
    if(Array.isArray(episode.tags)&&episode.tags.length){const tags=make("div","cr-episode-detail__meta");episode.tags.slice(0,12).forEach(tag=>tags.append(make("span","cr-badge",tag)));page.append(tags);}
    root.replaceChildren(page);
  })().catch(errorValue=>{console.error("Episode detail unavailable",errorValue);error("This episode could not be loaded right now.");});
}
