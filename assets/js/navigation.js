/* Same-document navigation keeps the shared media element alive between site pages. */
if (!window.__crNavigationInstalled) {
  window.__crNavigationInstalled = true;
  let navigationSequence = 0;
  let activeNavigation = null;
  const bypass = new Set(["auth-callback.html", "reset-password.html", "login.html", "signup.html", "team-invitation.html", "offline.html"]);
  const eligible = (anchor, event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    if (anchor.target && anchor.target !== "_self") return false;
    if (anchor.hasAttribute("download") || anchor.relList.contains("external")) return false;
    const raw = anchor.getAttribute("href");
    if (!raw || /^(mailto:|tel:|javascript:)/i.test(raw)) return false;
    let url;
    try { url = new URL(raw, location.href); } catch { return false; }
    if (url.origin !== location.origin || url.username || url.password) return false;
    if (url.pathname === location.pathname && url.search === location.search) return false;
    if (!/\.html$/i.test(url.pathname) || bypass.has(url.pathname.split("/").pop())) return false;
    return true;
  };
  const syncHead = (incoming, url) => {
    if (incoming.title) document.title = incoming.title;
    for (const selector of ['meta[name="description"]', 'meta[name="theme-color"]']) {
      const next = incoming.querySelector(selector);
      const current = document.head.querySelector(selector);
      if (next && current) current.content = next.content;
      else if (next) document.head.append(next.cloneNode(true));
    }
    const desired = new Set([...incoming.querySelectorAll('link[rel="stylesheet"]')].map(link => new URL(link.getAttribute("href"), url).href));
    for (const link of [...document.head.querySelectorAll('link[rel="stylesheet"]')]) {
      if (!desired.has(link.href)) link.remove();
    }
    for (const href of desired) {
      if (![...document.head.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === href)) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = href;
        document.head.append(link);
      }
    }
  };
  const runPageModules = async (parsed, url) => {
    for (const oldScript of [...parsed.querySelectorAll("script[src]")]) {
      const source = new URL(oldScript.getAttribute("src"), url);
      if (source.origin !== location.origin) continue;
      const name = source.pathname.split("/").pop();
      if (["config.js", "app-shell.js", "audio-player.js", "navigation.js"].includes(name)) continue;
      source.searchParams.set("cr-navigation", String(++navigationSequence));
      if (oldScript.type === "module") {
        try { await import(source.href); }
        catch (error) { console.error("CrowRules page module failed:", source.href, error); }
      } else {
        await new Promise(resolve => {
          const script = document.createElement("script");
          for (const attr of oldScript.attributes) if (attr.name !== "src") script.setAttribute(attr.name, attr.value);
          script.src = source.href;
          script.onload = script.onerror = () => resolve();
          document.body.append(script);
        });
      }
    }
  };
  const navigate = async (input, { history = "push", restoreScroll = false } = {}) => {
    const url = new URL(input, location.href);
    if (activeNavigation) activeNavigation.abort();
    const controller = new AbortController();
    activeNavigation = controller;
    document.documentElement.classList.add("cr-page-loading");
    try {
      const response = await fetch(url.href, { credentials: "same-origin", signal: controller.signal, headers: { "X-CrowRules-Navigation": "1" } });
      if (!response.ok) throw new Error("Navigation request failed: " + response.status);
      const parsed = new DOMParser().parseFromString(await response.text(), "text/html");
      const nextMain = parsed.querySelector("main");
      const currentMain = document.querySelector("main");
      if (!nextMain || !currentMain) { location.href = url.href; return; }
      window.dispatchEvent(new CustomEvent("cr:page:before", { detail: { url: url.href } }));
      syncHead(parsed, url);
      nextMain.id ||= "main";
      currentMain.replaceWith(nextMain);
      if (history === "push") window.history.pushState({ crNavigation: true }, "", url.href);
      else if (history === "replace") window.history.replaceState({ crNavigation: true }, "", url.href);
      const file = url.pathname.split("/").pop() || "index.html";
      document.querySelectorAll(".cr-nav-links a[aria-current='page']").forEach(link => {
        link.removeAttribute("aria-current");
        link.classList.remove("is-current");
      });
      document.querySelectorAll(".cr-nav-links a[href]").forEach(link => {
        const target = link.getAttribute("href").split("?")[0].split("#")[0];
        if (target === file) { link.setAttribute("aria-current", "page"); link.classList.add("is-current"); }
      });
      await runPageModules(parsed, url);
      window.dispatchEvent(new CustomEvent("cr:page:after", { detail: { url: url.href, main: document.querySelector("main") } }));
      if (url.hash) document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
      else if (!restoreScroll) window.scrollTo({ top: 0, behavior: "instant" });
      if (!restoreScroll) document.querySelector("main")?.focus({ preventScroll: true });
    } catch (error) {
      if (error.name !== "AbortError") {
        console.warn("CrowRules same-document navigation fell back to a full page load:", error);
        location.href = url.href;
      }
    } finally {
      if (activeNavigation === controller) {
        activeNavigation = null;
        document.documentElement.classList.remove("cr-page-loading");
      }
    }
  };
  document.addEventListener("click", event => {
    const anchor = event.target.closest("a[href]");
    if (!anchor || !eligible(anchor, event)) return;
    event.preventDefault();
    navigate(anchor.href);
  });
  window.addEventListener("popstate", () => navigate(location.href, { history: "none", restoreScroll: true }));
  window.addEventListener("pageshow", event => {
    if (event.persisted) document.documentElement.classList.remove("cr-page-loading");
  });
  window.CrowRulesNavigation = Object.freeze({ navigate: url => navigate(url) });
}
