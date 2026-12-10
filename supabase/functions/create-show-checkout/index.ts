import { createClient } from "npm:@supabase/supabase-js@2";
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"}});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return json({error:"Sign in required"},401);
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,stripeKey=Deno.env.get("STRIPE_SECRET_KEY")!,site=Deno.env.get("SITE_URL")??"https://crowrulesentertainment-oss.github.io/podcasting";
  if(!url||!anon||!service||!stripeKey)return json({error:"Subscription checkout is not configured yet."},503);
  const authClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
  const token=auth.slice(7);const {data:{user},error:userError}=await authClient.auth.getUser(token);if(userError||!user)return json({error:"Invalid session"},401);
  const {show_id}=await req.json();if(typeof show_id!=="string")return json({error:"A show is required"},400);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:show,error:showError}=await admin.from("podcasts").select("id,title,creator_id,status,stripe_price_id,subscription_enabled").eq("id",show_id).eq("status","published").maybeSingle();
  if(showError||!show)return json({error:"Show not found"},404);
  if(!show.subscription_enabled||!show.stripe_price_id)return json({error:"This show has not enabled subscriptions yet."},409);
  const {data:owner}=await admin.from("creators").select("id,member_id").eq("id",show.creator_id).maybeSingle();
  const {data:member}=owner?.member_id?await admin.from("members").select("user_id").eq("id",owner.member_id).maybeSingle():{data:null};
  const isAdmin=await admin.from("cr_admins").select("user_id").eq("user_id",user.id).eq("is_active",true).maybeSingle();
  if(member?.user_id!==user.id&&!isAdmin.data)return json({error:"Only the show owner can configure this subscription."},403);
  const {data:existing}=await admin.from("show_subscriptions").select("id,status").eq("user_id",user.id).eq("podcast_id",show.id).in("status",["active","trialing"]).maybeSingle();
  if(existing)return json({error:"You already have an active subscription to this show."},409);
  const form=new URLSearchParams();form.set("mode","subscription");form.set("line_items[0][price]",show.stripe_price_id);form.set("line_items[0][quantity]","1");form.set("client_reference_id",user.id);form.set("customer_email",user.email??"");form.set("success_url",site+"/show/?id="+show.id+"&subscription=success");form.set("cancel_url",site+"/show/?id="+show.id+"&subscription=cancelled");form.set("metadata[user_id]",user.id);form.set("metadata[podcast_id]",show.id);form.set("subscription_data[metadata][user_id]",user.id);form.set("subscription_data[metadata][podcast_id]",show.id);
  const response=await fetch("https://api.stripe.com/v1/checkout/sessions",{method:"POST",headers:{Authorization:"Bearer "+stripeKey,"Content-Type":"application/x-www-form-urlencoded"},body:form});
  const session=await response.json();if(!response.ok)return json({error:session.error?.message??"Stripe checkout could not be created."},502);
  return json({url:session.url});
 }catch(error){return json({error:error instanceof Error?error.message:"Unexpected checkout error"},500)}
});