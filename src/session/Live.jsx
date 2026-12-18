import {useState,useEffect,useRef,useCallback} from 'react';
import layout from './layout.html?raw';
import {mountCard} from './card.js';
import {newPlan,scenario} from './scenario.js';
import {dateKey,title,dayLabel,sum} from '../ui/metrics.js';
import {syncSession} from './sync.js';

const types=['back','legs','chest','triceps','shoulders','biceps'];
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
const display=day=>new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'America/New_York'});
const recent=(history,type)=>history.find(w=>w.type===type && w.exercises?.some(e=>e.sets?.length));
const button={padding:'12px 16px',borderRadius:10,background:'#164ddd',border:0,color:'white',fontSize:15,fontWeight:600,cursor:'pointer'};
const field={...button,background:'var(--well)',color:'var(--ink)',width:'100%',minWidth:0,fontSize:16};
function template(entry){
  return (entry?.exercises||[]).map(e=>({
    name:e.name,restSeconds:/row|squat|press|thrust|drive/i.test(e.name)?120:/pulldown|dip/i.test(e.name)?90:75,
    stepLb:/fly|cable|raise|curl|pushdown/i.test(e.name)?2.5:5,
    optionalLast:/shrug|straight.arm|finisher/i.test(e.name),
    sets:e.sets.filter(s=>s.weight!=='' && +s.weight>=0 && +s.reps>0).map(s=>({weight:+s.weight,reps:+s.reps})),
    history:entry.date+' · '+e.sets.map(s=>s.weight+' × '+s.reps).join(' / ')
  })).filter(e=>e.sets.length);
}
function archived(entry,key){
  const ex=entry.exercises.map((e,k)=>({k,n:e.name,i:5,t:90,s:e.sets.map(s=>[+s.weight,+s.reps,1,+s.weight,+s.reps])}));
  return {session_key:key,revision:1,workout_id:entry.id,snapshot:{key,ex,title:entry.type,note:entry.notes||'',duration:'Completed',end:0,a:0,b:0,cuts:[]}};
}
function Preview({draft,minutes,onPick}){
  const options=[30,40,50,0].map(m=>scenario(draft,m));
  const current=options.find(o=>o.minutes===minutes);
  return <div className="preview">
    <div className="line"><strong>Time available</strong><span className="small">~{current.estimate} min estimated</span></div>
    <div className="bands">{options.map(o=><button type="button" key={o.minutes} aria-pressed={o.minutes===minutes} onClick={()=>onPick(o.minutes)}>
      {o.minutes?o.minutes+' min':'Full'}<small>{sum(o.limits)} sets</small>
    </button>)}</div>
    {draft.ex.map((e,i)=><div key={i} className="line allocation">
      <span>{e.n}</span><strong>{current.limits[i]===0?'Set aside':current.limits[i]+' / '+e.s.length}</strong>
    </div>)}
    {minutes>0&&current.estimate>minutes&&<div className="tint">Your priority lifts need more time.</div>}
  </div>;
}
function Session({row,offline,request,sample}){
  const el=useRef(null);
  useEffect(()=>{
    el.current.innerHTML=layout;
    return mountCard(el.current.firstElementChild,row,request,sample?.storage||window.localStorage,syncSession,offline,!!sample);
  },[row,offline,request,sample]);
  return <div ref={el}/>;
}

export default function Live({apiFetch,history,setHistory,sample,setup}){
  const [row,setRow]=useState(null),[offline,setOffline]=useState(false),[loading,setLoading]=useState(true);
  const [err,setErr]=useState(''),[choose,setChoose]=useState(false),[type,setType]=useState('back'),[day,setDay]=useState(()=>setup||today());
  const [minutes,setMinutes]=useState(0);
  const [blank,setBlank]=useState(false),[name,setName]=useState('');
  const request=useCallback(async(action,args)=>{
    const res=await apiFetch('/api/data?table=live',{method:'POST',body:JSON.stringify({action,args}),keepalive:action==='save',signal:AbortSignal.timeout(15000)});
    const data=await res.json();
    if(!res.ok&&!data.conflict)throw Error(data.error||'REP could not verify this change.');
    if(data.session?.workout_id && action==='finish'){
      const {snapshot,workout_id}=data.session;
      const [date,type]=snapshot.key.split('_');
      const exercises=snapshot.ex.map(e=>({name:e.n,sets:e.s.filter(s=>s[2]).map(s=>({weight:String(s[0]),reps:String(s[1])}))})).filter(e=>e.sets.length);
      const entry={id:workout_id,type,date:display(date),exercises,notes:snapshot.note};
      setHistory(h=>[entry,...h.filter(w=>w.id!==workout_id)]);
    }
    return data;
  },[apiFetch,setHistory]);
  useEffect(()=>{
    if(sample||setup){setLoading(false);setChoose(!!setup);return}
    let closed=false;
    let key=new URLSearchParams(location.search).get('session')||undefined;
    try{
      const last=localStorage.getItem('rep.live.last');
      if(!key&&last&&JSON.parse(localStorage.getItem('rep.live.v1:'+last))?.pending)key=last;
    }catch{}
    function open(session,local=false){
      if(closed)return;
      setOffline(local);setRow(session);setLoading(false);setChoose(!session);
    }
    request('read',{key}).then(({session})=>{
      if(!session && key && /^\d{4}-\d{2}-\d{2}_[a-z]+$/.test(key)){
        const [date,kind]=key.split('_');
        const entry=history.find(w=>dateKey(w.date)===date&&w.type===kind&&w.exercises?.length);
        if(entry)session=archived(entry,key);
      }
      open(!key&&session?.workout_id?null:session);
    }).catch(()=>{
      let cached;
      try{cached=JSON.parse(localStorage.getItem('rep.live.v1:'+(key||localStorage.getItem('rep.live.last'))))}catch{}
      open(cached?.head||null,true);
      if(!cached?.head&&!closed)setErr('Unable to load REP. Reconnect and reload to resume.');
    });
    return ()=>{closed=true};
  },[request,sample,setup]);
  const previous=recent(history,type),useBlank=blank||!previous;
  const already=history.find(w=>dateKey(w.date)===day&&w.type===type&&w.exercises?.length);
  const draft=!useBlank&&!already&&choose?newPlan({type,date:day,exercises:template(previous)}):null;
  async function start(ev){
    ev.preventDefault();setErr('');setLoading(true);
    try{
      const key=day+'_'+type;
      const existing=already;
      let {session}=await request('read',{key});
      if(!session&&existing)session=archived(existing,key);
      if(!session){
        const exercises=useBlank?[{name:name.trim(),sets:[{weight:0,reps:10}]}]:template(previous);
        if(!exercises.length)throw Error('Choose a new exercise to start.');
        session=(await request('start',{type,date:day,exercises,minutes:useBlank?0:minutes,title:title({type,exercises})})).session;
      }
      setOffline(false);setRow(session);setChoose(false);
      const url=new URL(location.href);
      url.searchParams.set('tab','live');url.searchParams.set('session',key);
      window.history.replaceState(null,'',url);
    }catch(e){setErr(e.message||'Could not start workout.')}
    finally{setLoading(false)}
  }
  if(sample)return <Session row={sample.read()} request={sample.request} sample={sample}/>;
  return <div>
    {row && !choose && <Session row={row} offline={offline} request={request}/>}
    {loading && <p style={{padding:20}}>Connecting to REP…</p>}
    {row && <button className='link minoraction' onClick={()=>{setErr('');setChoose(!choose)}}>{choose?'‹ Return to session':'Open another workout'}</button>}
    {choose && !loading && <form onSubmit={start} className='newplan'>
      <div className="hero"><div className="mast simple">
        <div className="eyebrow cap alt">Train · Live workout</div><h1 className="display">START OR RESUME</h1>
        <div className="sub">Choose a lift, then fit it to the time you have.</div></div></div>
      <label>Workout date<input aria-label="Workout date" type="date" required value={day} onChange={e=>setDay(e.target.value)} style={{...field,boxSizing:'border-box',marginTop:5}}/></label>
      <label>Training focus<select value={type} onChange={e=>setType(e.target.value)} style={{...field,marginTop:5}}>{types.map(t=><option key={t} value={t}>{t.toUpperCase()}</option>)}</select></label>
      {already?<div className="tint">This workout is already logged. Open it to see your completed sets.</div>:previous && <label><input type="checkbox" checked={!blank} onChange={e=>setBlank(!e.target.checked)}/> Start from {dayLabel(dateKey(previous.date))} with all sets unchecked</label>}
      {draft&&<Preview draft={draft} minutes={minutes} onPick={setMinutes}/> }
      {!already&&useBlank && <input style={{...field,boxSizing:'border-box'}} placeholder="First exercise" required maxLength={48} value={name} onChange={e=>setName(e.target.value)}/>}
      <button className="primary">{already?'View workout':'Open session'}</button>
      <small>Existing edits take priority. Only checked sets count when you finish.</small>
      {err && <div role="alert">{err}</div>}
    </form>}
  </div>
}
