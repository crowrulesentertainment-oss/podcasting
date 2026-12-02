(() => {
  const intro = document.getElementById("crIntro");
  const shell = document.getElementById("siteShell");
  if (!intro || !shell) return;
  const video = document.getElementById("introVideo");
  const skip = document.getElementById("skipIntro");
  const sound = document.getElementById("introSound");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let completed = false;
  const INTRO_DURATION_SECONDS = 12;
  const finish = () => {
    if (completed) return;
    completed = true;
    if (video) { video.pause(); video.removeAttribute("src"); }
    intro.classList.add("is-done");
    shell.classList.add("is-visible");
    window.setTimeout(() => intro.remove(), 850);
  };
  if (reduced) { finish(); return; }
  shell.classList.add("is-visible");
  skip?.addEventListener("click", finish);
  video?.addEventListener("ended", finish, { once: true });
  video?.addEventListener("timeupdate", () => {
    if (video.currentTime >= INTRO_DURATION_SECONDS) finish();
  });
  sound?.addEventListener("click", async () => {
    if (!video) return;
    try {
      video.muted = false;
      await video.play();
      sound.textContent = "Sound on";
      sound.disabled = true;
      sound.setAttribute("aria-label", "Intro sound enabled");
    } catch (error) {
      video.muted = true;
      sound.textContent = "Sound unavailable";
    }
  });
  if (video) {
    video.muted = true;
    const playback = video.play();
    if (playback && typeof playback.catch === "function") {
      playback.catch(() => {
        sound.textContent = "Play intro";
        sound.addEventListener("click", async () => {
          try { video.muted = false; await video.play(); sound.textContent = "Sound on"; }
          catch (_) { finish(); }
        }, { once: true });
      });
    }
  }
  window.addEventListener("pagehide", () => { if (video) video.pause(); }, { once: true });
})();