import { sb } from "./client.js";
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl = value => { try { const u=new URL(String(value||""),location.origin); return ["http:","https:"].includes(u.protocol)?u.href:"#"; } catch { return "#"; } };
async function loadSlides(){
 const {data,error}=await sb.from("podcasting_home_hero_slides").select("id,source_index,kicker,overline,title,description,image_url,primary_label,primary_url,secondary_label,secondary_url,sort_order,is_active").order("sort_order",{ascending:true}).order("created_at",{ascending:true}).limit(50);
 if(error){console.warn("Homepage hero slides unavailable; keeping built-in carousel:",error.message);return null;}
 return data||[];
}
function applyCopy(node,s){
 const kicker=node.querySelector(".stream-kicker"),overline=node.querySelector(".stream-overline"),title=node.querySelector("h1"),copy=node.querySelector(".stream-hero-copy"),actions=node.querySelector(".stream-hero-content .actions"),backdrop=node.querySelector(".stream-hero-backdrop");
 if(kicker)kicker.textContent=s.kicker||"CROWRULES PODCASTING";
 if(overline)overline.textContent=s.overline||"";
 if(title)title.innerHTML=esc(s.title||"").replace(/\n/g,"<br>");
 if(copy)copy.textContent=s.description||"";
 if(backdrop&&s.image_url&&/^https?:\/\//i.test(s.image_url))backdrop.style.backgroundImage='linear-gradient(90deg,rgba(5,7,12,.94),rgba(5,7,12,.58) 58%,rgba(5,7,12,.2)),url("'+s.image_url.replace(/["\\]/g,"")+'")';
 if(actions&&(s.primary_label||s.secondary_label)){
  actions.innerHTML=(s.primary_label&&s.primary_url?'<a class="btn stream-primary" href="'+esc(safeUrl(s.primary_url))+'">'+esc(s.primary_label)+'</a>':"")+
   (s.secondary_label&&s.secondary_url?'<a class="btn secondary" href="'+esc(safeUrl(s.secondary_url))+'">'+esc(s.secondary_label)+'</a>':"");
 }
}
function customNode(s,i){
 const node=document.createElement("section");node.className="stream-hero home-hero-expanded";node.dataset.heroSlide="custom-"+s.id;
 const backdrop=document.createElement("div");backdrop.className="stream-hero-backdrop";
 if(s.image_url&&/^https?:\/\//i.test(s.image_url))backdrop.style.backgroundImage='linear-gradient(90deg,rgba(5,7,12,.94),rgba(5,7,12,.58) 58%,rgba(5,7,12,.2)),url("'+s.image_url.replace(/["\\]/g,"")+'")';
 node.append(backdrop);
 const content=document.createElement("div");content.className="stream-hero-content";
 const kicker=document.createElement("div");kicker.className="stream-kicker";kicker.textContent=s.kicker||"CROWRULES PODCASTING";
 const over=document.createElement("p");over.className="stream-overline";over.textContent=s.overline||"";
 const title=document.createElement("h1");title.innerHTML=esc(s.title||"").replace(/\n/g,"<br>");
 const desc=document.createElement("p");desc.className="stream-hero-copy";desc.textContent=s.description||"";
 const actions=document.createElement("div");actions.className="actions";
 if(s.primary_label&&s.primary_url){const a=document.createElement("a");a.className="btn stream-primary";a.href=safeUrl(s.primary_url);a.textContent=s.primary_label;actions.append(a);}
 if(s.secondary_label&&s.secondary_url){const a=document.createElement("a");a.className="btn secondary";a.href=safeUrl(s.secondary_url);a.textContent=s.secondary_label;actions.append(a);}
 const foot=document.createElement("div");foot.className="stream-hero-foot";foot.innerHTML="<span>LISTEN · WATCH · CONNECT</span><span>ONE NETWORK · MANY VOICES</span>";
 content.append(kicker,over,title,desc,actions);
 if(String(s.kicker||"").toUpperCase().includes("PRODUCT LAUNCH DAY")){
  const badgeLink=document.createElement("a");badgeLink.href="https://productlaunchday.com/";badgeLink.target="_blank";badgeLink.rel="noopener noreferrer";badgeLink.setAttribute("aria-label","Launched on Product Launch Day");
  badgeLink.style.cssText="display:inline-flex;align-items:center;margin-top:18px;max-width:100%;";
  const badge=document.createElement("img");badge.src="https://productlaunchday.com/badges/launched.svg";badge.alt="Launched on Product Launch Day";badge.width=237;badge.height=54;badge.loading="lazy";badge.style.cssText="display:block;width:237px;max-width:100%;height:auto;";
  badgeLink.append(badge);content.append(badgeLink);
 }
 content.append(foot);node.append(content);
 const side=document.createElement("div");side.className="stream-hero-side";side.innerHTML="<span>CROWRULES PODCASTING</span><b>YOUR VOICE.<br>YOUR STORY.<br>YOUR COMMUNITY.</b>";node.append(side);
 return node;
}
function christmasLaunchIsLive(){
 const date=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 return date >= "2026-12-01";
}
function render(slides){
 const root=document.querySelector("#app [data-home-hero-carousel]");if(!root||root.dataset.managedByAdmin==="true")return;
 root.dataset.managedByAdmin="true";
 const builtins=new Map(Array.from(root.querySelectorAll(":scope > [data-hero-slide]")).map(n=>[Number(n.dataset.heroSlide),n]));
 const ordered=[];
 slides.forEach(s=>{
  // Keep the fourth built-in slide hidden until Dec 1, 2026 in Pacific time.
  if(Number(s.source_index)===3&&!christmasLaunchIsLive()){const scheduledNode=builtins.get(3);if(scheduledNode){scheduledNode.hidden=true;scheduledNode.inert=true;}return;}
  if(s.source_index!==null&&s.source_index!==undefined){
   const node=builtins.get(Number(s.source_index));if(!node)return;
   if(Number(s.source_index)===3)node.classList.add("home-hero-christmas");
   node.hidden=!s.is_active;node.inert=!s.is_active;
   if(s.is_active){applyCopy(node,s);ordered.push({node,order:Number(s.sort_order)||0});}
  }else if(s.is_active){ordered.push({node:customNode(s),order:Number(s.sort_order)||0});}
 });
 // A missing seeded row means the built-in slide was deleted in the admin manager.
 builtins.forEach((node,index)=>{if(!slides.some(s=>Number(s.source_index)===index)){node.hidden=true;node.inert=true;}});
 ordered.sort((a,b)=>a.order-b.order);
 ordered.forEach(item=>root.append(item.node));
 const items=ordered.map(x=>x.node);let active=0;
 const show=index=>{if(!items.length)return;active=(index+items.length)%items.length;items.forEach((el,i)=>{const on=i===active;el.classList.toggle("is-active",on);el.setAttribute("aria-hidden",on?"false":"true");el.inert=!on;});};
 if(items.length){show(0);if(items.length>1&&!matchMedia("(prefers-reduced-motion: reduce)").matches)window.setInterval(()=>show(active+1),12000);}
}
let attempted=false;
async function initialize(){const root=document.querySelector("#app [data-home-hero-carousel]");if(attempted||!root)return;attempted=true;const slides=await loadSlides();if(slides!==null)render(slides);}
const observer=new MutationObserver(initialize);observer.observe(document.querySelector("#app")||document.body,{childList:true,subtree:true});initialize();
