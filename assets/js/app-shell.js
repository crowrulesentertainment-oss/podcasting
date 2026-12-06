const header=document.querySelector("[data-site-header]");
if(header){
 header.innerHTML=[
 '<div class="cr-container cr-nav-inner">',
 '<a class="cr-brand" href="index.html" aria-label="CrowRules Podcasting home"><span class="cr-brand-mark" aria-hidden="true">CR</span><span class="cr-brand-name">CROWRULES <span>PODCASTING</span></span></a>',
 '<button class="cr-button cr-button--secondary cr-nav-toggle" type="button" aria-expanded="false" aria-controls="crMainNav" aria-label="Open navigation">Menu</button>',
 '<nav class="cr-nav-links" id="crMainNav" aria-label="Main navigation">',
 '<a href="index.html">Home</a><a href="discover.html">Discover</a><a href="community.html">Community</a><a href="rankings.html">Rankings</a><a href="listener-studio.html">Listener Studio</a><a href="creator-studio.html">Creator Studio</a><a href="guest-lounge.html">Guest Lounge</a><a href="challenges.html">Challenges</a>',
 '<button class="cr-button cr-button--secondary cr-pwa-install" type="button" data-pwa-install hidden>Install app</button><a href="login.html" data-auth="signed-out">Sign in</a><a href="creator-studio.html" data-auth="signed-in" hidden>My Studio</a><a href="account-security.html" data-auth="signed-in" hidden>Account Security</a><button class="cr-nav-link-button" type="button" data-action="sign-out" data-auth="signed-in" hidden>Sign out</button>',
 '</nav></div>'
 ].join("");
}
const footer=document.querySelector("[data-site-footer]");
if(footer)footer.innerHTML='<div class="cr-container cr-footer-inner"><a class="cr-brand" href="index.html"><span class="cr-brand-mark">CR</span><span class="cr-brand-name">CROWRULES <span>PODCASTING</span></span></a><p>One company. One universe.<span>© <span data-current-year></span> CrowRules Entertainment</span></p></div>';
document.querySelectorAll("[data-current-year]").forEach(node=>node.textContent=new Date().getFullYear());
document.addEventListener("click",event=>{
 const toggle=event.target.closest(".cr-nav-toggle");if(!toggle)return;
 const nav=document.getElementById(toggle.getAttribute("aria-controls"));
 const open=toggle.getAttribute("aria-expanded")!=="true";
 toggle.setAttribute("aria-expanded",String(open));toggle.setAttribute("aria-label",open?"Close navigation":"Open navigation");nav?.classList.toggle("is-open",open);
});
import("./auth-session.js").catch(error=>console.error("CrowRules session module failed:",error));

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
