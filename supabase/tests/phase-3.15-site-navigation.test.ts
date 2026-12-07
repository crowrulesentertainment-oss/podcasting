import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert";

const shell = await Deno.readTextFile("assets/js/app-shell.js");
const styles = await Deno.readTextFile("assets/css/shell.css");

const sharedPages = [
  "home.html", "discover.html", "search.html", "podcast.html", "episode.html",
  "community.html", "activity.html", "circles.html", "circle.html",
  "listener-studio.html", "listener-profile.html", "creator-studio.html",
  "notifications.html", "notification-operations.html", "login.html", "signup.html"
];

Deno.test("global navigation groups destinations by purpose", () => {
  assertStringIncludes(shell, 'aria-label="Main navigation"');
  assertStringIncludes(shell, 'Community');
  assertStringIncludes(shell, 'href="community.html"');
  assertStringIncludes(shell, 'href="activity.html"');
  assertStringIncludes(shell, 'href="circles.html"');
  assertStringIncludes(shell, 'href="notifications.html"');
  assertStringIncludes(shell, 'href="listener-studio.html"');
  assertStringIncludes(shell, 'href="creator-studio.html"');
  assertStringIncludes(shell, 'href="home.html#why-crowrules"');
});

Deno.test("navigation supports active-page state and accessible mobile controls", () => {
  assertStringIncludes(shell, 'aria-expanded="false"');
  assertStringIncludes(shell, 'aria-controls="crPrimaryNav"');
  assertStringIncludes(shell, 'aria-current');
  assertStringIncludes(shell, 'event.key === "Escape"');
  assertStringIncludes(shell, 'if (!header.contains(event.target))');
  assertStringIncludes(shell, 'if (accountMenu) accountMenu.open = false');
  assertStringIncludes(shell, 'data-open');
  assertStringIncludes(styles, '@media (max-width: 900px)');
  assertStringIncludes(styles, ':focus-visible');
});

Deno.test("account navigation stays compact and signs out through Supabase Auth", () => {
  assertStringIncludes(shell, 'class="cr-account-menu"');
  assertStringIncludes(shell, 'data-sign-out');
  assertStringIncludes(shell, 'supabase.auth.signOut()');
  assertStringIncludes(shell, 'escapeHTML');
});

Deno.test("all functional pages use the shared header, footer, and app shell", async () => {
  for (const path of sharedPages) {
    const html = await Deno.readTextFile(path);
    assertStringIncludes(html, 'data-site-header', path);
    assertStringIncludes(html, 'data-site-footer', path);
    assertStringIncludes(html, 'assets/js/app-shell.js', path);
  }
});

Deno.test("protected countdown landing page remains separate from the shared shell", async () => {
  const html = await Deno.readTextFile("index.html");
  assertEquals(html.includes("data-site-header"), false);
  assertEquals(html.includes("assets/js/app-shell.js"), false);
  assert(html.toLowerCase().includes("december 10") || html.toLowerCase().includes("countdown"));
});


Deno.test("global search is available in the shared shell and searches published catalog content", () => {
  assertStringIncludes(shell, 'data-global-search-open');
  assert(shell.indexOf('data-global-search-open') < shell.indexOf('data-account-actions'), 'search trigger must sit outside the account container re-rendered on auth changes');
  assertStringIncludes(shell, 'id="crGlobalSearch"');
  assertStringIncludes(shell, 'aria-haspopup="dialog"');
  assertStringIncludes(shell, 'event.key === "/"');
  assertStringIncludes(shell, 'dialog.showModal()');
  assertStringIncludes(shell, 'action="search.html" method="get"');
  assertStringIncludes(shell, 'document.addEventListener("keydown", event => {');
  assertStringIncludes(styles, ".cr-global-search");
});


Deno.test("dedicated search page supports filters, sorting, and published-only catalog results", async () => {
  const html = await Deno.readTextFile("search.html");
  const script = await Deno.readTextFile("assets/js/search-results.js");
  const styles = await Deno.readTextFile("assets/css/discover.css");
  assertStringIncludes(html, 'data-search-page');
  assertStringIncludes(html, 'name="q"');
  assertStringIncludes(html, 'data-search-type');
  assertStringIncludes(html, 'data-search-category');
  assertStringIncludes(html, 'data-search-sort');
  assertStringIncludes(html, 'assets/js/search-results.js');
  assertStringIncludes(script, '.eq("status", "published")');
  assertStringIncludes(script, '.not("published_at", "is", null)');
  assertStringIncludes(script, 'episode.html?id=');
  assertStringIncludes(script, 'podcast.html?id=');
  assertStringIncludes(script, 'history.replaceState');
  assertStringIncludes(styles, '.cr-search-result-grid');
  assertStringIncludes(shell, 'action="search.html" method="get"');
});

Deno.test("personalized discovery uses existing listener signals without changing rankings", async () => {
  const html = await Deno.readTextFile("discover.html");
  const script = await Deno.readTextFile("assets/js/discover.js");
  const styles = await Deno.readTextFile("assets/css/discover.css");
  assertStringIncludes(html, 'data-personalized-grid');
  assertStringIncludes(html, 'data-personalized-status');
  assertStringIncludes(script, 'cr_podcast_follows_65');
  assertStringIncludes(script, 'cr_listener_history_652');
  assertStringIncludes(script, 'crp_podcast_rankings');
  assertStringIncludes(script, '.eq("follower_id", user.id)');
  assertStringIncludes(script, '.eq("user_id", user.id)');
  assertStringIncludes(script, 'preferences.personalize === false');
  assertStringIncludes(script, '!followed.has(show.id) && !recentShows.has(show.id)');
  assertStringIncludes(script, '.eq("status", "published")');
  assertStringIncludes(styles, '.cr-personalized-section');
  assertStringIncludes(html, 'listener-studio.html');
});

Deno.test("listener preferences control personalized discovery and explain refreshable picks", async () => {
  const listenerHtml = await Deno.readTextFile("listener-studio.html");
  const listenerScript = await Deno.readTextFile("assets/js/listener-studio.js");
  const discoverHtml = await Deno.readTextFile("discover.html");
  const discoverScript = await Deno.readTextFile("assets/js/discover.js");
  const discoverStyles = await Deno.readTextFile("assets/css/discover.css");
  assertStringIncludes(listenerHtml, "data-pref-categories");
  assertStringIncludes(listenerScript, "categories:(prefCategories?.value||\"\").split(\",\")");
  assertStringIncludes(listenerScript, "cr-listener-preferences-v1");
  assertStringIncludes(discoverHtml, "data-refresh-personalized");
  assertStringIncludes(discoverScript, "preferredCategories");
  assertStringIncludes(discoverScript, "Because you selected");
  assertStringIncludes(discoverScript, "Related to your listening in");
  assertStringIncludes(discoverScript, "sessionStorage.setItem(refreshKey");
  assertStringIncludes(discoverStyles, ".cr-recommendation-reason");
});

Deno.test("Listener Studio presents personal insights, dated activity, and organized playlists", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  assertStringIncludes(html, "data-insight-streak");
  assertStringIncludes(html, "data-insight-show");
  assertStringIncludes(html, "data-insight-category");
  assertStringIncludes(html, "data-playlist-filter");
  assertStringIncludes(html, "data-playlist-sort");
  assertStringIncludes(script, "function renderInsights()");
  assertStringIncludes(script, "showTotals");
  assertStringIncludes(script, "categoryTotals");
  assertStringIncludes(script, "cr-playlist-item-count");
  assertStringIncludes(script, "data-playlist-filter");
  assertStringIncludes(script, "No playlists match that search.");
  assertStringIncludes(styles, ".cr-listener-insight-grid");
  assertStringIncludes(styles, ".cr-history-day");
});

Deno.test("Listener Studio saved episodes are account-scoped local bookmarks with private notes", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  assertStringIncludes(html, 'id="saved"');
  assertStringIncludes(html, "data-saved-filter");
  assertStringIncludes(html, "data-saved-sort");
  assertStringIncludes(html, "data-saved-list");
  assertStringIncludes(script, "cr-listener-saved-episodes-v1:");
  assertStringIncludes(script, "function toggleSaved(ep)");
  assertStringIncludes(script, "function renderSaved()");
  assertStringIncludes(script, "Private note for");
  assertStringIncludes(script, "data-saved-status");
  assertStringIncludes(styles, ".cr-saved-note");
  assertStringIncludes(script, 'Object.keys(savedEpisodes)');
});


Deno.test("Playlist Studio edits owned playlists, controls visibility, and manages episode order", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  assertStringIncludes(html, "Drag playlist episodes to change their order");
  assertStringIncludes(script, "persistPlaylistOrder");
  assertStringIncludes(script, 'upsert({playlist_id:playlistId,episode_id:items[index].episode_id,position:index+1}');
  assertStringIncludes(script, '.update({name:nameInput.value.trim(),description:descInput.value.trim()||null,is_public:publicInput.checked');
  assertStringIncludes(script, '.eq("id",playlist.id).eq("user_id",user.id)');
  assertStringIncludes(script, '.delete().eq("playlist_id",playlist.id).eq("episode_id",ep.id)');
  assertStringIncludes(script, 'setQueue(queue,0,true)');
  assertStringIncludes(script, 'cardArt(artwork,playlist.name)');
  assertStringIncludes(styles, ".cr-playlist-item[draggable=true]");
});


Deno.test("Listener playback queue supports add, play-next, reorder, removal, and queue visibility", async () => {
  const player = await Deno.readTextFile("assets/js/audio-player.js");
  const listener = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  assertStringIncludes(player, "data-player-queue-toggle");
  assertStringIncludes(player, "data-player-queue-list");
  assertStringIncludes(player, "const moveQueueItem");
  assertStringIncludes(player, "const removeQueueItem");
  assertStringIncludes(player, "addToQueue: track");
  assertStringIncludes(player, "playNext: track");
  assertStringIncludes(player, "getQueue: ()");
  assertStringIncludes(player, "rememberQueue === false");
  assertStringIncludes(listener, "queueControls(ep)");
  assertStringIncludes(listener, "Add to queue");
  assertStringIncludes(listener, "Play next");
  assertStringIncludes(styles, ".cr-player-queue");
});


Deno.test("Player sleep timer, end-of-episode stop, playback-speed preference, and session counter are available", async () => {
  const player = await Deno.readTextFile("assets/js/audio-player.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  assertStringIncludes(player, 'data-player-sleep');
  assertStringIncludes(player, 'value="episode"');
  assertStringIncludes(player, 'armSleepTimer(event.target.value)');
  assertStringIncludes(player, 'clearTimeout(sleepTimerId)');
  assertStringIncludes(player, 'sleepMode === "episode"');
  assertStringIncludes(player, 'prefs.playbackSpeed = speed');
  assertStringIncludes(player, 'cr-listener-session-seconds-v1');
  assertStringIncludes(player, 'sessionSeconds += elapsed');
  assertStringIncludes(player, 'data-player-session-reset');
  assertStringIncludes(styles, '.cr-player-sleep');
});


Deno.test("Listener personal insights summarize recent history, session time, daily trends, and top shows", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["data-insight-total","data-insight-completed","data-insight-average","data-insight-session","data-insight-days","data-insight-top-shows"]) assertStringIncludes(html, marker);
  for (const marker of ["cr-listener-session-seconds-v1","data-insight-total","data-insight-completed","data-insight-average","data-insight-days","data-insight-top-shows","slice(0,5)"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-listener-insight-details");
  assertStringIncludes(styles, ".cr-listener-day-bars");
});


Deno.test("Listener achievements and weekly goals are private, browser-local, and history-bounded", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["data-listener-achievements","data-achievement-count","data-listener-goal-minutes","data-listener-goal-save","data-listener-goal-progress"]) assertStringIncludes(html, marker);
  for (const marker of ["cr-listener-achievements-v1:","cr-listener-weekly-goal-v1:","function renderAchievements()","episodes-10","streak-7","follows.length>=5","renderAchievements();","data-listener-goal-status"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-listener-achievement");
  assertStringIncludes(styles, ".cr-listener-goal__progress");
});


Deno.test("Listener profile identity preview and accent customization preserve account privacy", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["data-profile-preview","data-profile-preview-name","data-profile-preview-handle","data-profile-preview-bio","data-profile-accent","value=\"crimson\"","value=\"gold\"","value=\"ice\""]) assertStringIncludes(html, marker);
  for (const marker of ["cr-listener-profile-display-v1:","renderProfile()","data-profile-accent","localStorage.setItem"]) assertStringIncludes(script, marker);
  for (const marker of ['[data-accent="gold"]','[data-accent="ice"]','.cr-listener-profile-preview']) assertStringIncludes(styles, marker);
  assertStringIncludes(script, 'supabase.from("cr_podcast_profiles_v5")');
});


Deno.test("Listener Studio following activity shows only published episodes from followed shows", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["id=\"following-activity\"","data-following-activity-count","data-following-activity-list"]) assertStringIncludes(html, marker);
  for (const marker of ['from("podcast_public_episodes")','in("podcast_id",followIds)','eq("status","published")','not("published_at","is",null)','function renderFollowingActivity()','renderFollowingActivity();']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-following-activity");
});


Deno.test("Listener episode alerts are private, account-scoped, browser-local and manually markable", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["id=\"episode-alerts\"","data-episode-alert-count","data-episode-alerts-read","data-episode-alert-list"]) assertStringIncludes(html, marker);
  for (const marker of ["cr-listener-episode-alerts-v1:","function loadEpisodeAlertState()","function markEpisodeAlertsRead()","function renderEpisodeAlerts()","unreadEpisodeAlerts=episodeAlertArchive.filter(item=>!item.isRead)","data-episode-alerts-read","localStorage.setItem"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-episode-alert");
  assertStringIncludes(script, "episodeAlertKey(){return \"cr-listener-episode-alerts-v1:\"+user.id;}");
});


Deno.test("Listener notification display preferences are account-scoped and independently control feeds", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["id=\"notification-preferences\"","data-pref-episode-alerts","data-pref-following-activity","data-notification-preferences-status"]) assertStringIncludes(html, marker);
  for (const marker of ["cr-listener-notification-preferences-v1:","function loadNotificationPreferences()","function saveNotificationPreferences()","notificationPreferences.episodeAlerts","notificationPreferences.followingActivity","localStorage.setItem(notificationPreferencesKey()","renderEpisodeAlerts();renderFollowingActivity();"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-notification-preference-list");
  assertStringIncludes(script, 'section.hidden=!notificationPreferences.episodeAlerts');
  assertStringIncludes(script, 'section.hidden=!notificationPreferences.followingActivity');
});


Deno.test("Listener notifications are consolidated in an accessible center with independent feed controls", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['id="notification-center"','data-notification-center-summary','aria-labelledby="notification-center-alerts-heading"','aria-labelledby="notification-center-activity-heading"','data-pref-episode-alerts','data-pref-following-activity','data-episode-alerts-read']) assertStringIncludes(html, marker);
  assertEquals((html.match(/id="episode-alerts"/g)||[]).length,1);
  assertEquals((html.match(/id="following-activity"/g)||[]).length,1);
  for (const marker of ['function renderEpisodeAlerts()','function renderFollowingActivity()','unreadEpisodeAlerts.length+" unread · "+followingActivity.length+" updates"','section.hidden=!notificationPreferences.episodeAlerts','section.hidden=!notificationPreferences.followingActivity']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-notification-center__panels");
});


Deno.test("Listener episode alert history archives detected alerts and supports read-state filters", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['id="notification-archive-heading"','data-alert-archive-filter','data-alert-archive-list','data-alert-archive-count']) assertStringIncludes(html, marker);
  for (const marker of ['let followingActivity=[],unreadEpisodeAlerts=[],episodeAlertArchive=[]','function persistEpisodeAlertState()','function renderEpisodeAlertArchive()','function updateEpisodeAlertReadState(id,isRead)','alerts:episodeAlertArchive.slice(-episodeAlertRetentionLimit)','data-alert-archive-toggle','renderEpisodeAlertArchive();']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-notification-center__archive");
  assertStringIncludes(script, 'filter==="unread"');
  assertStringIncludes(script, 'filter==="read"');
});


Deno.test("Listener alert archive supports search, sorting, retention limits, and clearing read entries", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['data-alert-archive-search','data-alert-archive-sort','data-alert-archive-retention','data-alert-archive-clear-read','data-alert-archive-status']) assertStringIncludes(html, marker);
  for (const marker of ['function renderEpisodeAlertArchive()','toLocaleLowerCase()','sort==="oldest"','sort==="title"','episodeAlertRetentionLimit=100','slice(-episodeAlertRetentionLimit)','data-alert-archive-clear-read','filter(item=>!item.isRead)']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-notification-archive-tools");
});


Deno.test("Listener notification center exposes accessible status, list, action, and focus semantics", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['role="status" aria-live="polite"','role="list" aria-label="Archived episode alerts"','aria-controls="notification-archive-list"','alert-archive-retention-help','data-episode-alerts-read disabled']) assertStringIncludes(html, marker);
  for (const marker of ['row.setAttribute("role","listitem")','toggle.setAttribute("aria-pressed",String(item.isRead))','toggle.setAttribute("aria-label"','clearRead.disabled=!episodeAlertArchive.some(item=>item.isRead)','markAll.disabled=unreadEpisodeAlerts.length===0']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, "focus-visible");
  assertStringIncludes(styles, "prefers-reduced-motion:reduce");
});


Deno.test("Listener notification preferences support reversible pause without deleting alert history", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  assertStringIncludes(html, 'data-pref-notifications-paused');
  assertStringIncludes(html, 'New episodes will still be detected and kept in your alert history.');
  assertStringIncludes(script, 'paused:saved.paused===true');
  assertStringIncludes(script, 'paused:paused?.checked===true');
  assertStringIncludes(script, 'notificationPreferences.paused||(!notificationPreferences.episodeAlerts&&!notificationPreferences.followingActivity)');
  assertStringIncludes(script, 'one("[data-pref-notifications-paused]")?.addEventListener("change",saveNotificationPreferences)');
});

 
Deno.test("Listener Studio dashboard summarizes personal activity and links to key sections", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['id="listener-dashboard"','data-dashboard-continue','data-dashboard-following','data-dashboard-saved','data-dashboard-alerts','href="#library"','href="#playlists"','href="#recommendations"']) assertStringIncludes(html, marker);
  for (const marker of ['one("[data-dashboard-continue]")','one("[data-dashboard-following]")','one("[data-dashboard-saved]")','one("[data-dashboard-alerts]")']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-listener-dashboard__grid");
});

 
Deno.test("Personalized recommendations support saved interests, reasons, and reversible dismissals", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['data-recommendation-interests','data-recommendation-save-interests','data-recommendation-reset-dismissed','data-recommendation-status']) assertStringIncludes(html, marker);
  for (const marker of ['recommendationDismissKey','Matches a topic interest you saved','Related to your listening activity','Not interested']) assertStringIncludes(script, marker);
  assertStringIncludes(html, 'Restore dismissed suggestions');
  assertStringIncludes(styles, ".cr-recommendation-tools");
});

 
Deno.test("Recommendation feedback personalizes ranking and tracks recent suggestions locally", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['data-recommendation-recent','RECENTLY RECOMMENDED']) assertStringIncludes(html, marker);
  for (const marker of ['recommendationFeedbackKey','moreCategories','lessCategories','Fewer like this','More in ','aria-pressed','recommendationFeedback.recent','freshnessA']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-recent-recommendations");
});

 
Deno.test("Recommendation transparency and listener data controls are present", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ['data-recommendation-reset-feedback','data-recommendation-clear-recent','data-recommendation-clear-interests','cr-listener-privacy-note']) assertStringIncludes(html, marker);
  for (const marker of ['Why am I seeing this?','recommendationFeedback={liked:[],disliked:[],moreCategories:[],lessCategories:[],recent:[]}','Your recently recommended history was cleared','Your saved topic interests were cleared']) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-recommendation-why");
});


Deno.test("Listener recommendations provide searchable category and sort filters", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["data-recommendation-search","data-recommendation-category","data-recommendation-sort","data-recommendation-count"]) assertStringIncludes(html, marker);
  for (const marker of ["recommendationSearchTerm","recommendationCategoryFilter","recommendationSortMode","No shows match those filters","visibleRanked.slice(0,12)"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-recommendation-filters");
});


Deno.test("Listener discovery renders curated collections from catalog signals", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  assertStringIncludes(html, "data-discovery-collections");
  for (const marker of ["New & noteworthy","Popular across the network","Picked around your interests","Pacific Northwest voices","Hidden gems"]) assertStringIncludes(script, marker);
  for (const marker of ["is_featured===true","rankingMap.has(show.id)","preferredCategories.some","pnwPattern","stats.plays<25"]) assertStringIncludes(script, marker);
  assertStringIncludes(script, 'link.href="podcast.html?id="+encodeURIComponent(show.id)');
  assertStringIncludes(styles, ".cr-discovery-collection__items");
});


Deno.test("Listener discovery collections support save, browse, follow, and queue actions", async () => {
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["cr-listener-saved-discovery-collections-v1","Save collection","Browse all (","Follow","Queue latest episodes","podcast_public_episodes","CrowRulesPlayer?.addToQueue","aria-expanded","aria-pressed"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-discovery-collection__controls");
});


Deno.test("Listener Saved Collections Studio supports saved and custom collections", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["data-custom-collection-form","cr-custom-collection-name","data-saved-collections-studio","data-custom-collection-status"]) assertStringIncludes(html, marker);
  for (const marker of ["cr-listener-custom-collections-v1","Saved discovery collections","Your custom collections","Create a collection","Add to collection…","Remove show","Delete collection","custom.showIds"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-saved-collections-studio");
});


Deno.test("Listener custom collections support artwork, descriptions, ordering, playback and explicit sharing", async () => {
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["custom.description","custom.artwork","Move up","Move down","Queue collection","Share…","navigator.share","navigator.clipboard?.writeText","custom.showIds[current]"]) assertStringIncludes(script, marker);
  for (const marker of [".cr-custom-collection__artwork",".cr-custom-collection__description",".cr-custom-collection__toolbar",".cr-custom-collection__order"]) assertStringIncludes(styles, marker);
});


Deno.test("Listener custom collection management supports search, filters, sorting, duplication and export", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["data-custom-collection-search","data-custom-collection-filter","data-custom-collection-sort","has-shows","Recently updated","Most shows"]) assertStringIncludes(html, marker);
  for (const marker of ["matches","sortMode===\"name\"","sortMode===\"count\"","Duplicate","Export","URL.createObjectURL","JSON.stringify(payload","updatedAt"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-collection-management-tools");
});


Deno.test("Listener custom collection portability validates, imports, merges, replaces, and backs up JSON", async () => {
  const html = await Deno.readTextFile("listener-studio.html");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  const styles = await Deno.readTextFile("assets/css/listener-studio.css");
  for (const marker of ["data-custom-collection-import-form","data-custom-collection-export-all","accept=\"application/json,.json\"","Merge into existing collections","Replace all custom collections"]) assertStringIncludes(html, marker);
  for (const marker of ["crowrules-listener-collections","normalizeImportedCollections","normalizeImportedCollections(payload)","file.size>1048576","window.confirm","mode===\"replace\"","new Set([...existing.showIds,...item.showIds])","persistCustomCollections()","JSON.parse(await file.text())"]) assertStringIncludes(script, marker);
  assertStringIncludes(styles, ".cr-collection-portability");
});


Deno.test("Phase 3.47 collection sync plan preserves a separate owner-scoped data model and conflict safety", async () => {
  const plan = await Deno.readTextFile("docs/PHASE-3.47-CROSS-DEVICE-COLLECTION-SYNC-PLAN.md");
  const script = await Deno.readTextFile("assets/js/listener-studio.js");
  for (const marker of ["cr-listener-custom-collections-v1:","cr_podcast_playlists_v5","cr_podcast_playlist_items_v5","community_collections","revision","auth.uid()","WITH CHECK","optimistic concurrency","tombstones","service-role key","Approval gate"]) assertStringIncludes(plan, marker);
  assertStringIncludes(script, "cr-listener-custom-collections-v1:"+String.raw+"<user.id>");
  assertStringIncludes(plan, "No sync code, database objects, policies, grants, secrets, or production settings are changed");
});
