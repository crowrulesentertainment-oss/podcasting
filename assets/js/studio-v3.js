(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>Array.from(r.querySelectorAll(s));
function enhance(root){
 const v2=$('.cr-studio-v2-dashboard',root),ledger=$('.cr-studio-ledger',root);
 if(!v2||!ledger)return;
 const shows=$$('.cr-studio-show-card',ledger),episodes=$$('.cr-studio-episode-card',ledger);
 const publishedShows=shows.filter(x=>x.dataset.status==='published').length;
 const publishedEpisodes=episodes.filter(x=>x.dataset.published==='true').length;
 const drafts=episodes.length-publishedEpisodes;
 const video=episodes.filter(x=>x.dataset.mediaType==='video').length;
 const audio=episodes.filter(x=>x.dataset.mediaType==='audio').length;
 const signature=[shows.length,publishedShows,episodes.length,publishedEpisodes,audio,video].join(':');
 let panel=$('.cr-studio-v3-overview',root);
 if(!panel){
  panel=document.createElement('section');panel.className='cr-studio-v3-overview';panel.setAttribute('aria-label','Creator Studio 3.0 overview');
  v2.insertAdjacentElement('beforebegin',panel);
 }
 if(root.dataset.crStudioV3Signature!==signature){
 panel.innerHTML='<div class="cr-studio-v3-top"><div><div class="cr-studio-v3-kicker">CROWRULES PODCASTING · CREATOR STUDIO 3.0</div><h2 class="cr-studio-v3-title">Your creative control room.</h2><p class="cr-studio-v3-copy">Your shows, recordings and releases—organized in one place. Pick up where you left off or move straight into your next production.</p></div><span class="cr-studio-v3-ready"><i></i> CREATOR WORKSPACE</span></div>'+
 '<div class="cr-studio-v3-metrics" aria-live="polite">'+
 '<article class="cr-studio-v3-metric"><span>Your shows</span><strong>'+shows.length+'</strong><small>'+publishedShows+' published · '+(shows.length-publishedShows)+' in draft</small></article>'+
 '<article class="cr-studio-v3-metric"><span>Episodes</span><strong>'+episodes.length+'</strong><small>'+publishedEpisodes+' published · '+drafts+' draft</small></article>'+
 '<article class="cr-studio-v3-metric"><span>Audio releases</span><strong>'+audio+'</strong><small>Episodes with audio media</small></article>'+
 '<article class="cr-studio-v3-metric"><span>Video releases</span><strong>'+video+'</strong><small>YouTube or hosted video</small></article></div>'+
 '<div class="cr-studio-v3-bottom"><section class="cr-studio-v3-launch"><h3>Production launchpad</h3><div class="cr-studio-v3-launch-grid">'+
 '<a href="#studio-recording-booth"><b>REC</b><span><strong>Open recording booth</strong><small>Capture a new audio or video episode</small></span></a>'+
 '<a href="#studio-upload-episode"><b>UP</b><span><strong>Publish an episode</strong><small>Upload media or add a YouTube link</small></span></a>'+
 '<a href="#studio-create-show"><b>＋</b><span><strong>Create a show</strong><small>Start a new podcast identity</small></span></a>'+
 '<a href="#studio-production-ledger"><b>LIB</b><span><strong>Manage your library</strong><small>Search, edit and organize releases</small></span></a>'+
 '<a href="../studio/analytics/"><b>↗</b><span><strong>Creator Pulse</strong><small>Review performance and insights</small></span></a>'+
 '<a href="../studio/growth/"><b>✦</b><span><strong>Growth Center</strong><small>Explore audience development tools</small></span></a>'+
 '</div></section><section class="cr-studio-v3-checklist"><h3>Production readiness</h3>'+
 '<div class="cr-studio-v3-check '+(shows.length?'is-done':'')+'"><i>'+(shows.length?'✓':'1')+'</i><span>'+(shows.length?'Show workspace created':'Create your first show')+'</span></div>'+
 '<div class="cr-studio-v3-check '+(publishedShows?'is-done':'')+'"><i>'+(publishedShows?'✓':'2')+'</i><span>'+(publishedShows?'At least one show is published':'Publish a show when it is ready')+'</span></div>'+
 '<div class="cr-studio-v3-check '+(episodes.length?'is-done':'')+'"><i>'+(episodes.length?'✓':'3')+'</i><span>'+(episodes.length?'First episode added':'Record or upload your first episode')+'</span></div>'+
 '<div class="cr-studio-v3-check '+(publishedEpisodes?'is-done':'')+'"><i>'+(publishedEpisodes?'✓':'4')+'</i><span>'+(publishedEpisodes?'A release is live for listeners':'Publish an episode to your audience')+'</span></div>'+
 '<p class="cr-studio-v3-note">These indicators reflect the shows and episodes currently loaded in your Studio. They do not change publishing settings or publish anything automatically.</p></section></div>';
 root.dataset.crStudioV3Signature=signature;
 }
 const heading=$('.cr-studio-v2-heading',v2);
 if(heading){const h=$('h2',heading);if(h)h.textContent='Production tools';const p=$('p',heading);if(p)p.textContent='Record, publish and manage your catalog with focused creator tools.'}
}
function boot(){const root=$('[data-studio]');if(!root)return;let queued=false;const run=()=>{queued=false;enhance(root)};const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(run)});observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-status','data-published']});enhance(root)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();