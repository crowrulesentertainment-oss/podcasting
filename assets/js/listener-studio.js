import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-listener-studio]");
if (root) {
  const $ = (selector) => root.querySelector(selector);
  const status = $("[data-listener-status]");
  const available = $("[data-listener-available]");
  const library = $("[data-listener-library]");
  const queueList = $("[data-listener-queue]");
  const historyList = $("[data-listener-history]");
  const search = $("[data-listener-search]");
  const STORAGE_KEY = "cr.listener-studio.v1";
  let episodes = [];
  let state = { saved: [], queue: [], history: [] };
  let currentEpisodeId = null;
  let sleepTimer = null;

  const readState = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        saved: Array.isArray(parsed.saved) ? parsed.saved.filter((id) => typeof id === "string") : [],
        queue: Array.isArray(parsed.queue) ? parsed.queue.filter((id) => typeof id === "string") : [],
        history: Array.isArray(parsed.history) ? parsed.history.filter((id) => typeof id === "string").slice(0, 30) : []
      };
    } catch { return { saved: [], queue: [], history: [] }; }
  };
  const persist = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch { announce("Your browser couldn't save changes. Check its local storage settings.", true); }
    renderAll();
  };
  const announce = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = String(error);
  };
  const node = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  };
  const getEpisode = (id) => episodes.find((episode) => episode.id === id);
  const episodeLabel = (episode) => episode ? episode.title || "Untitled episode" : "Unavailable episode";

  function episodeCard(episode, mode = "available") {
    const card = node("article", "cr-listener-episode");
    const details = node("div", "cr-listener-episode__details");
    details.append(node("strong", "", episodeLabel(episode)));
    details.append(node("span", "cr-muted", episode.show_title || "CrowRules Podcasting"));
    if (episode.description) details.append(node("p", "cr-muted", episode.description));
    card.append(details);
    const actions = node("div", "cr-listener-episode__actions");
    if (mode !== "library") actions.append(actionButton(state.saved.includes(episode.id) ? "Saved" : "Save", "save", episode.id, state.saved.includes(episode.id)));
    if (mode === "queue") actions.append(actionButton("Remove", "remove-queue", episode.id));
    else actions.append(actionButton(state.queue.includes(episode.id) ? "Queued" : "Add to queue", "queue", episode.id, state.queue.includes(episode.id)));
    actions.append(actionButton("Play", "play", episode.id));
    card.append(actions);
    return card;
  }
  function actionButton(label, action, id, disabled = false) {
    const button = node("button", "cr-button cr-button--secondary", label);
    button.type = "button";
    button.dataset.action = action;
    button.dataset.episodeId = id;
    button.disabled = disabled;
    return button;
  }
  function renderList(target, ids, empty, mode) {
    target.replaceChildren();
    const rows = ids.map(getEpisode).filter(Boolean);
    if (!rows.length) { target.append(node("p", "cr-muted", empty)); return; }
    rows.forEach((episode) => target.append(episodeCard(episode, mode)));
  }
  function renderAvailable() {
    if (!available) return;
    const term = (search?.value || "").trim().toLowerCase();
    const rows = episodes.filter((episode) => !term ||
      [episode.title, episode.description, episode.show_title, episode.show_notes]
        .some((value) => String(value || "").toLowerCase().includes(term)));
    available.replaceChildren();
    if (!rows.length) { available.append(node("p", "cr-muted", "No episodes match your search.")); return; }
    rows.forEach((episode) => available.append(episodeCard(episode)));
  }
  function renderAll() {
    renderAvailable();
    renderList(library, state.saved, "Your saved episodes will appear here.", "library");
    renderList(queueList, state.queue, "Your listening queue is empty.", "queue");
    renderList(historyList, state.history, "Episodes you play will appear here.", "history");
  }
  async function playEpisode(id) {
    const episode = getEpisode(id);
    if (!episode || !supabase) return announce("Playback is temporarily unavailable.", true);
    const button = root.querySelector('[data-action="play"][data-episode-id="' + CSS.escape(id) + '"]');
    if (button) { button.disabled = true; button.textContent = "Preparing…"; }
    try {
      const { data, error } = await supabase.functions.invoke("podcast-episode-playback", { body: { episode_id: id } });
      if (error) throw error;
      if (!data?.url || !/^https:\/\//i.test(data.url)) throw new Error(data?.error || "No playable audio is available.");
      currentEpisodeId = id;
      state.history = [id, ...state.history.filter((item) => item !== id)].slice(0, 30);
      persist();
      window.dispatchEvent(new CustomEvent("cr:play-public-episode", { detail: { url: data.url, title: episodeLabel(episode) } }));
      announce("Now playing: " + episodeLabel(episode));
    } catch (error) {
      announce(error?.message || "This episode cannot be played right now.", true);
    } finally {
      if (button) { button.disabled = false; button.textContent = "Play"; }
    }
  }

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const { action, episodeId } = button.dataset;
    if (action === "save") {
      state.saved = state.saved.includes(episodeId) ? state.saved.filter((id) => id !== episodeId) : [episodeId, ...state.saved];
      announce(state.saved.includes(episodeId) ? "Episode saved to your library." : "Episode removed from your library.");
      persist();
    } else if (action === "queue") {
      if (!state.queue.includes(episodeId)) state.queue.push(episodeId);
      announce("Added to your listening queue.");
      persist();
    } else if (action === "remove-queue") {
      state.queue = state.queue.filter((id) => id !== episodeId);
      persist();
    } else if (action === "play") playEpisode(episodeId);
    else if (action === "play-next") {
      const next = state.queue[0];
      if (next) {
        state.queue = state.queue.slice(1);
        persist();
        playEpisode(next);
      }
    }
  });
  search?.addEventListener("input", renderAvailable);
  $("[data-listener-speed]")?.addEventListener("change", (event) => {
    const audio = document.querySelector("[data-audio-dock] audio");
    if (audio) audio.playbackRate = Number(event.target.value) || 1;
    announce("Playback speed set to " + event.target.value + "×.");
  });
  $("[data-listener-sleep]")?.addEventListener("change", (event) => {
    if (sleepTimer) clearTimeout(sleepTimer);
    const minutes = Number(event.target.value);
    if (!minutes) { announce("Sleep timer is off."); return; }
    sleepTimer = setTimeout(() => {
      const audio = document.querySelector("[data-audio-dock] audio");
      audio?.pause();
      announce("Sleep timer ended playback.");
    }, minutes * 60 * 1000);
    announce("Sleep timer set for " + minutes + " minutes.");
  });
  const playNextFromQueue = () => {
    const next = state.queue[0];
    if (!next) return announce("Your queue is empty.");
    state.queue = state.queue.slice(1);
    persist();
    playEpisode(next);
  };
  $("[data-listener-play-next]")?.addEventListener("click", playNextFromQueue);
  window.addEventListener("cr:player-ended", () => {
    if (state.queue.length) playNextFromQueue();
    else announce("Episode finished. Your queue is empty.");
  });
  $("[data-listener-clear-queue]")?.addEventListener("click", () => {
    state.queue = [];
    persist();
    announce("Queue cleared.");
  });

  state = readState();
  if (!supabase) {
    announce("The catalog is unavailable. Check the public Supabase configuration.", true);
  } else {
    (async () => {
      try {
        const { data: shows, error: showError } = await supabase.from("podcasts")
          .select("id,title,status").eq("status", "published").limit(48);
        if (showError) throw showError;
        const ids = (shows || []).map((show) => show.id);
        if (ids.length) {
          const { data, error } = await supabase.from("podcast_episodes")
            .select("id,podcast_id,title,description,show_notes,published_at,duration_seconds,status,is_published,is_active,access_level")
            .in("podcast_id", ids).eq("status", "published").eq("is_published", true)
            .eq("is_active", true).eq("access_level", "free")
            .order("published_at", { ascending: false, nullsFirst: false }).limit(60);
          if (error) throw error;
          const names = new Map((shows || []).map((show) => [show.id, show.title]));
          episodes = (data || []).map((episode) => ({ ...episode, show_title: names.get(episode.podcast_id) || "Podcast" }));
        }
        state.saved = state.saved.filter((id) => getEpisode(id));
        state.queue = state.queue.filter((id) => getEpisode(id));
        state.history = state.history.filter((id) => getEpisode(id));
        persist();
        announce("Loaded " + episodes.length + " free episodes. Your library and queue are saved in this browser.");
      } catch (error) {
        console.error("Listener Studio catalog load failed:", error);
        announce("We couldn't load episodes. Please try again later.", true);
        renderAll();
      }
    })();
  }
  renderAll();
}
