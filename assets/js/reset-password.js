import {supabase} from "./supabase-client.js";
const form=document.getElementById("resetForm");
if(form&&supabase){
 const message=document.getElementById("resetMessage"),button=document.getElementById("resetSubmit");
 const say=(value,error=false)=>{message.textContent=value;message.dataset.error=String(error);};
 form.addEventListener("submit",async event=>{
  event.preventDefault();const password=form.elements.password.value;
  if(password.length<8){say("Use at least 8 characters.",true);return;}
  button.disabled=true;say("Updating password…");
  try{
   const {error}=await supabase.auth.updateUser({password});
   if(error)throw error;
   say("Your password has been updated. You can now sign in.");
   form.reset();button.disabled=true;
  }catch(error){
   say(error?.message||"Password could not be updated. Reopen the recovery link and try again.",true);
   button.disabled=false;
  }
 });
}else{
 const message=document.getElementById("resetMessage");if(message)message.textContent="Password recovery is temporarily unavailable.";
}
