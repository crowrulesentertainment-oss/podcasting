import {Room,RoomEvent} from "https://cdn.jsdelivr.net/npm/livekit-client@2.15.6/dist/livekit-client.esm.mjs";
(()=>{'use strict';
const db=()=>window.CRDB,$=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params=new URLSearchParams(location.search),broadcastId=params.get('id');let user=null,session=null,room=null,moderator=false,canTimeout=false,isHost=false,chatChannel=null,reactionChannel=null,messages=[],videoTiles=new Map(),interactiveChannels=[];
const say=(s,t)=>{const e=$(s);if(e)e.textContent=t};
const emoji={heart:'❤️',fire:'🔥',clap:'👏',wow:'😮'};
async function invoke(name,body){const {data,error}=await db().functions.invoke(name,{body});if(error)throw error;if(data?.error)throw Error(data.error);return data}
function renderMessages(rows){messages=rows||[];const box=$('[data-chat-messages]');box.innerHTML=messages.length?messages.map(m=>'<article class="cr-watch-message" data-message="'+esc(m.id)+'"><div><b>'+esc(m.display_name||'Listener')+'</b><time>'+esc(new Date(m.created_at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}))+'</time></div><p>'+esc(m.message)+'</p>'+((moderator||canTimeout)?'<div class="cr-watch-mod-actions">'+(moderator?'<button data-hide="'+esc(m.id)+'">Hide</button>':'')+(canTimeout?'<button data-timeout="'+esc(m.user_id)+'">Timeout</button><button data-ban="'+esc(m.user_id)+'">Ban</button>':'')+'</div>':'')+'</article>').join(''):'<p class="cr-watch-muted">Be the first to say hello.</p>';say('[data-chat-count]',messages.length+' messages');box.scrollTop=box.scrollHeight}
async function loadMessages(){const {data,error}=await db().from('podcast_live_audience_messages').select('id,user_id,display_name,message,created_at,is_hidden').eq('broadcast_id',broadcastId).eq('is_hidden',false).order('created_at',{ascending:true}).limit(100);if(error)throw error;renderMessages(data)}
async function loadReactions(){const {data,error}=await db().from('podcast_live_reactions').select('reaction').eq('broadcast_id',broadcastId).gte('created_at',new Date(Date.now()-60000).toISOString());if(error)return;const counts={heart:0,fire:0,clap:0,wow:0};(data||[]).forEach(x=>{if(counts[x.reaction]!==undefined)counts[x.reaction]++});document.querySelectorAll('[data-reaction]').forEach(b=>{const k=b.dataset.reaction;b.querySelector('span').textContent=({heart:'Heart',fire:'Fire',clap:'Applause',wow:'Wow'})[k]+' · '+counts[k]})}
async function load(){if(!broadcastId)throw Error('No broadcast was specified. Open this page from a live room.');if(!db())throw Error('Database client is unavailable.');
const {data:s,error}=await db().from('podcast_live_sessions').select('id,creator_id,podcast_id,title,description,status,visibility,broadcast_id').eq('broadcast_id',broadcastId).single();if(error)throw error;session=s;
say('[data-watch-title]',s.title);say('[data-watch-description]',s.description||'Live conversation from CrowRules Podcasting.');
if(s.status!=='live'){$('[data-watch-join]').disabled=true;say('[data-watch-status]','ROOM OFFLINE');say('[data-watch-connection]','This broadcast is not live right now.');return}
await loadMessages();await loadReactions();await loadInteractive();
chatChannel=db().channel('cr-live-chat-'+broadcastId).on('postgres_changes',{event:'INSERT',schema:'public',table:'podcast_live_audience_messages',filter:'broadcast_id=eq.'+broadcastId},loadMessages).on('postgres_changes',{event:'UPDATE',schema:'public',table:'podcast_live_audience_messages',filter:'broadcast_id=eq.'+broadcastId},loadMessages).subscribe();
reactionChannel=db().channel('cr-live-reactions-'+broadcastId).on('postgres_changes',{event:'INSERT',schema:'public',table:'podcast_live_reactions',filter:'broadcast_id=eq.'+broadcastId},loadReactions).subscribe();
const auth=await db().auth.getUser();user=auth.data.user;
if(!user){$('[data-watch-join]').disabled=true;$('[data-watch-signin]').hidden=false;say('[data-watch-connection]','Sign in to join the broadcast.');say('[data-chat-status]','Sign in to send messages.');say('[data-reaction-status]','Sign in to react.');return}
const permissions=await db().rpc('podcast_live_my_audience_permissions',{p_broadcast_id:broadcastId});if(!permissions.error&&permissions.data){moderator=!!permissions.data.can_chat_moderate;canTimeout=!!permissions.data.can_timeout;isHost=!!permissions.data.is_host;await loadInteractive()}
$('[data-chat-form] textarea').disabled=false;$('[data-chat-form] button').disabled=false;say('[data-chat-status]','You are signed in. Join the room to send messages.');say('[data-reaction-status]','Join the room to send reactions.');
}
async function join(){say('[data-watch-connection]','Connecting…');const token=await invoke('podcast-live-transport',{action:'token',role:'viewer',broadcast_id:broadcastId});room=new Room({adaptiveStream:true,dynacast:true});room.on(RoomEvent.TrackSubscribed,(track,publication,participant)=>{if(track.kind==='video'){const tile=document.createElement('video');tile.autoplay=true;tile.playsInline=true;tile.className='cr-watch-participant-video';tile.dataset.track=track.sid;$('[data-watch-video-grid]').appendChild(tile);videoTiles.set(track.sid,tile);track.attach(tile);$('[data-watch-placeholder]').hidden=true}else if(track.kind==='audio'){const el=track.attach();el.autoplay=true;el.dataset.track=track.sid;$('[data-watch-audio]').appendChild(el)}});room.on(RoomEvent.TrackUnsubscribed,(track)=>{track.detach();const tile=videoTiles.get(track.sid);if(tile){tile.remove();videoTiles.delete(track.sid)}const audio=$('[data-watch-audio] [data-track="'+track.sid+'"]');if(audio)audio.remove();if(videoTiles.size===0)$('[data-watch-placeholder]').hidden=false});const update=()=>say('[data-watch-viewers]',(room?.remoteParticipants.size||0)+' in room');room.on(RoomEvent.ParticipantConnected,update);room.on(RoomEvent.ParticipantDisconnected,update);room.on(RoomEvent.Disconnected,()=>say('[data-watch-connection]','Disconnected'));await room.connect(token.server_url,token.token);update();$('[data-watch-join]').disabled=true;$('[data-watch-leave]').disabled=false;say('[data-watch-connection]','Connected · listening live');$('[data-watch-placeholder]').textContent='Connected. Waiting for the host video…';}
async function leave(){if(room){room.disconnect();room=null}$('[data-watch-video-grid]').replaceChildren();videoTiles.clear();$('[data-watch-audio]').replaceChildren();$('[data-watch-placeholder]').hidden=false;$('[data-watch-placeholder]').textContent='Join the room to connect to the live broadcast.';$('[data-watch-join]').disabled=false;$('[data-watch-leave]').disabled=true;say('[data-watch-connection]','You left the room.')}
async function sendMessage(e){e.preventDefault();if(!room){say('[data-chat-status]','Join the live room before chatting.');return}const f=e.currentTarget,field=f.elements.message,message=field.value.trim();if(!message)return;f.querySelector('button').disabled=true;try{const display=String(user.user_metadata?.display_name||user.user_metadata?.full_name||user.email?.split('@')[0]||'Listener').slice(0,80);const {error}=await db().from('podcast_live_audience_messages').insert({broadcast_id:broadcastId,user_id:user.id,display_name:display,message});if(error)throw error;field.value='';say('[data-chat-status]','Message sent.')}catch(err){say('[data-chat-status]',err.message)}finally{f.querySelector('button').disabled=false}}
async function react(e){if(!user){say('[data-reaction-status]','Sign in to react.');return}if(!room){say('[data-reaction-status]','Join the room before reacting.');return}const kind=e.currentTarget.dataset.reaction;try{const {error}=await db().from('podcast_live_reactions').insert({broadcast_id:broadcastId,user_id:user.id,reaction:kind});if(error)throw error;say('[data-reaction-status]','Reaction sent '+emoji[kind])}catch(err){say('[data-reaction-status]',err.message)}}
async function moderate(e){const hide=e.target.closest('[data-hide]'),timeout=e.target.closest('[data-timeout]'),ban=e.target.closest('[data-ban]');if(!hide&&!timeout&&!ban)return;const btn=e.target;btn.disabled=true;try{if(hide){const {error}=await db().from('podcast_live_audience_messages').update({is_hidden:true}).eq('id',hide.dataset.hide).eq('broadcast_id',broadcastId);if(error)throw error;say('[data-chat-status]','Message hidden.')}else{const action=timeout?'timeout':'ban',target=(timeout||ban).dataset[action];if(!canTimeout)throw Error('Your moderator role does not allow timeouts or bans.');const expires=action==='timeout'?new Date(Date.now()+5*60*1000).toISOString():null;const {error}=await db().from('podcast_live_moderation_actions').insert({broadcast_id:broadcastId,moderator_user_id:user.id,target_user_id:target,action,reason:action==='timeout'?'Moderator timeout':'Moderator ban',expires_at:expires});if(error)throw error;say('[data-chat-status]',action==='timeout'?'User timed out for five minutes.':'User banned from this broadcast.')}await loadMessages()}catch(err){say('[data-chat-status]',err.message)}finally{btn.disabled=false}}
async function report(){if(!user){say('[data-chat-status]','Sign in to report this room.');return}const detail=prompt('Tell the moderators what happened.');if(!detail)return;const {error}=await db().from('podcast_live_audience_reports').insert({broadcast_id:broadcastId,reporter_user_id:user.id,category:'other',description:detail.slice(0,2000)});say('[data-chat-status]',error?error.message:'Report submitted to the moderation team.')}


async function loadShowCards(){
 const {data,error}=await db().from('podcast_live_show_cards').select('id,card_type,title,body,payload,is_active,created_at').eq('broadcast_id',broadcastId).eq('is_active',true).order('created_at',{ascending:false}).limit(12);
 if(error){say('[data-show-control-status]',error.message);return}
 renderShowCards(data||[]);
 const hostForm=$('[data-show-card-create]');if(hostForm)hostForm.hidden=!isHost;
}
function applyAudienceScene(scene){const grid=$('[data-watch-video-grid]');if(!grid)return;grid.dataset.scene=scene||'stage';const stage=grid.closest('.cr-watch-video');if(stage)stage.dataset.scene=scene||'stage';}
function renderShowCards(cards){
 const root=$('[data-live-show-cards]');if(!root)return;
 const overlay=cards.find(c=>c.card_type==='overlay');const scene=cards.find(c=>c.card_type==='scene');applyAudienceScene(scene?.payload?.scene||'stage');
 const banner=$('[data-live-overlay]');
 if(banner){banner.hidden=!overlay;if(overlay)banner.innerHTML='<strong>'+esc(overlay.title)+'</strong><span>'+esc(overlay.body)+'</span>'}
 root.innerHTML=cards.length?cards.map(c=>{
  if(c.card_type==='overlay')return '<article class="cr-show-card"><small>ON-SCREEN ANNOUNCEMENT</small><h4>'+esc(c.title)+'</h4><p>'+esc(c.body)+'</p>'+(isHost?'<button data-card-end="'+esc(c.id)+'">Remove from screen</button>':'')+'</article>';
  if(c.card_type==='scene')return '<article class="cr-show-card"><small>LIVE CAMERA SCENE</small><h4>'+esc(c.title)+'</h4><p>Audience layout: '+esc(c.payload?.scene||'stage')+'</p></article>';\n  if(c.card_type==='segment')return '<article class="cr-show-card"><small>NOW PLAYING · SHOW SEGMENT</small><h4>'+esc(c.title)+'</h4><p>'+esc(c.body)+'</p>'+(isHost?'<button data-card-end="'+esc(c.id)+'">End segment</button>':'')+'</article>';
  const opts=Array.isArray(c.payload?.options)?c.payload.options:[];
  return '<article class="cr-show-card"><small>LIVE AUDIENCE QUIZ</small><h4>'+esc(c.title)+'</h4><p>'+esc(c.body)+'</p><div class="cr-show-quiz-options">'+opts.map((o,i)=>'<button data-quiz-card="'+esc(c.id)+'" data-quiz-option="'+i+'" '+(!user?'disabled':'')+'>'+esc(o)+'</button>').join('')+'</div><p class="cr-watch-muted">'+(user?'Choose your answer · one attempt':'Sign in to answer')+'</p>'+(isHost?'<button data-card-end="'+esc(c.id)+'">End quiz</button>':'')+'</article>';
 }).join(''):'<p class="cr-watch-muted">The host has not activated an overlay, segment or quiz yet.</p>';
 root.querySelectorAll('[data-card-end]').forEach(btn=>btn.addEventListener('click',async()=>{const {error}=await db().from('podcast_live_show_cards').update({is_active:false,updated_at:new Date().toISOString()}).eq('id',btn.dataset.cardEnd);say('[data-show-control-status]',error?error.message:'Show item ended.');await loadShowCards()}));
 root.querySelectorAll('[data-quiz-card]').forEach(btn=>btn.addEventListener('click',async()=>{if(!user)return;const {error}=await db().from('podcast_live_show_card_responses').insert({card_id:btn.dataset.quizCard,user_id:user.id,response:String(btn.dataset.quizOption)});say('[data-show-control-status]',error?(error.code==='23505'?'You have already answered this quiz.':error.message):'Your quiz answer was submitted.');root.querySelectorAll('[data-quiz-card="'+btn.dataset.quizCard+'"]').forEach(x=>x.disabled=true)}));
}
async function createShowCard(e){
 e.preventDefault();if(!isHost)return;const f=e.currentTarget,type=f.elements.card_type.value,title=f.elements.title.value.trim(),body=f.elements.body.value.trim();
 let payload={};
 if(type==='quiz'){const options=f.elements.options.value.split(/\n|,/).map(x=>x.trim()).filter(Boolean).slice(0,6);if(options.length<2){say('[data-show-control-status]','A quiz needs at least two choices.');return}payload={options}}
 const {error}=await db().from('podcast_live_show_cards').update({is_active:false,updated_at:new Date().toISOString()}).eq('broadcast_id',broadcastId).eq('card_type',type).eq('is_active',true);
 if(error){say('[data-show-control-status]',error.message);return}
 const {error:insertError}=await db().from('podcast_live_show_cards').insert({broadcast_id:broadcastId,card_type:type,title,body,payload,created_by:user.id});
 say('[data-show-control-status]',insertError?insertError.message:'Show item is now live.');if(!insertError){f.reset();await loadShowCards()}
}

async function loadInteractive(){
 const pollQ=db().from('podcast_live_polls').select('id,question,is_active,created_at,closed_at').eq('broadcast_id',broadcastId).order('created_at',{ascending:false}).limit(1);
 const [pr,qr]=await Promise.all([pollQ,db().from('podcast_live_questions').select('id,display_name,question,status,created_at').eq('broadcast_id',broadcastId).in('status',['pending','selected','answered']).order('created_at',{ascending:true}).limit(30)]);
 if(!pr.error&&pr.data?.length)await renderPoll(pr.data[0]);else $('[data-live-poll]').innerHTML='<p class="cr-watch-muted">The host has not started a poll yet.</p>';
 if(!qr.error)renderQuestions(qr.data||[]);
 const controls=$('[data-live-poll-create]');if(controls)controls.hidden=!isHost;await loadShowCards();
 const qform=$('[data-live-question-form]');if(qform)qform.hidden=!user;
 const channel=db().channel('cr-live-interactive-'+broadcastId)
 .on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_polls',filter:'broadcast_id=eq.'+broadcastId},loadInteractive)
 .on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_questions',filter:'broadcast_id=eq.'+broadcastId},loadInteractive)
 .on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_poll_votes'},loadInteractive)
 .on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_show_cards',filter:'broadcast_id=eq.'+broadcastId},loadShowCards)
 .on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_show_card_responses'},loadShowCards).subscribe();
 if(!interactiveChannels.length)interactiveChannels.push(channel);
}
async function renderPoll(poll){
 const root=$('[data-live-poll]');if(!root)return;
 const {data:opts,error}=await db().from('podcast_live_poll_options').select('id,label').eq('poll_id',poll.id);
 if(error)return;
 const {data:votes}=await db().from('podcast_live_poll_votes').select('option_id').eq('poll_id',poll.id);
 const counts={};(votes||[]).forEach(v=>counts[v.option_id]=(counts[v.option_id]||0)+1);
 const total=(votes||[]).length,closed=!poll.is_active||!!poll.closed_at;
 root.innerHTML='<h4>'+esc(poll.question)+'</h4><div class="cr-live-poll-options">'+(opts||[]).map(o=>'<button type="button" data-vote="'+esc(o.id)+'" '+(!user||closed?'disabled':'')+'><span>'+esc(o.label)+'</span><b>'+(counts[o.id]||0)+'</b><i style="width:'+(total?Math.round((counts[o.id]||0)*100/total):0)+'%"></i></button>').join('')+'</div><p class="cr-watch-muted">'+total+' votes · '+(closed?'Poll closed':user?'Choose an answer':'Sign in to vote')+'</p>'+(isHost&&!closed?'<button type="button" data-close-poll="'+esc(poll.id)+'" class="cr-live-small-action">Close poll</button>':'');
 root.querySelectorAll('[data-vote]').forEach(btn=>btn.addEventListener('click',async()=>{if(!user)return;btn.disabled=true;const {error}=await db().from('podcast_live_poll_votes').insert({poll_id:poll.id,option_id:btn.dataset.vote,user_id:user.id});say('[data-interactive-status]',error?(error.code==='23505'?'You have already voted in this poll.':error.message):'Your vote is in!');await renderPoll(poll)}));
 const close=root.querySelector('[data-close-poll]');if(close)close.addEventListener('click',async()=>{const {error}=await db().from('podcast_live_polls').update({is_active:false,closed_at:new Date().toISOString()}).eq('id',poll.id);say('[data-interactive-status]',error?error.message:'Poll closed.');await loadInteractive()});
}
function renderQuestions(rows){
 const root=$('[data-live-questions]');if(!root)return;
 root.innerHTML=rows.length?rows.map(q=>'<article class="cr-live-question"><div><b>'+esc(q.display_name)+'</b><span>'+esc(q.status)+'</span></div><p>'+esc(q.question)+'</p>'+(isHost&&q.status==='pending'?'<button data-select-question="'+esc(q.id)+'">Bring on stage</button>':'')+(isHost&&q.status==='selected'?'<button data-answer-question="'+esc(q.id)+'">Mark answered</button>':'')+'</article>').join(''):'<p class="cr-watch-muted">No questions yet. Be the first to ask.</p>';
 root.querySelectorAll('[data-select-question],[data-answer-question]').forEach(btn=>btn.addEventListener('click',async()=>{const selected=btn.hasAttribute('data-select-question'),id=selected?btn.dataset.selectQuestion:btn.dataset.answerQuestion;const {error}=await db().from('podcast_live_questions').update({status:selected?'selected':'answered',[selected?'selected_at':'answered_at']:new Date().toISOString()}).eq('id',id);say('[data-interactive-status]',error?error.message:selected?'Question added to the host queue.':'Question marked answered.');await loadInteractive()}));
}
async function createLivePoll(e){
 e.preventDefault();if(!isHost)return;const f=e.currentTarget,question=f.elements.question.value.trim(),options=f.elements.options.value.split(/\n|,/).map(x=>x.trim()).filter(Boolean).slice(0,6);
 if(question.length<5||options.length<2){say('[data-interactive-status]','Enter a question and at least two answer choices.');return}
 const {data:poll,error}=await db().from('podcast_live_polls').insert({broadcast_id:broadcastId,question,created_by:user.id}).select('id').single();if(error){say('[data-interactive-status]',error.message);return}
 const {error:oe}=await db().from('podcast_live_poll_options').insert(options.map(label=>({poll_id:poll.id,label})));say('[data-interactive-status]',oe?oe.message:'Live poll published.');f.reset();await loadInteractive();
}
async function submitLiveQuestion(e){
 e.preventDefault();if(!user)return;const f=e.currentTarget,question=f.elements.question.value.trim();if(question.length<5)return;
 const display=String(user.user_metadata?.display_name||user.user_metadata?.full_name||user.email?.split('@')[0]||'Listener').slice(0,80);
 const {error}=await db().from('podcast_live_questions').insert({broadcast_id:broadcastId,user_id:user.id,display_name:display,question});say('[data-interactive-status]',error?error.message:'Question sent to the host.');if(!error)f.reset();
}

document.addEventListener('DOMContentLoaded',async()=>{try{await load()}catch(e){say('[data-watch-connection]',e.message)}});
$('[data-watch-join]').addEventListener('click',async()=>{const b=$('[data-watch-join]');b.disabled=true;try{await join()}catch(e){say('[data-watch-connection]',e.message);b.disabled=false}});
$('[data-watch-leave]').addEventListener('click',leave);$('[data-chat-form]').addEventListener('submit',sendMessage);$('[data-report]').addEventListener('click',report);document.querySelectorAll('[data-reaction]').forEach(b=>b.addEventListener('click',react));$('[data-chat-messages]').addEventListener('click',moderate);$('[data-live-poll-create]').addEventListener('submit',createLivePoll);$('[data-live-question-form]').addEventListener('submit',submitLiveQuestion);$('[data-show-card-create]').addEventListener('submit',createShowCard);
window.addEventListener('beforeunload',()=>{if(room)room.disconnect();if(chatChannel)db().removeChannel(chatChannel);if(reactionChannel)db().removeChannel(reactionChannel);interactiveChannels.forEach(c=>db().removeChannel(c))});
})();