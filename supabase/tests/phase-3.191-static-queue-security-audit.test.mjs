import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {test} from "node:test";

const tracked=execFileSync("git",["ls-files","-z"],{encoding:"utf8"}).split("\0").filter(Boolean);
const runtimePaths=tracked.filter(path =>
  path==="assets/js/playlist-queue-dashboard.js" ||
  path==="queue-control-room.html" ||
  /^prototypes\/(?:playlist-queue[^/]*|episode-playlist-[^/]*|collection-sync-[^/]*)\.(?:js|html)$/.test(path) ||
  path==="prototypes/playlist-full-sync-integration.js"
);
const sources=new Map(runtimePaths.map(path=>[path,readFileSync(path,"utf8")]));
const read=(path)=>{assert.ok(sources.has(path),`expected tracked runtime file: ${path}`);return sources.get(path);};
const entries=[...sources.entries()];

test("queue runtime contains no high-confidence embedded secrets",()=>{
 const patterns=[
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bsb_secret_[A-Za-z0-9_-]{12,}/,
  /\bsk_(?:live|test)_[A-Za-z0-9]{12,}/,
  /\bSUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*["'`][^"'`]+["'`]/i,
  /\bserviceRoleKey\s*[:=]\s*["'`][^"'`]+["'`]/,
  /\bservice_role_key\s*[:=]\s*["'`][^"'`]+["'`]/i,
  /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/
 ];
 const hits=[];
 for(const [path,source] of entries)for(const pattern of patterns)if(pattern.test(source))hits.push(path);
 assert.deepEqual(hits,[]);
});

test("queue integration runtime contains no hard-coded production project reference",()=>{
 const hits=entries.filter(([,source])=>source.includes("cevylpnoexugwgygvtgu")).map(([path])=>path);
 assert.deepEqual(hits,[]);
});

test("synthetic dashboard and staging/read adapters have no direct network or Supabase client transport",()=>{
 const paths=["assets/js/playlist-queue-dashboard.js","prototypes/playlist-queue-staging-harness.js","prototypes/playlist-queue-read-adapter.js"];
 const transport=/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bcreateClient\s*\(|\.from\s*\(/;
 for(const path of paths)assert.doesNotMatch(read(path),transport,path);
});

test("queue dashboard uses in-memory demo data and keeps lifecycle feature disabled",()=>{
 const source=read("assets/js/playlist-queue-dashboard.js");
 assert.match(source,/createMemoryQueueStore\s*\(/);
 assert.match(source,/createPlaylistQueueLifecycle\s*\(\s*\{[^}]*featureEnabled\s*:\s*false/s);
 assert.doesNotMatch(source,/createClient\s*\(|\.from\s*\(/);
});

test("queue read adapter exposes only the injected read capability and hard-disables feature use",()=>{
 const source=read("prototypes/playlist-queue-read-adapter.js");
 assert.match(source,/Object\.keys\(source\)\.every\(key\s*=>\s*key\s*===\s*["']readQueueRecords["']\)/);
 assert.match(source,/featureEnabled\s*:\s*false/);
 assert.doesNotMatch(source,/\b(?:insert|update|upsert|delete|rpc|mutate)\s*\(/i);
});

test("staging harness requires staging and explicitly rejects writes/live reads/privileged keys",()=>{
 const source=read("prototypes/playlist-queue-staging-harness.js");
 assert.match(source,/config\.environment\s*!==\s*["']staging["']/);
 assert.match(source,/config\.writesEnabled\s*!==\s*false/);
 assert.match(source,/config\.serverReadEnabled\s*!==\s*false/);
 for(const key of ["serviceRoleKey","service_role_key","service_role","secretKey","secret_key"])assert.ok(source.includes(`"${key}"`));
});
