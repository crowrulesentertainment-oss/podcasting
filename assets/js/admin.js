import { supabase } from "./supabase-client.js";

const root = document.querySelector("[data-admin-dashboard]");
if (root) {
  const status = root.querySelector("[data-admin-status]");
  const panel = root.querySelector("[data-admin-content]");
  const signedOut = root.querySelector("[data-admin-signed-out]");
  const $ = (selector) => root.querySelector(selector);
  const make = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  };
  const number = (value) => new Intl.NumberFormat().format(Number(value) || 0);
  const announce = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = String(error);
  };
  function metric(label, value, note = "") {
    const card = make("article", "cr-admin-metric");
    card.append(make("span", "cr-eyebrow", label), make("strong", "", number(value)));
    if (note) card.append(make("small", "cr-muted", note));
    return card;
  }
  function render(data) {
    const overview = data?.overview || {};
    const cards = [
      ["Podcasts", overview.podcasts, number(overview.published_podcasts) + " published"],
      ["Episodes", overview.episodes, number(overview.published_episodes) + " published"],
      ["Creators", overview.creators],
      ["Listens", overview.listens, number(overview.completed_listens) + " completed"],
      ["Listening time", Math.floor((Number(overview.listening_seconds) || 0) / 3600) + "h"],
      ["Follows", overview.follows, number(overview.unique_followers) + " unique listeners"],
      ["Comments", overview.comments, number(overview.approved_comments) + " approved"],
      ["CrowPoints", overview.crowpoints_awarded, "Podcast activity rewards"]
    ];
    const grid = make("div", "cr-admin-metrics");
    cards.forEach(([label, value, note]) => grid.append(metric(label, value, note)));
    panel.replaceChildren();
    panel.append(grid);

    const daily = Array.isArray(data.daily) ? data.daily : [];
    const section = make("section", "cr-admin-section");
    section.append(make("h2", "", "Listening activity · 30 days"));
    if (!daily.length) section.append(make("p", "cr-muted", "No daily activity is available."));
    else {
      const chart = make("div", "cr-admin-bars");
      const max = Math.max(1, ...daily.map((day) => Number(day.listens) || 0));
      daily.forEach((day) => {
        const column = make("div", "cr-admin-bar-column");
        const value = Number(day.listens) || 0;
        const bar = make("span", "cr-admin-bar");
        bar.style.height = Math.max(2, value / max * 100) + "%";
        bar.title = new Date(day.day).toLocaleDateString() + ": " + number(value) + " listens";
        column.append(bar, make("small", "", new Date(day.day).toLocaleDateString(undefined, { month: "numeric", day: "numeric" })));
        chart.append(column);
      });
      section.append(chart);
    }
    panel.append(section);

    const podcasts = Array.isArray(data.podcasts) ? data.podcasts : [];
    const podcastSection = make("section", "cr-admin-section");
    podcastSection.append(make("h2", "", "Podcast catalog"));
    if (!podcasts.length) podcastSection.append(make("p", "cr-muted", "No podcast records returned."));
    else {
      const table = make("div", "cr-admin-table-wrap");
      const tableEl = make("table", "cr-admin-table");
      const head = make("thead", "");
      const header = make("tr", "");
      ["Podcast", "Status", "Plays", "Listeners"].forEach((label) => header.append(make("th", "", label)));
      head.append(header);
      const body = make("tbody", "");
      podcasts.slice(0, 30).forEach((podcast) => {
        const row = make("tr", "");
        row.append(make("td", "", podcast.title || "Untitled podcast"));
        row.append(make("td", "", podcast.status || "Unknown"));
        row.append(make("td", "", number(podcast.plays)));
        row.append(make("td", "", number(podcast.listeners)));
        body.append(row);
      });
      tableEl.append(head, body);
      table.append(tableEl);
      podcastSection.append(table);
    }
    panel.append(podcastSection);

    const channels = Array.isArray(data.channels) ? data.channels : [];
    const channelSection = make("section", "cr-admin-section");
    channelSection.append(make("h2", "", "Live channels"));
    if (!channels.length) channelSection.append(make("p", "cr-muted", "No live channels configured."));
    else {
      const list = make("div", "cr-admin-channel-list");
      channels.forEach((channel) => {
        const card = make("article", "cr-admin-channel");
        card.append(make("strong", "", channel.name || "Unnamed channel"));
        card.append(make("span", "cr-status-pill", channel.active ? "active" : channel.status || "inactive"));
        card.append(make("p", "cr-muted", channel.current_title || "No current program"));
        list.append(card);
      });
      channelSection.append(list);
    }
    panel.append(channelSection);
  }

  async function init() {
    if (!supabase) {
      signedOut.hidden = false;
      return announce("Administration is unavailable because the platform connection is not configured.", true);
    }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) {
      signedOut.hidden = false;
      return announce("Sign in with an authorized administrator account.");
    }
    announce("Verifying administrator access with the server…");
    const { data: stats, error: statsError } = await supabase.rpc("podcasting_admin_stats");
    if (statsError) {
      console.warn("Admin dashboard access denied or unavailable:", statsError.message);
      return announce("Administrator access was not granted. This dashboard is protected by the server; a signed-in account alone is not sufficient.", true);
    }
    render(stats);
    announce("Server-authorized, read-only administration dashboard. Generated " + new Date(stats.generated_at).toLocaleString() + ".");
  }
  init().catch((error) => {
    console.error("Admin dashboard failed:", error);
    announce("The administration dashboard could not be loaded.", true);
  });
}
