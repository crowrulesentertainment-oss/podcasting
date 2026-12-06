import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-podcast-detail]");
if (root) {
  const make = (tag, cls, text) => { const el=document.createElement(tag); if(cls)el.className=cls; if(text!==undefined)el.textContent=String(text??""); return el; };
  const safeUrl = value => { try { const u=new URL(value); return u.protocol==="https:"?u.href:""; } catch { return ""; } };
  const audioUrl = value => { const url=safeUrl(value); return url && /\.(mp3|m4a|aac|wav|ogg|opus|webm|flac)(?:$)/i.test(new URL(url).pathname) ? url : ""; };
  const videoUrl = value => { const url=safeUrl(value); return url && /\.(mp4|webm|ogv)(?:$)/i.test(new URL(url).pathname) ? url : ""; };
  const formatDate = value => value ? new Intl.DateTimeFormat(undefined,{dateStyle:"medium"}).format(new Date(value)) : "";
  const id = new URLSearchParams(location.search).get("id");
  const error = message => root.replaceChildren(make("div","cr-load-error",message));
  if (!/^[0-9a-f-]{36}$/i.test(id || "")) error("This show link is missing a valid show identifier.");
  else (async () => {
    const {data:show,error:showError}=await supabase.from("podcasts")
      .select("id,title,category,subcategory,description,artwork_url,trailer_url,website_url,is_featured,is_live,author_name,language,show_format,is_crowrules_original,published_at")
      .eq("id",id).eq("status","published").maybeSingle();
    if(showError) throw showError;
    if(!show){error("This show is unavailable or is no longer published.");return;}
    const {data:episodes,error:episodeError}=await supabase.from("podcast_public_episodes")
      .select("id,podcast_id,title,description,episode_number,season_number,published_at,duration_seconds,audio_url,video_url,thumbnail_url,status,access_level")
      .eq("podcast_id",id).eq("status","published").not("published_at","is",null)
      .order("published_at",{ascending:false}).limit(100);
    if(episodeError) throw episodeError;
    document.title=`${show.title} — CrowRules Podcasting`;
    const hero=make("section","cr-detail-hero");
    const artUrl=safeUrl(show.artwork_url);
    if(artUrl){const img=make("img","cr-detail-art");img.src=artUrl;img.alt=`${show.title} artwork`;hero.append(img);}
    else hero.append(make("div","cr-detail-art cr-detail-art--empty","CROWRULES"));
    const copy=make("div","cr-detail-copy");
    const eyebrow=make("p","cr-eyebrow",show.category||"CrowRules Podcast");
    copy.append(eyebrow);
    const title=make("h1","",show.title);copy.append(title);
    if(show.author_name)copy.append(make("p","",`Hosted by ${show.author_name}`));
    copy.append(make("p","",show.description||"Explore episodes from this CrowRules show."));
    const actions=make("div","cr-detail-actions");
    if(safeUrl(show.website_url)){const link=make("a","cr-button cr-button--secondary","Show website ↗");link.href=safeUrl(show.website_url);link.target="_blank";link.rel="noopener noreferrer";actions.append(link);}
    if(safeUrl(show.trailer_url)){const link=make("a","cr-button cr-button--secondary","Show trailer ↗");link.href=safeUrl(show.trailer_url);link.target="_blank";link.rel="noopener noreferrer";actions.append(link);}
    copy.append(actions);hero.append(copy);
    const section=make("section","cr-section");
    const heading=make("div","cr-section-heading");const h=make("h2","","Latest episodes");heading.append(h,make("p","",`${episodes.length} published ${episodes.length===1?"episode":"episodes"}`));section.append(heading);
    const list=make("div","cr-episode-list");
    for(const ep of episodes){
      const row=make("article","cr-episode-row");
      const thumb=safeUrl(ep.thumbnail_url)||artUrl;
      if(thumb){const img=make("img","cr-episode-row__art");img.src=thumb;img.alt="";img.loading="lazy";row.append(img);}
      else row.append(make("div","cr-episode-row__art","CR"));
      const body=make("div","");
      const titleEl=make("h3","");
      const titleLink=make("a","",ep.title||"Untitled episode");titleLink.href=`episode.html?id=${encodeURIComponent(ep.id)}`;titleEl.append(titleLink);body.append(titleEl);
      const bits=[formatDate(ep.published_at),ep.duration_seconds?Math.floor(ep.duration_seconds/60)+" min":""].filter(Boolean);
      body.append(make("p","",bits.join(" · ")||"Published episode"));
      row.append(body);
      const controls=make("div","cr-episode-row__actions");
      const a=audioUrl(ep.audio_url),v=videoUrl(ep.video_url);
      if(a||v){const play=make("button","cr-button cr-button--primary","▶ Play");play.type="button";play.addEventListener("click",()=>window.CrowRulesPlayer?.enqueue({id:ep.id,title:ep.title,podcastTitle:show.title,artwork_url:thumb,audio_url:a,video_url:v}));controls.append(play);}
      const more=make("a","cr-button cr-button--quiet","Details");more.href=`episode.html?id=${encodeURIComponent(ep.id)}`;controls.append(more);
      row.append(controls);list.append(row);
    }
    if(!episodes.length)list.append(make("div","cr-empty-state","This show has no published episodes yet."));
    section.append(list);root.replaceChildren(hero,section);
  })().catch(errorValue=>{console.error("Podcast detail unavailable",errorValue);error("This show could not be loaded right now.");});
}
