import {visibleCounts,remainingTime,applyTime,mirrorSled} from './scenario.js';

export function mountCard(root,row,request,storage,syncSession,offline=false,demo=false) {
const $=q=>root.querySelector(q),body=$('#rp-body'),indicator=$('#rp-save'),alertBox=$('#rp-alert')
const scenarioPanel=$('#rp-scenarios')
const key=row.session_key, [day,type]=key.split('_')
const dateLabel=new Date(day+'T12:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'America/New_York'})
let adjusting=false,compare=false,expanded=false
let d,mode='plan',tone='',status='',locked=false,archive=false
const stop=new AbortController(), event=(target,name,fn)=>target.addEventListener(name,fn,{signal:stop.signal})
const sync=syncSession(row,request,storage,syncEvent)
const clone=o=>JSON.parse(JSON.stringify(o))
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const validW=v=>Number.isFinite(v)&&v>=0&&v<=2000&&Math.abs(v*100-Math.round(v*100))<1e-6
const validR=v=>Number.isInteger(v)&&v>0&&v<=999
function acceptable(o){
const setOK=s=>Array.isArray(s)&&s.length===5&&validW(s[0])&&validR(s[1])&&[0,1].includes(s[2])&&validW(s[3])&&validR(s[4])
return o&&o.key===key&&typeof o.title==='string'&&typeof o.duration==='string'&&Array.isArray(o.ex)&&o.ex.length>0&&o.ex.length<=12&&o.ex.every(e=>Number.isInteger(e.k)&&e.k>=-1&&e.k<12&&typeof e.n==='string'&&e.n.trim().length>0&&e.n.length<=48&&Number.isInteger(e.t)&&e.t>=15&&e.t<=300&&validW(e.i)&&e.i>0&&Array.isArray(e.s)&&e.s.length>0&&e.s.length<=12&&e.s.every(setOK))&&typeof o.note==='string'&&o.note.length<=350&&Number.isInteger(o.a)&&o.a>=0&&o.a<o.ex.length&&Number.isInteger(o.b)&&o.b>=0&&o.b<o.ex[o.a].s.length&&Number.isFinite(o.end)&&Array.isArray(o.cuts)&&o.cuts.length<=12&&o.cuts.every(c=>Number.isInteger(c.k)&&c.k>=0&&c.k<=11&&setOK(c.s)&&!c.s[2])
}
function draftFlag(t,kind=''){if(demo){t=archive?'Demo complete':'Demo only';kind=''}status=t;tone=kind;indicator.textContent=t;indicator.dataset.state=kind;indicator.dataset.act=kind==='bad'?'backup':'review'}
function msg(s=''){const e=$('#rp-msg');e.textContent=s;e.hidden=!s}
function restore(o){
if(!acceptable(o))return false
d=JSON.parse(JSON.stringify(o));return true
}
function save(){if(!archive)sync.change(d)}
function banner(html=''){alertBox.innerHTML=html;alertBox.hidden=!html}
function syncEvent({state,head,pending,conflict,local}){
  if(state==='reload'){
    adjusting=false
    d=clone(head.snapshot);archive=!!head.workout_id
    if(archive)d.end=0
    banner();draftFlag(archive?'Recorded':'Draft synced','good')
    body.inert=false;$('.navrow').inert=false
    show(archive?'review':'plan');return
  }
  if(state==='resolved'){banner();body.inert=false;$('.navrow').inert=false;return}
  if(state==='conflict'){
    body.inert=true;$('.navrow').inert=true
    draftFlag('Review conflict','bad')
    banner((head.workout_id?'Workout already logged.':'A newer version exists in REP.')+
      ' Your edits are preserved on this screen.<br>'+btn('remote','Load REP version')+
      (head.workout_id?'':btn('mine','Use my edits'))+btn('copy-conflict','Copy my edits'));return
  }
  if(archive)return
  if(state==='saving'){draftFlag('Saving…');banner();return}
  if(state==='saved'){draftFlag('Draft synced','good');banner();return}
  if(state==='unreachable' && !pending){draftFlag('Offline','bad');banner('Can’t check for newer changes. '+btn('retry','Reconnect'));return}
  draftFlag(local?'Pending sync':'Unsaved','bad')
  banner((local?'Stored here. REP will retry automatically. ':'Save unverified. Keep this screen open and use Backup. ')+btn('retry','Retry now'))
}
async function record(){
  if(sync.initial().pending){msg('Wait for Draft synced before finishing.');sync.flush();return}
  locked=true;body.inert=true;$('.navrow').inert=true;draftFlag('Verifying…')
  try{
    if(!await sync.finish() && !archive)msg('Wait for your draft to sync, then review and confirm again.')
  }catch(error){draftFlag('Check log','bad');msg(error.message||'Unable to verify workout.')}
  finally{locked=false;body.inert=!!sync.initial().conflict;$('.navrow').inert=body.inert}
}
const active=()=>{const counts=visibleCounts(d);return d.ex.map((e,i)=>({...e,s:e.s.slice(0,counts[i]),idx:i})).filter(e=>e.s.length)}
const all=()=>active().flatMap(e=>e.s),finished=()=>all().filter(s=>s[2])
const hasOpen=()=>all().some(s=>!s[2])
const icon=n=>'<i data-lucide="'+n+'" aria-hidden="true"></i>'
const btn=(act,txt,cls='linky',attr='')=>'<button type="button" class="'+cls+' cursor-interaction" data-act="'+act+'" '+attr+'>'+txt+'</button>'
const pair=s=>s[0]+' × '+s[1]
const fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
const restFor=e=>e.t+'s'
const total=t=>t.reduce((a,s)=>a+s[1],0)
function clock(){
const t=Math.max(0,Math.ceil((d.end-Date.now())/1000)),box=$('#rp-clock')
box.hidden=!d.end
if(d.end){$('#rp-time').textContent=t?fmt(t):'Ready';box.querySelector('[data-act="stop"]').textContent=t?'End rest':'Dismiss'}
}
function top(){
const n=all().length,done=finished().length
$('#rp-n').textContent=n+' sets'
$('.title').textContent=d.title.toUpperCase()
$('.brandline .micro').textContent=demo?'Demo session':archive?'Workout summary':done?'In progress':'Planned · Not started'
$('.title').style.fontSize=d.title.length>15?'clamp(24px,7.7cqi,45px)':''
$('.when span').textContent=dateLabel
$('.anatomy').style.display=type==='back'?'':'none'
$('.chestMap').style.display=type==='chest'?'':'none'
$('.mast').classList.toggle('chest',type==='chest')
$('#rp-est').textContent=archive?'Complete':d.scenario?d.scenario.minutes+' min':d.duration||'Full plan'
$('#rp-progress').innerHTML='<strong>'+done+' / '+n+'</strong> sets'+(done?' · '+total(finished())+' reps':' checked')
let next=done>0
$('#rp-rail').innerHTML=active().map(e=>'<div style="flex:'+e.s.length+'">'+e.s.map(s=>{const cls=s[2]?'complete':next?'current':'';if(!s[2])next=false;return '<b class="'+cls+'"></b>'}).join('')+'</div>').join('')
root.querySelectorAll('.navrow button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.act===(['edit','add','delete','remove'].includes(mode)?'train':mode==='backup'?'review':mode)))
indicator.dataset.act=tone==='bad'?'backup':'review'
clock()
}
function tiles(e,i,live=false){
return '<div class="tiles" style="--n:'+Math.min(e.s.length,5)+'">'+e.s.map((s,j)=>{
const isActive=(live||adjusting)&&d.a===i&&d.b===j,changed=s[0]!==s[3]||s[1]!==s[4]
const label=(live?'Edit ':'Toggle ')+esc(e.n)+', set '+(j+1)+', '+s[0]+' pounds, '+s[1]+' reps'+(s[2]?', completed':'')
const tick='<span class="tick" aria-hidden="true">'+(s[2]?'✓':'')+'</span>'
const lead=live?tick:'<span class="setno">'+tick+' SET '+(j+1)+'</span>'
const tile=btn(live?'select':'toggle',lead+'<span class="values"><span class="weight '+(String(s[0]).length>=5?'longval':String(s[0]).length>=4?'decimal':'')+'">'+s[0]+'</span><span class="repcnt">× '+s[1]+'</span></span>','tile'+(s[2]?' done':'')+(isActive?' focus':'')+(changed?' changed':''),'data-i="'+i+'" data-j="'+j+'" aria-label="'+label+'" aria-pressed="'+!!(live?isActive:s[2])+'"')
if(live)return tile
const action=btn('adjust',isActive?'Close':'± Edit','adjustSet','data-i="'+i+'" data-j="'+j+'" aria-expanded="'+isActive+'" aria-label="Adjust '+esc(e.n)+', set '+(j+1)+'"')
return '<div class="slot">'+tile+action+'</div>'
}).join('')+'</div>'
}
function hint(e){
if(!e.cue)return ''
return esc(e.cue)
}
function scenarioBar(){
  const choice=d.scenario?.minutes||0, needs=remainingTime(d), budget=choice&&needs>choice
  const counts=visibleCounts(d)
  if(!expanded)return btn('scenarios','Time options  ▾ <span>'+ (choice?choice+' min · ':'Full · ')+'~'+needs+' min left</span>','scenarioSummary','aria-expanded="false"')
  const removed=d.ex.flatMap((e,i)=>counts[i]===e.s.length?[]:[esc(e.n)+' −'+(e.s.length-counts[i])])
  const pinned=d.ex.filter(e=>e.pin).map(e=>esc(e.n))
  const title=finished().length?'Time left':'Time available'
  const protectedLifts=d.ex.filter((e,i)=>counts[i]===e.s.length&&/calf|calves|glute|hip[ -]?(thrust|abduct)/i.test(e.n)).map(e=>esc(e.n))
  return btn('scenarios','Time options  ▴ <span>Hide</span>','scenarioSummary','aria-expanded="true"')+'<div class="scenarios"><div class="flex spread"><b>'+title+'</b><span class="'+(budget?'warn':'')+'">~'+needs+' min remaining</span></div><div class="sc-buttons">'+
    [30,40,50,0].map(m=>btn('budget',m?m+' min':'Full','','data-m="'+m+'" aria-pressed="'+(choice===m)+'"')).join('')+'</div>'+
    (budget?'<div class="cue warn">Protected work needs more time. Rest periods stayed unchanged.</div>':'')+
    (removed.length&&protectedLifts.length?'<div class="cue"><strong>Kept in full</strong> · '+protectedLifts.join(' · ')+'</div>':'')+
    (removed.length?'<div class="cue"><strong>Set aside</strong> · '+removed.join(' · ')+'</div>':'')+
    (pinned.length?'<div class="cue">Pinned · '+(pinned.length===d.ex.length?'All exercises':pinned.join(', '))+'</div>':'')+
    (choice && d.scenario.done!==finished().length && hasOpen()?btn('refit','Recalculate for '+choice+' min left'):'')+'</div>'
}
function quickEditor(e,i){
  if(!adjusting||i!==d.a)return ''
  const s=e.s[d.b]
  return '<div class="quickEditor"><div class="flex spread setinfo"><b>Set '+(d.b+1)+(s[2]?' · Checked':' · Unchecked')+'</b><span>Target '+s[3]+' × '+s[4]+'</span></div>'+
    '<div class="split">'+step(0,s[0],'Weight (lb)')+step(1,s[1],'Reps')+'</div>'+
    '<div class="under">'+btn('original','Reset')+btn('adjust', 'Close','linky','data-i="'+i+'" data-j="'+d.b+'"')+
    btn('toggle',s[2]?'Uncheck set':'Check set','primary','data-i="'+i+'" data-j="'+d.b+'"')+'</div></div>'
}
function plan(){
const history=d.ex.some(e=>e.history)
return '<div class="toolbar"><span class="meta"><strong>LB × REPS</strong> · Tap to check off</span>'+
  (history?btn('compare',compare?'Hide previous':'Compare last','linky','aria-pressed="'+compare+'"'):'')+'</div>'+
  active().map(({idx:i,...e})=>'<section class="lift quick">'+btn('open','<span class="liftName">'+esc(e.n)+'</span><span class="rest flex">'+icon('timer')+fmt(e.t)+' rest</span><span class="chev">›</span>','liftHead','data-i="'+i+'" aria-label="Open '+esc(e.n)+' for details and editing"')+
    tiles(e,i)+quickEditor(e,i)+(e.cue?'<div class="cue">'+hint(e)+'</div>':'')+
    (compare&&e.history?'<div class="infobox"><span class="micro">Previous session</span>'+esc(e.history)+'</div>':'')+'</section>').join('')+
  '<div class="strip">'+btn('add','+ Add exercise')+(d.cuts.length||d.scenario?btn('full','Restore full plan'):'')+'</div>'
}
function step(field,v,unit){
return '<div><div class="unit">'+unit+'</div><div class="stepper">'+btn('minus','−','','data-f="'+field+'" aria-label="Decrease '+unit+'"')+'<input type="number" min="'+(field?1:0)+'" max="'+(field?999:2000)+'" step="'+(field?1:0.01)+'" data-f="'+field+'" aria-label="'+unit+'" inputmode="'+(field?'numeric':'decimal')+'" value="'+v+'">'+btn('plus','+','','data-f="'+field+'" aria-label="Increase '+unit+'"')+'</div></div>'
}
function training(){
const e=active().find(x=>x.idx===d.a),s=e.s[d.b],done=!!s[2],changed=s[0]!==s[3]||s[1]!==s[4]
const choice='<div class="selectbox">'+btn('prev','‹','','aria-label="Previous exercise"')+'<select aria-label="Exercise" id="rp-choice">'+active().map(({idx:i,...x})=>'<option value="'+i+'" '+(i===d.a?'selected':'')+'>'+esc(x.n)+'</option>').join('')+'</select>'+btn('next','›','','aria-label="Next exercise"')+'</div>'
const checks=e.history?'<div class="infobox"><span class="micro">REP history</span><div>'+esc(e.history)+'</div></div>':''
return '<div class="inner">'+choice+'<div class="under">'+tiles(e,d.a,true)+'</div><div class="flex spread setinfo"><b>Set '+(d.b+1)+' of '+e.s.length+'</b><span>Target '+s[3]+' × '+s[4]+'</span><span>'+restFor(e)+' rest</span></div><div class="split">'+step(0,s[0],'Weight (lb)')+step(1,s[1],'Reps')+'</div>'+
'<div class="under">'+btn(done?'advance':'complete',done?(hasOpen()?'Next incomplete set':'Review workout'):'Complete set '+(d.b+1)+'  ·  '+pair(s),'primary wide','id="rp-complete"')+'</div><div class="minor">'+(done?btn('uncheck','Uncheck set'):btn('rest','Start rest'))+(changed?btn('original','Use target'):'')+btn('edit',icon('pencil')+' Edit exercise')+'</div>'+
((e.cue||e.form)?'<div class="trainlabel">'+hint(e)+'</div><div class="cue">'+esc(e.form||'')+'</div>':'')+checks+
'<div class="minor under">'+btn('addset','+ Add set','linky',d.ex[d.a].s.length>=12?'disabled':'')+btn('remove','Remove set','linky warn',d.ex[d.a].s.length<=1?'disabled':'')+'</div></div>'
}
function editing(add){
const e=d.ex[d.a]
const field=(name,id,value,type='text',attrs='')=>'<label class="field">'+name+'<input type="'+type+'" id="rp-'+id+'" value="'+esc(value)+'" '+attrs+'></label>'
return '<div class="inner"><div class="sectionTitle">'+(add?'Add exercise':'Edit exercise')+'</div>'+field('Exercise name','name',add?'':e.n,'text','maxlength="48"')+
(add?'<div class="split">'+field('Starting weight (lb)','weight',25,'number','inputmode="decimal"')+field('Reps per set','reps',12,'number','inputmode="numeric"')+'</div>':'')+
'<div class="split">'+(add?field('Sets','sets',3,'number','inputmode="numeric"'):field('Weight step (lb)','step',e.i,'number','inputmode="decimal"'))+field('Rest (seconds)','rest',add?60:e.t,'number','inputmode="numeric"')+'</div>'+
(!add?'<label class="flex pin"><input id="rp-pin" type="checkbox" '+(e.pin?'checked':'')+'> Keep all sets when time is short</label>':'')+
'<div class="under split">'+btn('cancel','Cancel','secondary')+btn('commit',add?'Add exercise':'Apply edits','primary')+'</div>'+(!add&&d.ex.length>1?btn('delete','Delete exercise','linky warn wide'):'')+'</div>'
}
function report(){
const lines=[day+' · '+d.title+' · Completed sets only']
d.ex.forEach(e=>{const list=e.s.filter(s=>s[2]);if(list.length)lines.push(e.n+' '+list.map(s=>'1x'+s[1]+'x'+s[0]).join('; '))})
if(d.note.trim())lines.push('Notes: '+d.note.trim())
return lines.join(String.fromCharCode(10))
}
function log(){
const done=finished(),wt=done.reduce((a,s)=>a+s[0]*s[1],0)
return '<div class="inner"><div class="statrow meta"><div><b>'+done.length+'</b>Sets done</div><div><b>'+total(done)+'</b>Reps</div><div><b>'+wt.toLocaleString('en-US')+'</b>Lb lifted</div></div>'+
(archive?'<div class="info under">'+(demo?'Demo only':'Recorded in REP')+' · '+esc(day)+'</div>':'<div class="info under">'+(done.length?'Draft only. Confirm the checked sets to add them to history.':'Planned · No sets checked. Nothing in workout history.')+'</div>')+
active().map(({idx:i,...e})=>{const ls=e.s.filter(s=>s[2]);return '<div class="logline"><div><strong>'+esc(e.n)+'</strong><div class="meta">'+(ls.length?ls.map(pair).join('  /  '):'No completed sets')+'</div></div>'+(archive?ls.length+' sets':btn('open',ls.length+'/'+e.s.length+' ›','linky','data-i="'+i+'" aria-label="Review '+esc(e.n)+'"'))+'</div>'}).join('')+
(archive?(d.note?'<div class="cue">'+esc(d.note)+'</div>':''):'<label class="field">Session notes<textarea id="rp-notes" rows="2" maxlength="350" placeholder="Effort, range of motion, substitutions…">'+esc(d.note)+'</textarea></label>')+
(done.length&&!archive?'<div class="under">'+btn('finish','Finish workout · '+done.length+' sets','primary wide')+'</div>':'')+
(done.length?'<div class="rule"></div><div class="sectionTitle">Completed sets</div><div class="cue">Sets × reps × lb · Checked sets only.</div><textarea id="rp-out" aria-label="Completed workout" readonly rows="5">'+esc(report())+'</textarea><div class="under">'+btn('copy','Copy completed sets','secondary wide')+'</div><div class="cue" role="status" id="rp-copy"></div>':'<div class="under">'+btn('train','Start training','primary wide')+'</div>')+'</div>'
}
function backup(){
return '<div class="inner"><div class="sectionTitle">Session backup</div><div class="cue">Keep a copy in Notes before switching chats. This includes edits, unfinished sets and checked sets.</div><textarea aria-label="Current recovery text" id="rp-out" rows="3" readonly>'+esc(JSON.stringify(d))+'</textarea><div class="under">'+btn('copy','Copy backup','primary wide')+'</div><div id="rp-copy" role="status" class="cue"></div><div class="rule"></div><label class="field">Restore from an earlier backup<textarea id="rp-in" rows="3" placeholder="Paste recovery text"></textarea></label><div class="under split">'+btn('review','Back to log','secondary')+btn('restore','Restore…','secondary')+'</div></div>'
}
let pending=null
function confirmPanel(){
const e=d.ex[d.a]
const t=mode==='delete'?'Delete '+esc(e.n)+' and all its sets?':mode==='remove'?'Remove set '+(d.b+1)+' at '+pair(e.s[d.b])+'?':mode==='short'?'Skip the remaining optional sets?':'Replace this draft with your backup?'
return '<div class="inner"><div class="sectionTitle">'+t+'</div><div class="under split">'+btn('cancel','Cancel','secondary')+btn('confirm',mode==='short'?'Shorten':mode==='restore'?'Restore':'Remove','primary')+'</div></div>'
}
function render(){
if(d.scenario && (![30,40,50].includes(d.scenario.minutes)||!Array.isArray(d.scenario.limits)||d.scenario.limits.length!==d.ex.length||
  !d.scenario.limits.some(n=>n>0)||!d.scenario.limits.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=d.ex[i].s.length)))delete d.scenario
if(visibleCounts(d)[d.a]<=d.b)choose(active()[0].idx)
top()
$('.navrow').hidden=archive
$('.footer').hidden=archive
$('#rp-scenarios').innerHTML=!archive&&['plan','train'].includes(mode)?scenarioBar():''
if(archive){mode='review';$('#rp-clock').hidden=true}
body.innerHTML=mode==='finish'?'<div class="inner"><div class="sectionTitle">Record '+finished().length+' checked sets?</div><p>'+esc(day)+' · '+esc(type)+' · '+(all().length-finished().length)+' unchecked sets excluded</p><div class="split">'+btn('review','Review','secondary')+btn('record','Confirm & log','primary')+'</div></div>':mode==='plan'?plan():mode==='train'?training():mode==='review'?log():mode==='backup'?backup():mode==='edit'||mode==='add'?editing(mode==='add'):confirmPanel()
root.querySelectorAll('button').forEach(b=>b.classList.add('cursor-interaction'))
window.lucide?.createIcons({attrs:{width:16,height:16}})
}
function show(m,write=false){
msg();if(m!=='plan'||mode!=='plan')adjusting=false;mode=m;render()
if(write)save()
}
function choose(i,j){
d.a=i
d.b=j===undefined?Math.max(0,d.ex[i].s.slice(0,visibleCounts(d)[i]).findIndex(s=>!s[2])):j
}
function advance(){
for(let z=0;z<d.ex.length;z++){
const i=(d.a+z)%d.ex.length
if(d.ex[i].s.slice(0,visibleCounts(d)[i]).some(s=>!s[2])){choose(i);return true}
}
return false
}
function mark(i,j,live){
adjusting=false
const e=d.ex[i],s=e.s[j]
s[2]=s[2]?0:1
choose(i,j)
if(!s[2])d.end=0
else if(advance())d.end=live?Date.now()+e.t*1000:0
else {d.end=0;if(live)mode='review'}
show(mode,true)
}
function canLeave(){
for(const v of body.querySelectorAll('.stepper input')){
const val=v.valueAsNumber
if((v.dataset.f==='0'?!validW(val):!validR(val))){msg('Enter 0–2,000 lb and 1–999 whole reps.');v.focus();return false}
}
return true
}
function fieldVal(id){return $('#rp-'+id).valueAsNumber}
function edited(){
const el=$('#rp-complete'),s=d.ex[d.a].s[d.b]
if(el&&!s[2])el.textContent='Complete set '+(d.b+1)+' · '+pair(s)
const tile=body.querySelector('.tile.focus')
if(tile){tile.setAttribute('aria-label',(mode==='plan'?'Toggle ':'Edit ')+d.ex[d.a].n+', set '+(d.b+1)+', '+s[0]+' pounds, '+s[1]+' reps'+(s[2]?', completed':''))
const weight=tile.querySelector('.weight')
weight.textContent=s[0];weight.classList.toggle('longval',String(s[0]).length>=5);weight.classList.toggle('decimal',String(s[0]).length===4)
tile.querySelector('.repcnt').textContent='× '+s[1];tile.classList.toggle('changed',s[0]!==s[3]||s[1]!==s[4])}
}
event(body,'input',ev=>{
const v=ev.target
if(v.id==='rp-notes'){d.note=v.value;if($('#rp-out'))$('#rp-out').value=report();save();return}
if(v.matches('.stepper input')){
const num=v.valueAsNumber,k=Number(v.dataset.f)
if(k?validR(num):validW(num)){msg();const old=d.ex[d.a].s[d.b][0];d.ex[d.a].s[d.b][k]=num;if(!k)mirrorSled(d,old);edited();top();scenarioPanel.innerHTML=scenarioBar();save()}
}
})
event(body,'change',ev=>{
if(ev.target.id==='rp-choice'){choose(Number(ev.target.value));show('train',true)}
})
async function copy(){
const ta=$('#rp-out'),box=$('#rp-copy')
ta.focus();ta.select();ta.setSelectionRange(0,ta.value.length)
try{
if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(ta.value)
else if(!document.execCommand('copy'))throw Error()
box.textContent=mode==='backup'?'Backup copied. Paste it into Notes.':'Copied.'
}catch{box.textContent='Text selected. Use Copy from the selection menu.'}
}
event(root,'click',ev=>{
const u=ev.target.closest('button[data-act]')
if(!u||u.disabled||locked||sync.initial().conflict&&scenarioPanel.contains(u))return
const act=u.dataset.act,e=d.ex[d.a],s=e.s[d.b],i=Number(u.dataset.i),j=Number(u.dataset.j)
if(!['minus','plus','original','retry','remote','mine','copy-conflict'].includes(act)&&!canLeave())return
msg()
if(act==='copy-conflict'){
  const box=document.createElement('textarea');box.readOnly=true;box.value=JSON.stringify(d)
  alertBox.appendChild(box);box.select()
  try{navigator.clipboard.writeText(box.value).catch(()=>{})}catch{}
  return
}
if(archive && act!=='copy')return
switch(act){
case 'retry':sync.flush();sync.refresh();return
case 'remote':sync.resolve(false);return
case 'mine':if(window.confirm('Use the edits on this screen in place of REP’s newer draft?'))sync.resolve(true);return
case 'record':record();return
case 'scenarios':expanded=!expanded;scenarioPanel.innerHTML=scenarioBar();return
case 'compare':compare=!compare;show('plan');return
case 'adjust':{
const shouldOpen=!(adjusting&&d.a===i&&d.b===j)
if(shouldOpen)choose(i,j)
adjusting=shouldOpen;show('plan');return
}
case 'budget':case 'refit':case 'full':{
adjusting=false
const mins=act==='refit'?d.scenario.minutes:act==='budget'?Number(u.dataset.m):0
applyTime(d,mins);if(mode==='train'&&d.ex[d.a].s[d.b][2])advance()
show(mode,true);return
}
case 'toggle':mark(i,j,false);return
case 'open':choose(i);show('train',true);return
case 'select':choose(i,j);show('train',true);return
case 'next':case 'prev':{
const ids=active().map(e=>e.idx);choose(ids[(ids.indexOf(d.a)+(act==='next'?1:-1)+ids.length)%ids.length]);show('train',true);return}
case 'train':if(s[2]&&hasOpen())advance();show('train');return
case 'complete':case 'uncheck':mark(d.a,d.b,true);return
case 'advance':show(advance()?'train':'review',true);return
case 'plus':case 'minus':{
const f=Number(u.dataset.f),n=+(s[f]+(act==='plus'?1:-1)*(f?1:e.i)).toFixed(2)
const old=s[0];s[f]=f?Math.min(999,Math.max(1,n)):Math.min(2000,Math.max(0,n));if(!f)mirrorSled(d,old);show(mode,true);return
}
case 'original':{const w=s[0];s[0]=s[3];s[1]=s[4];mirrorSled(d,w);show(mode,true);return}

case 'more':d.end=Math.max(Date.now(),d.end)+15000;clock();save();return
case 'stop':d.end=0;clock();save();return
case 'rest':d.end=Date.now()+e.t*1000;clock();save();return
case 'addset':if(e.s.length<12){const count=visibleCounts(d)[d.a];e.s.splice(count,0,[s[0],s[1],0,s[0],s[1]]);if(d.scenario)d.scenario.limits[d.a]=count+1;e.pin=true;d.b=count;show('train',true)}return
case 'add':if(d.ex.length>=12){msg('Limit of 12 exercises per session.');return}show('add');return
case 'commit':{
const n=$('#rp-name').value.trim(),t=fieldVal('rest')
if(!n||!Number.isInteger(t)||t<15||t>300){msg('Enter an exercise name and 15–300 seconds of rest.');return}
if(mode==='edit'){
const inc=fieldVal('step')
if(!validW(inc)||inc<=0){msg('Enter a positive weight step.');return}
if(n!==e.n){d.cuts=d.cuts.filter(c=>c.k!==e.k);e.k=-1;e.cue=e.form=e.history='';e.optionalLast=false}
e.n=n;e.t=t;e.i=inc;e.pin=$('#rp-pin').checked;if(e.pin&&d.scenario)d.scenario.limits[d.a]=e.s.length
}else{
const w=fieldVal('weight'),r=fieldVal('reps'),ns=fieldVal('sets')
if(!validW(w)||!validR(r)||!Number.isInteger(ns)||ns<1||ns>12){msg('Use 0–2,000 lb, 1–999 whole reps, and 1–12 sets.');return}
if(d.scenario)d.scenario.limits.push(ns);d.ex.push({k:-1,n,t,i:5,s:Array.from({length:ns},()=>[w,r,0,w,r])});choose(d.ex.length-1)
}
show('train',true);return
}
case 'cancel':show(mode==='add'||mode==='short'?'plan':mode==='restore'?'backup':'train');return
case 'confirm':
if(mode==='delete'&&d.ex.length>1){d.cuts=d.cuts.filter(c=>c.k!==e.k);d.ex.splice(d.a,1);delete d.scenario;choose(Math.min(d.a,d.ex.length-1));show('plan',true)}
else if(mode==='remove'&&e.s.length>1){e.s.splice(d.b,1);delete d.scenario;choose(d.a,Math.min(d.b,e.s.length-1));show('train',true)}
else if(mode==='restore'&&restore(pending)){pending=null;show('plan',true)}
return
case 'copy':copy();return
case 'restore':
try{const incoming=JSON.parse($('#rp-in').value.trim());if(!acceptable(incoming))throw Error();pending=incoming;show('restore')}catch{msg('Use a complete backup from this session.')}return
default:show(act)
}
})
const init=sync.initial()
d=clone(init.pending?.snapshot??init.head.snapshot)
archive=!!init.head.workout_id&&!init.pending
if(archive)d.end=0
render()
if(init.conflict)syncEvent({...init,state:'conflict'})
else if(init.pending)sync.flush()
else if(offline)syncEvent({...init,state:'unreachable'})
else draftFlag(archive?'Recorded':'Draft synced','good')
const wake=()=>sync.refresh()
event(window,'online',wake)
event(window,'pageshow',wake)
event(window,'focus',wake)
event(window,'pagehide',()=>sync.flush())
event(document,'visibilitychange',()=>document.hidden?sync.flush():wake())
const interval=setInterval(()=>{if(d.end)clock()},500)
const close=()=>{stop.abort();clearInterval(interval);sync.close()}
close.canSwitch=()=>!locked&&!sync.initial().pending&&!sync.initial().conflict
return close
}
