import { supabase } from "./supabase-client.js";
const status=document.getElementById("accountSecurityStatus");
const list=document.getElementById("identityList");
const guidance=document.getElementById("identityGuidance");
const signIn=document.getElementById("accountSecuritySignIn");
const providerNames=Object.freeze({email:"Email and password",discord:"Discord",twitch:"Twitch",google:"Google",azure:"Microsoft",apple:"Apple",github:"GitHub"});
const say=(message,isError=false)=>{status.textContent=message;status.dataset.error=String(isError);};
const element=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
async function loadIdentities(){
 if(!supabase){say("Account security is unavailable because the secure connection is not configured.",true);return;}
 say("Verifying your account…");
 try{
  const {data:userData,error:userError}=await supabase.auth.getUser();
  if(userError)throw userError;
  if(!userData.user){say("Sign in to review your connected sign-in methods.");signIn.hidden=false;list.replaceChildren();return;}
  const {data,error}=await supabase.auth.getUserIdentities();
  if(error)throw error;
  const identities=Array.isArray(data?.identities)?data.identities:[];
  list.replaceChildren();
  if(!identities.length){say("No sign-in identities were returned for this account.",true);return;}
  for(const identity of identities){
   const provider=String(identity.provider||"unknown").toLowerCase();
   const card=element("article","cr-identity-card");
   const details=element("div","cr-identity-card__details");
   details.append(element("strong","",providerNames[provider]||provider));
   const email=typeof identity.email==="string"?identity.email:"";
   if(email)details.append(element("span","cr-muted",email));
   const created=identity.created_at?new Date(identity.created_at):null;
   if(created&&!Number.isNaN(created.getTime()))details.append(element("span","cr-muted","Connected "+created.toLocaleDateString()));
   card.append(details);
   const action=element("div","cr-identity-card__action");
   if(identities.length>1){
    const remove=element("button","cr-button cr-button--secondary","Remove");
    remove.type="button";
    remove.addEventListener("click",async()=>{
     if(identities.length<=1)return;
     if(!window.confirm("Remove "+(providerNames[provider]||provider)+" from this account? You will no longer be able to sign in with that identity."))return;
     remove.disabled=true;say("Removing sign-in method…");
     try{
      const {error:unlinkError}=await supabase.auth.unlinkIdentity(identity);
      if(unlinkError)throw unlinkError;
      say("Sign-in method removed.");await loadIdentities();
     }catch(error){say(error?.message||"That sign-in method could not be removed. Your account was not changed.",true);remove.disabled=false;}
    });
    action.append(remove);
   }else action.append(element("span","cr-identity-protected","Only sign-in method"));
   card.append(action);list.append(card);
  }
  say(identities.length+" sign-in method"+(identities.length===1?"":"s")+" connected.");
  guidance.hidden=false;
  guidance.textContent=identities.length===1?"This is your only connected sign-in method. Add another sign-in option before removing it.":"You can remove a connected method while at least one other method remains.";
 }catch(error){console.error("CrowRules account identity read failed:",error);say("We couldn't load your connected sign-in methods. Please refresh and try again.",true);}
}
loadIdentities();
