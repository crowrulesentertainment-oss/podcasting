import { readFileSync } from "node:fs";

const app = readFileSync("assets/js/app.js", "utf8");
const foundationCss = readFileSync("assets/css/v3-foundation.css", "utf8");
const start = app.indexOf("async function home(){");
const end = app.indexOf("async function discover(){", start);
if (start < 0 || end <= start) throw new Error("Homepage function boundaries could not be found.");

const home = app.slice(start, end);
const checks = [
  ["Shared v3 foundation stylesheet is injected by the common app shell", app.includes('link[data-cr-v3-foundation]') && app.includes("v3-foundation.css?v=20261201-1")],
  ["Mobile navigation dock has safe-area and touch-target styling", foundationCss.includes(".cr-mobile-dock") && foundationCss.includes("env(safe-area-inset-bottom") && foundationCss.includes("min-height:48px")],
  ["Homepage query timeout helper exists", home.includes("const homeQuery=async") && home.includes("timed out after")],
  ["Core homepage queries use bounded requests", home.includes('homeQuery(()=>shows(100),[],"Published shows")') && home.includes('homeQuery(()=>eps(24),[],"Published episodes")')],
  ["Member enrichment queries have a bounded timeout and empty fallback", home.includes('"Homepage member details",5000') && home.includes("memberDetails||[{data:[]},{data:[]},{data:[]}]")],
  ["Network count requests do not block homepage rendering", !home.includes("await refreshHomeNetworkCounts();")],
  ["Membership growth requests do not block homepage rendering", !home.includes("await renderMembershipGrowth();")],
  ["Optional growth DOM nodes are null-safe", home.includes("if(arrowNode)arrowNode.textContent=arrow;") && home.includes("if(netNode)netNode.textContent=")],
  ["Homepage shelves use a null-safe DOM writer", app.includes("function setHomeHTML(selector,html){const node=$(selector);if(!node)return null;node.innerHTML=html;return node}")],
  ["Newest podcast shelf is guarded before rendering", home.includes('setHomeHTML("#homeNewestPodcasts"') && home.includes("addShelfArrows(newestPodcastRail)")],
  ["Newest episode shelf is guarded before rendering", home.includes('setHomeHTML("#homeNewestEpisodes"') && home.includes("addShelfArrows(newestEpisodeRail)")],
  ["Newest member shelf is guarded before rendering", home.includes('setHomeHTML("#homeNewestMembers"') && home.includes("addShelfArrows(newestMemberRail)")],
  ["Core show and episode shelves are guarded before rendering", home.includes('setHomeHTML("#shows"') && home.includes('setHomeHTML("#episodes"') && home.includes('setHomeHTML("#homeCrowRulesOriginals"') ],
  ["Legacy direct null-prone newest podcast assignment is absent", !home.includes('($("#homeNewestPodcasts")||{}).innerHTML=')]
];

const failed = checks.filter(([, ok]) => !ok);
for (const [label, ok] of checks) console.log((ok ? "PASS: " : "FAIL: ") + label);
if (failed.length) throw new Error(failed.length + " homepage loading regression check(s) failed.");
console.log("PASS: " + checks.length + " homepage loading regression checks.");
