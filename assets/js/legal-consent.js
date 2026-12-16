(()=>{'use strict';
const DB=()=>window.CRDB;
const BASE='https://crowrulesentertainment-oss.github.io/podcasting/legal/';
const VERSIONS={terms:'1.0',privacy:'1.0','creator-agreement':'1.0',crowtinuous:'1.0'};
const DOCS={terms:{title:'Terms of Service',url:BASE+'#terms'},privacy:{title:'Privacy Policy',url:BASE+'#privacy'},'creator-agreement':{title:'Creator Agreement',url:BASE+'#creator'},crowtinuous:{title:'Crowtinuous Participation Agreement',url:BASE+'#crowtinuous'}};
const PENDING='cr_legal_pending_v2';
function registrationChecked(){return !!document.querySelector('[data-legal-terms]')?.checked&&!!document.querySelector('[data-legal-privacy]')?.checked}
async function loadVersions(){
 if(!DB())throw Error('The CrowRules database client is unavailable.');
 const {data,error}=await DB().from('legal_policy_versions').select('document_slug,document_version').eq('is_current',true);
 if(error)throw error;
 for(const row of data||[])if(DOCS[row.document_slug])VERSIONS[row.document_slug]=row.document_version;
 return {...VERSIONS};
}
function remember(context,slugs){try{sessionStorage.setItem(PENDING,JSON.stringify({context,slugs,versions:{...VERSIONS},at:new Date().toISOString()}))}catch(e){console.warn('Could not preserve pending policy acknowledgement',e)}}
function clearPending(){try{sessionStorage.removeItem(PENDING);sessionStorage.removeItem('cr_legal_pending_v1')}catch{}}
async function currentUser(){if(!DB())throw Error('The CrowRules database client is unavailable.');const {data,error}=await DB().auth.getSession();if(error)throw error;return data.session?.user||null}
async function record(user,context,slugs,versions=VERSIONS){
 const docs=[...new Set(slugs)].filter(x=>DOCS[x]&&versions[x]);if(!docs.length)return true;
 const {data:existing,error:readError}=await DB().from('legal_acceptances').select('document_slug,document_version').eq('user_id',user.id).eq('acceptance_context',context).in('document_slug',docs);
 if(readError)throw readError;
 const found=new Set((existing||[]).map(x=>x.document_slug+'@'+x.document_version));
 const rows=docs.filter(slug=>!found.has(slug+'@'+versions[slug])).map(slug=>({user_id:user.id,document_slug:slug,document_version:versions[slug],acceptance_context:context}));
 if(rows.length){const {error}=await DB().from('legal_acceptances').insert(rows);if(error)throw error}
 return true;
}
async function flushPending(){
 let pending;try{pending=JSON.parse(sessionStorage.getItem(PENDING)||sessionStorage.getItem('cr_legal_pending_v1')||'null')}catch{return false}
 if(!pending?.context||!Array.isArray(pending.slugs))return false;
 const user=await currentUser();if(!user)return false;
 await record(user,pending.context,pending.slugs,pending.versions||VERSIONS);clearPending();return true;
}
function dialog(slug,context){
 return new Promise(resolve=>{
  const doc=DOCS[slug],overlay=document.createElement('div');overlay.className='cr-legal-overlay';
  overlay.innerHTML='<section class="cr-legal-dialog" role="dialog" aria-modal="true" aria-labelledby="cr-legal-title"><div class="cr-legal-kicker">CROWRULES PODCASTING · REQUIRED ACKNOWLEDGEMENT</div><h2 id="cr-legal-title">'+doc.title+'</h2><p>This document is currently marked as a working draft for legal review. It is not a final legal agreement. Please read it before continuing.</p><p><a href="'+doc.url+'" target="_blank" rel="noopener noreferrer">Open the full '+doc.title+' in a new tab ↗</a></p><label class="cr-legal-check"><input type="checkbox" data-cr-legal-check><span>I opened the current '+doc.title+' in a new tab, read it, and acknowledge it. I understand this is a working draft for legal review, not a final legal agreement, and agree to follow these platform rules while participating.</span></label><div class="cr-legal-actions"><button type="button" data-cr-legal-cancel>Not now</button><button type="button" data-cr-legal-accept disabled>Acknowledge & continue</button></div><p class="cr-legal-small">Your account ID, policy version and server timestamp are recorded. No password, payment details or government ID are collected.</p></section>';
  const style=document.createElement('style');style.textContent='.cr-legal-overlay{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.82);display:grid;place-items:center;padding:18px}.cr-legal-dialog{width:min(560px,100%);max-height:90vh;overflow:auto;background:#111217;color:#f7f1ef;border:1px solid #6f303c;border-radius:16px;padding:24px;box-shadow:0 24px 80px #000}.cr-legal-dialog h2{font-size:1.55rem;margin:9px 0}.cr-legal-dialog p{color:#c9c0c2}.cr-legal-dialog a{color:#e5bd86}.cr-legal-kicker{font-size:.7rem;letter-spacing:.16em;color:#e5bd86;font-weight:800}.cr-legal-check{display:flex;gap:12px;align-items:flex-start;padding:14px;background:#21191d;border-radius:10px;margin:18px 0}.cr-legal-check input{margin-top:5px;flex:none}.cr-legal-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap}.cr-legal-actions button{border:1px solid #65545a;border-radius:8px;padding:10px 14px;background:#242329;color:white;cursor:pointer}.cr-legal-actions button[data-cr-legal-accept]{background:#8e2437;border-color:#a43c50}.cr-legal-actions button:disabled{opacity:.45;cursor:not-allowed}.cr-legal-small{font-size:.78rem!important;margin-bottom:0}.cr-legal-registration{color:inherit}.cr-legal-registration a{color:#e5bd86}';
  overlay.appendChild(style);document.body.appendChild(overlay);
  const check=overlay.querySelector('[data-cr-legal-check]'),accept=overlay.querySelector('[data-cr-legal-accept]');
  check.addEventListener('change',()=>accept.disabled=!check.checked);
  const finish=value=>{overlay.remove();resolve(value)};
  overlay.querySelector('[data-cr-legal-cancel]').addEventListener('click',()=>finish(false));
  accept.addEventListener('click',async()=>{accept.disabled=true;accept.textContent='Saving acknowledgement…';try{const user=await currentUser();if(!user)throw Error('Please sign in again before acknowledging this policy.');await record(user,context,[slug]);finish(true)}catch(error){accept.disabled=false;accept.textContent='Acknowledge & continue';alert('Your acknowledgement could not be saved: '+(error.message||String(error))) }});
 });
}
async function requireAcceptance(slug,context){
 if(!DOCS[slug])throw Error('Unknown policy document.');
 await loadVersions();const user=await currentUser();if(!user)throw Error('Please sign in before continuing.');
 const version=VERSIONS[slug];
 const {data,error}=await DB().from('legal_acceptances').select('id').eq('user_id',user.id).eq('document_slug',slug).eq('document_version',version).eq('acceptance_context',context).limit(1);
 if(error)throw error;if(data?.length)return true;return dialog(slug,context);
}
window.CRLegal={registrationChecked,remember,clearPending,flushPending,requireAcceptance,loadVersions,versions:VERSIONS};
async function enforceCorePolicies(){
 // The referral page is informational; do not interrupt referral navigation with the global policy dialog.
 const path=location.pathname.replace(/\\/+$/,'');
 if(path.endsWith('/referral'))return;
 await loadVersions();await flushPending();
 const user=await currentUser();if(!user)return;
 for(const slug of ['terms','privacy']){
  const accepted=await requireAcceptance(slug,'registration');
  if(!accepted){await DB().auth.signOut();alert('The current Terms of Service and Privacy Policy acknowledgements are required to continue using a signed-in account. Please sign in again when you are ready.');return}
 }
}
document.addEventListener('DOMContentLoaded',()=>{enforceCorePolicies().catch(error=>console.warn('Legal policy acknowledgement check could not be completed:',error))});
})();