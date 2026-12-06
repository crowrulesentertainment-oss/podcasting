import { supabase } from "./supabase-client.js";
const signedOut=document.querySelectorAll("[data-auth=signed-out]");
const signedIn=document.querySelectorAll("[data-auth=signed-in]");
function paint(session){
 signedOut.forEach(node=>node.hidden=Boolean(session));
 signedIn.forEach(node=>node.hidden=!session);
 document.documentElement.dataset.authenticated=session?"true":"false";
 document.documentElement.dataset.accountState=session?"signed-in":"signed-out";
}
if(supabase){
 try{
  const {data,error}=await supabase.auth.getSession();
  if(error)throw error;
  paint(data.session);
  supabase.auth.onAuthStateChange((_event,session)=>paint(session));
 }catch(error){
  console.error("CrowRules session check failed:",error);
  paint(null);
 }
}else paint(null);
document.querySelectorAll("[data-action=sign-out]").forEach(button=>{
 button.addEventListener("click",async()=>{
  if(!supabase)return;button.disabled=true;
  try{
   const {error}=await supabase.auth.signOut();
   if(error)throw error;
   location.href="discover.html";
  }catch(error){
   button.disabled=false;
   console.error("CrowRules sign out failed:",error?.message||error);
  }
 });
});
