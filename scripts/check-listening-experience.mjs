import { readFileSync } from "node:fs";

const library = readFileSync("assets/js/library.js", "utf8");
const checks = [
  ["Continue Listening cards explicitly mark resume actions", library.includes("data-resume=\"'+(resume?\"true\":\"false\")+'\"")],
  ["Resume actions pass the saved position into the player", library.includes('play(ep,b.dataset.resume==="true"?Number(row?.position_seconds||0):0)')],
  ["Resume progress is exposed accessibly to assistive technology", library.includes('role="progressbar" aria-label="Listening progress"') && library.includes("aria-valuenow=\"'+Math.round(pct)+'\"")],
  ["Broken episode artwork falls back to the CrowRules logo", library.includes('img.closest(".cr-media-art")') && library.includes('img.src=logo')]
];
const failed=checks.filter(([,ok])=>!ok);
for(const [name,ok] of checks)console.log((ok?"PASS: ":"FAIL: ")+name);
if(failed.length)throw new Error(failed.length+" listening experience regression check(s) failed.");
console.log("PASS: "+checks.length+" listening experience regression checks.");
