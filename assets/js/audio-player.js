const STORAGE_KEY = "cr-podcast-player-v1";
const isHttps = value => {
  try { const url = new URL(value); return url.protocol === "https:"; } catch { return false; }
};
const formatTime = seconds => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

let playerApi = null;

export function mountPlayer() {
  if (playerApi) return playerApi;
  const root = document.createElement("aside");
  root.className = "cr-player-dock";
  root.setAttribute("aria-label", "CrowRules media player");
  root.hidden = true;
  root.innerHTML = `
    <div class="cr-player-dock__media" data-player-video-wrap hidden><video class="cr-player-dock__video" playsinline controls preload="none" data-player-video></video></div>
    <div class="cr-player-dock__track"><img class="cr-player-dock__art" data-player-art alt="" hidden><div class="cr-player-dock__copy"><p class="cr-player-dock__title" data-player-title>Nothing playing</p><span class="cr-player-dock__artist" data-player-artist>Choose an episode to listen</span></div></div>
    <div class="cr-player-dock__main">
      <div class="cr-player-dock__controls">
        <button type="button" data-player-prev aria-label="Previous episode" title="Previous">|◀</button>
        <button type="button" data-player-play aria-label="Play" title="Play">▶</button>
        <button type="button" data-player-next aria-label="Next episode" title="Next">▶|</button>
        <button type="button" data-player-video-toggle hidden aria-label="Show video" title="Show video">▣</button>
        <button type="button" data-player-queue-toggle aria-expanded="false" aria-controls="cr-player-queue">Queue <span data-player-queue-count>0</span></button>
      </div>
      <div class="cr-player-dock__progress"><span data-player-current>0:00</span><input type="range" min="0" max="1000" value="0" data-player-seek aria-label="Seek"><span data-player-duration>0:00</span></div>
    </div>
    <div class="cr-player-dock__extras"><label class="cr-player-speed">Speed <select data-player-speed aria-label="Playback speed"><option>0.75</option><option selected>1</option><option>1.25</option><option>1.5</option><option>1.75</option><option>2</option></select></label><label class="cr-player-sleep">Sleep timer <select data-player-sleep aria-label="Sleep timer"><option value="0">Off</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option><option value="episode">End of episode</option></select></label><span class="cr-player-session" data-player-session aria-live="polite">Session 0 min</span><button type="button" data-player-session-reset>Reset session</button><button type="button" class="cr-player-close" data-player-close aria-label="Hide player">×</button></div>
    <audio preload="none" data-player-audio></audio>
    <section class="cr-player-queue" id="cr-player-queue" data-player-queue hidden aria-label="Playback queue"><div class="cr-player-queue__heading"><strong>Up next</strong><button type="button" data-player-queue-clear>Clear upcoming</button></div><ol data-player-queue-list></ol></section>
    <p class="cr-player-dock__status" data-player-status role="status" aria-live="polite"></p>`;
  document.body.append(root);

  const audio = root.querySelector("[data-player-audio]");
  const video = root.querySelector("[data-player-video]");
  const videoWrap = root.querySelector("[data-player-video-wrap]");
  const title = root.querySelector("[data-player-title]");
  const artist = root.querySelector("[data-player-artist]");
  const art = root.querySelector("[data-player-art]");
  const playButton = root.querySelector("[data-player-play]");
  const seek = root.querySelector("[data-player-seek]");
  const current = root.querySelector("[data-player-current]");
  const duration = root.querySelector("[data-player-duration]");
  const status = root.querySelector("[data-player-status]");
  const videoToggle = root.querySelector("[data-player-video-toggle]");
  const queuePanel = root.querySelector("[data-player-queue]");
  const queueList = root.querySelector("[data-player-queue-list]");
  const queueCount = root.querySelector("[data-player-queue-count]");
  let queue = [];
  let index = 0;
  let activeMedia = audio;
  let resumeAt = 0;
  let sleepTimerId = null;
  let sleepCountdownId = null;
  let sleepDeadline = 0;
  let sleepMode = "off";
  let lastMediaTime = null;
  const sleepSelect = root.querySelector("[data-player-sleep]");
  const sessionLabel = root.querySelector("[data-player-session]");
  const sessionStorageKey = "cr-listener-session-seconds-v1";
  let sessionSeconds = 0;
  try { sessionSeconds = Math.max(0, Number(sessionStorage.getItem(sessionStorageKey)) || 0); } catch {}
  const formatSession = value => { const mins = Math.floor(value / 60); return "Session " + (mins >= 60 ? Math.floor(mins / 60) + " hr " + mins % 60 + " min" : mins + " min"); };
  const renderSession = () => { sessionLabel.textContent = formatSession(sessionSeconds); };
  renderSession();
  const clearSleepTimer = () => { if (sleepTimerId) clearTimeout(sleepTimerId); if (sleepCountdownId) clearInterval(sleepCountdownId); sleepTimerId = null; sleepCountdownId = null; sleepDeadline = 0; sleepMode = "off"; sleepSelect.value = "0"; };
  const armSleepTimer = value => { clearSleepTimer(); if (value === "episode") { sleepMode = "episode"; setStatus("Playback will stop when this episode ends."); return; } const minutes = Number(value); if (!Number.isFinite(minutes) || minutes <= 0) { setStatus("Sleep timer is off."); return; } sleepMode = "countdown"; sleepDeadline = Date.now() + minutes * 60000; const update = () => { const remaining = Math.max(0, Math.ceil((sleepDeadline - Date.now()) / 60000)); if (remaining > 0) setStatus("Sleep timer: " + remaining + " min remaining."); }; update(); sleepCountdownId = setInterval(update, 15000); sleepTimerId = setTimeout(() => { activeMedia.pause(); clearSleepTimer(); setStatus("Sleep timer finished. Playback paused."); }, minutes * 60000); };

  const renderQueue = () => {
    queueList.replaceChildren();
    queueCount.textContent = String(Math.max(0, queue.length - (queue[index] ? 1 : 0)));
    queue.forEach((track, position) => {
      const item = document.createElement("li");
      item.className = position === index ? "is-current" : "";
      const label = document.createElement("span");
      label.textContent = (position === index ? "Now playing: " : "") + (track.title || "Untitled episode");
      const controls = document.createElement("span");
      controls.className = "cr-player-queue__actions";
      if (position !== index) {
        const up = document.createElement("button"); up.type = "button"; up.textContent = "↑"; up.setAttribute("aria-label", "Move " + (track.title || "episode") + " earlier"); up.disabled = position <= index + 1;
        up.addEventListener("click", () => moveQueueItem(position, position - 1)); controls.append(up);
        const down = document.createElement("button"); down.type = "button"; down.textContent = "↓"; down.setAttribute("aria-label", "Move " + (track.title || "episode") + " later"); down.disabled = position >= queue.length - 1;
        down.addEventListener("click", () => moveQueueItem(position, position + 1)); controls.append(down);
        const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Remove"; remove.addEventListener("click", () => removeQueueItem(position)); controls.append(remove);
      }
      item.append(label, controls); queueList.append(item);
    });
  };
  const moveQueueItem = (from, to) => {
    if (from <= index || to <= index || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return;
    const [item] = queue.splice(from, 1); queue.splice(to, 0, item); renderQueue(); persist();
  };
  const removeQueueItem = position => {
    if (position <= index || position >= queue.length) return;
    queue.splice(position, 1); renderQueue(); persist();
  };
  const persist = () => {
    const track = queue[index];
    if (!track) return;
    try {
      const preferences = JSON.parse(localStorage.getItem("cr-listener-preferences-v1") || "{}");
      if (preferences.rememberQueue !== false) {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
          queue, index, currentTime: activeMedia.currentTime || 0,
          title: track.title, podcastTitle: track.podcastTitle
        }));
      } else {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch { /* Storage may be unavailable; playback remains usable. */ }
    renderQueue();
    document.dispatchEvent(new CustomEvent("cr:player-progress", { detail: {
      track: { ...track }, currentTime: Number(activeMedia.currentTime) || 0,
      duration: Number(activeMedia.duration) || 0
    }}));
  };
  const setStatus = message => { status.textContent = message || ""; };
  const selectMedia = (kind, shouldPlay = false) => {
    const track = queue[index];
    if (!track) return;
    const isVideo = kind === "video" && isHttps(track.video_url);
    const nextMedia = isVideo ? video : audio;
    if (activeMedia !== nextMedia) activeMedia.pause();
    activeMedia = nextMedia;
    videoWrap.hidden = !isVideo;
    const url = isVideo ? track.video_url : track.audio_url;
    if (!isHttps(url)) {
      setStatus("This episode does not have a public media stream available.");
      return;
    }
    if (activeMedia.dataset.source !== url) {
      activeMedia.pause();
      activeMedia.src = url;
      activeMedia.dataset.source = url;
      activeMedia.load();
      if (resumeAt > 0) {
        activeMedia.addEventListener("loadedmetadata", () => {
          try { activeMedia.currentTime = Math.min(resumeAt, activeMedia.duration || resumeAt); } catch {}
          resumeAt = 0;
        }, { once: true });
      }
    }
    if (shouldPlay) {
      activeMedia.play().then(() => setStatus("")).catch(() => setStatus("Playback was blocked. Press play to start."));
    }
    videoToggle.hidden = !(isHttps(track.video_url) && isHttps(track.audio_url));
    videoToggle.setAttribute("aria-pressed", String(isVideo));
    persist();
  };
  const renderTrack = () => {
    const track = queue[index];
    if (!track) return;
    root.hidden = false;
    title.textContent = track.title || "Untitled episode";
    artist.textContent = track.podcastTitle || "CrowRules Podcasting";
    if (isHttps(track.artwork_url)) { art.src = track.artwork_url; art.hidden = false; }
    else { art.removeAttribute("src"); art.hidden = true; }
    playButton.textContent = "▶";
    playButton.setAttribute("aria-label", "Play");
    const kind = isHttps(track.audio_url) ? "audio" : "video";
    selectMedia(kind, false);
    persist();
  };
  const setQueue = (items, startIndex = 0, shouldPlay = true, startAt = 0) => {
    queue = (Array.isArray(items) ? items : []).filter(item => item && (isHttps(item.audio_url) || isHttps(item.video_url)));
    index = Math.max(0, Math.min(startIndex, queue.length - 1));
    resumeAt = Math.max(0, Number(startAt) || 0);
    if (!queue.length) return;
    audio.removeAttribute("src"); audio.dataset.source = "";
    video.removeAttribute("src"); video.dataset.source = "";
    renderTrack();
    selectMedia(isHttps(queue[index].audio_url) ? "audio" : "video", shouldPlay);
  };

  root.querySelector("[data-player-play]").addEventListener("click", () => {
    if (!queue[index]) return;
    if (!activeMedia.src) {
      selectMedia(isHttps(queue[index].audio_url) ? "audio" : "video", true);
      return;
    }
    if (activeMedia.paused) activeMedia.play().then(() => setStatus("")).catch(() => setStatus("Playback could not start."));
    else activeMedia.pause();
  });
  root.querySelector("[data-player-next]").addEventListener("click", () => { if (index < queue.length - 1) { index++; resumeAt = 0; renderTrack(); selectMedia(isHttps(queue[index].audio_url) ? "audio" : "video", true); } });
  root.querySelector("[data-player-prev]").addEventListener("click", () => {
    if (activeMedia.currentTime > 5) { activeMedia.currentTime = 0; return; }
    if (index > 0) { index--; resumeAt = 0; renderTrack(); selectMedia(isHttps(queue[index].audio_url) ? "audio" : "video", true); }
  });
  videoToggle.addEventListener("click", () => selectMedia(activeMedia === video ? "audio" : "video", true));
  root.querySelector("[data-player-queue-toggle]").addEventListener("click", event => { queuePanel.hidden = !queuePanel.hidden; event.currentTarget.setAttribute("aria-expanded", String(!queuePanel.hidden)); });
  root.querySelector("[data-player-queue-clear]").addEventListener("click", () => { queue = queue.slice(0, index + 1); renderQueue(); persist(); setStatus("Upcoming queue cleared."); });
  const speedSelect = root.querySelector("[data-player-speed]");
  try { const prefs = JSON.parse(localStorage.getItem("cr-listener-preferences-v1") || "{}"); const speed = String(prefs.playbackSpeed || "1"); if ([...speedSelect.options].some(option => option.value === speed || option.textContent === speed)) speedSelect.value = speed; } catch {}
  audio.playbackRate = Number(speedSelect.value); video.playbackRate = Number(speedSelect.value);
  speedSelect.addEventListener("change", event => { const speed = Number(event.target.value); audio.playbackRate = speed; video.playbackRate = speed; try { const prefs = JSON.parse(localStorage.getItem("cr-listener-preferences-v1") || "{}"); prefs.playbackSpeed = speed; localStorage.setItem("cr-listener-preferences-v1", JSON.stringify(prefs)); } catch {} });
  sleepSelect.addEventListener("change", event => armSleepTimer(event.target.value));
  root.querySelector("[data-player-session-reset]").addEventListener("click", () => { sessionSeconds = 0; try { sessionStorage.setItem(sessionStorageKey, "0"); } catch {} renderSession(); setStatus("Listening session counter reset."); });
  root.querySelector("[data-player-close]").addEventListener("click", () => { persist(); activeMedia.pause(); root.hidden = true; });
  seek.addEventListener("input", () => { if (Number.isFinite(activeMedia.duration)) activeMedia.currentTime = (Number(seek.value) / 1000) * activeMedia.duration; });
  for (const media of [audio, video]) {
    media.addEventListener("timeupdate", () => {
      if (media !== activeMedia) return;
      const now = Number(media.currentTime) || 0;
      if (lastMediaTime !== null) { const elapsed = now - lastMediaTime; if (elapsed > 0 && elapsed <= 3 && !media.paused) { sessionSeconds += elapsed; try { sessionStorage.setItem(sessionStorageKey, String(Math.floor(sessionSeconds))); } catch {} renderSession(); } }
      lastMediaTime = now;
      current.textContent = formatTime(media.currentTime);
      duration.textContent = formatTime(media.duration);
      if (Number.isFinite(media.duration) && media.duration > 0) seek.value = String(Math.round(media.currentTime / media.duration * 1000));
      persist();
    });
    media.addEventListener("seeking", () => { if (media === activeMedia) lastMediaTime = Number(media.currentTime) || 0; });
    media.addEventListener("play", () => { lastMediaTime = Number(media.currentTime) || 0; playButton.textContent = "Ⅱ"; playButton.setAttribute("aria-label", "Pause"); setStatus(""); });
    media.addEventListener("pause", () => { if (media === activeMedia) { playButton.textContent = "▶"; playButton.setAttribute("aria-label", "Play"); persist(); } });
    media.addEventListener("ended", () => { if (media !== activeMedia) return; lastMediaTime = null; if (sleepMode === "episode") { clearSleepTimer(); setStatus("Episode finished. Sleep timer stopped playback."); return; } if (index < queue.length - 1) { index++; renderTrack(); selectMedia(isHttps(queue[index].audio_url) ? "audio" : "video", true); } else { setStatus("Listening queue finished."); } });
    media.addEventListener("error", () => { if (media === activeMedia) setStatus("This media could not be loaded. The episode may no longer be available."); });
  }

  try {
    const preferences = JSON.parse(localStorage.getItem("cr-listener-preferences-v1") || "{}");
    const saved = preferences.rememberQueue === false ? null : JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    if (saved && Array.isArray(saved.queue) && saved.queue.length) {
      queue = saved.queue.filter(item => item && (isHttps(item.audio_url) || isHttps(item.video_url)));
      index = Math.min(Number(saved.index) || 0, queue.length - 1);
      resumeAt = Math.max(0, Number(saved.currentTime) || 0);
      if (queue.length) { renderTrack(); setStatus("Ready to resume your previous episode."); }
    }
  } catch { /* Ignore malformed or unavailable session storage. */ }
  window.addEventListener("pagehide", persist);
  playerApi = { play: (track, startAt = 0) => setQueue([track], 0, true, startAt), addToQueue: track => {
    if (!track || (!isHttps(track.audio_url) && !isHttps(track.video_url))) return false;
    if (queue.some(item => item.id === track.id)) { setStatus("That episode is already in your queue."); return false; }
    queue.push(track); renderQueue(); persist(); setStatus("Added to your queue."); return true;
  }, playNext: track => {
    if (!track || (!isHttps(track.audio_url) && !isHttps(track.video_url))) return false;
    if (queue.some(item => item.id === track.id)) { setStatus("That episode is already in your queue."); return false; }
    queue.splice(Math.min(index + 1, queue.length), 0, track); renderQueue(); persist(); setStatus("Added to play next."); return true;
  }, getQueue: () => ({ items: queue.map(item => ({...item})), currentIndex: index }), enqueue: track => {
    const existing = queue.findIndex(item => item.id === track.id);
    if (existing >= 0) { index = existing; renderTrack(); selectMedia(isHttps(track.audio_url) ? "audio" : "video", true); return; }
    queue.push(track); index = queue.length - 1; renderTrack(); selectMedia(isHttps(track.audio_url) ? "audio" : "video", true);
  }, setQueue };
  window.CrowRulesPlayer = playerApi;
  return playerApi;
}