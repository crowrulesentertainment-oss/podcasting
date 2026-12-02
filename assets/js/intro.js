(() => {
  const intro = document.getElementById("crIntro");
  const shell = document.getElementById("siteShell");
  if (!intro || !shell) return;
  const skip = document.getElementById("skipIntro");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let completed = false;
  const finish = () => {
    if (completed) return;
    completed = true;
    intro.classList.add("is-done");
    shell.classList.add("is-visible");
    window.setTimeout(() => intro.remove(), 950);
  };
  if (reduced) { finish(); return; }
  shell.classList.add("is-visible");
  const timer = window.setTimeout(finish, 7600);
  skip?.addEventListener("click", () => { window.clearTimeout(timer); finish(); });
  window.addEventListener("pagehide", () => window.clearTimeout(timer), { once: true });
})();