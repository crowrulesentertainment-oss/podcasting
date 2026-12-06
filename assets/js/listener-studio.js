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
  let state = { saved: [], queue: [], history: [], playlists: [] };
  let sleepTimer = null;

  const readState = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        saved: Array.isArray(parsed.saved) ? parsed.saved.filter((id) => typeof id === "string") : [],
        queue: Array.isArray(parsed.queue) ? parsed.queue.filter((id) => typeof id === "string") : [],
        history: Array.isArray(parsed.history) ? parsed.history.filter((id) => typeof id === "string").slice(0, 30) : [],
        playlists: Array.isArray(parsed.playlists) ? parsed.playlists.filter((item) => item && typeof item.id === "string" && typeof item.name === "string").map((item) => ({ id: item.id, name: item.name.slice(0, 48), episodeIds: Array.isArray(item.episodeIds) ? item.episodeIds.filter((id) => typeof id === "string") : [] })) : []
      };
    } catch { return { saved: [], queue: [], history: [], playlists: [] }; }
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

  function episodeCard(episode, mode = "available", playlistId = "") {
    const card = node("article", "cr-listener-episode");
    const details = node("div", "cr-listener-episode__details");
    details.append(node("strong", "", episodeLabel(episode)));
    details.append(node("span", "cr-muted", episode.show_title || "CrowRules Podcasting"));
    if (episode.description) details.append(node("p", "cr-muted", episode.description));
    card.append(details);
    const actions = node("div", "cr-listener-episode__actions");
    if (mode !== "library") actions.append(actionButton(state.saved.includes(episode.id) ? "Saved" : "Save", "save", episode.id, state.saved.includes(episode.id)));
    if (mode === "queue") actions.append(actionButton("Remove", "remove-queue", episode.id));
    else if (mode === "playlist") {
      const remove = actionButton("Remove", "remove-playlist", episode.id);
      remove.dataset.playlistId = playlistId;
      actions.append(remove);
    } else actions.append(actionButton(state.queue.includes(episode.id) ? "Queued" : "Add to queue", "queue", episode.id, state.queue.includes(episode.id)));
    if (mode === "available") {
      const picker = node("select", "cr-input");
      picker.setAttribute("aria-label", "Choose a playlist for " + episodeLabel(episode));
      picker.dataset.playlistForEpisode = episode.id;
      picker.append(new Option("Add to playlist…", ""));
      state.playlists.forEach((playlist) => picker.add(new Option(playlist.name, playlist.id)));
      picker.disabled = !state.playlists.length;
      actions.append(picker);
      const add = actionButton("Add", "add-playlist", episode.id, !state.playlists.length);
      actions.append(add);
    }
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
  function renderPlaylists() {
    const target = $("[data-listener-playlists]");
    if (!target) return;
    target.replaceChildren();
    if (!state.playlists.length) {
      target.append(node("p", "cr-muted", "Create a playlist to collect episodes by mood, topic or occasion."));
      return;
    }
    state.playlists.forEach((playlist) => {
      const panel = node("section", "cr-listener-playlist");
      const heading = node("div", "cr-listener-playlist__heading");
      heading.append(node("h3", "", playlist.name));
      const remove = actionButton("Delete playlist", "delete-playlist", "");
      remove.dataset.playlistId = playlist.id;
      heading.append(remove);
      panel.append(heading);
      const list = node("div", "cr-listener-list");
      const rows = playlist.episodeIds.map(getEpisode).filter(Boolean);
      if (!rows.length) list.append(node("p", "cr-muted", "No episodes in this playlist yet."));
      rows.forEach((episode) => list.append(episodeCard(episode, "playlist", playlist.id)));
      panel.append(list);
      target.append(panel);
    });
  }
  function renderQueue() {
    queueList.replaceChildren();
    const rows = state.queue.map(getEpisode).filter(Boolean);
    if (!rows.length) {
      queueList.append(node("p", "cr-muted", "Your listening queue is empty."));
      return;
    }
    rows.forEach((episode, index) => {
      const card = episodeCard(episode, "queue");
      const actions = card.querySelector(".cr-listener-episode__actions");
      const up = actionButton("Move up", "move-queue-up", episode.id, index === 0);
      up.setAttribute("aria-label", "Move " + episodeLabel(episode) + " earlier in queue");
      const down = actionButton("Move down", "move-queue-down", episode.id, index === rows.length - 1);
      down.setAttribute("aria-label", "Move " + episodeLabel(episode) + " later in queue");
      actions.insertBefore(up, actions.firstChild);
      actions.insertBefore(down, actions.children[1] || null);
      card.setAttribute("aria-label", "Queue position " + (index + 1) + ": " + episodeLabel(episode));
      queueList.append(card);
    });
  }
  function renderAll() {
    renderAvailable();
    renderList(library, state.saved, "Your saved episodes will appear here.", "library");
    renderQueue();
    renderList(historyList, state.history, "Episodes you play will appear here.", "history");
    renderPlaylists();
  }
  async function playEpisode(id) {
    const episode = getEpisode(id);
    if (!episode || !supabase) { announce("Playback is temporarily unavailable.", true); return false; }
    const button = root.querySelector('[data-action="play"][data-episode-id="' + CSS.escape(id) + '"]');
    if (button) { button.disabled = true; button.textContent = "Preparing…"; }
    try {
      const { data, error } = await supabase.functions.invoke("podcast-episode-playback", { body: { episode_id: id } });
      if (error) throw error;
      if (!data?.url || !/^https:\/\//i.test(data.url)) throw new Error(data?.error || "No playable audio is available.");
      state.history = [id, ...state.history.filter((item) => item !== id)].slice(0, 30);
      persist();
      window.dispatchEvent(new CustomEvent("cr:play-public-episode", { detail: { url: data.url, title: episodeLabel(episode) } }));
      announce("Now playing: " + episodeLabel(episode));
      return true;
    } catch (error) {
      announce(error?.message || "This episode cannot be played right now.", true);
      return false;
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
    } else if (action === "add-playlist") {
      const picker = root.querySelector('[data-playlist-for-episode="' + CSS.escape(episodeId) + '"]');
      const playlist = state.playlists.find((item) => item.id === picker?.value);
      if (!playlist) return announce("Choose a playlist first.", true);
      if (!playlist.episodeIds.includes(episodeId)) playlist.episodeIds.push(episodeId);
      announce("Added to " + playlist.name + ".");
      persist();
    } else if (action === "delete-playlist") {
      state.playlists = state.playlists.filter((item) => item.id !== button.dataset.playlistId);
      announce("Playlist deleted.");
      persist();
    } else if (action === "remove-playlist") {
      const playlist = state.playlists.find((item) => item.id === button.dataset.playlistId);
      if (playlist) playlist.episodeIds = playlist.episodeIds.filter((id) => id !== episodeId);
      persist();
    } else if (action === "remove-queue") {
      state.queue = state.queue.filter((id) => id !== episodeId);
      announce("Removed from your listening queue.");
      persist();
    } else if (action === "move-queue-up" || action === "move-queue-down") {
      const index = state.queue.indexOf(episodeId);
      const nextIndex = index + (action === "move-queue-up" ? -1 : 1);
      if (index < 0 || nextIndex < 0 || nextIndex >= state.queue.length) return;
      [state.queue[index], state.queue[nextIndex]] = [state.queue[nextIndex], state.queue[index]];
      announce("Listening queue reordered.");
      persist();
    } else if (action === "play") playEpisode(episodeId);
    else if (action === "play-next") playNextFromQueue();
  });
  $("[data-listener-playlist-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("[data-listener-playlist-name]");
    const name = input?.value.trim().slice(0, 48);
    if (!name) return announce("Enter a playlist name first.", true);
    const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "playlist-" + Date.now();
    state.playlists.unshift({ id, name, episodeIds: [] });
    input.value = "";
    announce("Playlist created.");
    persist();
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
  const playNextFromQueue = async () => {
    const next = state.queue[0];
    if (!next) return announce("Your queue is empty.");
    const started = await playEpisode(next);
    if (started && state.queue[0] === next) {
      state.queue = state.queue.slice(1);
      persist();
    }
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
        state.playlists.forEach((playlist) => { playlist.episodeIds = playlist.episodeIds.filter((id) => getEpisode(id)); });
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
