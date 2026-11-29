import { sb } from "./client.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl = value => { try { const u=new URL(String(value||""),location.origin); return ["http:","https:"].includes(u.protocol)?u.href:"#"; } catch { return "#"; } };

async function loadSlides(){
  const {data,error}=await sb.from("podcasting_home_hero_slides")
    .select("id,kicker,overline,title,description,image_url,primary_label,primary_url,secondary_label,secondary_url,sort_order")
    .eq("is_active",true).order("sort_order",{ascending:true}).order("created_at",{ascending:true}).limit(30);
  if(error){ if(!/podcasting_home_hero_slides/.test(error.message||"")) console.warn("Homepage hero slides unavailable:",error.message); return []; }
  return data||[];
}
function render(slides){
  const root=document.querySelector("#app [data-home-hero-carousel]");
  if(!root||!slides.length||root.dataset.managedByAdmin==="true")return false;
  root.dataset.managedByAdmin="true";
  root.innerHTML=slides.map((s,i)=>{
    const image=s.image_url&&/^https?:\/\//i.test(s.image_url)?' style="background-image:linear-gradient(90deg,rgba(5,7,12,.94),rgba(5,7,12,.58) 58%,rgba(5,7,12,.2)),url(&quot;'+esc(s.image_url)+'&quot;)"':"";
    const primary=s.primary_label&&s.primary_url?'<a class="btn stream-primary" href="'+esc(safeUrl(s.primary_url))+'">'+esc(s.primary_label)+'</a>':"";
    const secondary=s.secondary_label&&s.secondary_url?'<a class="btn secondary" href="'+esc(safeUrl(s.secondary_url))+'">'+esc(s.secondary_label)+'</a>':"";
    return '<section class="stream-hero home-hero-expanded '+(i===0?"is-active":"")+'" data-hero-slide="'+i+'" aria-hidden="'+(i===0?"false":"true")+'"><div class="stream-hero-backdrop"'+image+'></div><div class="stream-hero-content"><div class="stream-kicker">'+esc(s.kicker||"CROWRULES PODCASTING")+'</div><p class="stream-overline">'+esc(s.overline||"")+'</p><h1>'+esc(s.title||"")+'</h1><p class="stream-hero-copy">'+esc(s.description||"")+'</p><div class="actions">'+primary+secondary+'</div><div class="stream-hero-foot"><span>LISTEN · WATCH · CONNECT</span><span>ONE NETWORK · MANY VOICES</span></div></div><div class="stream-hero-side"><span>CROWRULES PODCASTING</span><b>YOUR VOICE.<br>YOUR STORY.<br>YOUR COMMUNITY.</b></div></section>';
  }).join("");
  const items=Array.from(root.querySelectorAll(":scope > [data-hero-slide]"));
  let active=0;
  const show=index=>{active=(index+items.length)%items.length;items.forEach((el,i)=>{const on=i===active;el.classList.toggle("is-active",on);el.setAttribute("aria-hidden",on?"false":"true");el.inert=!on;});};
  show(0);
  if(items.length>1&&!matchMedia("(prefers-reduced-motion: reduce)").matches)window.setInterval(()=>show(active+1),12000);
  return true;
}
let busy=false;
const observer=new MutationObserver(async()=>{
  if(busy||!document.querySelector("#app [data-home-hero-carousel]"))return;
  busy=true;
  try{const slides=await loadSlides();if(slides.length)render(slides);}catch(e){console.warn("Hero slide loader failed:",e);}finally{busy=false;}
});
observer.observe(document.querySelector("#app")||document.body,{childList:true,subtree:true});
if(document.querySelector("#app [data-home-hero-carousel]"))loadSlides().then(render).catch(e=>console.warn("Hero slide loader failed:",e));
