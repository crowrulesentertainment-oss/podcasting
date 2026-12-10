import { createClient } from "npm:@supabase/supabase-js@2";
const encoder=new TextEncoder();
const hex=(bytes:Uint8Array)=>Array.from(bytes).map(b=>b.toString(16).padStart(2,"0")).join("");
async function signatureOK(body:string,header:string,secret:string){const parts=header.split(",").map(x=>x.trim());const ts=parts.find(x=>x.startsWith("t="))?.slice(2);const sigs=parts.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3));if(!ts||!sigs.length||Math.abs(Date.now()/1000-Number(ts))>300)return false;const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const digest=hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(ts+"."+body))));return sigs.some(sig=>sig.length===digest.length&&sig===digest)}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const secret=Deno.env.get("STRIPE_WEBHOOK_SECRET"),url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),header=req.headers.get("Stripe-Signature");
 if(!secret||!url||!service||!header)return new Response("Webhook not configured",{status:503});
 const body=await req.text();if(!await signatureOK(body,header,secret))return new Response("Invalid Stripe signature",{status:400});
 try{
  const event=JSON.parse(body),admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const upsert=async(obj:any)=>{const userId=obj.metadata?.user_id,podcastId=obj.metadata?.podcast_id;if(!userId||!podcastId)return;const period=obj.current_period_end?new Date(obj.current_period_end*1000).toISOString():null;const price=obj.items?.data?.[0]?.price?.id??obj.items?.data?.[0]?.plan?.id??"";const row={user_id:userId,podcast_id:podcastId,stripe_customer_id:typeof obj.customer==="string"?obj.customer:obj.customer?.id??null,stripe_subscription_id:typeof obj.id==="string"&&obj.object==="subscription"?obj.id:(typeof obj.subscription==="string"?obj.subscription:obj.subscription?.id??null),stripe_price_id:price,status:obj.status??"pending",current_period_end:period,updated_at:new Date().toISOString()};if(!row.stripe_subscription_id)return;const {error}=await admin.from("show_subscriptions").upsert(row,{onConflict:"user_id,podcast_id"});if(error)throw error};
  if(event.type==="checkout.session.completed"){const s=event.data.object;if(s.mode==="subscription"&&s.subscription){const r=await fetch("https://api.stripe.com/v1/subscriptions/"+s.subscription,{headers:{Authorization:"Bearer "+Deno.env.get("STRIPE_SECRET_KEY")}});const sub=await r.json();if(r.ok){sub.metadata={...sub.metadata,...s.metadata};await upsert(sub)}}}
  else if(["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted"].includes(event.type)){await upsert(event.data.object)}
  else if(event.type==="invoice.payment_failed"){const invoice=event.data.object;if(invoice.subscription){const r=await fetch("https://api.stripe.com/v1/subscriptions/"+invoice.subscription,{headers:{Authorization:"Bearer "+Deno.env.get("STRIPE_SECRET_KEY")}});const sub=await r.json();if(r.ok)await upsert(sub)}}
  return new Response(JSON.stringify({received:true}),{headers:{"Content-Type":"application/json"}});
 }catch(error){return new Response(error instanceof Error?error.message:"Webhook processing failed",{status:500})}
});