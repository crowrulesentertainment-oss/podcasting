(() => {
  const intro = document.getElementById("crIntro");
  const shell = document.getElementById("siteShell");
  if (!intro || !shell) return;
  const skip = document.getElementById("skipIntro");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const alreadySeen = sessionStorage.getItem("cr-intro-seen") === "1";
  const finish = () => {
    sessionStorage.setItem("cr-intro-seen", "1");
    intro.classList.add("is-done");
    shell.classList.add("is-visible");
    window.setTimeout(() => intro.remove(), 900);
  };
  if (alreadySeen || reduced) finish();
  else {
    shell.classList.add("is-visible");
    const timer = window.setTimeout(finish, 5600);
    skip?.addEventListener("click", () => { window.clearTimeout(timer); finish(); });
  }
})();