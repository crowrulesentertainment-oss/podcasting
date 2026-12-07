import { supabase } from "./supabase-client.js";
import { mountPlayer } from "./audio-player.js";

const header = document.querySelector("[data-site-header]");
const footer = document.querySelector("[data-site-footer]");

const headerMarkup = () => `
  <div class="cr-site-header__inner">
    <a class="cr-brand" href="home.html" aria-label="CrowRules Podcasting home">
      <span class="cr-brand__mark" aria-hidden="true">CR</span>
      <span class="cr-brand__name">CROWRULES <span>PODCASTING</span></span>
    </a>
    <button class="cr-menu-toggle" type="button" aria-expanded="false" aria-controls="crPrimaryNav" aria-label="Open navigation"><span aria-hidden="true">☰</span></button>
    <nav class="cr-primary-nav" id="crPrimaryNav" aria-label="Main navigation">
      <a href="home.html">Home</a><a href="discover.html">Discover</a>
      <a href="home.html#why-crowrules">The Network</a><a href="listener-studio.html">Listener Studio</a><a href="creator-studio.html">Creator Studio</a>
    </nav>
    <div class="cr-header-actions" data-account-actions><a class="cr-button cr-button--quiet" href="login.html">Sign in</a><a class="cr-button cr-button--primary" href="signup.html">Join the network</a></div>
  </div>`;

const footerMarkup = () => `
  <div class="cr-site-footer__inner">
    <div><a class="cr-brand" href="home.html"><span class="cr-brand__mark">CR</span><span class="cr-brand__name">CROWRULES <span>PODCASTING</span></span></a><p class="cr-footer-description">Independent voices from the Pacific Northwest to everywhere.</p></div>
    <div class="cr-site-footer__links"><strong>Explore</strong><a href="home.html">Home</a><a href="discover.html">Discover</a><a href="discover.html">Podcast directory</a><a href="home.html#community">Community</a><a href="listener-studio.html">Listener Studio</a></div>
    <div class="cr-site-footer__links"><strong>Your account</strong><a href="creator-studio.html">Creator Studio</a><a href="login.html">Sign in</a><a href="index.html">Launch countdown</a></div>
  </div>
  <div class="cr-site-footer__bottom">© <span data-current-year></span> CrowRules Entertainment. Built for every voice.</div>`;

if (header) {
  header.innerHTML = headerMarkup();
  const toggle = header.querySelector(".cr-menu-toggle");
  const nav = header.querySelector(".cr-primary-nav");
  toggle?.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    nav.dataset.open = String(open);
  });
  nav?.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
    toggle?.setAttribute("aria-expanded", "false");
    toggle?.setAttribute("aria-label", "Open navigation");
    nav.dataset.open = "false";
  }));
}

if (footer) {
  footer.innerHTML = footerMarkup();
  const year = footer.querySelector("[data-current-year]");
  if (year) year.textContent = String(new Date().getFullYear());
}

function renderAccount(session) {
  const actions = document.querySelector("[data-account-actions]");
  if (!actions) return;
  if (!session?.user) {
    actions.innerHTML = '<a class="cr-button cr-button--quiet" href="login.html">Sign in</a><a class="cr-button cr-button--primary" href="signup.html">Join the network</a>';
    return;
  }
  const email = String(session.user.email || "Signed in");
  const safeEmail = email.replace(/[&<>"']/g, char => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[char]));
  actions.innerHTML = `<span class="cr-account-email" title="${safeEmail}">${safeEmail}</span><a class="cr-button cr-button--quiet" href="listener-studio.html">Listener Studio</a><a class="cr-button cr-button--quiet" href="creator-studio.html">My Studio</a><button class="cr-button cr-button--secondary" type="button" data-sign-out>Sign out</button>`;
  actions.querySelector("[data-sign-out]")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = "Signing out…";
    const { error } = await supabase.auth.signOut();
    if (error) {
      button.disabled = false;
      button.textContent = "Try sign out again";
      button.title = error.message;
    }
  });
}

supabase.auth.onAuthStateChange((_event, session) => renderAccount(session));
mountPlayer();
