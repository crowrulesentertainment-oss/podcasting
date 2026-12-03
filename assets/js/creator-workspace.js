import { supabase } from "./supabase-client.js";

const statusNode = document.querySelector("[data-creator-status]");
const showList = document.querySelector("[data-creator-shows]");
const assetList = document.querySelector("[data-creator-assets]");
const signInPanel = document.querySelector("[data-creator-signin]");
const workspace = document.querySelector("[data-creator-workspace]");

const el = (tag, cls, value) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value !== undefined) node.textContent = String(value ?? "");
  return node;
};
const date = (value) => {
  if (!value) return "Not scheduled";
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "Date unavailable" :
    new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(parsed);
};
const statusClass = (value) => {
  const safe = String(value || "unknown").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return `cr-status-pill cr-status-pill--${safe}`;
};
const statusPill = (value) => el("span", statusClass(value), value || "Unknown");
const setStatus = (message, error = false) => {
  if (!statusNode) return;
  statusNode.textContent = message;
  statusNode.dataset.error = error ? "true" : "false";
};

function renderShow(show, episodes) {
  const card = el("article", "cr-creator-show");
  const header = el("div", "cr-creator-show__header");
  const title = el("div", "");
  title.append(el("div", "cr-eyebrow", show.category || "Podcast"));
  title.append(el("h3", "", show.title || "Untitled show"));
  title.append(el("p", "cr-muted", show.description || "No show description has been added."));
  header.append(title);
  header.append(statusPill(show.status));
  card.append(header);
  const meta = el("div", "cr-creator-show__meta");
  meta.append(el("span", "", `Slug: ${show.slug}`));
  meta.append(el("span", "", `Created ${date(show.created_at)}`));
  card.append(meta);

  const heading = el("h4", "cr-creator-subheading", `Episodes (${episodes.length})`);
  card.append(heading);
  if (!episodes.length) {
    card.append(el("p", "cr-muted", "No episodes are attached to this show yet."));
  } else {
    const list = el("div", "cr-creator-episode-list");
    for (const episode of episodes) {
      const row = el("article", "cr-creator-episode");
      const details = el("div", "cr-creator-episode__details");
      details.append(el("strong", "", episode.title || "Untitled episode"));
      const sub = [
        episode.episode_number ? `Episode ${episode.episode_number}` : null,
        episode.season_number ? `Season ${episode.season_number}` : null,
        episode.scheduled_at ? `Scheduled ${date(episode.scheduled_at)}` : null,
        episode.published_at ? `Published ${date(episode.published_at)}` : null
      ].filter(Boolean);
      details.append(el("span", "cr-muted", sub.join(" · ") || "No release date"));
      row.append(details);
      const badges = el("div", "cr-creator-episode__badges");
      badges.append(statusPill(episode.status));
      if (episode.production_stage) badges.append(statusPill(episode.production_stage));
      if (episode.access_level && episode.access_level !== "free") badges.append(statusPill(episode.access_level));
      row.append(badges);
      list.append(row);
    }
    card.append(list);
  }
  return card;
}

function renderAssets(assets) {
  if (!assetList) return;
  assetList.replaceChildren();
  if (!assets.length) {
    assetList.append(el("p", "cr-muted", "No private Creator Studio media assets are attached to this account."));
    return;
  }
  for (const asset of assets) {
    const row = el("article", "cr-creator-asset");
    const info = el("div", "");
    info.append(el("strong", "", asset.asset_type === "audio" ? "Audio asset" : `${asset.asset_type} asset`));
    info.append(el("span", "cr-muted", `Added ${date(asset.created_at)}`));
    row.append(info);
    const progress = Number(asset.processing_progress);
    const stage = el("div", "cr-creator-asset__state");
    stage.append(statusPill(asset.processing_status));
    if (Number.isFinite(progress) && progress > 0 && progress < 100) stage.append(el("span", "cr-muted", `${progress}%`));
    row.append(stage);
    assetList.append(row);
  }
}

async function loadWorkspace() {
  if (!supabase) {
    setStatus("Creator Studio is unavailable because the secure connection is not configured.", true);
    return;
  }
  setStatus("Checking your secure sign-in…");
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!user) {
      if (workspace) workspace.hidden = true;
      if (signInPanel) signInPanel.hidden = false;
      setStatus("Sign in to view your creator workspace.");
      return;
    }
    if (signInPanel) signInPanel.hidden = true;
    if (workspace) workspace.hidden = false;
    setStatus("Loading your show memberships…");

    // RLS limits this result to the signed-in member and podcasts they may manage.
    const { data: memberships, error: membershipError } = await supabase
      .from("podcast_creators")
      .select("podcast_id,role,can_manage")
      .eq("user_id", user.id);
    if (membershipError) throw membershipError;
    const podcastIds = [...new Set((memberships || []).map((row) => row.podcast_id).filter(Boolean))];

    let podcasts = [];
    let episodes = [];
    if (podcastIds.length) {
      const { data: podcastRows, error: podcastError } = await supabase
        .from("podcasts")
        .select("id,title,slug,category,description,artwork_url,status,created_at,updated_at")
        .in("id", podcastIds)
        .order("updated_at", { ascending: false });
      if (podcastError) throw podcastError;
      podcasts = podcastRows || [];

      const { data: episodeRows, error: episodeError } = await supabase
        .from("podcast_episodes")
        .select("id,podcast_id,title,slug,description,episode_number,season_number,status,access_level,production_stage,scheduled_at,published_at,is_published,is_active,created_at,updated_at")
        .in("podcast_id", podcastIds)
        .order("updated_at", { ascending: false })
        .limit(100);
      if (episodeError) throw episodeError;
      episodes = episodeRows || [];
    }

    if (showList) {
      showList.replaceChildren();
      if (!podcasts.length) {
        showList.append(el("p", "cr-muted", "No podcast shows are currently connected to this account. If you expected to see a show, ask an administrator to verify your creator membership."));
      } else {
        for (const show of podcasts) {
          const ownEpisodes = episodes.filter((episode) => episode.podcast_id === show.id);
          showList.append(renderShow(show, ownEpisodes));
        }
      }
    }

    // Media rows are owner-scoped by RLS. Never fetch bucket paths or signed URLs here.
    const { data: assets, error: assetError } = await supabase
      .from("cr_creator_media_assets_62")
      .select("id,asset_type,processing_status,processing_progress,created_at,episode_id,project_id")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);
    if (assetError) throw assetError;
    renderAssets(assets || []);

    const episodeCount = episodes.length;
    const draftCount = episodes.filter((episode) => episode.status !== "published").length;
    setStatus(`Workspace loaded: ${podcasts.length} show(s), ${episodeCount} episode(s), ${draftCount} unpublished episode(s).`);
  } catch (error) {
    console.error("CrowRules Creator Studio read failed:", error);
    setStatus("We couldn't load your creator workspace. Your existing records have not been changed.", true);
    if (showList) showList.replaceChildren(el("p", "cr-muted", "Creator data could not be loaded. Please retry after checking your sign-in."));
  }
}

loadWorkspace();
