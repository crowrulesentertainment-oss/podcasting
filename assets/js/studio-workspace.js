(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s);
function enhance(root){
 if(!root||root.dataset.workspaceEnhanced==='true')return;
 const hero=$('.studio-cinematic-hero',root),record=$('.recording-panel',root),search=$('.cr-studio-library-tools',root);
 const forms=[...root.querySelectorAll('.grid')].find(g=>g.querySelector('[data-create-show]')&&g.querySelector('[data-create-episode]')),ledger=[...root.querySelectorAll('.panel')].find(p=>p.querySelector('.show-row,.episode-row')||p.textContent.includes('Your shows and episodes'));
 if(!hero||!record||!forms||!ledger)return;
 root.dataset.workspaceEnhanced='true';
 record.id='studio-recording-booth';record.classList.add('cr-studio-recording-panel');
 const panels=[...forms.querySelectorAll(':scope > .panel')];
 if(panels[0])panels[0].id='studio-create-show';
 if(panels[1])panels[1].id='studio-upload-episode';
 ledger.id='studio-production-ledger';ledger.classList.add('cr-studio-ledger');
 const command=document.createElement('section');command.className='cr-studio-workspace';
 command.innerHTML='<div class="cr-studio-commandbar"><div class="cr-studio-commandbar-copy"><strong>Creator command center</strong><span>Your production workspace · plan, record, publish and manage.</span></div><nav class="cr-studio-actions" aria-label="Studio quick actions"><a class="primary" href="#studio-recording-booth">Start recording</a><a href="#studio-upload-episode">Upload episode</a><a href="#studio-create-show">Create a show</a><a href="#studio-production-ledger">Manage library</a></nav></div><nav class="cr-studio-workflow" aria-label="Creator workflow"><a href="#studio-create-show"><span class="step">01</span><span><b>Build your show</b><small>Set up your podcast identity</small></span></a><a href="#studio-recording-booth"><span class="step">02</span><span><b>Record your episode</b><small>Capture audio or video</small></span></a><a href="#studio-upload-episode"><span class="step">03</span><span><b>Publish content</b><small>Upload files or YouTube links</small></span></a><a href="#studio-production-ledger"><span class="step">04</span><span><b>Manage releases</b><small>Edit and organize episodes</small></span></a></nav>';
 hero.insertAdjacentElement('afterend',command);
 const heading=document.createElement('div');heading.className='cr-studio-section-heading';heading.innerHTML='<div><div class="eyebrow">01 / Capture</div><h2>Recording booth</h2></div><p>Record directly from your browser.</p>';record.insertAdjacentElement('beforebegin',heading);
 const formHeading=document.createElement('div');formHeading.className='cr-studio-section-heading';formHeading.innerHTML='<div><div class="eyebrow">02 / Build & release</div><h2>Show and episode tools</h2></div><p>Everything you need to publish.</p>';forms.insertAdjacentElement('beforebegin',formHeading);
 const ledgerHeading=document.createElement('div');ledgerHeading.className='cr-studio-section-heading';ledgerHeading.innerHTML='<div><div class="eyebrow">03 / Library management</div><h2>Production ledger</h2></div><p>Search, preview, edit and publish.</p>';ledger.insertAdjacentElement('beforebegin',ledgerHeading);
 if(search)search.setAttribute('aria-label','Search your production library');
 root.querySelectorAll('a[href^="#studio-"]').forEach(a=>a.addEventListener('click',()=>{const target=$(a.getAttribute('href'),root);if(target){target.setAttribute('tabindex','-1');setTimeout(()=>target.focus({preventScroll:true}),250)}}));
}
function boot(){const root=$('[data-studio]');if(!root)return;enhance(root);const observer=new MutationObserver(()=>enhance(root));observer.observe(root,{childList:true,subtree:true});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();