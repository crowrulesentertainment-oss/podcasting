import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
Deno.serve(async(req:Request)=>{
 if(req.method!=="GET"&&req.method!=="HEAD")return new Response("{}",{status:405});
 const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SECRET_KEY")||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!base||!key)return new Response("{}",{status:500});
 const id=new URL(req.url).searchParams.get("episode_id")||"";if(!/^[0-9a-f-]{36}$/i.test(id))return new Response("{}",{status:400});
 const db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:e,error}=await db.from("podcast_episodes").select("podcast_id,status,is_published,is_active,access_level,chapters").eq("id",id).eq("status","published").eq("is_published",true).eq("is_active",true).eq("access_level","free").maybeSingle();if(error||!e)return new Response("{}",{status:404});
 const {data:p}=await db.from("podcasts").select("id").eq("id",e.podcast_id).eq("status","published").maybeSingle();if(!p)return new Response("{}",{status:404});
 const list=(Array.isArray(e.chapters)?e.chapters:[]).map((c:any)=>({startTime:Math.max(0,Number(c.start_time??c.start??0)),title:String(c.title||"Chapter")})).filter(c=>Number.isFinite(c.startTime)).sort((a,b)=>a.startTime-b.startTime);
 return new Response(req.method==="HEAD"?null:JSON.stringify({version:"1.2.0",chapters:list}),{headers:{"content-type":"application/json+chapters; charset=utf-8","cache-control":"public, max-age=300"}});
});