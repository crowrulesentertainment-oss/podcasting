import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const ORIGIN="https://crowrulesentertainment-oss.github.io";
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage","Access-Control-Allow-Methods":"GET, POST, PUT, PATCH, DELETE, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:cors});
const esc=(v:unknown)=>String(v??"").replace(/[&<>\"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const clean=(v:unknown,max:number)=>String(v??"").trim().slice(0,max);

const SCENIC_EMAIL_IMAGES=["https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1473448912268-2022ce9509d8?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1497250681960-ef046c08a56e?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1497436072909-60f36e1d4b1?auto=format&fit=crop&w=1240&q=85","https://images.unsplash.com/photo-1500534314209-a25dd2b8aaf4?auto=format&fit=crop&w=1240&q=85"];
async function sendBrevoMessage(args:{to:string,subject:string,text:string,html:string}):Promise<any>{
 const apiKey=Deno.env.get("BREVO_API_KEY")||"";
 const fromEmail=Deno.env.get("PODCAST_EMAIL_FROM")||Deno.env.get("HUB_EMAIL_FROM")||Deno.env.get("DREAMSCAPES_EMAIL_FROM")||"";
 if(!apiKey||!fromEmail)throw new Error("Brevo is not configured. BREVO_API_KEY and a verified sender are required.");
 const response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":apiKey,"accept":"application/json","content-type":"application/json"},body:JSON.stringify({sender:{email:fromEmail,name:"CrowRules Podcasting"},to:[{email:args.to}],subject:args.subject,textContent:args.text,htmlContent:args.html}),signal:AbortSignal.timeout(20000)});
 const raw=await response.text();let data:any={};try{data=JSON.parse(raw)}catch{}
 if(!response.ok)throw new Error("Brevo API HTTP "+response.status+": "+raw.slice(0,500));
 return {id:data.messageId??data.message_id??null,messageId:data.messageId??data.message_id??null};
}
async function audience(db:any,scope:"creators"|"listeners"|"guests"|"newsletter"|"members"="creators"){
 if(scope==="members"){
  const memberResult=await db.from("members").select("user_id,display_name,first_name,last_name,username,status").not("user_id","is",null).limit(5000);
  if(memberResult.error)throw memberResult.error;
  const memberMap=new Map((memberResult.data??[]).filter((m:any)=>m.user_id&&!["suspended","disabled","inactive","banned","deleted"].includes(String(m.status??"").toLowerCase())).map((m:any)=>[m.user_id,m]));
  const recipients:any[]=[];let page=1;
  while(page<=100){const {data,error}=await db.auth.admin.listUsers({page,perPage:1000});if(error)throw error;const users=data?.users??[];for(const u of users){if(!u.email||!u.email_confirmed_at||u.deleted_at||(u.banned_until&&new Date(u.banned_until)>new Date()))continue;const m=memberMap.get(u.id) as any;recipients.push({user_id:u.id,email:String(u.email).trim().toLowerCase(),name:m?.display_name||[m?.first_name,m?.last_name].filter(Boolean).join(" ")||m?.username||u.user_metadata?.full_name||u.user_metadata?.name||"Member"});}if(!data?.nextPage||users.length===0)break;page=data.nextPage;}
  return [...new Map(recipients.map(r=>[r.email,r])).values()];
 }
 if(scope==="newsletter"){
  const {data,error}=await db.from("podcasting_newsletter_subscribers").select("id,email").eq("status","active").not("confirmed_at","is",null).limit(5000);
  if(error)throw error;
  return (data??[]).map((r:any)=>({subscriber_id:r.id,email:String(r.email).toLowerCase(),name:"there",user_id:null}));
 }
 if(scope==="guests"){
  const {data:profiles,error}=await db.from("podcast_guest_profiles").select("user_id,display_name,status").eq("status","approved").not("user_id","is",null).limit(5000);
  if(error)throw error;
  const users=[...new Map((profiles??[]).filter((p:any)=>p.user_id).map((p:any)=>[p.user_id,p])).values()];
  const recipients:any[]=[];
  for(let i=0;i<users.length;i+=20){
   const batch=await Promise.all(users.slice(i,i+20).map(async(p:any)=>{
    const {data,error}=await db.auth.admin.getUserById(p.user_id);
    if(error||!data?.user?.email||!data.user.email_confirmed_at)return null;
    return {user_id:p.user_id,email:String(data.user.email).trim().toLowerCase(),name:p.display_name||"Guest"};
   }));
   recipients.push(...batch.filter(Boolean));
  }
  return [...new Map(recipients.map(r=>[r.email,r])).values()];
 }
 const [memberResult,roleResult,creatorResult]=await Promise.all([
  db.from("members").select("id,user_id,display_name,first_name,last_name,username,email,role,status").not("user_id","is",null).limit(5000),
  db.from("member_roles").select("member_id,role").in("role",scope==="listeners"?["Listener","listener","Audience","audience"]:["Creator","Host","creator","host","Podcaster","podcaster"]).limit(5000),
  db.from("creators").select("member_id,name,display_name,is_active").eq("is_active",true).not("member_id","is",null).limit(5000)
 ]);
 if(memberResult.error)throw memberResult.error;
 if(roleResult.error)throw roleResult.error;
 if(creatorResult.error)throw creatorResult.error;
 const members=memberResult.data??[];
 const memberIds=new Set<string>();
 const targetRoles=scope==="listeners"?["listener","audience"]:["creator","host","podcaster"];
 for(const m of members)if(targetRoles.includes(String(m.role??"").toLowerCase()))memberIds.add(m.id);
 for(const r of roleResult.data??[])if(r.member_id)memberIds.add(r.member_id);
 if(scope==="creators")for(const c of creatorResult.data??[])if(c.member_id)memberIds.add(c.member_id);
 const selected=members.filter((m:any)=>memberIds.has(m.id)&&m.user_id&&!["suspended","disabled","inactive","banned"].includes(String(m.status??"").toLowerCase()));
 const byUser=new Map<string,any>();for(const m of selected)if(!byUser.has(m.user_id))byUser.set(m.user_id,m);
 const users=[...byUser.values()];
 const recipients:any[]=[];
 for(let i=0;i<users.length;i+=20){
  const batch=await Promise.all(users.slice(i,i+20).map(async(m:any)=>{
   const {data,error}=await db.auth.admin.getUserById(m.user_id);
   if(error||!data?.user?.email||!data.user.email_confirmed_at)return null;
   return {user_id:m.user_id,email:String(data.user.email).trim().toLowerCase(),name:m.display_name||[m.first_name,m.last_name].filter(Boolean).join(" ")||m.username||"Podcaster"};
  }));
  recipients.push(...batch.filter(Boolean));
 }
 return [...new Map(recipients.map(r=>[r.email,r])).values()];
}
async function promotionalAudience(db:any,scope:"creators"|"listeners"|"guests"|"newsletter"|"all"){
 if(scope==="all")return promotionalAudience(db,"members");
 const recipients=await audience(db,scope==="all"?"members":scope);
 if(scope==="newsletter"||scope==="members")return recipients;
 const ids=[...new Set(recipients.map((r:any)=>r.user_id).filter(Boolean))];
 if(!ids.length)return [];
 const {data,error}=await db.from("podcast_marketing_consents").select("user_id,consented,unsubscribed_at").in("user_id",ids);
 if(error)throw error;
 const allowed=new Set((data??[]).filter((r:any)=>r.consented===true&&!r.unsubscribed_at).map((r:any)=>r.user_id));
 return recipients.filter((r:any)=>r.user_id&&allowed.has(r.user_id));
}
async function main(req:Request){
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed."},405);
 if(req.headers.get("origin")&&req.headers.get("origin")!==ORIGIN)return reply({error:"Origin not allowed."},403);
 const url=Deno.env.get("SUPABASE_URL"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),anonKey=Deno.env.get("SUPABASE_ANON_KEY");
 if(!url||!serviceKey||!anonKey)return reply({error:"Administrator email service is not configured."},503);
 const token=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"");
 if(!token)return reply({error:"Sign-in required."},401);
 const userClient=createClient(url,anonKey,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:userError}=await userClient.auth.getUser(token);
 if(userError||!user)return reply({error:"Your administrator session is invalid or expired."},401);
 const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:admin,error:adminError}=await db.from("cr_admins").select("user_id,role,is_active").eq("user_id",user.id).eq("is_active",true).maybeSingle();
 if(adminError||!admin)return reply({error:"Active CrowRules administrator access is required."},403);
 let input:any={};try{input=await req.json()}catch{return reply({error:"Invalid request body."},400)}
 const action=input.action??"status";
 if(action==="status"){
  const scope=input.audience_scope==="all"?"all":input.audience_scope==="listeners"?"listeners":input.audience_scope==="guests"?"guests":input.audience_scope==="newsletter"?"newsletter":"creators";
  const [recipients,campaigns]=await Promise.all([
   promotionalAudience(db,scope),
   db.from("podcast_email_campaigns").select("id,subject,recipient_scope,total_recipients,sent_count,failed_count,status,created_at,completed_at").in("recipient_scope",scope==="all"?["all_audience","all_members"]: [scope==="listeners"?"all_listeners":scope==="guests"?"all_guests":scope==="newsletter"?"newsletter":"all_creators"]).order("created_at",{ascending:false}).limit(20)
  ]);
  if(campaigns.error)throw campaigns.error;
  const campaignRows=campaigns.data??[],campaignIds=campaignRows.map((c:any)=>c.id);
  let deliveryRows:any[]=[];
  if(campaignIds.length){const dr=await db.from("podcast_email_campaign_deliveries").select("campaign_id,status,recipient_email,recipient_name,opened_at,open_count").in("campaign_id",campaignIds);if(dr.error)throw dr.error;deliveryRows=dr.data??[];}
  const enriched=campaignRows.map((c:any)=>{const rows=deliveryRows.filter((d:any)=>d.campaign_id===c.id),opened=rows.filter((d:any)=>d.opened_at);return {...c,opened_count:opened.length,opened_recipients:opened.map((d:any)=>({email:d.recipient_email,name:d.recipient_name,opened_at:d.opened_at,open_count:d.open_count}))};});
  return reply({ok:true,provider:"Brevo",audience_scope:scope,provider_ready:!!Deno.env.get("BREVO_API_KEY")&&!!(Deno.env.get("PODCAST_EMAIL_FROM")||Deno.env.get("HUB_EMAIL_FROM")||Deno.env.get("DREAMSCAPES_EMAIL_FROM")),sender_configured:!!(Deno.env.get("PODCAST_EMAIL_FROM")||Deno.env.get("HUB_EMAIL_FROM")||Deno.env.get("DREAMSCAPES_EMAIL_FROM")),eligible_recipients:recipients.length,campaigns:enriched,admin_email:user.email??null});
 }
 if(action==="send"){
  const subject=clean(input.subject,180),body=clean(input.body,12000);
  if(subject.length<3||body.length<2)return reply({error:"Enter an email subject and message."},400);
  if(input.confirm_all!==true)return reply({error:"Explicit confirmation to email all eligible recipients is required."},400);
  if(!Deno.env.get("BREVO_API_KEY")||!(Deno.env.get("PODCAST_EMAIL_FROM")||Deno.env.get("HUB_EMAIL_FROM")||Deno.env.get("DREAMSCAPES_EMAIL_FROM")))return reply({error:"Brevo is not ready. Configure BREVO_API_KEY and a verified sender address."},503);
  const scope=input.audience_scope==="all"?"all":input.audience_scope==="listeners"?"listeners":input.audience_scope==="guests"?"guests":input.audience_scope==="newsletter"?"newsletter":"creators";
  const recipients=await promotionalAudience(db,scope);
  if(!recipients.length)return reply({error:scope==="listeners"?"No eligible listener accounts with confirmed email addresses were found.":scope==="guests"?"No approved guest profiles with confirmed email addresses were found.":scope==="newsletter"?"No confirmed newsletter subscribers were found.":"No eligible podcaster accounts with confirmed email addresses were found."},404);
  if(recipients.length>400)return reply({error:"This campaign exceeds the 400-recipient safety limit. Split the announcement into smaller campaigns to keep delivery manageable."},413);
  const {data:campaign,error:campaignError}=await db.from("podcast_email_campaigns").insert({subject,body_text:body,recipient_scope:scope==="all"?"all_audience":scope==="listeners"?"all_listeners":scope==="guests"?"all_guests":scope==="newsletter"?"newsletter":"all_creators",total_recipients:recipients.length,status:"processing",created_by:user.id}).select("id").single();
  if(campaignError||!campaign)throw campaignError||new Error("Could not create campaign record.");
  if(scope==="newsletter"){for(const r of recipients){const raw=crypto.randomUUID().replace(/-/g,"")+crypto.randomUUID().replace(/-/g,"");const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));r.unsubscribe_url="https://crowrulesentertainment-oss.github.io/podcasting/newsletter.html?unsubscribe="+encodeURIComponent(raw);const tokenHash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");const {error}=await db.from("podcasting_newsletter_unsubscribe_tokens").insert({subscriber_id:r.subscriber_id,token_hash:tokenHash});if(error)throw error;}}
  else {for(const r of recipients){const raw=crypto.randomUUID().replace(/-/g,"")+crypto.randomUUID().replace(/-/g,"");const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));const tokenHash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");const {error}=await db.from("podcast_marketing_unsubscribe_tokens").insert({user_id:r.user_id,token_hash:tokenHash});if(error)throw error;r.unsubscribe_url="https://cevylpnoexugwgygvtgu.supabase.co/functions/v1/podcasting-marketing-preferences?token="+encodeURIComponent(raw);}}
  for(const r of recipients){const raw=crypto.randomUUID().replace(/-/g,"")+crypto.randomUUID().replace(/-/g,"");const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));r.open_token=raw;r.open_token_hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");}
  const deliveries=recipients.map(r=>({campaign_id:campaign.id,recipient_user_id:r.user_id??null,recipient_email:r.email,recipient_name:r.name,status:"queued",provider:"brevo",open_token_hash:r.open_token_hash}));
  const {error:deliveryInsertError}=await db.from("podcast_email_campaign_deliveries").insert(deliveries);
  if(deliveryInsertError)throw deliveryInsertError;
  let sent=0,failed=0,suppressed=0;
  const template=input.template&&typeof input.template==="object"?input.template:{};
  const headline=clean(template.headline||subject,180);
  const greeting=clean(template.greeting||"Hello {{name}},",120);
  const buttonText=clean(template.button_text,80);
  const rawButtonUrl=clean(template.button_url,1000);
  const buttonUrl=/^https:\/\//i.test(rawButtonUrl)?rawButtonUrl:"https://crowrulesentertainment-oss.github.io/crowrulesentertainment/";
  const accent=/^#[0-9a-f]{6}$/i.test(String(template.accent??""))?String(template.accent):"#c8202f";
  const headerColor=/^#[0-9a-f]{6}$/i.test(String(template.header_color??""))?String(template.header_color):"#08090c";
  const heroImage=clean(template.hero_image,1500);
  const safeHeroImage=/^https:\/\//i.test(heroImage)?heroImage:"";
  const sceneryStart=Math.floor(Math.random()*SCENIC_EMAIL_IMAGES.length);
  const heroCaption=clean(template.hero_caption,180)||"INDEPENDENT ENTERTAINMENT · BUILT IN TACOMA";
  const universeLinks='<tr><td align="center" style="padding:25px 18px;background:#19171b;border-top:1px solid #46333a"><p style="color:#e0bc69;font-size:11px;letter-spacing:3px;font-weight:bold">EXPLORE THE CROWRULES UNIVERSE</p><p><a href="https://crowrulesentertainment-oss.github.io/crowrulesentertainment/" style="color:#fff">CrowRules Entertainment</a> · <a href="https://crowrulesentertainment-oss.github.io/podcasting/" style="color:#fff">CrowRules Podcasting</a> · <a href="https://crowrulesentertainment-oss.github.io/tacoma/" style="color:#fff">Tacoma Community Hub</a></p></td></tr>';
  const paragraphs=body.split(/\n\s*\n/).map((part:string)=>'<p style="margin:0 0 16px;line-height:1.7;color:#343a40">'+esc(part).replace(/\n/g,"<br>")+'</p>').join("");
  const htmlFor=(recipient:any,sceneImage:string)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:20px 10px;background:#eeeeee;font-family:Arial,Helvetica,sans-serif;color:#222"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#fff;border-collapse:collapse"><tr><td style="padding:26px 20px;text-align:center;background:'+headerColor+';border-bottom:5px solid '+accent+'"><table role="presentation" align="center" cellspacing="0" cellpadding="0" style="margin:0 auto"><tr><td style="padding-right:13px;vertical-align:middle"><img src="https://crowrulesentertainment-oss.github.io/podcasting/assets/images/crowrules-app-icon.svg" width="48" height="48" alt="CrowRules raven emblem" style="display:block;width:48px;height:48px;border:0;outline:none"></td><td style="vertical-align:middle;text-align:left"><div style="font-size:25px;font-weight:bold;letter-spacing:1px;color:#fff">CrowRules Podcasting</div><div style="margin-top:6px;font-size:10px;letter-spacing:2px;color:#d8b45a">ONE VOICE. MANY HOSTS.</div></td></tr></table></td></tr>'+(sceneImage?'<tr><td><img src="'+esc(sceneImage)+'" alt="Pacific Northwest scenery" width="620" style="display:block;width:100%;height:auto;border:0"></td></tr>':"")+'<tr><td align="center" style="padding:16px;background:#191419;color:#e0bc69;font-size:10px;letter-spacing:3px">'+esc(heroCaption)+'</td></tr><tr><td style="padding:30px;line-height:1.7"><h1 style="margin:0 0 20px;color:'+accent+';font-size:25px">'+esc(headline)+'</h1><p>'+esc(greeting.replace(/\{\{name\}\}/gi,recipient.name||"Creator"))+'</p>'+paragraphs+(buttonText?'<p style="margin:24px 0"><a href="'+esc(buttonUrl)+'" style="display:inline-block;padding:13px 23px;background:'+accent+';color:#fff;text-decoration:none;font-weight:bold;border-radius:4px">'+esc(buttonText)+'</a></p>':"")+'<p>Thank you for being part of our growing community.</p><p><strong>The CrowRules Entertainment Team</strong></p></td></tr><tr><td style="padding:24px;background:#101010;text-align:center;color:#ccc;font-size:12px;line-height:1.7"><strong style="color:#d8b45a">CrowRules Entertainment</strong><br>One company. One universe.<br>Tacoma, Washington<br><a style="color:#fff" href="https://crowrulesentertainment-oss.github.io/podcasting/">Visit CrowRules Podcasting</a> · <a style="color:#fff" href="https://crowrulesentertainment-oss.github.io/crowrulesentertainment/">CrowRules Entertainment</a><br><br>'+(scope==="newsletter"?'You are receiving this message because you subscribed to the CrowRules Podcasting newsletter.<br><a style="color:#fff" href="'+esc(recipient.unsubscribe_url||"")+'">Unsubscribe from this newsletter</a>':scope==="all"?'You are receiving this account announcement from CrowRules Podcasting.':'You are receiving this promotional email because you opted in to CrowRules Podcasting updates.<br><a style="color:#fff" href="'+esc(recipient.unsubscribe_url||"")+'">Unsubscribe from promotional emails</a>')+'</td></tr>'+universeLinks+'</table><img src="'+esc(url+"/functions/v1/podcasting-email-open-track?t="+encodeURIComponent(recipient.open_token||""))+'" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0"></body></html>';
  for(let i=0;i<recipients.length;i+=5){
   const batch=recipients.slice(i,i+5);
   const results=await Promise.all(batch.map(async r=>{
    const {data:delivery}=await db.from("podcast_email_campaign_deliveries").select("id").eq("campaign_id",campaign.id).eq("recipient_email",r.email).maybeSingle();
    if(scope!=="newsletter"){
     const {data:currentConsent,error:consentError}=await db.from("podcast_marketing_consents").select("consented,unsubscribed_at").eq("user_id",r.user_id).maybeSingle();
     if(consentError||(scope!=="all"&&!currentConsent?.consented)||currentConsent?.consented===false||currentConsent?.unsubscribed_at){
      await db.from("podcast_email_campaign_deliveries").update({status:"suppressed",last_error:"Promotional consent was not active immediately before delivery."}).eq("id",delivery?.id);
      return "suppressed";
     }
    }
    try{
     const parsed=await sendBrevoMessage({to:r.email,subject,text:body+(scope==="all"?"\n\nYou are receiving this account announcement from CrowRules Podcasting.": "\n\n"+(scope==="newsletter"?"Unsubscribe from this newsletter: ":"Unsubscribe from CrowRules Podcasting promotional emails: ")+r.unsubscribe_url),html:htmlFor(r,safeHeroImage||SCENIC_EMAIL_IMAGES[(sceneryStart+recipients.indexOf(r))%SCENIC_EMAIL_IMAGES.length])});
      const {error:updateError}=await db.from("podcast_email_campaign_deliveries").update({status:"sent",provider_message_id:parsed.id??null,sent_at:new Date().toISOString()}).eq("id",delivery?.id);
      if(updateError)return false;return true;
    }catch(e){await db.from("podcast_email_campaign_deliveries").update({status:"failed",last_error:String(e?.message||e).slice(0,1000)}).eq("id",delivery?.id);return false;}
   }));
   sent+=results.filter(x=>x===true).length;failed+=results.filter(x=>x===false).length;suppressed+=results.filter(x=>x==="suppressed").length;
  }
  const finalStatus=failed===0?"completed":sent===0?"failed":"completed_with_errors";
  await db.from("podcast_email_campaigns").update({sent_count:sent,failed_count:failed,status:finalStatus,completed_at:new Date().toISOString()}).eq("id",campaign.id);
  return reply({ok:true,campaign_id:campaign.id,total_recipients:recipients.length,sent,failed,suppressed,status:finalStatus});
 }
 if(action==="test"){
  if(!user.email)return reply({error:"The signed-in administrator account has no email address."},400);
  if(!Deno.env.get("BREVO_API_KEY")||!(Deno.env.get("PODCAST_EMAIL_FROM")||Deno.env.get("HUB_EMAIL_FROM")||Deno.env.get("DREAMSCAPES_EMAIL_FROM")))return reply({error:"Brevo is not ready. Configure BREVO_API_KEY and a verified sender address."},503);
  const testTemplate=input.template&&typeof input.template==="object"?input.template:{};
  const testSubject=clean(input.subject||"CrowRules Podcasting — Brevo connection test",180);
  const testBody=clean(input.body||"Your CrowRules Podcasting administrator email service is connected to Brevo.",12000);
  const testHeadline=clean(testTemplate.headline||testSubject,180);
  const testGreeting=clean(testTemplate.greeting||"Hello {{name}},",120).replace(/\{\{name\}\}/gi,"Administrator");
  const testButton=clean(testTemplate.button_text,80);
  const testUrl=clean(testTemplate.button_url,1000);
  const safeTestUrl=/^https:\/\//i.test(testUrl)?testUrl:"https://crowrulesentertainment-oss.github.io/crowrulesentertainment/";
  const testAccent=/^#[0-9a-f]{6}$/i.test(String(testTemplate.accent??""))?String(testTemplate.accent):"#c8202f";
  const testHeader=/^#[0-9a-f]{6}$/i.test(String(testTemplate.header_color??""))?String(testTemplate.header_color):"#08090c";
  const testHeroImage=clean(testTemplate.hero_image,1500);
  const safeTestHeroImage=/^https:\/\//i.test(testHeroImage)?testHeroImage:"";
  const testHeroCaption=clean(testTemplate.hero_caption,180)||"INDEPENDENT ENTERTAINMENT · BUILT IN TACOMA";
  const testUniverseLinks='<tr><td align="center" style="padding:25px 18px;background:#19171b;border-top:1px solid #46333a"><p style="color:#e0bc69;font-size:11px;letter-spacing:3px;font-weight:bold">EXPLORE THE CROWRULES UNIVERSE</p><p><a href="https://crowrulesentertainment-oss.github.io/crowrulesentertainment/" style="color:#fff">CrowRules Entertainment</a> · <a href="https://crowrulesentertainment-oss.github.io/podcasting/" style="color:#fff">CrowRules Podcasting</a> · <a href="https://crowrulesentertainment-oss.github.io/tacoma/" style="color:#fff">Tacoma Community Hub</a></p></td></tr>';
  const testParagraphs=testBody.split(/\n\s*\n/).map((part:string)=>'<p style="margin:0 0 16px;line-height:1.7;color:#343a40">'+esc(part).replace(/\n/g,"<br>")+'</p>').join("");
  const testHtml='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:20px 10px;background:#eeeeee;font-family:Arial,Helvetica,sans-serif;color:#222"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#fff;border-collapse:collapse"><tr><td style="padding:26px 20px;text-align:center;background:'+testHeader+';border-bottom:5px solid '+testAccent+'"><table role="presentation" align="center" cellspacing="0" cellpadding="0" style="margin:0 auto"><tr><td style="padding-right:13px;vertical-align:middle"><img src="https://crowrulesentertainment-oss.github.io/podcasting/assets/images/crowrules-app-icon.svg" width="48" height="48" alt="CrowRules raven emblem" style="display:block;width:48px;height:48px;border:0;outline:none"></td><td style="vertical-align:middle;text-align:left"><div style="font-size:25px;font-weight:bold;letter-spacing:1px;color:#fff">CrowRules Podcasting</div><div style="margin-top:6px;font-size:10px;letter-spacing:2px;color:#d8b45a">ONE VOICE. MANY HOSTS.</div></td></tr></table></td></tr><tr><td style="padding:30px;line-height:1.7"><h1 style="margin:0 0 20px;color:'+testAccent+';font-size:25px">'+esc(testHeadline)+'</h1><p>'+esc(testGreeting)+'</p>'+testParagraphs+(testButton?'<p style="margin:24px 0"><a href="'+esc(safeTestUrl)+'" style="display:inline-block;padding:13px 23px;background:'+testAccent+';color:#fff;text-decoration:none;font-weight:bold;border-radius:4px">'+esc(testButton)+'</a></p>':"")+'<p>Thank you for being part of our growing community.</p><p><strong>The CrowRules Entertainment Team</strong></p></td></tr><tr><td style="padding:24px;background:#101010;text-align:center;color:#ccc;font-size:12px;line-height:1.7"><strong style="color:#d8b45a">CrowRules Entertainment</strong><br>One company. One universe.<br>Tacoma, Washington<br><a style="color:#fff" href="https://crowrulesentertainment-oss.github.io/crowrulesentertainment/">Visit Our Website</a><br><br>Administrator template test.</td></tr>'+testUniverseLinks+'</table></body></html>';
  try{const parsed=await sendBrevoMessage({to:user.email,subject:testSubject||"CrowRules Podcasting — Brevo connection test",text:testBody,html:testHtml});return reply({ok:true,provider:"Brevo",message:"Test email accepted by Brevo for the signed-in administrator.",message_id:parsed.id??null});}catch(e){return reply({error:"Brevo test failed: "+String(e?.message||e).slice(0,500)},502);}
 }
 return reply({error:"Unsupported action."},400);
}
Deno.serve(async(req:Request)=>{try{return await main(req)}catch(e){console.error("Podcasting Email Center error:",e);return reply({error:"Email Center request failed: "+String(e?.message||e).slice(0,500)},500)}});
