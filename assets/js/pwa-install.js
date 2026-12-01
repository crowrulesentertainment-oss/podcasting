(() => {
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch((error) => {
        console.warn("CrowRules app installation support could not start:", error);
      });
    }, { once: true });
  }
  if (isStandalone || sessionStorage.getItem("cr-pwa-dismissed") === "1") return;

  let installEvent = null;
  const prompt = document.createElement("aside");
  prompt.className = "pwa-install-prompt";
  prompt.hidden = true;
  prompt.innerHTML = '<img src="./assets/icons/app-icon-192.svg" alt=""><div class="pwa-install-copy"><strong>Get the CrowRules app</strong><span>Install for a full-screen experience.</span></div><button class="pwa-install-action" type="button">Install</button><button class="pwa-install-close" type="button" aria-label="Dismiss">×</button>';
  document.body.appendChild(prompt);
  const action = prompt.querySelector(".pwa-install-action");
  const close = () => { prompt.hidden = true; sessionStorage.setItem("cr-pwa-dismissed", "1"); };
  prompt.querySelector(".pwa-install-close").addEventListener("click", close);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event;
    prompt.hidden = false;
  });
  action.addEventListener("click", async () => {
    if (!installEvent) {
      const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (isAppleMobile) {
        prompt.querySelector(".pwa-install-copy span").textContent = "Tap Share, then Add to Home Screen.";
        action.hidden = true;
      }
      return;
    }
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    prompt.hidden = true;
  });
  window.addEventListener("appinstalled", () => { prompt.hidden = true; });
  if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone) {
    prompt.hidden = false;
    prompt.querySelector(".pwa-install-copy span").textContent = "Add to your Home Screen from the Share menu.";
    action.textContent = "How";
  }
})();