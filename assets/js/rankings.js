import { supabase } from "./supabase-client.js";

const root=document.querySelector("[data-rankings]");
if(root){
 const list=root.querySelector("[data-ranking-list]");
 const status=root.querySelector("[data-ranking-status]");
 const tabs=[...root.querySelectorAll("[data-ranking-tab]")];
 let current="listeners";
 const config={
  listeners:{rpc:"get_public_podcast_listener_leaderboard",metric:"completed_episodes",label:"completed episodes",title:"Most completed episodes"},
  plays:{rpc:"get_public_podcast_listener_play_leaderboard",metric:"qualified_plays",label:"qualified plays",title:"Most qualified plays"},
  reviewers:{rpc:"get_podcast_monthly_reviewer_leaderboard",metric:"helpful_votes",label:"helpful votes",title:"Community reviewers"}
 };
 const make=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el;};
 function render(rows,key){
  list.replaceChildren();
  if(!rows.length){list.append(make("p","cr-muted","No public rankings are available for this category yet."));return;}
  rows.forEach((item,index)=>{
   const row=make("article","cr-ranking-row");
   const rank=Number(item.leaderboard_rank)||index+1;
   row.append(make("span","cr-ranking-rank",String(rank).padStart(2,"0")));
   if(typeof item.avatar_url==="string"&&/^https:\/\//i.test(item.avatar_url)){
    const img=document.createElement("img");img.className="cr-ranking-avatar";img.src=item.avatar_url;img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";img.addEventListener("error",()=>img.remove(),{once:true});row.append(img);
   }
   const person=make("div","cr-ranking-person");
   person.append(make("strong","",item.display_name||item.username||"Community member"));
   if(item.username)person.append(make("span","cr-muted","@"+item.username));
   if(Number(item.badge_count)>0)person.append(make("small","cr-muted",item.badge_count+" badges"));
   row.append(person);
   row.append(make("strong","cr-ranking-score",new Intl.NumberFormat().format(Number(item[config[key].metric])||0)));
   list.append(row);
  });
 }
 async function load(key){
  if(!supabase){status.textContent="Rankings are temporarily unavailable.";return;}
  current=key;
  tabs.forEach(tab=>{const active=tab.dataset.rankingTab===key;tab.setAttribute("aria-pressed",String(active));tab.classList.toggle("is-active",active);});
  status.textContent="Loading "+config[key].title.toLowerCase()+"…";
  list.replaceChildren();
  const args=key==="reviewers"?{p_month:new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),1)).toISOString().slice(0,10)}:{};
  try{
   const {data,error}=await supabase.rpc(config[key].rpc,args);
   if(error)throw error;
   render(Array.isArray(data)?data:[],key);
   status.textContent=config[key].title+" · "+(Array.isArray(data)?data.length:0)+" ranked profiles";
  }catch(error){
   console.error("CrowRules rankings load failed:",error);
   status.textContent="This ranking could not be loaded. Please try another category later.";
   list.append(make("p","cr-muted","Ranking data is temporarily unavailable."));
  }
 }
 tabs.forEach(tab=>tab.addEventListener("click",()=>load(tab.dataset.rankingTab)));
 load(current);
}
