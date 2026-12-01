/* CrowRules Podcasting — Phase 1 mobile navigation enhancement.
   Uses the site's existing navigation destinations; does not replace app routing. */
(()=>{
 const LABELS=[
  {test:/home|start/i,icon:"⌂"},
  {test:/discover|explore|shows|podcasts/i,icon:"◈"},
  {test:/library/i,icon:"♫"},
  {test:/community|members|network/i,icon:"◎"},
  {test:/creator|studio|dashboard/i,icon:"＋"},
  {test:/group|community/i,icon:"◎"},
  {test:/account|profile|sign in|login/i,icon:"●"}
 ];
 const clean=s=>String(s||"").replace(/\s+/g," ").trim();
 function build(){
  const source=document.querySelector(".topbar .nav, header nav, nav.nav");
  if(!source)return;
  if(!Array.from(source.querySelectorAll("a[href]")).some(a=>/library\.html(?:$|[?#])/.test(a.getAttribute("href")||""))){
   const library=document.createElement("a");library.href="/podcasting/library.html";library.textContent="My Library";source.append(library);
  }
  if(!Array.from(source.querySelectorAll("a[href]")).some(a=>/community\\.html(?:$|[?#])/.test(a.getAttribute("href")||""))){\n   const community=document.createElement("a");community.href="/podcasting/community.html";community.textContent="Community";source.append(community);\n  }\n  if(window.innerWidth>760||document.querySelector(".cr-mobile-dock"))return;
  const links=Array.from(source.querySelectorAll("a[href]")).filter(a=>{
   const href=a.getAttribute("href");return href&&!/^javascript:/i.test(href)&&!a.hasAttribute("aria-hidden");
  });
  if(!links.length)return;
  const chosen=[];
  LABELS.forEach(rule=>{const found=links.find(a=>rule.test(clean(a.textContent))&&!chosen.includes(a));if(found)chosen.push(found);});
  if(chosen.length<3)links.forEach(a=>{if(chosen.length<5&&!chosen.includes(a))chosen.push(a);});
  const dock=document.createElement("nav");dock.className="cr-mobile-dock";dock.setAttribute("aria-label","Main app navigation");dock.style.setProperty("--cr-dock-count",String(Math.min(chosen.length,5)));
  chosen.slice(0,5).forEach(a=>{
   const link=document.createElement("a");link.href=a.href;
   const label=clean(a.getAttribute("aria-label")||a.textContent)||"Open";
   const rule=LABELS.find(r=>r.test(label));
   const icon=document.createElement("span");icon.className="cr-dock-icon";icon.setAttribute("aria-hidden","true");icon.textContent=rule?.icon||"•";
   const caption=document.createElement("span");caption.textContent=label.length>13?label.slice(0,12)+"…":label;
   link.append(icon,caption);
   try{if(new URL(link.href,location.href).pathname===location.pathname)link.setAttribute("aria-current","page");}catch{}
   dock.append(link);
  });
  if(dock.children.length)document.body.append(dock);
 }
 const observer=new MutationObserver(build);observer.observe(document.documentElement,{childList:true,subtree:true});
 build();window.addEventListener("resize",()=>{const dock=document.querySelector(".cr-mobile-dock");if(window.innerWidth>760)dock?.remove();else build();},{passive:true});
})();
