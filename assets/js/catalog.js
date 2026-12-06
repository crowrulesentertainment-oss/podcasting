let supabase = null;
try {
  ({ supabase } = await import("./supabase-client.js"));
} catch (error) {
  console.warn("CrowRules catalog client is unavailable (possibly offline):", error);
}

const showGrid = document.querySelector("[data-catalog-shows]");
const episodeList = document.querySelector("[data-catalog-episodes]");
const catalogStatus = document.querySelector("[data-catalog-status]");
const searchInput = document.querySelector("[data-catalog-search]");
const categoryFilter = document.querySelector("[data-catalog-category]");
const sortFilter = document.querySelector("[data-catalog-sort]");
let shows = [];
let episodes = [];
let selectedShowId = null;

const text = (value) => String(value ?? "");
const dateLabel = (value) => {
  if (!value) return "Recently published";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Recently published" :
    new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
};
const durationLabel = (seconds) => {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return "";
  const minutes = Math.floor(value / 60);
  const remainder = Math.floor(value % 60);
  return minutes ? `${minutes} min` : `${remainder} sec`;
};
const make = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
};
const safeImage = (url, alt) => {
  if (!/^https:\/\//i.test(text(url))) return null;
  const image = document.createElement("img");
  image.src = url;
  image.alt = alt;
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => image.remove(), { once: true });
  return image;
};

function renderShows() {
  if (!showGrid) return;
  const query = text(searchInput?.value).trim().toLowerCase();
  const category = text(categoryFilter?.value);
  const filtered = shows.filter((show) => {
    const matchesText = !query || [show.title, show.description, show.category, show.author_name]
      .some((part) => text(part).toLowerCase().includes(query));
    return matchesText && (!category || show.category === category);
  });
  const sorted = [...filtered].sort((a, b) => {
    if (sortFilter?.value === "az") return text(a.title).localeCompare(text(b.title));
    if (sortFilter?.value === "newest") return new Date(b.published_at || b.updated_at || 0) - new Date(a.published_at || a.updated_at || 0);
    return Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) || new Date(b.published_at || b.updated_at || 0) - new Date(a.published_at || a.updated_at || 0);
  });
  showGrid.replaceChildren();
  if (!sorted.length) {
    showGrid.append(make("p", "cr-muted", "No shows match that search. Try another title or category."));
    return;
  }
  for (const show of sorted) {
    const card = make("article", "cr-catalog-card");
    const art = safeImage(show.artwork_url, `${text(show.title)} artwork`);
    if (art) {
      const media = make("div", "cr-catalog-card__art");
      media.append(art);
      card.append(media);
    }
    const body = make("div", "cr-catalog-card__body");
    body.append(make("div", "cr-eyebrow", show.category || "Podcast"));
    body.append(make("h3", "", show.title || "Untitled show"));
    body.append(make("p", "cr-muted", show.description || "Explore this show from the CrowRules Podcasting universe."));
    const meta = make("p", "cr-catalog-meta", show.author_name ? `Hosted by ${show.author_name}` : "Independent podcast");
    body.append(meta);
    const link = make("a", "cr-button cr-button--secondary", "Explore episodes");
    link.href = "#episodes";
    link.dataset.showFilter = show.id;
    body.append(link);
    card.append(body);
    showGrid.append(card);
  }
}

function renderEpisodes() {
  if (!episodeList) return;
  episodeList.replaceChildren();
  const query = text(searchInput?.value).trim().toLowerCase();
  const category = text(categoryFilter?.value);
  const filtered = episodes.filter((episode) => {
    const show = shows.find((item) => item.id === episode.podcast_id);
    const matchesShow = !selectedShowId || episode.podcast_id === selectedShowId;
    const matchesCategory = !category || show?.category === category;
    const matchesText = !query || [episode.title, episode.description, episode.show_notes, show?.title, show?.author_name]
      .some((part) => text(part).toLowerCase().includes(query));
    return matchesShow && matchesCategory && matchesText;
  });
  const sortedEpisodes = [...filtered].sort((a, b) => new Date(b.published_at || b.release_date || 0) - new Date(a.published_at || a.release_date || 0));
  const filterStatus = document.querySelector("[data-catalog-filter-status]");
  if (filterStatus) {
    const selectedShow = shows.find((item) => item.id === selectedShowId);
    filterStatus.textContent = (selectedShow ? "Showing episodes from " + selectedShow.title : category ? "Filtered by " + category : query ? "Search results" : "All free episodes") + " · " + sortedEpisodes.length + " result" + (sortedEpisodes.length === 1 ? "" : "s");
  }
  if (!sortedEpisodes.length) {
    episodeList.append(make("p", "cr-muted", episodes.length ? "No episodes match these filters. Clear the show, category or search filters." : "No free, published episodes are available yet."));
    return;
  }
  for (const episode of sortedEpisodes) {
    const show = shows.find((item) => item.id === episode.podcast_id);
    const row = make("article", "cr-episode-row");
    const art = safeImage(episode.artwork_url || episode.thumbnail_url || show?.artwork_url, `${text(episode.title)} artwork`);
    if (art) {
      const media = make("div", "cr-episode-row__art");
      media.append(art);
      row.append(media);
    }
    const body = make("div", "cr-episode-row__body");
    body.append(make("div", "cr-eyebrow", show?.title || "CrowRules Podcasting"));
    body.append(make("h3", "", episode.title || "Untitled episode"));
    body.append(make("p", "cr-muted", episode.description || episode.show_notes || "A new episode to discover."));
    const metaParts = [dateLabel(episode.published_at || episode.release_date), durationLabel(episode.duration_seconds)].filter(Boolean);
    body.append(make("p", "cr-catalog-meta", metaParts.join(" · ")));
    row.append(body);
    const actions = make("div", "cr-episode-row__actions");
    const action = make("button", "cr-button cr-button--primary", "Listen");
    action.type = "button";
    action.dataset.playEpisode = episode.id;
    actions.append(action);
    if (episode.video_url || episode.youtube_video_id) {
      const watch = make("button", "cr-button cr-button--secondary", "Watch");
      watch.type = "button";
      watch.dataset.watchEpisode = episode.id;
      actions.append(watch);
    }
    row.append(actions);
    episodeList.append(row);
  }
}

async function loadCatalog() {
  if (!supabase) {
    if (catalogStatus) catalogStatus.textContent = "The podcast catalog is temporarily unavailable.";
    showGrid?.replaceChildren(make("p", "cr-muted", "Catalog temporarily unavailable. Please reconnect and try again."));
    episodeList?.replaceChildren();
    return;
  }
  if (catalogStatus) catalogStatus.textContent = "Loading the CrowRules catalog…";
  try {
    // Deliberately limited public projections. Never select audio_url, media_asset_id,
    // author_email, processing state, production stage, or private storage paths here.
    const { data: showRows, error: showError } = await supabase
      .from("podcasts")
      .select("id,slug,title,category,description,artwork_url,website_url,author_name,language,copyright,explicit_content,show_format,is_featured,published_at,updated_at,status")
      .eq("status", "published")
      .order("is_featured", { ascending: false })
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(48);
    if (showError) throw showError;
    shows = showRows || [];
    if (!shows.length) {
      episodes = [];
    } else {
      const ids = shows.map((show) => show.id);
      const { data: episodeRows, error: episodeError } = await supabase
        .from("podcast_episodes")
        .select("id,podcast_id,slug,title,description,published_at,release_date,duration_seconds,thumbnail_url,artwork_url,episode_number,season_number,show_notes,chapters,is_explicit,tags,status,is_published,is_active,access_level,video_url,youtube_video_id")
        .in("podcast_id", ids)
        .eq("status", "published")
        .eq("is_published", true)
        .eq("is_active", true)
        .eq("access_level", "free")
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(60);
      if (episodeError) throw episodeError;
      episodes = episodeRows || [];
    }
    renderShows();
    renderEpisodes();
    if (catalogStatus) catalogStatus.textContent = `Showing ${shows.length} published shows and ${episodes.length} free episodes.`;
    const categories = [...new Set(shows.map((show) => show.category).filter(Boolean))].sort();
    if (categoryFilter) {
      const selected = categoryFilter.value;
      categoryFilter.replaceChildren(new Option("All categories", ""));
      categories.forEach((category) => categoryFilter.add(new Option(category, category)));
      categoryFilter.value = categories.includes(selected) ? selected : "";
    }
  } catch (error) {
    console.error("CrowRules catalog load failed:", error);
    catalogStatus.textContent = "We couldn't load the catalog. Please try again in a moment.";
    showGrid?.replaceChildren(make("p", "cr-muted", "Catalog temporarily unavailable."));
    episodeList?.replaceChildren();
  }
}

searchInput?.addEventListener("input", () => { renderShows(); renderEpisodes(); });
categoryFilter?.addEventListener("change", () => { renderShows(); renderEpisodes(); });
sortFilter?.addEventListener("change", () => { renderShows(); renderEpisodes(); });
showGrid?.addEventListener("click", (event) => {
  const link = event.target.closest("[data-show-filter]");
  if (!link) return;
  selectedShowId = link.dataset.showFilter;
  renderEpisodes();
});
document.querySelector("[data-clear-catalog-filters]")?.addEventListener("click", () => {
  selectedShowId = null;
  if (searchInput) searchInput.value = "";
  if (categoryFilter) categoryFilter.value = "";
  if (sortFilter) sortFilter.value = "featured";
  renderShows();
  renderEpisodes();
});

episodeList?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-watch-episode]");
  if (!button) return;
  const episode = episodes.find((item) => item.id === button.dataset.watchEpisode);
  if (!episode) return;
  const url = text(episode.youtube_video_id).trim()
    ? "https://www.youtube.com/watch?v=" + encodeURIComponent(episode.youtube_video_id.trim())
    : text(episode.video_url).trim();
  if (!/^https:\/\//i.test(url)) return;
  window.dispatchEvent(new CustomEvent("cr:play-public-video", {
    detail: {
      url,
      title: episode.title,
      poster: episode.artwork_url || episode.thumbnail_url || "",
      episodeId: episode.id
    }
  }));
});

episodeList?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-play-episode]");
  if (!button || !supabase) return;
  const episodeId = button.dataset.playEpisode;
  const episode = episodes.find((item) => item.id === episodeId);
  if (!episode) return;
  button.disabled = true;
  button.textContent = "Preparing…";
  try {
    // The Edge Function owns publication, free-access, media ownership and signing checks.
    const { data, error } = await supabase.functions.invoke("podcast-episode-playback", {
      body: { episode_id: episode.id }
    });
    if (error) throw error;
    if (!data?.url || !/^https:\/\//i.test(data.url)) throw new Error(data?.error || "No playable audio is available.");
    window.dispatchEvent(new CustomEvent("cr:play-public-episode", {
      detail: { url: data.url, title: episode.title }
    }));
    button.textContent = "In player";
    button.disabled = false;
  } catch (error) {
    console.warn("CrowRules playback request failed:", error);
    button.textContent = "Unavailable";
    const message = error?.context?.json?.error || error?.message || "This episode cannot be played right now.";
    button.title = message;
    window.setTimeout(() => { button.textContent = "Listen"; button.disabled = false; }, 3500);
  }
});

loadCatalog();
