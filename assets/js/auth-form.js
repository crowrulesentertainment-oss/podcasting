import { supabase } from "./supabase-client.js";
const form=document.getElementById("authForm");
const OAUTH_PROVIDERS=Object.freeze({
 discord:{label:"Discord",scopes:"identify email"},
 twitch:{label:"Twitch",scopes:"user:read:email"},
 google:{label:"Google",scopes:"openid email profile"},
 azure:{label:"Microsoft",scopes:"email"}
});
function safeNext(){
 const value=new URLSearchParams(location.search).get("next")||"discover.html";
 return /^[a-z0-9/_-]+\.html(?:\?[a-z0-9_=&%-]*)?$/i.test(value)&&!value.startsWith("/")&&!value.includes("..")?value:"discover.html";
}
if(form&&supabase){
 const message=document.getElementById("authMessage"),submit=document.getElementById("authSubmit");
 const say=(value,error=false)=>{message.textContent=value;message.dataset.error=String(error);};
 const nextPath=safeNext();
 const signupLink=document.querySelector(".cr-auth-switch a[href^=\"signup.html\"]");
 if(signupLink)signupLink.href="signup.html?next="+encodeURIComponent(nextPath);
 const authError=new URLSearchParams(location.search).get("error_description")||new URLSearchParams(location.search).get("error");
 if(authError)say("Sign-in was not completed: "+authError.replace(/[+_]/g," "),true);
 document.querySelectorAll("[data-oauth-provider]").forEach(button=>{
  button.addEventListener("click",async()=>{
   const provider=button.dataset.oauthProvider,config=OAUTH_PROVIDERS[provider];
   if(!config)return say("That sign-in provider is not supported.",true);
   document.querySelectorAll("[data-oauth-provider],#authSubmit").forEach(control=>control.disabled=true);
   say("Connecting securely to "+config.label+"…");
   try{
    const callbackUrl=new URL("auth-callback.html",location.origin);
    callbackUrl.searchParams.set("next",nextPath);
    const {error}=await supabase.auth.signInWithOAuth({provider,options:{redirectTo:callbackUrl.toString(),scopes:config.scopes}});
    if(error)throw error;
    // Supabase redirects the browser to the identity provider when OAuth starts.
   }catch(error){
    say(error?.message||("Could not start "+config.label+" sign-in. Please try again."),true);
    document.querySelectorAll("[data-oauth-provider],#authSubmit").forEach(control=>control.disabled=false);
   }
  });
 });
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const email=form.elements.email.value.trim(),password=form.elements.password.value;
  if(!email||!password)return say("Enter your email and password.",true);
  submit.disabled=true;say("Please wait…");
  try{
   if(form.dataset.mode==="signup"){
    const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:new URL(safeNext(),location.origin).toString()}});
    if(error)throw error;
    say(data.session?"Your account is ready. Welcome to CrowRules!":"Registration received. If confirmation is enabled, check your inbox to finish creating your account.");
    if(data.session)location.href=safeNext();
   }else{
    const {error}=await supabase.auth.signInWithPassword({email,password});
    if(error)throw error;
    say("You're signed in. Welcome back.");location.href=safeNext();
   }
  }catch(error){say(error.message||"We couldn't complete that request.",true);}
  finally{submit.disabled=false;}
 });
 document.getElementById("forgotPassword")?.addEventListener("click",async()=>{
  const email=form.elements.email.value.trim();if(!email)return say("Enter your email address first.",true);
  try{
   const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+"/reset-password.html"});
   if(error)throw error;
   say("If that email is registered, a password reset message has been sent.");
  }catch(error){say(error?.message||"Password reset could not be requested. Please try again.",true);}
 });
}else if(form){
 const message=document.getElementById("authMessage");
 if(message)message.textContent="Sign-in is temporarily unavailable. Please try again later.";
}
