(() => {
  const menuButton = document.getElementById("menuToggle");
  const nav = document.getElementById("mainNav");
  menuButton?.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menuButton.setAttribute("aria-expanded", String(open));
  });

  // Persistent audio dock. Pages can start playback by dispatching:
  // window.dispatchEvent(new CustomEvent("cr:play", {detail:{src,title,show}}))
  const audio = document.getElementById("globalAudio");
  const dock = document.getElementById("audioDock");
  if (!audio || !dock) return;
  const playButton = document.getElementById("audioPlay");
  const seek = document.getElementById("audioSeek");
  const title = document.getElementById("dockTitle");
  const show = document.getElementById("dockShow");
  const current = document.getElementById("audioTime");
  const duration = document.getElementById("audioDuration");
  const fmt = (n) => Number.isFinite(n) ? new Date(n * 1000).toISOString().slice(14, 19) : "00:00";
  const render = () => {
    current.textContent = fmt(audio.currentTime);
    duration.textContent = fmt(audio.duration);
    seek.value = audio.duration ? String(audio.currentTime / audio.duration * 100) : "0";
    playButton.textContent = audio.paused ? "▶" : "Ⅱ";
  };
  window.addEventListener("cr:play", async (event) => {
    const data = event.detail || {};
    if (!data.src) return;
    if (audio.src !== new URL(data.src, location.href).href) audio.src = data.src;
    title.textContent = data.title || "Now playing";
    show.textContent = data.show || "CrowRules Podcasting";
    dock.hidden = false;
    try { await audio.play(); } catch (error) { console.warn("Playback needs a user gesture or valid audio source.", error); }
    render();
  });
  playButton.addEventListener("click", () => audio.paused ? audio.play().catch(console.warn) : audio.pause());
  seek.addEventListener("input", () => { if (audio.duration) audio.currentTime = Number(seek.value) / 100 * audio.duration; });
  audio.addEventListener("timeupdate", render);
  audio.addEventListener("play", render);
  audio.addEventListener("pause", render);
  audio.addEventListener("loadedmetadata", render);
  document.getElementById("dockClose")?.addEventListener("click", () => { audio.pause(); audio.removeAttribute("src"); audio.load(); dock.hidden = true; });
})();