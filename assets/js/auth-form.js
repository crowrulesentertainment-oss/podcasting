import { supabase } from "./supabase-client.js";
const form=document.getElementById("authForm");
if(form&&supabase){
 const message=document.getElementById("authMessage"),submit=document.getElementById("authSubmit");
 const say=(value,error=false)=>{message.textContent=value;message.dataset.error=String(error);};
 const safeNext=()=>{
  const value=new URLSearchParams(location.search).get("next")||"discover.html";
  return /^[a-z0-9/_-]+\.html(?:\?[a-z0-9_=&%-]*)?$/i.test(value)&&!value.startsWith("/")&&!value.includes("..")?value:"discover.html";
 };
 const nextPath=safeNext();
 const signupLink=document.querySelector('a[href="signup.html"]');
 if(signupLink)signupLink.href="signup.html?next="+encodeURIComponent(nextPath);
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const email=form.elements.email.value.trim(),password=form.elements.password.value;
  if(!email||!password)return say("Enter your email and password.",true);
  submit.disabled=true;say("Please wait…");
  try{
   if(form.dataset.mode==="signup"){
    const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:location.origin+"/"+safeNext()}});
    if(error)throw error;
    say(data.session?"Your account is ready. Welcome to CrowRules!":"Registration received. If confirmation is enabled, check your inbox to finish creating your account.");
    if(data.session)setTimeout(()=>location.href=safeNext(),900);
   }else{
    const {error}=await supabase.auth.signInWithPassword({email,password});
    if(error)throw error;
    say("You're signed in. Welcome back.");setTimeout(()=>location.href=safeNext(),650);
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
