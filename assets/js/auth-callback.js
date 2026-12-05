import { supabase } from "./supabase-client.js";
const status=document.getElementById("authCallbackMessage");
const params=new URLSearchParams(location.search);
const requested=params.get("next")||"discover.html";
const safeNext=/^[a-z0-9/_-]+\.html(?:\?[a-z0-9_=&%-]*)?$/i.test(requested)&&!requested.startsWith("/")&&!requested.includes("..")?requested:"discover.html";
const show=(message)=>{if(status)status.textContent=message;};
if(!supabase){
 show("Sign-in is temporarily unavailable. Please return to the login page and try again.");
}else{
 try{
  const providerError=params.get("error_description")||params.get("error");
  if(providerError)throw new Error(providerError.replace(/[+_]/g," "));
  // getSession waits for the shared client's PKCE URL detection/session exchange.
  const {data,error}=await supabase.auth.getSession();
  if(error)throw error;
  if(!data.session)throw new Error("We couldn't confirm your sign-in session. Please try again.");
  show("You're signed in. Redirecting to CrowRules Podcasting…");
  location.replace(safeNext);
 }catch(error){
  show(error?.message||"Sign-in could not be completed. Please return to login and try again.");
  const link=document.getElementById("authCallbackReturn");
  if(link)link.hidden=false;
 }
}
