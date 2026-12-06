import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-live-catalog]");
if (root) {
  const node = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = String(text ?? "");
    return element;
  };
  const safeImage = value => {
    try { const url = new URL(value); return url.protocol === "https:" ? url.href : ""; } catch { return ""; }
  };
  const duration = value => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? `${Math.floor(n / 60)} min` : "Episode";
  };
  const showMessage = (message, error = false) => {
    root.replaceChildren(node("p", error ? "cr-catalog-message is-error" : "cr-catalog-message", message));
  };
  const render = (episodes, shows) => {
    const byId = new Map(shows.map(show => [show.id, show]));
    const grid = node("div", "cr-live-catalog__grid");
    for (const episode of episodes) {
      const show = byId.get(episode.podcast_id) || {};
      const card = node("article", "cr-live-episode");
      const imageUrl = safeImage(episode.thumbnail_url || show.artwork_url);
      if (imageUrl) {
        const image = node("img", "cr-live-episode__art");
        image.src = imageUrl; image.alt = ""; image.loading = "lazy";
        card.append(image);
      } else card.append(node("div", "cr-live-episode__art cr-live-episode__art--empty", "CR"));
      const body = node("div", "cr-live-episode__body");
      body.append(node("span", "cr-live-episode__meta", `${show.category || "Podcast"} · ${duration(episode.duration_seconds)}`));
      body.append(node("h3", "cr-live-episode__title", episode.title || "Untitled episode"));
      body.append(node("p", "cr-live-episode__show", show.title || "CrowRules Podcast"));
      body.append(node("p", "cr-live-episode__description", episode.description || "A new episode from the CrowRules network."));
      const controls = node("div", "cr-live-episode__actions");
      const track = {
        id: episode.id, title: episode.title, podcastTitle: show.title || "CrowRules Podcast",
        artwork_url: imageUrl, audio_url: safeImage(episode.audio_url), video_url: safeImage(episode.video_url)
      };
      if (track.audio_url || track.video_url) {
        const play = node("button", "cr-button cr-button--primary", "▶ Listen");
        play.type = "button";
        play.addEventListener("click", () => {
          if (window.CrowRulesPlayer) window.CrowRulesPlayer.enqueue(track);
          else showMessage("The player is still initializing. Please try again.");
        });
        controls.append(play);
      } else controls.append(node("span", "cr-live-episode__locked", "Details only"));
      body.append(controls);
      card.append(body);
      grid.append(card);
    }
    root.replaceChildren(grid);
  };

  showMessage("Loading published episodes…");
  (async () => {
    const { data: episodes, error: episodeError } = await supabase
      .from("podcast_public_episodes")
      .select("id,podcast_id,title,description,episode_number,season_number,published_at,duration_seconds,audio_url,video_url,thumbnail_url,is_explicit,access_level,status")
      .eq("status", "published")
      .not("published_at", "is", null)
      .order("published_at", { ascending: false })
      .limit(8);
    if (episodeError) { showMessage("The live episode catalog is temporarily unavailable. Browse the network introduction above.", true); return; }
    if (!episodes?.length) { showMessage("No public episodes are published yet. Check back as creators bring their shows to the network."); return; }
    const ids = [...new Set(episodes.map(item => item.podcast_id).filter(Boolean))];
    const { data: shows, error: showError } = await supabase
      .from("podcasts")
      .select("id,title,category,artwork_url,author_name")
      .eq("status", "published")
      .in("id", ids);
    if (showError) { showMessage("Published episodes were found, but show details could not be loaded.", true); return; }
    render(episodes, shows || []);
  })().catch(() => showMessage("The live episode catalog is temporarily unavailable.", true));
}