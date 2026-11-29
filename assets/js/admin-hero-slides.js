import { sb } from "./client.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const columns="id,source_index,kicker,overline,title,description,image_url,primary_label,primary_url,secondary_label,secondary_url,sort_order,is_active,updated_at";
let slides=[],editingId=null,loading=false;
const css=`
.crp-hero-manager{margin:22px 0;padding:22px;border:1px solid #ffffff1c;border-radius:18px;background:linear-gradient(145deg,#191c24,#0d0f14);color:#f4f5f7}
.crp-hero-manager-head{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;flex-wrap:wrap}
.crp-hero-manager h3{margin:5px 0 7px;font-size:22px}.crp-hero-manager p{color:#aeb6c4;line-height:1.55}
.crp-hero-manager-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:13px;margin:18px 0}
.crp-hero-card{overflow:hidden;border:1px solid #ffffff1b;border-radius:13px;background:#11141b}
.crp-hero-preview{height:130px;background:#202633 center/cover no-repeat;display:flex;align-items:flex-end;padding:12px}
.crp-hero-preview strong{font-size:18px;white-space:pre-line;text-shadow:0 2px 8px #000}
.crp-hero-card-body{padding:13px}.crp-hero-card-body p{font-size:12px;margin:7px 0}
.crp-hero-card-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.crp-hero-manager button{cursor:pointer}.crp-hero-manager .btn{min-height:36px}
.crp-hero-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:16px;border:1px solid #ffffff1c;border-radius:13px;background:#0b0e14}
.crp-hero-form label{display:grid;gap:6px;color:#cbd1db;font-size:12px;font-weight:700}
.crp-hero-form input,.crp-hero-form textarea{width:100%;min-width:0;padding:10px 11px;border:1px solid #ffffff24;border-radius:8px;background:#151a23;color:#fff;font:inherit}
.crp-hero-form textarea{min-height:78px;resize:vertical}.crp-hero-form .wide{grid-column:1/-1}
.crp-hero-form-actions{display:flex;gap:9px;flex-wrap:wrap;grid-column:1/-1}
.crp-hero-status{min-height:22px;margin:10px 0;color:#e7c778;font-size:12px}
.crp-hero-active{color:#8dd6a5}.crp-hero-inactive{color:#e5a5a5}
@media(max-width:600px){.crp-hero-form{grid-template-columns:1fr}.crp-hero-form .wide{grid-column:auto}}
`;
function styles(){if(document.getElementById("crp-hero-manager-css"))return;const s=document.createElement("style");s.id="crp-hero-manager-css";s.textContent=css;document.head.append(s);}
function field(label,name,value="",wide=false,type="text",placeholder=""){return '<label class="'+(wide?"wide":"")+'">'+label+'<input type="'+type+'" name="'+name+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'"></label>';}
function formMarkup(s={}){
 return '<form class="crp-hero-form" id="crpHeroForm">'+
 field("Kicker / small label","kicker",s.kicker||"CROWRULES PODCASTING")+
 field("Overline","overline",s.overline||"")+
 field("Main headline","title",s.title||"",true)+
 '<label class="wide">Description<textarea name="description" maxlength="500" placeholder="Short supporting message">'+esc(s.description||"")+'</textarea></label>'+
 field("Background image URL","image_url",s.image_url||"",true,"url","https://…")+
 field("Primary button label","primary_label",s.primary_label||"")+
 field("Primary button URL","primary_url",s.primary_url||"","", "url","https://…")+
 field("Secondary button label","secondary_label",s.secondary_label||"")+
 field("Secondary button URL","secondary_url",s.secondary_url||"",false,"url","https://…")+
 field("Display order","sort_order",s.sort_order??(slides.length+1),false,"number")+
 '<label><span>Published</span><select name="is_active"><option value="true" '+(s.is_active!==false?"selected":"")+'>Active</option><option value="false" '+(s.is_active===false?"selected":"")+'>Hidden</option></select></label>'+
 '<div class="crp-hero-form-actions"><button class="btn stream-primary" type="submit">'+(editingId?"Save slide":"Add slide")+'</button><button class="btn secondary" type="button" id="crpHeroCancel">Cancel</button></div></form>';
}
function render(){
 const root=document.getElementById("crpHeroManager");if(!root)return;
 root.innerHTML='<div class="crp-hero-manager-head"><div><span class="admin-kicker">HOMEPAGE CONTENT</span><h3>Hero banner slides</h3><p>Add, edit, reorder and publish the slides shown in the public Podcasting homepage carousel. Hidden slides remain saved but are not shown publicly.</p></div><button class="btn stream-primary" id="crpHeroAdd">＋ Add slide</button></div><div class="crp-hero-status" id="crpHeroStatus" role="status" aria-live="polite"></div><div class="crp-hero-manager-grid">'+(slides.length?slides.map(s=>'<article class="crp-hero-card"><div class="crp-hero-preview" style="'+(s.image_url&&/^https?:\/\//i.test(s.image_url)?'background-image:linear-gradient(90deg,#080a10bb,#080a1033),url(&quot;'+esc(s.image_url)+'&quot;)':"")+'"><strong>'+esc(s.title)+'</strong></div><div class="crp-hero-card-body"><b>'+esc(s.overline||s.kicker||"Hero slide")+'</b><p>'+esc(s.description||"No description")+'</p><small>'+(s.source_index===null||s.source_index===undefined?"Custom slide":"Built-in slide "+(Number(s.source_index)+1))+' · Order '+Number(s.sort_order||0)+' · <span class="'+(s.is_active?"crp-hero-active":"crp-hero-inactive")+'">'+(s.is_active?"Published":"Hidden")+'</span></small><div class="crp-hero-card-actions"><button class="btn secondary" data-edit="'+esc(s.id)+'">Edit</button><button class="btn secondary" data-toggle="'+esc(s.id)+'">'+(s.is_active?"Hide":"Publish")+'</button><button class="btn danger" data-delete="'+esc(s.id)+'">Delete</button></div></div></article>').join(""):'<p>No hero slides are configured yet.</p>')+'</div><div id="crpHeroEditor">'+(editingId?formMarkup(slides.find(s=>s.id===editingId)||{}):"")+'</div>';
 root.querySelector("#crpHeroAdd").onclick=()=>{editingId=null;root.querySelector("#crpHeroEditor").innerHTML=formMarkup({});bindForm();};
 root.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>{editingId=b.dataset.edit;root.querySelector("#crpHeroEditor").innerHTML=formMarkup(slides.find(s=>s.id===editingId)||{});bindForm();});
 root.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>toggleSlide(b.dataset.toggle));
 root.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>deleteSlide(b.dataset.delete));
 if(editingId)bindForm();
}
function bindForm(){
 const form=document.getElementById("crpHeroForm");if(!form)return;
 form.querySelector("#crpHeroCancel").onclick=()=>{editingId=null;render();};
 form.onsubmit=async event=>{
  event.preventDefault();const button=form.querySelector('[type="submit"]');button.disabled=true;
  const fd=new FormData(form),payload={};
  ["kicker","overline","title","description","image_url","primary_label","primary_url","secondary_label","secondary_url"].forEach(k=>payload[k]=String(fd.get(k)||"").trim());
  payload.sort_order=Math.max(0,Number(fd.get("sort_order")||0));payload.is_active=fd.get("is_active")==="true";
  if(!payload.title){status("A headline is required.");button.disabled=false;return;}
  if(payload.image_url&&!/^https?:\/\//i.test(payload.image_url)){status("Use a valid HTTPS or HTTP image URL.");button.disabled=false;return;}
  try{
   const query=editingId?sb.from("podcasting_home_hero_slides").update(payload).eq("id",editingId):sb.from("podcasting_home_hero_slides").insert(payload);
   const {error}=await query;if(error)throw error;
   editingId=null;await load();status("Slide saved.");
  }catch(error){status("Save failed: "+(error.message||"Check administrator permissions and the hero-slide migration."));button.disabled=false;}
 };
}
function status(message){const el=document.getElementById("crpHeroStatus");if(el)el.textContent=message;}
async function toggleSlide(id){const item=slides.find(s=>s.id===id);if(!item)return;const{error}=await sb.from("podcasting_home_hero_slides").update({is_active:!item.is_active}).eq("id",id);if(error){status("Update failed: "+error.message);return;}await load();status("Slide visibility updated.");}
async function deleteSlide(id){const item=slides.find(s=>s.id===id);if(!item||!confirm('Delete the hero slide "'+(item.title||"Untitled")+'"? This cannot be undone.'))return;const{error}=await sb.from("podcasting_home_hero_slides").delete().eq("id",id);if(error){status("Delete failed: "+error.message);return;}if(editingId===id)editingId=null;await load();status("Slide deleted.");}
async function load(){
 if(loading)return;loading=true;status("Loading saved slides…");
 try{const{data,error}=await sb.from("podcasting_home_hero_slides").select(columns).order("sort_order",{ascending:true}).order("created_at",{ascending:true});if(error)throw error;slides=data||[];render();}
 catch(error){status("Could not load hero slides: "+(error.message||"Administrator access or migration may be missing."));}
 finally{loading=false;}
}
function mount(){
 if(location.pathname.endsWith("/admin.html")===false||new URLSearchParams(location.search).get("tab")!=="overview")return;
 const work=document.getElementById("work");if(!work||!work.querySelector(".admin-module"))return;
 if(document.getElementById("crpHeroManager"))return;
 styles();const section=document.createElement("section");section.className="admin-module crp-hero-manager";section.id="crpHeroManager";section.innerHTML='<div class="crp-hero-status">Verifying administrator access…</div>';
 const anchor=work.querySelector(".admin-module");(anchor?.parentElement||work).append(section);
 sb.functions.invoke("podcasting-admin-bootstrap",{body:{}}).then(({data,error})=>{
  if(error)throw error;if(!data?.ok||!["active","initialized"].includes(data.status))throw new Error(data?.message||"Administrator approval is required.");
  load();
 }).catch(error=>{status("Administrator verification failed: "+(error.message||"Access denied."));});
}
const observer=new MutationObserver(mount);observer.observe(document.querySelector("#app")||document.body,{childList:true,subtree:true});mount();
