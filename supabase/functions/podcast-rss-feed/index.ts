import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
const x=(v:unknown)=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&apos;");
const cdata=(v:unknown)=>String(v??"").replaceAll("]]>","]]]]><![CDATA[>");
const fail=(s:string,n:number)=>new Response(s,{status:n,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}});
Deno.serve(async(req:Request)=>{
 if(req.method!=="GET"&&req.method!=="HEAD")return fail("GET or HEAD required",405);
 const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SECRET_KEY")||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!base||!key)return fail("RSS service unavailable",500);
 const slug=new URL(req.url).searchParams.get("show")||"";if(!/^[a-z0-9-]{1,120}$/i.test(slug))return fail("Valid show slug or UUID required",400);
 const db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const isUuid=/^[0-9a-f-]{36}$/i.test(slug);
 const showQuery=db.from("podcasts").select("id,title,slug,description,author_name,author_email,website_url,artwork_url,category,explicit_content,language,copyright,status").eq("status","published");
 const {data:p,error:pe}=await showQuery.eq(isUuid?"id":"slug",slug).maybeSingle();
 if(pe)return fail("Could not load show",500);if(!p)return fail("Published show not found",404);
 const {data:eps,error:ee}=await db.from("podcast_episodes").select("id,title,description,published_at,release_date,duration_seconds,audio_url,video_url,artwork_url,thumbnail_url,show_notes,status,is_published,is_active,access_level,media_asset_id,is_explicit,chapters,tags").eq("podcast_id",p.id).eq("status","published").eq("is_published",true).eq("is_active",true).eq("access_level","free").order("published_at",{ascending:false}).limit(100);
 if(ee)return fail("Could not load episodes",500);
 const fn=base+"/functions/v1",items=[];
 for(const e of eps||[]){
  if(e.media_asset_id){
   const {data:a,error}=await db.from("cr_creator_media_assets_62").select("id,owner_id,asset_type,bucket_id,size_bytes,media_metadata").eq("id",e.media_asset_id).maybeSingle();
   if(error||!a||a.asset_type!=="audio"||a.bucket_id!=="crowrules-podcast-studio")continue;
   const d=a.media_metadata?.transcoding?.derivatives?.normalized_audio;
   if(a.media_metadata?.transcoding?.status!=="completed"||typeof d!=="string"||!d.startsWith(a.owner_id+"/derivatives/"+a.id+"/"))continue;
   const {data:m}=await db.from("podcast_creators").select("podcast_id").eq("podcast_id",p.id).eq("user_id",a.owner_id).eq("can_manage",true).maybeSingle();
   if(!m)continue;
   const {data:signed}=await db.storage.from(a.bucket_id).createSignedUrl(d,60);
   let length=0;
   if(signed?.signedUrl){try{const head=await fetch(signed.signedUrl,{method:"HEAD"});length=Number(head.headers.get("content-length")||0)}catch(_){length=0}}
   items.push({e,url:fn+"/podcast-rss-enclosure?episode_id="+e.id,len:length});
  }else if(/^https:\/\//i.test(e.audio_url||""))items.push({e,url:e.audio_url,len:0});
 }
 const image=p.artwork_url?'<itunes:image href="'+x(p.artwork_url)+'"/>':"";
 const itemXml=items.map(({e,url,len})=>{
  const chapters=Array.isArray(e.chapters)&&e.chapters.length?'<podcast:chapters url="'+x(fn+"/podcast-rss-chapters?episode_id="+e.id)+'" type="application/json+chapters"/>':"";
  const duration=Number(e.duration_seconds)>0?'<itunes:duration>'+Math.floor(Number(e.duration_seconds))+'</itunes:duration>':"";
  const art=e.artwork_url||e.thumbnail_url;
  return '<item><title>'+x(e.title)+'</title><guid isPermaLink="false">'+x(e.id)+'</guid><pubDate>'+new Date(e.published_at||e.release_date||Date.now()).toUTCString()+'</pubDate><description><![CDATA['+cdata(e.show_notes||e.description||"")+']]></description><enclosure url="'+x(url)+'" length="'+len+'" type="audio/mpeg"/>'+duration+(art?'<itunes:image href="'+x(art)+'"/>':"")+chapters+'<itunes:explicit>'+(e.is_explicit?"true":"false")+'</itunes:explicit></item>';
 }).join("");
 const feedUrl=fn+"/podcast-rss-feed?show="+encodeURIComponent(p.slug);
 const body='<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel><title>'+x(p.title)+'</title><link>'+x(p.website_url||feedUrl)+'</link><description>'+x(p.description||"")+'</description><language>'+x(p.language||"en-us")+'</language><lastBuildDate>'+new Date().toUTCString()+'</lastBuildDate>'+(p.author_name?'<itunes:author>'+x(p.author_name)+'</itunes:author>':"")+(p.author_email?'<itunes:owner><itunes:email>'+x(p.author_email)+'</itunes:email></itunes:owner>':"")+image+'<itunes:explicit>'+(p.explicit_content?"true":"false")+'</itunes:explicit>'+(p.category?'<itunes:category text="'+x(p.category)+'"/>':"")+itemXml+'</channel></rss>';
 return new Response(req.method==="HEAD"?null:body,{headers:{"content-type":"application/rss+xml; charset=utf-8","cache-control":"public, max-age=60, s-maxage=60","access-control-allow-origin":"*"}});
});