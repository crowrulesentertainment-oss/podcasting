import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-discover]");
if (root) {
  const state = { shows: [], episodes: [], category: "All", query: "", personalized: [] };
  const $ = selector => root.querySelector(selector);
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = String(text ?? "");
    return el;
  };
  const safeUrl = value => {
    try { const u = new URL(value); return u.protocol === "https:" ? u.href : ""; } catch { return ""; }
  };
  const showUrl = id => `podcast.html?id=${encodeURIComponent(id)}`;
  const showCard = show => {
    const card = make("article", "cr-show-card");
    const link = document.createElement("a"); link.href = showUrl(show.id); link.setAttribute("aria-label", `View ${show.title}`);
    const artUrl = safeUrl(show.artwork_url);
    if (artUrl) { const img = make("img", "cr-show-card__art"); img.src = artUrl; img.alt = ""; img.loading = "lazy"; link.append(img); }
    else link.append(make("div", "cr-show-card__art cr-show-card__art--empty", "CROWRULES"));
    card.append(link);
    const body = make("div", "cr-show-card__body");
    const meta = make("div", "cr-show-card__meta");
    meta.append(make("span", "cr-badge", show.category || "Podcast"));
    if (show.is_live) meta.append(make("span", "cr-badge cr-badge--live", "Live"));
    if (show.is_crowrules_original) meta.append(make("span", "cr-badge cr-badge--founding", "CrowRules Original"));
    body.append(meta);
    const h = make("h2", "cr-show-card__title");
    const titleLink = make("a", "", show.title); titleLink.href = showUrl(show.id); h.append(titleLink); body.append(h);
    if (show.author_name) body.append(make("p", "cr-show-card__author", `Hosted by ${show.author_name}`));
    body.append(make("p", "cr-show-card__description", show.description || "Discover this show from the CrowRules network."));
    const footer = make("div", "cr-show-card__footer");
    footer.append(make("span", "cr-muted", `${state.episodes.filter(ep => ep.podcast_id === show.id).length} published episodes`));
    const more = make("a", "", "View show →"); more.href = showUrl(show.id); footer.append(more);
    body.append(footer); card.append(body); return card;
  };
  const featuredCard = show => {
    const card = make("a", "cr-featured-card"); card.href = showUrl(show.id);
    const url = safeUrl(show.artwork_url);
    if (url) { const img = make("img"); img.src = url; img.alt = ""; img.loading = "lazy"; card.append(img); }
    const copy = make("div", "cr-featured-card__copy");
    copy.append(make("span", "cr-badge cr-badge--founding", "Featured show"));
    copy.append(make("h3", "", show.title));
    copy.append(make("p", "", show.category || "CrowRules Podcasting"));
    card.append(copy); return card;
  };

  const recommendationRoot = $("[data-personalized-grid]");
  const recommendationStatus = $("[data-personalized-status]");
  const preferenceKey = "cr-listener-preferences-v1";
  const refreshKey = "cr-listener-discovery-refresh-v1";
  const refreshButton = $("[data-refresh-personalized]");
  const loadPersonalized = async () => {
    recommendationRoot.replaceChildren();
    let preferences = {};
    try { preferences = JSON.parse(localStorage.getItem(preferenceKey) || "{}"); } catch {}
    if (preferences.personalize === false) {
      recommendationStatus.textContent = "Personalized discovery is turned off in Listener Studio preferences.";
      return;
    }
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const user = sessionResult.data.session?.user;
    if (!user) {
      recommendationStatus.textContent = "Sign in to get recommendations based on the shows you follow and episodes you listen to.";
      const link = make("a", "cr-button cr-button--secondary", "Open Listener Studio");
      link.href = "listener-studio.html";
      recommendationRoot.append(link);
      return;
    }
    const [followResult, historyResult] = await Promise.all([
      supabase.from("cr_podcast_follows_65").select("podcast_id").eq("follower_id", user.id),
      supabase.from("cr_listener_history_652").select("podcast_id,last_played_at").eq("user_id", user.id).order("last_played_at", { ascending: false }).limit(60)
    ]);
    if (followResult.error) throw followResult.error;
    if (historyResult.error) throw historyResult.error;
    const followed = new Set((followResult.data || []).map(row => row.podcast_id));
    const recentShows = new Set((historyResult.data || []).map(row => row.podcast_id).filter(Boolean));
    const affinity = new Map();
    for (const item of historyResult.data || []) {
      const category = state.shows.find(show => show.id === item.podcast_id)?.category;
      if (category) affinity.set(category, (affinity.get(category) || 0) + 1);
    }
    const rankResult = await supabase.from("crp_podcast_rankings").select("podcast_id,plays,score").order("score", { ascending: false }).limit(100);
    const ranks = new Map();
    if (!rankResult.error) for (const row of rankResult.data || []) ranks.set(row.podcast_id, { plays: Number(row.plays) || 0, score: Number(row.score) || 0 });
    const ranked = state.shows.filter(show => !followed.has(show.id) && !recentShows.has(show.id)).sort((a, b) => {
      const affinityA = affinity.get(a.category) || 0;
      const affinityB = affinity.get(b.category) || 0;
      const networkA = ranks.get(a.id)?.score || 0;
      const networkB = ranks.get(b.id)?.score || 0;
      return (affinityB - affinityA) || (networkB - networkA) ||
        (Number(b.is_featured) - Number(a.is_featured)) ||
        (Number(b.total_plays) - Number(a.total_plays));
    });
    let offset = 0;\n    try { offset = Number(sessionStorage.getItem(refreshKey)) || 0; } catch {}\n    const rotated = ranked.length ? ranked.slice(offset % ranked.length).concat(ranked.slice(0, offset % ranked.length)) : ranked;\n    state.personalized = rotated.slice(0, 6);
    if (!state.personalized.length) {
      recommendationStatus.textContent = "Follow a few shows or listen to episodes to build your personal discovery feed.";
      return;
    }
    recommendationStatus.textContent = affinity.size > 0
      ? "Selected from published shows using your listening interests, with network activity as a secondary signal."
      : "A starting mix from featured and network activity. Your listening history will make these picks more personal.";
    for (const show of state.personalized) {\n      const card = showCard(show);\n      const body = card.querySelector(".cr-show-card__body");\n      const reason = preferredCategories.some(value => String(show.category || "").toLocaleLowerCase().includes(value))\n        ? `Because you selected ${show.category}.`\n        : affinity.has(show.category) ? `Related to your listening in ${show.category}.`\n        : ranks.has(show.id) ? "A network favorite you have not followed yet."\n        : show.is_featured ? "Featured by the CrowRules network." : "A new voice to explore.";\n      body?.append(make("p", "cr-recommendation-reason", reason));\n      recommendationRoot.append(card);\n    }
  };

  refreshButton?.addEventListener("click", async () => {\n    refreshButton.disabled = true;\n    try {\n      let offset = 0; try { offset = Number(sessionStorage.getItem(refreshKey)) || 0; } catch {}\n      try { sessionStorage.setItem(refreshKey, String(offset + 1)); } catch {}\n      recommendationStatus.textContent = "Refreshing your picks…";\n      await loadPersonalized();\n    } catch (error) {\n      console.error("Could not refresh personalized discovery", error);\n      recommendationStatus.textContent = "Could not refresh picks right now. Please try again.";\n    } finally { refreshButton.disabled = false; }\n  });\n\n  const renderCategories = () => {
    const wrap = $("[data-category-filters]"); wrap.replaceChildren();
    const categories = ["All", ...new Set(state.shows.map(s => s.category).filter(Boolean).sort((a,b) => a.localeCompare(b)))];
    for (const category of categories) {
      const button = make("button", "cr-category-chip", category);
      button.type = "button"; button.setAttribute("aria-pressed", String(state.category === category));
      button.addEventListener("click", () => { state.category = category; render(); });
      wrap.append(button);
    }
  };
  const render = () => {
    renderCategories();
    const q = state.query.trim().toLocaleLowerCase();
    const filtered = state.shows.filter(show => (state.category === "All" || show.category === state.category) &&
      [show.title, show.description, show.author_name, show.category, show.subcategory].some(v => String(v || "").toLocaleLowerCase().includes(q)));
    const grid = $("[data-show-grid]"); grid.replaceChildren();
    const count = $("[data-result-count]"); count.textContent = `${filtered.length} ${filtered.length === 1 ? "show" : "shows"}`;
    const featured = $("[data-featured-shows]"); featured.replaceChildren();
    const picks = state.shows.filter(s => s.is_featured).slice(0, 3);
    const featuredSection = $("[data-featured-section]");
    featuredSection.hidden = !picks.length || state.category !== "All" || Boolean(q);
    if (!featuredSection.hidden) picks.forEach(s => featured.append(featuredCard(s)));
    if (!filtered.length) grid.append(make("div", "cr-empty-state", "No shows match that search. Try another title or category."));
    else filtered.forEach(show => grid.append(showCard(show)));
  };

  const search = $("[data-show-search]");
  search.addEventListener("input", () => { state.query = search.value; render(); });
  const sort = $("[data-show-sort]");
  sort.addEventListener("change", () => {
    if (sort.value === "az") state.shows.sort((a,b) => a.title.localeCompare(b.title));
    else if (sort.value === "popular") state.shows.sort((a,b) => Number(b.total_plays || 0) - Number(a.total_plays || 0));
    else state.shows.sort((a,b) => Number(b.is_featured) - Number(a.is_featured) || new Date(b.published_at || b.created_at) - new Date(a.published_at || a.created_at));
    render();
  });

  (async () => {
    $("[data-show-grid]").append(make("p", "cr-catalog-message", "Loading published shows…"));
    const [{ data: shows, error: showError }, { data: episodes, error: episodeError }] = await Promise.all([
      supabase.from("podcasts").select("id,title,category,subcategory,description,artwork_url,author_name,is_featured,is_live,is_crowrules_original,total_plays,published_at,created_at")
        .eq("status", "published").order("is_featured", { ascending: false }).order("created_at", { ascending: false }).limit(100),
      supabase.from("podcast_public_episodes").select("podcast_id")
        .eq("status", "published").not("published_at", "is", null).limit(1000)
    ]);
    if (showError) throw showError;
    if (episodeError) throw episodeError;
    state.shows = shows || [];
    state.episodes = episodes || [];
    render();
    try { await loadPersonalized(); } catch (error) {
      console.error("Personalized discovery unavailable", error);
      recommendationStatus.textContent = "Personalized picks are temporarily unavailable. The public directory is ready to explore.";
    }
  })().catch(error => {
    console.error("Discover catalog unavailable", error);
    $("[data-show-grid]").replaceChildren(make("div", "cr-load-error", "The podcast directory is temporarily unavailable. Please try again shortly."));
  });
}
