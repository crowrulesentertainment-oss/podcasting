(() => {
 const db=window.crSupabase,form=document.getElementById("resetForm"),msg=document.getElementById("resetMessage"),btn=document.getElementById("resetSubmit");
 if(!db||!form)return;
 const say=(s,bad=false)=>{msg.textContent=s;msg.className="auth-message"+(bad?" is-error":"");};
 db.auth.onAuthStateChange((event)=>{if(event==="PASSWORD_RECOVERY")say("Choose a new password below.");});
 form.addEventListener("submit",async e=>{
  e.preventDefault();btn.disabled=true;
  const {error}=await db.auth.updateUser({password:form.elements.password.value});
  btn.disabled=false;
  if(error){say(error.message,true);return;}
  say("Your password has been updated. You can now log in.");
  await db.auth.signOut();
 });
})();