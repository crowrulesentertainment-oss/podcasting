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
    <button class="cr-menu-toggle" type="button" aria-expanded="false" aria-controls="crPrimaryNav" aria-label="Open navigation">
      <span class="cr-menu-toggle__icon" aria-hidden="true">☰</span><span class="cr-menu-toggle__label">Menu</span>
    </button>
    <nav class="cr-primary-nav" id="crPrimaryNav" aria-label="Main navigation" data-open="false">
      <a class="cr-nav-link" href="home.html">Home</a>
      <a class="cr-nav-link" href="discover.html">Discover</a>
      <a class="cr-nav-link" href="home.html#why-crowrules">Our network</a>
      <details class="cr-nav-group" data-nav-group>
        <summary>Community <span aria-hidden="true">⌄</span></summary>
        <div class="cr-nav-menu">
          <a class="cr-nav-link" href="community.html">Member directory</a>
          <a class="cr-nav-link" href="activity.html">Activity feed</a>
          <a class="cr-nav-link" href="circles.html">Community circles</a>
          <a class="cr-nav-link" href="notifications.html">Notifications</a>
        </div>
      </details>
      <details class="cr-nav-group" data-nav-group>
        <summary>Studios <span aria-hidden="true">⌄</span></summary>
        <div class="cr-nav-menu">
          <a class="cr-nav-link" href="listener-studio.html">Listener Studio</a>
          <a class="cr-nav-link" href="creator-studio.html">Creator Studio</a>
        </div>
      </details>
    </nav>
    <div class="cr-header-actions" data-account-actions>
      <button class="cr-search-trigger" type="button" data-global-search-open aria-haspopup="dialog" aria-controls="crGlobalSearch">Search</button>
      <a class="cr-button cr-button--quiet" href="login.html">Sign in</a>
      <a class="cr-button cr-button--primary" href="signup.html">Join</a>
    </div>
  </div>
  <dialog class="cr-global-search" id="crGlobalSearch" aria-labelledby="crGlobalSearchTitle">
    <div class="cr-global-search__panel">
      <div class="cr-global-search__heading"><div><p class="cr-eyebrow">CrowRules network</p><h2 id="crGlobalSearchTitle">Search podcasts, episodes & creators</h2></div><button type="button" data-global-search-close aria-label="Close search">×</button></div>
      <form data-global-search-form role="search"><label class="cr-sr-only" for="crGlobalSearchInput">Search the CrowRules network</label><input id="crGlobalSearchInput" class="cr-input" type="search" name="q" placeholder="Try a show, episode, host, or topic" autocomplete="off" required><button class="cr-button cr-button--primary" type="submit">Search</button></form>
      <p class="cr-global-search__hint">Tip: press / to search, or Esc to close.</p>
      <div data-global-search-results aria-live="polite" aria-busy="false"><p>Search published shows and episodes across CrowRules Podcasting.</p></div>
    </div>
  </dialog>`;

const footerMarkup = () => `
  <div class="cr-site-footer__inner">
    <div class="cr-site-footer__brand">
      <a class="cr-brand" href="home.html" aria-label="CrowRules Podcasting home"><span class="cr-brand__mark" aria-hidden="true">CR</span><span class="cr-brand__name">CROWRULES <span>PODCASTING</span></span></a>
      <p class="cr-footer-description">Independent voices from the Pacific Northwest to everywhere.</p>
      <a class="cr-footer-countdown" href="index.html">Launch countdown <span aria-hidden="true">↗</span></a>
    </div>
    <nav class="cr-site-footer__links" aria-label="Explore">
      <strong>Explore</strong>
      <a href="home.html">Home</a><a href="discover.html">Discover podcasts</a>
      <a href="discover.html">Browse episodes</a>
    </nav>
    <nav class="cr-site-footer__links" aria-label="Community">
      <strong>Community</strong>
      <a href="community.html">Member directory</a><a href="activity.html">Activity feed</a>
      <a href="circles.html">Community circles</a><a href="notifications.html">Notifications</a>
    </nav>
    <nav class="cr-site-footer__links" aria-label="Your spaces">
      <strong>Your spaces</strong>
      <a href="listener-studio.html">Listener Studio</a><a href="creator-studio.html">Creator Studio</a>
      <a href="login.html">Sign in</a><a href="signup.html">Join the network</a>
    </nav>
  </div>
  <div class="cr-site-footer__bottom"><span>© <span data-current-year></span> CrowRules Entertainment.</span><span>One company. One universe.</span></div>`;

function closeMobileNavigation() {
  const toggle = header?.querySelector(".cr-menu-toggle");
  const nav = header?.querySelector(".cr-primary-nav");
  toggle?.setAttribute("aria-expanded", "false");
  toggle?.setAttribute("aria-label", "Open navigation");
  nav?.setAttribute("data-open", "false");
}

function markCurrentNavigation() {
  const current = window.location.pathname.split("/").pop() || "home.html";
  header?.querySelectorAll(".cr-nav-link").forEach(link => {
    const target = link.getAttribute("href")?.split("#")[0];
    if (target === current) link.setAttribute("aria-current", "page");
  });
  header?.querySelectorAll("[data-nav-group]").forEach(group => {
    if (group.querySelector('[aria-current="page"]')) {
      group.dataset.active = "true";
      group.open = false;
    }
  });
}

function mountGlobalSearch() {
  const dialog = header?.querySelector("#crGlobalSearch");
  const openButton = header?.querySelector("[data-global-search-open]");
  const closeButton = header?.querySelector("[data-global-search-close]");
  const form = header?.querySelector("[data-global-search-form]");
  const input = header?.querySelector("#crGlobalSearchInput");
  const results = header?.querySelector("[data-global-search-results]");
  if (!dialog || !form || !input || !results) return;
  const node = (tag, className, value) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) el.textContent = String(value ?? "");
    return el;
  };
  const resultLink = (href, title, detail) => {
    const link = node("a", "cr-global-search__result");
    link.href = href;
    const copy = node("span", "");
    copy.append(node("strong", "", title), node("small", "", detail));
    link.append(copy, node("span", "cr-global-search__arrow", "↗"));
    return link;
  };
  openButton?.addEventListener("click", () => { if (!dialog.open) dialog.showModal(); input.focus(); });
  closeButton?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => openButton?.focus());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const term = input.value.trim();
    if (term.length < 2) {
      results.replaceChildren(node("p", "cr-global-search__empty", "Enter at least two characters to search."));
      return;
    }
    results.setAttribute("aria-busy", "true");
    results.replaceChildren(node("p", "cr-catalog-message", "Searching published content…"));
    try {
      const pattern = "%" + term + "%";
      const [showTitle, showHost, showDescription, showCategory, episodeTitle, episodeDescription] = await Promise.all([
        supabase.from("podcasts").select("id,title,category,author_name,description").eq("status", "published").ilike("title", pattern).limit(8),
        supabase.from("podcasts").select("id,title,category,author_name,description").eq("status", "published").ilike("author_name", pattern).limit(8),
        supabase.from("podcasts").select("id,title,category,author_name,description").eq("status", "published").ilike("description", pattern).limit(8),
        supabase.from("podcasts").select("id,title,category,author_name,description").eq("status", "published").ilike("category", pattern).limit(8),
        supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at").eq("status", "published").not("published_at", "is", null).ilike("title", pattern).order("published_at", { ascending: false }).limit(8),
        supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at").eq("status", "published").not("published_at", "is", null).ilike("description", pattern).order("published_at", { ascending: false }).limit(8)
      ]);
      for (const result of [showTitle, showHost, showDescription, showCategory, episodeTitle, episodeDescription]) {
        if (result.error) throw result.error;
      }
      const shows = [...new Map([...(showTitle.data || []), ...(showHost.data || []), ...(showDescription.data || []), ...(showCategory.data || [])].map(show => [show.id, show])).values()].slice(0, 8);
      const episodes = [...new Map([...(episodeTitle.data || []), ...(episodeDescription.data || [])].map(episode => [episode.id, episode])).values()].slice(0, 8);
      const fragment = document.createDocumentFragment();
      const addGroup = (heading, items) => {
        if (!items.length) return;
        const section = node("section", "cr-global-search__group");
        section.append(node("h3", "", heading));
        for (const item of items) section.append(item);
        fragment.append(section);
      };
      addGroup("Podcasts", shows.map(show => resultLink(`podcast.html?id=${encodeURIComponent(show.id)}`, show.title || "Untitled podcast", [show.author_name ? `Hosted by ${show.author_name}` : "", show.category || "Podcast"].filter(Boolean).join(" · "))));
      addGroup("Episodes", episodes.map(episode => resultLink(`episode.html?id=${encodeURIComponent(episode.id)}`, episode.title || "Untitled episode", "Published episode")));
      const creators = new Map();
      for (const show of shows) {
        const name = String(show.author_name || "").trim();
        if (name && !creators.has(name.toLowerCase())) creators.set(name.toLowerCase(), { name, show });
      }
      addGroup("Creators", [...creators.values()].map(({ name, show }) => resultLink(`podcast.html?id=${encodeURIComponent(show.id)}`, name, `Creator · ${show.title || "Published show"}`)));
      if (!fragment.childNodes.length) fragment.append(node("p", "cr-global-search__empty", "No published podcasts or episodes matched. Try another name or topic."));
      results.replaceChildren(fragment);
    } catch (error) {
      console.error("Global search unavailable", error);
      results.replaceChildren(node("p", "cr-global-search__empty", "Search is temporarily unavailable. Please try again."));
    } finally { results.setAttribute("aria-busy", "false"); }
  });
  document.addEventListener("keydown", event => {
    const target = event.target;
    const typing = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
    if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      if (!dialog.open) dialog.showModal();
      input.focus();
    }
  });
}

if (header) {
  header.innerHTML = headerMarkup();
  mountGlobalSearch();
  const toggle = header.querySelector(".cr-menu-toggle");
  const nav = header.querySelector(".cr-primary-nav");
  toggle?.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    nav?.setAttribute("data-open", String(open));
  });
  nav?.querySelectorAll("a").forEach(link => link.addEventListener("click", closeMobileNavigation));
  header.querySelectorAll("[data-nav-group]").forEach(group => {
    group.addEventListener("toggle", () => {
      if (!group.open) return;
      header.querySelectorAll("[data-nav-group]").forEach(other => {
        if (other !== group) other.open = false;
      });
      const accountMenu = header.querySelector(".cr-account-menu");
      if (accountMenu) accountMenu.open = false;
    });
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeMobileNavigation();
      header.querySelectorAll("[data-nav-group]").forEach(group => { group.open = false; });
      const accountMenu = header.querySelector(".cr-account-menu");
      if (accountMenu) accountMenu.open = false;
    }
  });
  document.addEventListener("click", event => {
    if (!header.contains(event.target)) {
      closeMobileNavigation();
      header.querySelectorAll("[data-nav-group]").forEach(group => { group.open = false; });
    }
  });
  markCurrentNavigation();
}

if (footer) {
  footer.innerHTML = footerMarkup();
  const year = footer.querySelector("[data-current-year]");
  if (year) year.textContent = String(new Date().getFullYear());
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[char]));
}

function renderAccount(session) {
  const actions = document.querySelector("[data-account-actions]");
  if (!actions) return;
  if (!session?.user) {
    actions.innerHTML = '<a class="cr-button cr-button--quiet" href="login.html">Sign in</a><a class="cr-button cr-button--primary" href="signup.html">Join</a>';
    return;
  }
  const email = escapeHTML(session.user.email || "Signed in");
  actions.innerHTML = `
    <details class="cr-account-menu">
      <summary><span class="cr-account-avatar" aria-hidden="true">CR</span><span class="cr-account-menu__label">Account</span><span aria-hidden="true">⌄</span></summary>
      <div class="cr-account-menu__panel">
        <span class="cr-account-menu__email">${email}</span>
        <a href="listener-studio.html">Listener Studio</a>
        <a href="creator-studio.html">Creator Studio</a>
        <a href="notifications.html">Notifications</a>
        <button type="button" data-sign-out>Sign out</button>
      </div>
    </details>`;
  const accountMenu = actions.querySelector(".cr-account-menu");
  accountMenu?.addEventListener("toggle", () => {
    if (!accountMenu.open) return;
    header?.querySelectorAll(".cr-nav-group").forEach(group => { group.open = false; });
  });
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

let activeListenerUserId = null;
const listenerProgressWrites = new Map();
supabase.auth.getSession().then(({ data }) => { activeListenerUserId = data.session?.user?.id || null; });
supabase.auth.onAuthStateChange((_event, session) => {
  activeListenerUserId = session?.user?.id || null;
  renderAccount(session);
});
document.addEventListener("cr:player-progress", async event => {
  const detail = event.detail || {};
  const track = detail.track;
  const position = Math.max(0, Math.floor(Number(detail.currentTime) || 0));
  if (!activeListenerUserId || !track?.id || position < 5) return;
  const progressKey = activeListenerUserId + ":" + track.id;
  if (Date.now() - (listenerProgressWrites.get(progressKey) || 0) < 45000) return;
  listenerProgressWrites.set(progressKey, Date.now());
  const duration = Number(detail.duration) || null;
  const completed = Boolean(duration && position / duration >= 0.95);
  const stamp = new Date().toISOString();
  const progressRow = {
    user_id: activeListenerUserId, episode_id: track.id,
    position_seconds: position, duration_seconds: duration,
    progress_percent: duration ? Math.min(100, position / duration * 100) : 0,
    completed, last_played_at: stamp, updated_at: stamp
  };
  const historyRow = {
    user_id: activeListenerUserId, podcast_id: track.podcast_id || null,
    episode_id: track.id, seconds: position, completed, last_played_at: stamp
  };
  const results = await Promise.all([
    supabase.from("cr_podcast_playback_progress").upsert(progressRow, { onConflict: "user_id,episode_id" }),
    supabase.from("cr_listener_history_652").upsert(historyRow, { onConflict: "user_id,episode_id" })
  ]);
  if (results[0].error || results[1].error) console.warn("Listener progress sync was not saved", results[0].error || results[1].error);
});
mountPlayer();
