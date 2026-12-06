import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-discover]");
if (root) {
  const state = { shows: [], episodes: [], category: "All", query: "" };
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
  const renderCategories = () => {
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
  })().catch(error => {
    console.error("Discover catalog unavailable", error);
    $("[data-show-grid]").replaceChildren(make("div", "cr-load-error", "The podcast directory is temporarily unavailable. Please try again shortly."));
  });
}
