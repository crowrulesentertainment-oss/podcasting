(() => {
  const intro = document.getElementById("crIntro");
  const shell = document.getElementById("siteShell");
  if (!intro || !shell) return;

  const skip = document.getElementById("skipIntro");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const finish = () => {
    intro.classList.add("is-done");
    shell.classList.add("is-visible");
    window.setTimeout(() => intro.remove(), 900);
  };

  // Play the full intro on every page load, including browser refreshes.
  // Respect the visitor's reduced-motion accessibility preference.
  if (reduced) {
    finish();
    return;
  }

  shell.classList.add("is-visible");
  const timer = window.setTimeout(finish, 5600);
  skip?.addEventListener("click", () => {
    window.clearTimeout(timer);
    finish();
  });
})();
