import {lazy,Suspense,useState,useEffect,useMemo} from 'react';
import Home from './Home.jsx';
import Progress from './Progress.jsx';
import Recovery from './Recovery.jsx';
import {today,newest} from './metrics.js';
import {practice} from './demo.js';
import {Icon,Hero,LinkRow} from './Kit.jsx';
import './app.css';

const Live=lazy(()=>import('../session/Live.jsx'));
const Journal=lazy(()=>import('./Journal.jsx'));
const groups={today:'Today',live:'Train',progress:'Progress',recovery:'Recovery'};
const icons=['House','Dumbbell','ChartNoAxesCombined','HeartPulse'];
const extras={workout:['live','QUICK LOG'],history:['progress','HISTORY'],sleep:['recovery','OURA & SLEEP'],daily:['recovery','DAILY ROUTINE'],measurements:['progress','CHECK-IN'],account:['recovery','CONNECTIONS']};

export default function Shell({history,apiFetch,setHistory,userId,sleepLog,loading,tools,error}){
  const params=new URLSearchParams(location.search);
  const initial=params.get('tab');
  const [tab,setTab]=useState(Object.hasOwn(groups,initial)||Object.hasOwn(extras,initial)?initial:params.get('session')?'live':'today');
  const [day,setDay]=useState(today),[sample,setSample]=useState(()=>params.get('demo')==='1'?practice(today()):null),[focus,setFocus]=useState('Calves');
  const [timer,setTimer]=useState({kind:'Calves',until:0,left:180});
  const [setup,configure]=useState(null);
  const [savedURL,saveURL]=useState('');
  const demo=!!sample,group=extras[tab]?.[0]||tab;
  const data=useMemo(()=>newest(sample?.history||history),[history,sample]);
  useEffect(()=>{
    const check=()=>setDay(today());
    const id=setInterval(check,60000);
    window.addEventListener('focus',check);
    return ()=>{clearInterval(id);window.removeEventListener('focus',check)};
  },[]);
  function go(next,session,plan=false){
    if(demo&&!Object.hasOwn(groups,next))return;
    const url=new URL(location.href);
    url.searchParams.set('tab',next);
    if(!demo&&session&&!plan)url.searchParams.set('session',session);
    else url.searchParams.delete('session');
    window.history.replaceState(null,'',url);
    configure(plan&&session?session.split('_')[0]:null);
    setTab(next);window.scrollTo(0,0);
  }
  function switchDemo(){
    if(demo){
      setSample(null);setTab('today');
      const url=new URL(savedURL||location.href);url.searchParams.delete('demo');
      url.searchParams.delete('session');url.searchParams.delete('tab');
      window.history.replaceState(null,'',url);
    }else{
      saveURL(location.href);
      setSample(practice(day));setTab('today');
      window.history.replaceState(null,'',location.pathname+'?demo=1');
    }
    configure(null);window.scrollTo(0,0);
  }

  const more=extras[tab];
  return <main id="rep-app">
    <div className="frame">
      <div className="hero"><div className="head"><div className="brand">REP</div><div className="topdate">{demo?'Demo · Sample data':'Training log'}</div>
        <button aria-pressed={demo} onClick={switchDemo}><Icon name={demo?'EyeOff':'Eye'}/>{demo?'Exit demo':'Demo mode'}</button>
      </div></div>
      {demo&&<div className="demoline">Practice only · Your records are hidden</div>}
      {error&&!demo&&<div className="demoline" role="alert">History unavailable. <button className="link" onClick={()=>location.reload()}>Retry</button></div>}
      {loading&&!demo?<p className="page">Syncing your data…</p>:
      <Suspense fallback={<p className="page">Opening REP…</p>}>
        {tab==='today'&&<Home key={String(demo)+day} history={data} day={day} demo={demo} apiFetch={apiFetch} go={go} focus={f=>{setFocus(f);go('progress')}}/>}
        {tab==='live'&&<>
          <Live key={demo?'demo':'real'} apiFetch={apiFetch} history={data} setHistory={setHistory} sample={sample} setup={setup}/>
          <div className="page">{demo?<LinkRow label="Reset practice" icon="Dumbbell" onClick={()=>setSample(practice(day))}/>:
            <LinkRow label="Quick log" sub="Run, voice, paste or enter a completed workout" icon="ClipboardCheck" onClick={()=>go('workout')}/>}</div>
        </>}
        {tab==='progress'&&<Progress history={data} day={day} go={go} demo={demo} focus={focus} setFocus={setFocus}/>}
        {tab==='recovery'&&<Recovery demo={demo} sleepLog={demo?[]:sleepLog} go={go} timer={timer} setTimer={setTimer}/>}
        {more&&!demo&&<>
          <Hero label={groups[group]} title={more[1]}/>
          <div className="page compact"><button className="link" onClick={()=>go(group)}><Icon name="ArrowLeft"/>{groups[group]}</button></div>
          {tab==='measurements'?<Journal day={day} userId={userId}/>:tab==='account'?
            <div className="page"><details><summary>Show REP account ID</summary><p>{userId}</p><button className="primary" onClick={async()=>{try{await navigator.clipboard.writeText(userId)}catch{window.prompt('Copy REP account ID',userId)}}}>Copy account ID</button></details></div>:
            <div className="legacy">{tools[tab]?.(go)}</div>}
        </>}
      </Suspense>}
      <nav className="dock" aria-label="Main navigation">{Object.entries(groups).map(([k,label],i)=><button key={k} aria-pressed={group===k} onClick={()=>{if(k!==tab)go(k)}}><Icon name={icons[i]}/>{label}</button>)}</nav>
    </div>
  </main>;
}
