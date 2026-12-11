(()=>{'use strict';
const ROOT=location.pathname.includes('/podcasting/')?'/podcasting/':'/';
const $=(s,r=document)=>r.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const db=()=>window.CRDB;
const art=(url,title)=>url?'<img src="'+esc(url)+'" alt="'+esc(title)+' artwork" loading="lazy">':'<span class="cr-rec-placeholder">CR</span>';
function cardEpisode(e,s,history){const pct=history&&history.duration>0?Math.min(100,Math.max(0,history.position/history.duration*100)):0;return '<article class="cr-rec-card"><a class="cr-rec-art" href="'+ROOT+'episode/?id='+encodeURIComponent(e.id)+'">'+art(s?.artwork_url,e.title)+'</a><div class="cr-rec-copy"><span class="cr-rec-kicker">'+esc(s?.title||'CrowRules Podcasting')+'</span><h3><a href="'+ROOT+'episode/?id='+encodeURIComponent(e.id)+'">'+esc(e.title)+'</a></h3>'+(history?'<div class="cr-rec-progress"><span style="width:'+pct+'%"></span></div><small>Continue where you left off · '+Math.floor((history.position||0)/60)+' min listened</small>':'<small>'+esc(s?.category||'Independent podcast')+'</small>')+'<div class="cr-rec-actions"><a href="'+ROOT+'episode/?id='+encodeURIComponent(e.id)+'">'+(history?'Resume episode':'Explore episode')+' →</a></div></div></article>'}
function cardShow(s,why){return '<article class="cr-rec-card"><a class="cr-rec-art" href="'+ROOT+'show/?id='+encodeURIComponent(s.id)+'">'+art(s.artwork_url,s.title)+'</a><div class="cr-rec-copy"><span class="cr-rec-kicker">'+esc(why||s.category||'Recommended for you')+'</span><h3><a href="'+ROOT+'show/?id='+encodeURIComponent(s.id)+'">'+esc(s.title)+'</a></h3><p>'+esc((s.description||'Discover another independent voice on CrowRules.').slice(0,145))+'</p><div class="cr-rec-actions"><a href="'+ROOT+'show/?id='+encodeURIComponent(s.id)+'">Explore show →</a></div></div></article>'}
function section(title,kicker,items){return items.length?'<section class="cr-rec-section"><div class="cr-rec-heading"><div><span>'+kicker+'</span><h2>'+title+'</h2></div></div><div class="cr-rec-grid">'+items.join('')+'</div></section>':''}
async function run(){const mount=$('[data-2027-home]');if(!mount||!db()||!window.CRMyNest)return;
try{
 const history=await window.CRMyNest.getHistory(), recent=(history||[]).filter(x=>!x.completed&&Number(x.position)>15).slice(0,4);
 const allShows=await db().from('podcasts').select('id,title,category,description,artwork_url,total_plays').eq('status','published').limit(100);
 if(allShows.error)throw allShows.error;const shows=allShows.data||[],byId=new Map(shows.map(s=>[s.id,s]));
 const historyIds=[...new Set((history||[]).map(x=>x.episodeId||x.id).filter(Boolean))];
 let episodeRows=[];if(historyIds.length){const q=await db().from('podcast_episodes').select('id,podcast_id,title,description,audio_url,published_at,duration_seconds').in('id',historyIds);if(!q.error)episodeRows=q.data||[]}
 const episodeById=new Map(episodeRows.map(e=>[e.id,e]));
 const resumeCards=recent.map(h=>{const e=episodeById.get(h.episodeId||h.id);if(!e)return '';return cardEpisode(e,byId.get(e.podcast_id),h)}).filter(Boolean);
 const listenedShows=new Set((history||[]).map(h=>h.podcastId).filter(Boolean));
 const categories=new Map();for(const id of listenedShows){const s=byId.get(id);if(s?.category){const k=s.category.toLowerCase();categories.set(k,(categories.get(k)||0)+1)}}
 const preferred=[...categories.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
 const recommendations=shows.filter(s=>!listenedShows.has(s.id)).map(s=>{const cat=(s.category||'').toLowerCase();const match=preferred.findIndex(x=>cat===x||cat.includes(x)||x.includes(cat));return {...s,_score:(match>=0?100-match*10:0)+(Number(s.total_plays)||0)/1000}}).sort((a,b)=>b._score-a._score).slice(0,6);
 const listenedTitles=episodeRows.slice(0,3).map(e=>e.title).filter(Boolean);
 const recCards=recommendations.map(s=>cardShow(s,preferred.length?'Because you listen to '+preferred[0]:'Picked for your Nest'));
 const top=mount.querySelector('.nx-home');if(!top)return;
 const panel=document.createElement('div');panel.className='cr-rec-personalized';panel.innerHTML='<div class="cr-rec-welcome"><span class="cr-rec-kicker">YOUR LISTENING UNIVERSE</span><h2>Your Nest, your next listen.</h2><p>Recommendations evolve as you listen, save shows, and explore new voices.</p><a href="'+ROOT+'library/">Open My Nest →</a></div>'+section('Pick up where you left off','CONTINUE LISTENING',resumeCards)+section('Because you listened','PERSONALIZED DISCOVERY',recCards);
 top.prepend(panel);
 if(!history.length){const intro=panel.querySelector('.cr-rec-welcome p');if(intro)intro.textContent='Start listening and your personal recommendations will take shape here. Until then, explore the latest independent voices across the network.'}
 }catch(e){console.warn('CrowRules personalized recommendations unavailable:',e)}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
})();