import { supabase } from "./supabase-client.js";
const signedOut=document.querySelectorAll("[data-auth=signed-out]");
const signedIn=document.querySelectorAll("[data-auth=signed-in]");
function paint(session){
 signedOut.forEach(node=>node.hidden=Boolean(session));
 signedIn.forEach(node=>node.hidden=!session);
 document.documentElement.dataset.authenticated=session?"true":"false";
}
if(supabase){
 const {data}=await supabase.auth.getSession(); paint(data.session);
 supabase.auth.onAuthStateChange((_event,session)=>paint(session));
}
document.querySelectorAll("[data-action=sign-out]").forEach(button=>{
 button.addEventListener("click",async()=>{
  if(!supabase)return; button.disabled=true;
  const {error}=await supabase.auth.signOut();
  if(error){button.disabled=false;console.error("CrowRules sign out failed:",error.message);return;}
  location.href="discover.html";
 });
});
