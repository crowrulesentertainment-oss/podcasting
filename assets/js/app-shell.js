const header = document.querySelector("[data-site-header]");
const footer = document.querySelector("[data-site-footer]");

const brand = (home = false) => `<a class="cr-brand" href="index.html"${home ? ' aria-label="CrowRules Podcasting home"' : ""}><img class="cr-brand-mark" src="assets/icons/crowrules-podcast.svg" alt="" width="44" height="44"><span class="cr-brand-name">CROWRULES <span>PODCASTING</span></span></a>`;

if (header) {
  header.innerHTML = `
    <div class="cr-container cr-nav-inner">
      ${brand(true)}
      <button class="cr-button cr-button--secondary cr-nav-toggle" type="button"
        aria-expanded="false" aria-controls="crMainNav" aria-label="Open navigation">Menu</button>
      <nav class="cr-nav-links" id="crMainNav" aria-label="Main navigation">
        <a href="index.html">Home</a>
        <a href="discover.html">Discover</a>
        <a href="listener-studio.html">Listen</a>
        <a href="creator-studio.html">Create</a>
        <a href="guest-lounge.html">Guest Lounge</a>
        <a href="community.html">Community</a>
        <a href="challenges.html">Challenges</a>
        <a href="rankings.html">Rankings</a>
        <span class="cr-nav-divider" aria-hidden="true"></span>
        <a href="signup.html" data-auth="signed-out">Join free</a>
        <a href="login.html" data-auth="signed-out">Sign in</a>
        <a href="admin.html" data-auth="signed-in" hidden>Admin</a>
        <a href="account-security.html" data-auth="signed-in" hidden>Account Security</a>
        <button class="cr-button cr-button--secondary cr-pwa-install" type="button" data-pwa-install hidden>Install app</button>
        <button class="cr-nav-link-button" type="button" data-action="sign-out" data-auth="signed-in" hidden>Sign out</button>
      </nav>
    </div>`;
}

if (footer) {
  footer.innerHTML = `<div class="cr-container cr-footer-inner">
    <div class="cr-footer-brand">${brand()}<p>One Voice. Many Hosts.</p></div>
    <div class="cr-footer-meta">
      <nav class="cr-footer-links" aria-label="Footer navigation">
        <a href="discover.html">Discover shows</a><a href="signup.html">Join free</a>
        <a href="community.html">Community</a><a href="login.html">Sign in</a>
      </nav>
      <p>One company. One universe.<span>© <span data-current-year></span> CrowRules Entertainment</span>
        <a class="cr-launch-badge" href="https://productlaunchday.com/" target="_blank" rel="noopener noreferrer" aria-label="CrowRules Podcasting on Product Launch Day">
          <img src="https://productlaunchday.com/badges/launched.svg" alt="Launched on Product Launch Day" width="237" height="54" loading="lazy">
        </a>
      </p>
    </div>
  </div>`;
}

document.querySelectorAll("[data-current-year]").forEach((node) => {
  node.textContent = String(new Date().getFullYear());
});

const currentPage = location.pathname.split("/").filter(Boolean).pop() || "index.html";
document.querySelectorAll(".cr-nav-links a[href]").forEach((link) => {
  const target = link.getAttribute("href").split("?")[0].split("#")[0];
  if (target === currentPage) {
    link.setAttribute("aria-current", "page");
    link.classList.add("is-current");
  }
});

const toggle = document.querySelector(".cr-nav-toggle");
const nav = toggle ? document.getElementById(toggle.getAttribute("aria-controls")) : null;
function closeNavigation({ returnFocus = false } = {}) {
  if (!toggle || !nav) return;
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Open navigation");
  nav.classList.remove("is-open");
  if (returnFocus) toggle.focus();
}
toggle?.addEventListener("click", () => {
  const open = toggle.getAttribute("aria-expanded") !== "true";
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  nav?.classList.toggle("is-open", open);
  if (open) nav?.querySelector('a[aria-current="page"]')?.focus();
});
nav?.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeNavigation();
});
document.addEventListener("click", (event) => {
  if (nav?.classList.contains("is-open") && !event.target.closest(".cr-nav-inner")) closeNavigation();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav?.classList.contains("is-open")) closeNavigation({ returnFocus: true });
});
window.addEventListener("resize", () => {
  if (window.matchMedia("(min-width: 721px)").matches) closeNavigation();
});

import("./auth-session.js").catch((error) => console.error("CrowRules session module failed:", error));

let deferredInstallPrompt = null;
const installButton = document.querySelector("[data-pwa-install]");
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (installButton) installButton.hidden = false;
});
installButton?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  installButton.disabled = true;
  try {
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice?.outcome === "accepted") installButton.textContent = "App installed";
    installButton.hidden = true;
  } catch (error) {
    console.warn("CrowRules install prompt was unavailable:", error);
  } finally {
    deferredInstallPrompt = null;
    installButton.disabled = false;
  }
});
window.addEventListener("appinstalled", () => {
  if (installButton) installButton.hidden = true;
});

if ("serviceWorker" in navigator && location.protocol === "https:") {
  const workerUrl = new URL("./service-worker.js", document.baseURI);
  const workerScope = new URL("./", document.baseURI).pathname;
  navigator.serviceWorker.register(workerUrl, { scope: workerScope })
    .catch((error) => console.warn("CrowRules offline shell registration failed:", error));
}
