(()=>{'use strict';
const host=document.querySelector('[data-episode-detail]');
const safe=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const showError=message=>{if(!host)return;host.innerHTML='<section class="panel" role="alert"><div class="eyebrow">CrowRules Podcasting</div><h1>Episode could not load</h1><p>'+safe(message)+'</p><p class="muted">Your account and saved episodes have not been changed. Check your connection, then retry.</p><div class="actions"><button class="primary" type="button" id="cr-episode-retry">Retry loading</button><a class="btn secondary" href="../episodes/">Browse episodes</a><a class="btn secondary" href="../">Home</a></div></section>';document.getElementById('cr-episode-retry')?.addEventListener('click',()=>location.reload())};
const load=(src,timeout=10000)=>new Promise((resolve,reject)=>{const script=document.createElement('script');let settled=false;const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();reject(error)}else resolve()};const timer=setTimeout(()=>finish(new Error('Timed out loading '+src.split('/').pop())),timeout);script.src=src;script.onload=()=>finish();script.onerror=()=>finish(new Error('Could not load '+src.split('/').pop()));document.body.appendChild(script)});
async function start(){try{
if(host)host.innerHTML='<div class="cr-episode-loading" role="status"><span class="cr-episode-loading-mark">C</span><div><b>Connecting to CrowRules</b><small>Preparing your listening experience…</small></div></div>';
if(!window.supabase){try{await load('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2')}catch(first){await load('https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js')}}
if(!window.supabase)throw new Error('The database library did not initialize. Your browser or network may be blocking the script CDNs.');
await load('../assets/js/supabase-client.js?v=20261212-episode-brand');
if(!window.CRDB)throw new Error('The CrowRules database client did not initialize.');
await load('../assets/js/mynest.js?v=20261212-episode-brand');
await load('../assets/js/app.js?v=20261225-sitewide-episode-art-v1');
await load('../assets/js/episode-shell.js?v=20261212-episode-brand');
await load('../assets/js/reviews.js?v=20261212-reviews-v1');
}catch(error){console.error('CrowRules episode startup failed:',error);showError(error.message||'An unexpected startup error occurred.')}}start();
})();