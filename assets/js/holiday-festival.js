(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s),db=window.CRDB,YEAR=2027;
const seasonNames={winter:'Winter',spring:'Spring',summer:'Summer',autumn:'Autumn','all-year':'All year'};
const categories={creator_of_the_year:'Creator of the Year',episode_of_the_year:'Episode of the Year',rising_creator:'Rising Creator',community_voice:'Community Voice',seasonal_story:'Seasonal Story'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grid=$('[data-festival-entries]'),form=$('[data-festival-form]'),wrap=$('[data-festival-form-wrap]'),filter=$('#festival-category');
if(!grid)return;
let user=null,entries=[],voteTotals={},myVotes=new Set();
const voteStorageKey=()=>user?'cr-holiday-festival-votes-'+user.id:null;
const restoreMyVotes=()=>{try{const key=voteStorageKey();myVotes=new Set(key?JSON.parse(localStorage.getItem(key)||'[]'):[])}catch(_){myVotes=new Set()}};
const rememberVote=id=>{myVotes.add(id);try{const key=voteStorageKey();if(key)localStorage.setItem(key,JSON.stringify([...myVotes]))}catch(_){}};
const message=(s)=>{const el=$('[data-festival-form-status]');if(el)el.textContent=s};
const voteCount=id=>Number(voteTotals[id]||0);
const renderLeaderboards=()=>{document.querySelectorAll('[data-season-leaderboard]').forEach(el=>{const season=el.dataset.season;const leaders=entries.filter(e=>e.season===season).sort((a,b)=>voteCount(b.id)-voteCount(a.id)).slice(0,3);el.innerHTML=leaders.length?'<ol>'+leaders.map((e,i)=>'<li><span class="cr-festival-board-rank">'+(i+1)+'</span><div><b>'+esc(e.nominee_name)+'</b><small>'+esc(e.show_title)+'</small></div><strong>'+voteCount(e.id)+'</strong></li>').join('')+'</ol>':'<p class="cr-festival-board-empty">No '+esc(seasonNames[season]||'seasonal')+' nominations yet. Be the first to take the stage.</p>'})};
const render=()=>{
 const chosen=filter.value;
 const list=entries.filter(e=>chosen==='all'||e.award_category===chosen).sort((a,b)=>voteCount(b.id)-voteCount(a.id)||new Date(a.created_at)-new Date(b.created_at));
 $('[data-festival-count]').textContent=list.length+' nomination'+(list.length===1?'':'s')+' · 2027 edition';
 renderLeaderboards();
 grid.innerHTML=list.length?list.map((e,i)=>{const count=voteCount(e.id),voted=myVotes.has(e.id);return '<article class="cr-festival-entry"><div class="cr-festival-entry-top"><span class="cr-festival-rank">'+String(i+1).padStart(2,'0')+'</span><span class="cr-festival-category">'+esc(categories[e.award_category]||'Festival nominee')+'</span></div><div class="cr-festival-entry-body"><span class="cr-festival-nominee">FEATURED VOICE</span><h3>'+esc(e.nominee_name)+'</h3><p class="cr-festival-show">'+esc(e.show_title)+' · '+esc(e.episode_title)+'</p><p>'+esc(e.story)+'</p>'+(e.episode_url?'<a class="cr-festival-episode-link" href="'+esc(e.episode_url)+'" target="_blank" rel="noopener noreferrer">Listen / learn more ↗</a>':'')+'</div><div class="cr-festival-entry-footer"><div><strong>'+count+'</strong><span>COMMUNITY VOTES</span></div><button type="button" data-festival-vote="'+esc(e.id)+'" '+(voted?'disabled':'')+'>'+(voted?'Vote recorded':user?'Vote for this entry':'Sign in to vote')+'</button></div></article>'}).join(''):'<div class="cr-holiday-empty">No nominations in this category yet. Be the first to put a voice in the spotlight.</div>';
};
async function load(){
 if(!db){grid.innerHTML='<div class="cr-holiday-empty">The festival connection is unavailable right now.</div>';return}
 try{
  const auth=await db.auth.getUser();user=auth.data?.user||null;restoreMyVotes();
  const [e,v]=await Promise.all([
   db.from('holiday_festival_entries').select('id,festival_year,season,award_category,nominee_name,show_title,episode_title,episode_url,story,created_at').eq('festival_year',YEAR).order('created_at',{ascending:false}).limit(250),
   db.from('holiday_festival_vote_totals').select('entry_id,vote_count')
  ]);
  if(e.error)throw e.error;if(v.error)throw v.error;
  entries=e.data||[];voteTotals={};(v.data||[]).forEach(row=>{voteTotals[row.entry_id]=row.vote_count});render();
 }catch(err){console.error('Festival load:',err);grid.innerHTML='<div class="cr-holiday-empty">The festival stage could not load. Please refresh and try again.</div>'}
}
$('[data-festival-open-form]')?.addEventListener('click',async()=>{if(!user){message('');wrap.hidden=false;wrap.scrollIntoView({behavior:'smooth',block:'start'});const note=$('.cr-festival-form-heading p');if(note)note.textContent='Please sign in using the CrowRules navigation above, then return here to submit your nomination.';return}wrap.hidden=!wrap.hidden;if(!wrap.hidden)wrap.scrollIntoView({behavior:'smooth',block:'start'})});
filter?.addEventListener('change',render);
form?.addEventListener('submit',async ev=>{ev.preventDefault();if(!user){message('Please sign in with your CrowRules account before submitting.');return}
 const data=new FormData(form),url=String(data.get('episode_url')||'').trim();
 if(url&&!/^https:\/\//i.test(url)){message('Episode links must begin with https://');return}
 const payload={festival_year:YEAR,season:data.get('season'),award_category:data.get('award_category'),nominee_name:String(data.get('nominee_name')).trim(),show_title:String(data.get('show_title')).trim(),episode_title:String(data.get('episode_title')).trim(),episode_url:url||null,story:String(data.get('story')).trim(),submitted_by:user.id};
 const btn=form.querySelector('button[type="submit"]');btn.disabled=true;message('Publishing your nomination…');
 try{const r=await db.from('holiday_festival_entries').insert(payload).select('id').single();if(r.error)throw r.error;form.reset();message('Your nomination is on the festival stage. Thank you for celebrating a voice.');await load()}
 catch(err){message(err.code==='23505'?'You have already submitted this entry for that category.':err.message||'Could not publish the nomination. Please try again.')}
 finally{btn.disabled=false}
});
grid.addEventListener('click',async ev=>{const btn=ev.target.closest('[data-festival-vote]');if(!btn)return;if(!user){const note=$('.cr-festival-vote-note');if(note)note.textContent='Please sign in using the CrowRules navigation above, then return to cast your vote.';return}const id=btn.dataset.festivalVote;if(myVotes.has(id))return;btn.disabled=true;btn.textContent='Recording…';
 try{const r=await db.from('holiday_festival_votes').insert({entry_id:id,voter_id:user.id});if(r.error){if(r.error.code==='23505')rememberVote(id);else throw r.error}else{rememberVote(id);voteTotals[id]=(voteTotals[id]||0)+1}render()}
 catch(err){btn.disabled=false;btn.textContent='Try again';console.error('Festival vote:',err)}
});
load();
})();