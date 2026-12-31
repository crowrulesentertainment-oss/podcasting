import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { XMLParser } from "npm:fast-xml-parser@4.5.3";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://crowrulesentertainment-oss.github.io/podcasting/";
const CORS = {
  "Access-Control-Allow-Origin": "https://crowrulesentertainment-oss.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store"
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text", trimValues: true, parseTagValue: false, processEntities: true });
const text = (v: any): string => typeof v === "string" || typeof v === "number" ? String(v).trim() : v && typeof v === "object" ? text(v["#text"] ?? "") : "";
const arr = (v: any): any[] => v == null ? [] : Array.isArray(v) ? v : [v];
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,64) || "episode";
const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))].slice(0,12).map(x=>x.toString(16).padStart(2,"0")).join("");
async function hashFull(s:string) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,"0")).join(""); }
function safeUrl(value: string, allowHttp = false) {
  try {
    const u = new URL(value);
    if (!(u.protocol === "https:" || (allowHttp && u.protocol === "http:"))) return null;
    if (u.username || u.password || !u.hostname || u.hostname.startsWith("[") || /^\\d{1,3}(\.\\d{1,3}){3}$/.test(u.hostname) || u.hostname === "localhost" || u.hostname.endsWith(".localhost") || u.hostname.endsWith(".local")) return null;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.|224\.|240\.)/.test(u.hostname) || u.hostname === "::1" || u.hostname.startsWith("fc") || u.hostname.startsWith("fd") || u.hostname.startsWith("fe80:")) return null;
    return u.toString();
  } catch { return null; }
}
async function fetchFeed(raw: string) {
  const feedUrl = safeUrl(raw);
  if (!feedUrl) throw new Error("Enter a public HTTPS RSS or Atom feed URL.");
  const host = new URL(feedUrl).hostname;
  if (!/^[a-z0-9.-]+$/i.test(host)) throw new Error("This feed host is not supported.");
  const privateIp = (ip:string) => {
    const v=ip.toLowerCase();
    return /^(127\.|10\.|192\.168\.|169\.254\.|0\.|224\.|240\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.)/.test(v)
      || v==="::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80:")
      || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.") || v.startsWith("::ffff:169.254.");
  };
  for (const type of ["A","AAAA"] as const) {
    try {
      const records = await Deno.resolveDns(host, type);
      if (records.some(privateIp)) throw new Error("Private network feed hosts are not allowed.");
    } catch (e) {
      if (String(e?.message || e).includes("Private network")) throw e;
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let response: Response;
  try {
    response = await fetch(feedUrl, { headers: { "User-Agent":"CrowRulesPodcastingRSS/1.0 (+https://crowrulesentertainment-oss.github.io/podcasting/)", "Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5" }, redirect:"manual", signal:controller.signal });
  } finally { clearTimeout(timer); }
  if (response.status >= 300 && response.status < 400) throw new Error("This feed redirects. Please submit the final HTTPS feed URL.");
  if (!response.ok) throw new Error("The feed server returned HTTP " + response.status + ".");
  const type = response.headers.get("content-type") || "";
  const body = await response.text();
  if (body.length > 2_000_000) throw new Error("The RSS feed is larger than the 2 MB import limit.");
  if (!body.trim() || (!body.includes("<") && !type.includes("xml"))) throw new Error("The URL did not return an XML RSS or Atom feed.");
  const root = parser.parse(body);
  const channel = root?.rss?.channel || root?.channel || root?.feed || root?.["rdf:RDF"];
  if (!channel) throw new Error("We could not find an RSS or Atom channel in this document.");
  const atom = !!root?.feed;
  const items = atom ? arr(channel.entry) : arr(channel.item || channel.items);
  const image = text(channel?.image?.url) || text(channel?.["itunes:image"]?.["@_href"]) || text(channel?.image?.["@_href"]) || text(channel?.logo);
  const title = text(channel.title) || text(channel["itunes:author"]) || "";
  if (!title) throw new Error("The feed is missing a show title.");
  const episodes = items.slice(0,500).map((item:any) => {
    const enclosure = item.enclosure || arr(item.link).find((x:any)=>x?.["@_rel"]==="enclosure");
    const audio = text(enclosure?.["@_url"] || enclosure?.href || item["media:content"]?.["@_url"]);
    const itemTitle = text(item.title) || "Untitled episode";
    const guid = text(item.guid) || text(item.id) || text(item.link) || itemTitle + "|" + text(item.pubDate || item.published);
    const mediaUrl = safeUrl(audio);
    const itemImage = text(item?.["itunes:image"]?.["@_href"]) || text(item?.image?.["@_href"]) || image;
    const durationText = text(item["itunes:duration"]);
    let duration: number | null = null;
    if (/^\d+(\.\d+)?$/.test(durationText)) duration = Math.floor(Number(durationText));
    else if (/^\d{1,2}:\d{2}:\d{2}$/.test(durationText)) { const [h,m,s]=durationText.split(":").map(Number); duration=h*3600+m*60+s; }
    else if (/^\d{1,2}:\d{2}$/.test(durationText)) { const [m,s]=durationText.split(":").map(Number); duration=m*60+s; }
    return { guid, title:itemTitle, description:text(item["content:encoded"] || item.description || item.summary || item.content), audio_url:mediaUrl, artwork_url:safeUrl(itemImage || ""), published_at:parseDate(text(item.pubDate || item.published || item.updated)), duration_seconds:duration, explicit:/^(yes|true|explicit)$/i.test(text(item["itunes:explicit"]) || text(item.explicit)), episode_number:toInt(text(item["itunes:episode"])), season_number:toInt(text(item["itunes:season"])), link:safeUrl(text(item.link) || "") };
  }).filter((e:any)=>e.audio_url);
  return {
    feed_url:feedUrl, title, description:text(channel.description || channel.subtitle), artwork_url:safeUrl(image || ""), author_name:text(channel["itunes:author"] || channel.author?.name || channel.author), author_email:text(channel["itunes:email"] || channel.author?.email), website_url:safeUrl(text(channel.link) || ""), category:text(channel["itunes:category"]?.["@_text"] || channel.category), language:text(channel.language || channel["@_xml:lang"]) || "en-us", explicit_content:/^(yes|true|explicit)$/i.test(text(channel["itunes:explicit"])), episodes, episode_count:episodes.length, feed_etag:response.headers.get("etag"), feed_last_modified:response.headers.get("last-modified")
  };
}
function parseDate(s:string) { const d=s?new Date(s):null; return d && !Number.isNaN(d.getTime())?d.toISOString():null; }
function toInt(s:string) { const n=Number(s); return Number.isInteger(n)&&n>=0?n:null; }
async function sendGuestEmail(to:string, subject:string, html:string) {
  const key=Deno.env.get("BREVO_API_KEY")||"";
  const from=Deno.env.get("PODCAST_EMAIL_FROM")||Deno.env.get("HUB_EMAIL_FROM")||Deno.env.get("DREAMSCAPES_EMAIL_FROM")||"";
  if(!key||!from) throw new Error("Guest email verification is not configured. Please try again later or contact CrowRules.");
  const textContent=html.replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/\s+/g," ").trim();
  const response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":key,"accept":"application/json","content-type":"application/json"},body:JSON.stringify({sender:{email:from,name:"CrowRules Podcasting"},to:[{email:to}],subject,htmlContent:html,textContent}),signal:AbortSignal.timeout(20000)});
  const responseText=await response.text();
  if(!response.ok) throw new Error("Brevo could not send the guest verification email ("+response.status+").");
  try{return JSON.parse(responseText);}catch{return {success:true};}
}
function randomToken() { const bytes=crypto.getRandomValues(new Uint8Array(32)); return [...bytes].map(x=>x.toString(16).padStart(2,"0")).join(""); }
function emailHtml(title:string,body:string,link?:string) {
  const escapeHtml=(value:string)=>value.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));
  const safeTitle=escapeHtml(title), safeBody=escapeHtml(body);
  return `<div style="font-family:Arial,sans-serif;background:#08090b;color:#f5f1ed;padding:32px"><div style="max-width:600px;margin:auto;border:1px solid #49333a;border-radius:14px;padding:28px"><p style="color:#d9b77f;font-weight:bold;letter-spacing:2px">CROWRULES PODCASTING</p><h1>${safeTitle}</h1><p>${safeBody}</p>${link?`<p style="margin:28px 0"><a style="background:#a82035;color:#fff;text-decoration:none;padding:14px 20px;border-radius:8px;font-weight:bold" href="${link}">Verify email address</a></p><p style="word-break:break-all;color:#aaa">${link}</p>`:""}<p style="color:#aaa;font-size:12px">If you did not request this, you can ignore this message.</p></div></div>`;
}
async function authUser(req:Request) {
  const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token) throw new Error("Sign in to continue.");
  const authClient=createClient(SUPABASE_URL,ANON,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await authClient.auth.getUser(token);
  if(error||!data.user) throw new Error("Your sign-in session is invalid or expired.");
  return data.user;
}
async function requireAdmin(db:any,userId:string) {
  const {data,error}=await db.from("cr_admins").select("role,is_active").eq("user_id",userId).eq("is_active",true).maybeSingle();
  if(error) throw error;
  if(!data||!["admin","owner","super_admin"].includes(String(data.role||"").toLowerCase())) throw new Error("Administrator access required.");
}
async function syncSource(db:any, source:any) {
  const feed=await fetchFeed(source.feed_url);
  const {data:show,error:showError}=await db.from("podcasts").select("id,title").eq("id",source.podcast_id).single();
  if(showError) throw showError;
  let added=0,updated=0;
  for(const ep of feed.episodes) {
    const guid=String(ep.guid||ep.audio_url).slice(0,2000);
    const {data:map,error:mapError}=await db.from("rss_imported_episodes").select("id,podcast_episode_id").eq("feed_source_id",source.id).eq("guid",guid).maybeSingle();
    if(mapError) throw mapError;
    const row={podcast_id:show.id,title:ep.title,slug:slug(ep.title)+"-"+(await hash(guid)).slice(0,8),description:ep.description||null,audio_url:ep.audio_url,published_at:ep.published_at,duration_seconds:ep.duration_seconds,artwork_url:ep.artwork_url||feed.artwork_url||null,thumbnail_url:ep.artwork_url||feed.artwork_url||null,is_explicit:ep.explicit,status:"published",is_published:true,is_active:true,access_level:"free",episode_number:ep.episode_number,season_number:ep.season_number,episode_key:"rss:"+await hash(guid)};
    if(map?.podcast_episode_id) {
      const {error}=await db.from("podcast_episodes").update(row).eq("id",map.podcast_episode_id);
      if(error) throw error;
      await db.from("rss_imported_episodes").update({source_url:ep.link,last_seen_at:new Date().toISOString()}).eq("id",map.id);
      updated++;
    } else {
      const {data:created,error}=await db.from("podcast_episodes").insert(row).select("id").single();
      if(error) throw error;
      const {error:linkError}=await db.from("rss_imported_episodes").insert({feed_source_id:source.id,podcast_episode_id:created.id,guid,source_url:ep.link});
      if(linkError) throw linkError;
      added++;
    }
  }
  await db.from("podcasts").update({title:feed.title,description:feed.description||null,artwork_url:feed.artwork_url||null,website_url:feed.website_url||null,author_name:feed.author_name||null,author_email:feed.author_email||null,category:feed.category||"Talk & Commentary",language:feed.language||"en-us",explicit_content:feed.explicit_content,rss_url:source.feed_url,updated_at:new Date().toISOString()}).eq("id",show.id);
  const status=feed.episodes.length?"success":"warning";
  await db.from("rss_feed_sources").update({feed_etag:feed.feed_etag,feed_last_modified:feed.feed_last_modified,last_synced_at:new Date().toISOString(),next_sync_at:new Date(Date.now()+30*60*1000).toISOString(),last_sync_status:status,last_sync_error:null,consecutive_failures:0,updated_at:new Date().toISOString()}).eq("id",source.id);
  await db.from("rss_sync_logs").insert({feed_source_id:source.id,status,episodes_seen:feed.episodes.length,episodes_added:added,episodes_updated:updated,message:"Feed synchronized successfully."});
  return {show_title:feed.title,episodes_seen:feed.episodes.length,episodes_added:added,episodes_updated:updated};
}
Deno.serve(async (req:Request) => {
  if(req.method==="OPTIONS") return new Response("ok",{headers:CORS});
  if(req.method!=="POST") return json({error:"Method not allowed."},405);
  try {
    const db=createClient(SUPABASE_URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
    const body=await req.json().catch(()=>({}));
    const action=String(body.action||"");
    if(action==="cron-sync") {
      const supplied=req.headers.get("x-rss-cron-token")||"";
      const {data:secret,error:secretError}=await db.from("rss_cron_tokens").select("token").eq("id",true).eq("active",true).maybeSingle();
      if(secretError) throw secretError;
      if(!supplied||!secret?.token||supplied!==secret.token) return json({error:"Unauthorized scheduled sync."},401);
      const {data:sources,error:sourceError}=await db.from("rss_feed_sources").select("*").eq("is_active",true).lte("next_sync_at",new Date().toISOString()).limit(6);
      if(sourceError) throw sourceError;
      const results=[];
      for(const source of sources||[]) {
        try { results.push({source_id:source.id,...await syncSource(db,source)}); }
        catch(e) {
          const message=String(e?.message||e).slice(0,1000);
          await db.from("rss_feed_sources").update({last_sync_status:"error",last_sync_error:message,next_sync_at:new Date(Date.now()+Math.min(24,2**Math.min(source.consecutive_failures||0,4))*60*60*1000).toISOString(),consecutive_failures:(source.consecutive_failures||0)+1}).eq("id",source.id);
          await db.from("rss_sync_logs").insert({feed_source_id:source.id,status:"error",message});
          results.push({source_id:source.id,error:message});
        }
      }
      return json({results,processed:results.length});
    }
    if(action==="preview") {
      const feed=await fetchFeed(String(body.feed_url||""));
      return json({preview:{...feed,episodes:feed.episodes.slice(0,8)}});
    }
    if(action==="guest-start") {
      const name=String(body.submitter_name||"").trim().slice(0,120);
      const email=String(body.submitter_email||"").trim().toLowerCase().slice(0,254);
      if(name.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter your name and a valid email address.");
      if(body.ownership_confirmed!==true||body.rights_confirmed!==true) throw new Error("Confirm podcast authorization and content rights before submitting.");
      const {count,error:rateError}=await db.from("rss_submissions").select("id",{count:"exact",head:true}).is("user_id",null).eq("submitter_email",email).gte("created_at",new Date(Date.now()-24*60*60*1000).toISOString());
      if(rateError) throw rateError;
      if((count||0)>=3) throw new Error("For safety, this email can start up to three guest submissions in 24 hours.");
      const feed=await fetchFeed(String(body.feed_url||""));
      if(!feed.episodes.length) throw new Error("The feed needs at least one playable episode before it can be submitted.");
      const normalized=feed.feed_url.replace(/\/$/,"").toLowerCase();
      const {data:existing}=await db.from("rss_submissions").select("id,status").eq("normalized_feed_url",normalized).maybeSingle();
      if(existing) throw new Error("This RSS feed has already been submitted. Current status: "+existing.status.replace("_"," ")+".");
      const {data:already}=await db.from("podcasts").select("id").eq("rss_url",feed.feed_url).maybeSingle();
      if(already) throw new Error("This RSS feed is already represented in the CrowRules directory.");
      const token=randomToken(), tokenHash=await hashFull(token);
      const {data:submission,error}=await db.from("rss_submissions").insert({user_id:null,submitter_name:name,submitter_email:email,email_verified_at:null,guest_verify_token_hash:tokenHash,guest_verify_expires_at:new Date(Date.now()+24*60*60*1000).toISOString(),feed_url:feed.feed_url,normalized_feed_url:normalized,status:"pending_verification",show_title:feed.title,show_description:feed.description,artwork_url:feed.artwork_url,author_name:feed.author_name,author_email:feed.author_email,website_url:feed.website_url,category:feed.category,language:feed.language,explicit_content:feed.explicit_content,feed_preview:{episode_count:feed.episode_count,episodes:feed.episodes.slice(0,8)},ownership_confirmed:true,rights_confirmed:true}).select("id,show_title,status,created_at").single();
      if(error) throw error;
      const link=SITE+"submit-podcast/verify/?token="+encodeURIComponent(token);
      try { await sendGuestEmail(email,"Verify your CrowRules podcast submission",emailHtml("Verify your email address","Click below to verify your email and send your podcast to the CrowRules review queue. This link expires in 24 hours.",link)); }
      catch(e) { await db.from("rss_submissions").delete().eq("id",submission.id); throw e; }
      return json({success:true,submission,message:"Check your email for a verification link. Your show will enter review after you verify."});
    }
    if(action==="guest-verify") {
      const token=String(body.token||"").trim();
      if(!/^[a-f0-9]{64}$/i.test(token)) throw new Error("This verification link is invalid or incomplete.");
      const tokenHash=await hashFull(token);
      const {data:submission,error}=await db.from("rss_submissions").select("id,status,guest_verify_expires_at,submitter_email").eq("guest_verify_token_hash",tokenHash).is("user_id",null).maybeSingle();
      if(error) throw error;
      if(!submission) throw new Error("This verification link has already been used or is invalid.");
      if(!submission.guest_verify_expires_at||new Date(submission.guest_verify_expires_at).getTime()<Date.now()) throw new Error("This verification link has expired. Please submit the feed again.");
      const {error:updateError}=await db.from("rss_submissions").update({status:"pending",email_verified_at:new Date().toISOString(),guest_verify_token_hash:null,guest_verify_expires_at:null,updated_at:new Date().toISOString()}).eq("id",submission.id);
      if(updateError) throw updateError;
      return json({success:true,message:"Your email is verified. Your podcast is now waiting for CrowRules administrator review."});
    }
    const user=await authUser(req);
    if(action==="submit") {
      const {data:member,error:memberError}=await db.from("members").select("id").eq("user_id",user.id).maybeSingle();
      if(memberError) throw memberError;
      if(!member) throw new Error("Complete your CrowRules member profile before submitting a show.");
      if(body.ownership_confirmed!==true||body.rights_confirmed!==true) throw new Error("Confirm podcast ownership or authorization and content rights before submitting.");
      const {count:recentCount,error:rateError}=await db.from("rss_submissions").select("id",{count:"exact",head:true}).eq("user_id",user.id).gte("created_at",new Date(Date.now()-24*60*60*1000).toISOString());
      if(rateError) throw rateError;
      if((recentCount||0)>=5) throw new Error("For safety, each account can submit up to five RSS feeds in a 24-hour period.");
      const feed=await fetchFeed(String(body.feed_url||""));
      const normalized=feed.feed_url.replace(/\/$/,"").toLowerCase();
      const {data:existing}=await db.from("rss_submissions").select("id,status").eq("normalized_feed_url",normalized).maybeSingle();
      if(existing) throw new Error("This RSS feed has already been submitted. Current status: "+existing.status+".");
      const {data:already}=await db.from("podcasts").select("id").eq("rss_url",feed.feed_url).maybeSingle();
      if(already) throw new Error("This RSS feed is already represented in the CrowRules directory.");
      const {data:submission,error}=await db.from("rss_submissions").insert({user_id:user.id,feed_url:feed.feed_url,normalized_feed_url:normalized,show_title:feed.title,show_description:feed.description,artwork_url:feed.artwork_url,author_name:feed.author_name,author_email:feed.author_email,website_url:feed.website_url,category:feed.category,language:feed.language,explicit_content:feed.explicit_content,feed_preview:{episode_count:feed.episode_count,episodes:feed.episodes.slice(0,8)},ownership_confirmed:true,rights_confirmed:true}).select("id,status,show_title,created_at").single();
      if(error) throw error;
      return json({submission,message:"Your podcast has been submitted for CrowRules review."});
    }
    if(action==="remove-submission") {
      const id=String(body.submission_id||"").trim();
      if(!id) throw new Error("Choose a submission to remove.");
      const {data:submission,error:lookupError}=await db.from("rss_submissions").select("id,status,user_id").eq("id",id).eq("user_id",user.id).maybeSingle();
      if(lookupError) throw lookupError;
      if(!submission) throw new Error("That submission was not found on your account.");
      if(submission.status==="approved"||submission.status==="published") throw new Error("Approved podcasts cannot be removed here. Contact CrowRules to request removal from the public directory.");
      const {error:deleteError}=await db.from("rss_submissions").delete().eq("id",id).eq("user_id",user.id);
      if(deleteError) throw deleteError;
      return json({success:true,message:"Your podcast submission has been removed."});
    }
    if(action==="mine") {
      const {data,error}=await db.from("rss_submissions").select("id,feed_url,status,show_title,artwork_url,admin_notes,created_at,reviewed_at,podcast_id").eq("user_id",user.id).order("created_at",{ascending:false});
      if(error) throw error;
      const {data:sources,error:sourceError}=await db.from("rss_feed_sources").select("id,podcast_id,feed_url,last_synced_at,next_sync_at,last_sync_status,last_sync_error,consecutive_failures,is_active").eq("owner_user_id",user.id);
      if(sourceError) throw sourceError;
      return json({submissions:data||[],sources:sources||[]});
    }
    await requireAdmin(db,user.id);
    if(action==="admin-preview") {
      const id=String(body.submission_id||"");
      if(!id) throw new Error("Choose a podcast submission to preview.");
      const {data:submission,error}=await db.from("rss_submissions").select("id,status,feed_url").eq("id",id).single();
      if(error) throw error;
      if(submission.status==="pending_verification") throw new Error("This guest submission must be email-verified before preview.");
      const preview=await fetchFeed(submission.feed_url);
      return json({preview:{...preview,episodes:preview.episodes.slice(0,8)}});
    }
    if(action==="admin-list") {
      const {data:submissions,error}=await db.from("rss_submissions").select("*").order("created_at",{ascending:false}).limit(200);
      if(error) throw error;
      const {data:sources,error:se}=await db.from("rss_feed_sources").select("*,podcasts(title)").order("created_at",{ascending:false}).limit(300);
      if(se) throw se;
      const {data:podcasts,error:pe}=await db.from("podcasts").select("id,title,slug,category,rss_url,status,artwork_url,created_at,updated_at").order("created_at",{ascending:false}).limit(500);
      if(pe) throw pe;
      const {count:episodes}=await db.from("rss_imported_episodes").select("id",{count:"exact",head:true});
      return json({submissions:submissions||[],sources:sources||[],podcasts:podcasts||[],imported_episode_count:episodes||0});
    }
    if(action==="directory-status") {
      const id=String(body.podcast_id||"");
      const status=String(body.status||"");
      if(!id||!["published","archived"].includes(status)) throw new Error("Choose a podcast and a valid directory status.");
      const {data:show,error:showError}=await db.from("podcasts").select("id,status").eq("id",id).maybeSingle();
      if(showError) throw showError;
      if(!show) throw new Error("Podcast record not found.");
      if(!["published","archived"].includes(String(show.status||""))) throw new Error("Only published or archived podcasts can be changed here.");
      const {error:updateError}=await db.from("podcasts").update({status,updated_at:new Date().toISOString()}).eq("id",id);
      if(updateError) throw updateError;
      const {error:sourceError}=await db.from("rss_feed_sources").update({is_active:status==="published",next_sync_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("podcast_id",id);
      if(sourceError) {
        await db.from("podcasts").update({status:show.status,updated_at:new Date().toISOString()}).eq("id",id);
        throw sourceError;
      }
      return json({success:true,podcast_id:id,status,message:status==="archived"?"Podcast removed from the public directory. Its Mission Control record, episodes, RSS source, and history are preserved.":"Podcast restored to the public directory and RSS synchronization re-enabled."});
    }
    if(action==="review") {
      const id=String(body.submission_id||"");
      if(!id||!["approved","rejected","needs_changes"].includes(body.status)) throw new Error("Choose an application and a valid review decision.");
      const {data:submission,error}=await db.from("rss_submissions").select("*").eq("id",id).single();
      if(error) throw error;
      if(submission.status!=="pending"&&submission.status!=="needs_changes") throw new Error("This submission has already been reviewed.");
      let podcastId=submission.podcast_id;
      if(body.status==="approved"&&!podcastId) {
        const {data:dupe}=await db.from("podcasts").select("id").eq("rss_url",submission.feed_url).maybeSingle();
        if(dupe) throw new Error("A show with this RSS feed already exists.");
        const newSlug=slug(submission.show_title)+"-"+(await hash(submission.feed_url)).slice(0,7);
        const {data:show,error:showError}=await db.from("podcasts").insert({creator_id:null,title:submission.show_title,slug:newSlug,category:submission.category||"Talk & Commentary",description:submission.show_description,artwork_url:submission.artwork_url,website_url:submission.website_url,rss_url:submission.feed_url,status:"published",author_name:submission.author_name,author_email:submission.author_email,language:submission.language||"en-us",explicit_content:submission.explicit_content,is_crowrules_original:false}).select("id").single();
        if(showError) throw showError;
        podcastId=show.id;
        const {error:sourceError}=await db.from("rss_feed_sources").insert({podcast_id:podcastId,submission_id:id,owner_user_id:submission.user_id||null,owner_email:submission.submitter_email||submission.author_email||null,owner_name:submission.submitter_name||submission.author_name||null,feed_url:submission.feed_url});
        if(sourceError) throw sourceError;
      }
      const {error:updateError}=await db.from("rss_submissions").update({status:body.status,podcast_id:podcastId,admin_notes:String(body.admin_notes||"").slice(0,3000)||null,reviewed_by:user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id);
      if(updateError) throw updateError;
      if(submission.user_id===null&&submission.submitter_email) {
        const subject=body.status==="approved"?"Your podcast is approved on CrowRules":body.status==="rejected"?"Update on your CrowRules podcast submission":"Action requested for your CrowRules podcast submission";
        const message=body.status==="approved"?"Your show has been approved and added to the CrowRules Podcasting directory.":body.status==="rejected"?"Thank you for submitting your show. After review, we are unable to approve it at this time.":"CrowRules has requested a few changes before your show can be approved.";
        try { await sendGuestEmail(submission.submitter_email,subject,emailHtml(subject,message+(body.admin_notes?" Administrator note: "+String(body.admin_notes).slice(0,1000):""))); } catch(mailError) { console.error("RSS guest decision email:",String(mailError)); }
      }
      let sync=null;
      if(body.status==="approved"&&podcastId) {
        const {data:source,error:sourceError}=await db.from("rss_feed_sources").select("*").eq("podcast_id",podcastId).single();
        if(sourceError) throw sourceError;
        sync=await syncSource(db,source);
      }
      return json({success:true,podcast_id:podcastId,sync,message:body.status==="approved"?"Podcast approved and imported into CrowRules.":"Review decision saved."});
    }
    if(action==="sync") {
      const sourceId=String(body.source_id||"");
      let query=db.from("rss_feed_sources").select("*");
      if(sourceId) query=query.eq("id",sourceId);
      else query=query.eq("is_active",true).lte("next_sync_at",new Date().toISOString()).limit(25);
      const {data:sources,error}=await query;
      if(error) throw error;
      const results=[];
      for(const source of sources||[]) {
        try { results.push({source_id:source.id,...await syncSource(db,source)}); }
        catch(e) {
          const message=String(e?.message||e).slice(0,1000);
          await db.from("rss_feed_sources").update({last_sync_status:"error",last_sync_error:message,next_sync_at:new Date(Date.now()+Math.min(24,2**Math.min(source.consecutive_failures||0,4))*60*60*1000).toISOString(),consecutive_failures:(source.consecutive_failures||0)+1}).eq("id",source.id);
          await db.from("rss_sync_logs").insert({feed_source_id:source.id,status:"error",message});
          results.push({source_id:source.id,error:message});
        }
      }
      return json({results,processed:results.length});
    }
    if(action==="toggle-source") {
      const {error}=await db.from("rss_feed_sources").update({is_active:body.active===true,next_sync_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",String(body.source_id||""));
      if(error) throw error;
      return json({success:true});
    }
    return json({error:"Unknown RSS network action."},400);
  } catch(e) {
    const message=String((e as any)?.message||e).slice(0,1200);
    const status=/sign in|session is invalid/i.test(message)?401:/Administrator access required/i.test(message)?403:/already been submitted|already represented|Confirm|Enter a public|feed|RSS|XML|redirect|HTTP|larger than/i.test(message)?400:500;
    console.error("podcast-rss-network:",message);
    return json({error:message},status);
  }
});
