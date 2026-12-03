import {supabase} from "./supabase-client.js";
const form=document.getElementById("resetForm");
if(form&&supabase){
 const message=document.getElementById("resetMessage"),button=document.getElementById("resetSubmit");
 form.addEventListener("submit",async event=>{
  event.preventDefault();const password=form.elements.password.value;
  if(password.length<8){message.textContent="Use at least 8 characters.";return;}
  button.disabled=true;message.textContent="Updating password…";
  const {error}=await supabase.auth.updateUser({password});
  if(error){message.textContent="Password could not be updated. Reopen the recovery link and try again.";button.disabled=false;return;}
  message.textContent="Your password has been updated. You can now sign in.";
  form.reset();button.disabled=true;
 });
}else{
 const message=document.getElementById("resetMessage");if(message)message.textContent="Password recovery is temporarily unavailable.";
}
