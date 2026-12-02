(() => {
 const db=window.crSupabase,form=document.getElementById("authForm"),message=document.getElementById("authMessage"),submit=document.getElementById("authSubmit");
 if(!db||!form)return;const mode=form.dataset.mode;\n const requestedNext=new URLSearchParams(location.search).get("next");\n const nextPath=requestedNext && /^[a-z0-9/_-]+\\.html$/i.test(requestedNext) ? requestedNext : "index.html";
 const say=(v,bad=false)=>{message.textContent=v;message.className="auth-message"+(bad?" is-error":"");};
 form.addEventListener("submit",async ev=>{
  ev.preventDefault();submit.disabled=true;submit.textContent="Please wait…";say("");
  const email=form.elements.email.value.trim(),password=form.elements.password.value;
  try{
   if(mode==="signup"){
    const {data,error}=await db.auth.signUp({email,password,options:{emailRedirectTo:location.origin+"/index.html"}});
    if(error)throw error;
    if(data.session){say("Your account is ready. Welcome to CrowRules!");setTimeout(()=>location.href=nextPath,900);}
    else say("Registration received. If email confirmation is required, check your inbox, then log in.");
   }else{
    const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;
    say("You're signed in. Welcome back.");setTimeout(()=>location.href=nextPath,700);
   }
  }catch(err){say(err.message||"We couldn't complete that request.",true);}
  finally{submit.disabled=false;submit.textContent=mode==="signup"?"Create free account":"Log in";}
 });
 document.getElementById("forgotPassword")?.addEventListener("click",async()=>{
  const email=form.elements.email.value.trim();if(!email){say("Enter your email address first.",true);return;}
  const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+"/reset-password.html"});
  say(error?error.message:"If that email is registered, a password reset message has been sent.",!!error);
 });
 db.auth.getSession().then(({data})=>{if(data.session)say("You are already signed in. Return to the homepage to continue.");});
})();