(() => {
  "use strict";
  const intro = document.getElementById("cinematicIntro");
  const skip = document.getElementById("skipIntro");
  const year = document.getElementById("currentYear");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (year) year.textContent = String(new Date().getFullYear());

  const finishIntro = () => {
    if (!intro || intro.classList.contains("is-done")) return;
    intro.classList.add("is-done");
    window.setTimeout(() => intro.setAttribute("hidden", ""), 850);
  };

  if (intro) {
    if (reduceMotion || sessionStorage.getItem("crIntroSeen") === "1") {
      intro.setAttribute("hidden", "");
    } else {
      const introTimer = window.setTimeout(finishIntro, 4700);
      const close = () => {
        window.clearTimeout(introTimer);
        sessionStorage.setItem("crIntroSeen", "1");
        finishIntro();
      };
      skip?.addEventListener("click", close, { once: true });
      intro.addEventListener("click", event => {
        if (event.target === intro) close();
      });
      document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !intro.classList.contains("is-done")) close();
      }, { once: true });
    }
  }

})();