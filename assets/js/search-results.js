import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-search-page]");
if (root) {
  const params = new URLSearchParams(location.search);
  const state = { query: params.get("q") || "", type: params.get("type") || "all", category: params.get("category") || "all", sort: params.get("sort") || "relevance", shows: [], episodes: [], parentShows: new Map() };
  const $ = selector => root.querySelector(selector);
  const make = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = String(value ?? "");
    return el;
  };
  const safeUrl = value => {
    try { const url = new URL(value); return url.protocol === "https:" ? url.href : ""; }
    catch { return ""; }
  };
  const dateValue = value => value ? new Date(value).getTime() || 0 : 0;
  const titleValue = item => String(item.title || "");
  const showCard = show => {
    const card = make("article", "cr-search-result-card");
    const art = safeUrl(show.artwork_url);
    if (art) { const image = make("img", "cr-search-result-card__art"); image.src = art; image.alt = ""; image.loading = "lazy"; card.append(image); }
    const body = make("div", "cr-search-result-card__body");
    body.append(make("span", "cr-badge", show.category || "Podcast"));
    body.append(make("h3", "", show.title || "Untitled podcast"));
    if (show.author_name) body.append(make("p", "cr-search-result-card__meta", "Hosted by " + show.author_name));
    body.append(make("p", "cr-search-result-card__description", show.description || "Discover this published show."));
    const link = make("a", "cr-search-result-card__link", "View podcast →");
    link.href = "podcast.html?id=" + encodeURIComponent(show.id);
    body.append(link); card.append(body); return card;
  };
  const episodeCard = episode => {
    const card = make("article", "cr-search-result-card cr-search-result-card--episode");
    const parent = state.parentShows.get(episode.podcast_id);
    const body = make("div", "cr-search-result-card__body");
    body.append(make("span", "cr-badge", parent?.category || "Episode"));
    body.append(make("h3", "", episode.title || "Untitled episode"));
    if (parent?.title) body.append(make("p", "cr-search-result-card__meta", "From " + parent.title));
    body.append(make("p", "cr-search-result-card__description", episode.description || "Listen to this published episode."));
    const link = make("a", "cr-search-result-card__link", "Episode details →");
    link.href = "episode.html?id=" + encodeURIComponent(episode.id);
    body.append(link); card.append(body); return card;
  };
  const creatorCard = ({ name, show }) => {
    const card = make("article", "cr-search-result-card cr-search-result-card--creator");
    const body = make("div", "cr-search-result-card__body");
    body.append(make("span", "cr-badge", "Creator"));
    body.append(make("h3", "", name));
    body.append(make("p", "cr-search-result-card__description", "Host of " + (show.title || "a published CrowRules podcast")));
    const link = make("a", "cr-search-result-card__link", "Explore their show →");
    link.href = "podcast.html?id=" + encodeURIComponent(show.id);
    body.append(link); card.append(body); return card;
  };
  const creators = () => {
    const found = new Map();
    for (const show of state.shows) {
      const name = String(show.author_name || "").trim();
      if (name && !found.has(name.toLocaleLowerCase())) found.set(name.toLocaleLowerCase(), { name, show });
    }
    return [...found.values()];
  };
  const updateUrl = () => {
    const next = new URLSearchParams();
    next.set("q", state.query);
    if (state.type !== "all") next.set("type", state.type);
    if (state.category !== "all") next.set("category", state.category);
    if (state.sort !== "relevance") next.set("sort", state.sort);
    history.replaceState(null, "", location.pathname + "?" + next.toString());
  };
  const populateCategories = () => {
    const select = $("[data-search-category]");
    const selected = state.category;
    const categories = [...new Set([
      ...state.shows.map(show => show.category),
      ...[...state.parentShows.values()].map(show => show.category)
    ].filter(Boolean))].sort((a, b) => a.localeCompare(b));
    select.replaceChildren();
    const all = make("option", "", "All categories"); all.value = "all"; select.append(all);
    for (const category of categories) {
      const option = make("option", "", category); option.value = category; select.append(option);
    }
    select.value = categories.includes(selected) ? selected : "all";
    state.category = select.value;
  };
  const sortItems = items => {
    const copy = [...items];
    if (state.sort === "az") copy.sort((a, b) => titleValue(a).localeCompare(titleValue(b)));
    else if (state.sort === "oldest") copy.sort((a, b) => dateValue(a.published_at || a.created_at) - dateValue(b.published_at || b.created_at));
    else if (state.sort === "popular") copy.sort((a, b) => Number(b.total_plays || 0) - Number(a.total_plays || 0));
    else if (state.sort === "newest") copy.sort((a, b) => dateValue(b.published_at || b.created_at) - dateValue(a.published_at || a.created_at));
    return copy;
  };
  const render = () => {
    const resultRoot = $("[data-search-results]");
    resultRoot.replaceChildren();
    const showMatches = state.shows.filter(show => state.category === "all" || show.category === state.category);
    const episodeMatches = state.episodes.filter(episode => state.category === "all" || state.parentShows.get(episode.podcast_id)?.category === state.category);
    const creatorMatches = creators().filter(creator => state.category === "all" || creator.show.category === state.category);
    const groups = [];
    if (state.type === "all" || state.type === "podcasts") groups.push(["Podcasts", sortItems(showMatches).map(showCard)]);
    if (state.type === "all" || state.type === "episodes") groups.push(["Episodes", sortItems(episodeMatches).map(episodeCard)]);
    if (state.type === "all" || state.type === "creators") groups.push(["Creators", sortItems(creatorMatches.map(item => ({ ...item, title: item.name }))).map(creatorCard)]);
    let total = 0;
    for (const [heading, cards] of groups) {
      total += cards.length;
      if (!cards.length) continue;
      const section = make("section", "cr-search-result-group");
      section.append(make("h2", "", heading));
      const grid = make("div", "cr-search-result-grid");
      cards.forEach(card => grid.append(card));
      section.append(grid); resultRoot.append(section);
    }
    $("[data-search-count]").textContent = total + (total === 1 ? " result" : " results");
    if (!total) resultRoot.append(make("div", "cr-empty-state", "No published results match these filters. Try a different category or content type."));
    updateUrl();
  };
  const search = async () => {
    const term = state.query.trim();
    if (term.length < 2) {
      $("[data-search-heading]").textContent = "Search results";
      $("[data-search-count]").textContent = "Enter at least two characters.";
      $("[data-search-results]").replaceChildren(make("p", "cr-catalog-message", "Enter at least two characters to search published content."));
      return;
    }
    $("[data-search-results]").setAttribute("aria-busy", "true");
    $("[data-search-results]").replaceChildren(make("p", "cr-catalog-message", "Searching published content…"));
    $("[data-search-heading]").textContent = "Results for “" + term + "”";
    try {
      const pattern = "%" + term + "%";
      const [byTitle, byHost, byDescription, byCategory, byEpisodeTitle, byEpisodeDescription] = await Promise.all([
        supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,total_plays,published_at,created_at").eq("status", "published").ilike("title", pattern).limit(40),
        supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,total_plays,published_at,created_at").eq("status", "published").ilike("author_name", pattern).limit(40),
        supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,total_plays,published_at,created_at").eq("status", "published").ilike("description", pattern).limit(40),
        supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,total_plays,published_at,created_at").eq("status", "published").ilike("category", pattern).limit(40),
        supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at").eq("status", "published").not("published_at", "is", null).ilike("title", pattern).order("published_at", { ascending: false }).limit(40),
        supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at").eq("status", "published").not("published_at", "is", null).ilike("description", pattern).order("published_at", { ascending: false }).limit(40)
      ]);
      for (const result of [byTitle, byHost, byDescription, byCategory, byEpisodeTitle, byEpisodeDescription]) if (result.error) throw result.error;
      state.shows = [...new Map([...(byTitle.data || []), ...(byHost.data || []), ...(byDescription.data || []), ...(byCategory.data || [])].map(item => [item.id, item])).values()];
      state.episodes = [...new Map([...(byEpisodeTitle.data || []), ...(byEpisodeDescription.data || [])].map(item => [item.id, item])).values()];
      const parentIds = [...new Set(state.episodes.map(item => item.podcast_id).filter(Boolean))];
      state.parentShows = new Map();
      if (parentIds.length) {
        const { data, error } = await supabase.from("podcasts").select("id,title,category,author_name").eq("status", "published").in("id", parentIds);
        if (error) throw error;
        for (const show of data || []) state.parentShows.set(show.id, show);
      }
      populateCategories();
      render();
    } catch (error) {
      console.error("Search results unavailable", error);
      $("[data-search-results]").replaceChildren(make("div", "cr-load-error", "Search is temporarily unavailable. Please try again."));
      $("[data-search-count]").textContent = "Search unavailable";
    } finally {
      $("[data-search-results]").setAttribute("aria-busy", "false");
    }
  };
  const form = $("[data-search-form]");
  const query = $("[data-search-form] input[name='q']");
  const type = $("[data-search-type]");
  const category = $("[data-search-category]");
  const sort = $("[data-search-sort]");
  query.value = state.query;
  type.value = ["all", "podcasts", "episodes", "creators"].includes(state.type) ? state.type : "all";
  state.type = type.value;
  sort.value = ["relevance", "newest", "oldest", "az", "popular"].includes(state.sort) ? state.sort : "relevance";
  state.sort = sort.value;
  form.addEventListener("submit", event => { event.preventDefault(); state.query = query.value.trim(); search(); });
  type.addEventListener("change", () => { state.type = type.value; render(); });
  category.addEventListener("change", () => { state.category = category.value; render(); });
  sort.addEventListener("change", () => { state.sort = sort.value; render(); });
  search();
}
