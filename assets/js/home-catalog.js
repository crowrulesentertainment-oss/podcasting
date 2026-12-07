import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-live-catalog]");
if (root) {
  const node = (tag, className, text) => { const el=document.createElement(tag); if(className)el.className=className; if(text!==undefined)el.textContent=String(text??""); return el; };
  const safeUrl = value => { try { const url=new URL(value); return url.protocol==="https:"?url.href:""; } catch { return ""; } };
  const audioUrl = value => { const url=safeUrl(value); return url&&/\.(mp3|m4a|aac|wav|ogg|opus|webm|flac)(?:$)/i.test(new URL(url).pathname)?url:""; };
  const videoUrl = value => { const url=safeUrl(value); return url&&/\.(mp4|webm|ogv)(?:$)/i.test(new URL(url).pathname)?url:""; };
  const externalVideo = value => { const url=safeUrl(value); try { return url&&["youtube.com","www.youtube.com","youtu.be","m.youtube.com","vimeo.com","www.vimeo.com"].includes(new URL(url).hostname)?url:""; } catch { return ""; } };
  const duration = value => { const n=Number(value); return Number.isFinite(n)&&n>0?`${Math.floor(n/60)} min`:"Episode"; };
  const showMessage = (message,error=false) => root.replaceChildren(node("p",error?"cr-catalog-message is-error":"cr-catalog-message",message));
  const render = (episodes,shows) => {
    const byId=new Map(shows.map(show=>[show.id,show]));
    const grid=node("div","cr-live-catalog__grid");
    for(const episode of episodes){
      const show=byId.get(episode.podcast_id)||{};
      const card=node("article","cr-live-episode");
      const artwork=safeUrl(episode.thumbnail_url)||safeUrl(show.artwork_url);
      if(artwork){const image=node("img","cr-live-episode__art");image.src=artwork;image.alt="";image.loading="lazy";card.append(image);}
      else card.append(node("div","cr-live-episode__art cr-live-episode__art--empty","CR"));
      const body=node("div","cr-live-episode__body");
      body.append(node("span","cr-live-episode__meta",`${show.category||"Podcast"} · ${duration(episode.duration_seconds)}`));
      const title=node("h3","cr-live-episode__title");const titleLink=node("a","",episode.title||"Untitled episode");titleLink.href=`episode.html?id=${encodeURIComponent(episode.id)}`;title.append(titleLink);body.append(title);
      const showLink=node("a","cr-live-episode__show",show.title||"CrowRules Podcast");showLink.href=`podcast.html?id=${encodeURIComponent(show.id)}`;body.append(showLink);
      body.append(node("p","cr-live-episode__description",episode.description||"A new episode from the CrowRules network."));
      const controls=node("div","cr-live-episode__actions");
      const audio=audioUrl(episode.audio_url),video=videoUrl(episode.video_url),watch=externalVideo(episode.video_url);
      if(audio||video){const play=node("button","cr-button cr-button--primary","▶ Listen");play.type="button";play.addEventListener("click",()=>window.CrowRulesPlayer?.enqueue({id:episode.id,podcast_id:episode.podcast_id,title:episode.title,podcastTitle:show.title||"CrowRules Podcast",artwork_url:artwork,audio_url:audio,video_url:video}));controls.append(play);}
      if(watch){const link=node("a","cr-button cr-button--secondary","Watch ↗");link.href=watch;link.target="_blank";link.rel="noopener noreferrer";controls.append(link);}
      const details=node("a","cr-button cr-button--quiet","Details");details.href=`episode.html?id=${encodeURIComponent(episode.id)}`;controls.append(details);
      body.append(controls);card.append(body);grid.append(card);
    }
    root.replaceChildren(grid);
  };
  showMessage("Loading published episodes…");
  (async()=>{
    const {data:episodes,error:episodeError}=await supabase.from("podcast_public_episodes")
      .select("id,podcast_id,title,description,published_at,duration_seconds,audio_url,video_url,thumbnail_url,status")
      .eq("status","published").not("published_at","is",null).order("published_at",{ascending:false}).limit(8);
    if(episodeError){showMessage("The live episode catalog is temporarily unavailable. Browse the network introduction above.",true);return;}
    if(!episodes?.length){showMessage("No public episodes are published yet. Check back as creators bring their shows to the network.");return;}
    const ids=[...new Set(episodes.map(item=>item.podcast_id).filter(Boolean))];
    const {data:shows,error:showError}=await supabase.from("podcasts")
      .select("id,title,category,artwork_url").eq("status","published").in("id",ids);
    if(showError){showMessage("Published episodes were found, but show details could not be loaded.",true);return;}
    render(episodes,shows||[]);
  })().catch(()=>showMessage("The live episode catalog is temporarily unavailable.",true));
}
