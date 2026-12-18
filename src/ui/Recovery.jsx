import {useState,useEffect} from 'react';
import {Icon,Hero,Tabs,LinkRow} from './Kit.jsx';
import {clock,dateKey,dayLabel,newest} from './metrics.js';

const routines={'Calves':['Calf stretch',180],'Hips':['Hip mobility',240],'Breathing':['Breathing',300]};
export default function Recovery({demo,sleepLog,go,timer,setTimer}){
  const {kind,until,left}=timer;
  const [label,total]=routines[kind];
  const [now,tick]=useState(Date.now);
  useEffect(()=>{
    if(!until)return;
    const interval=setInterval(()=>{tick(Date.now());if(Date.now()>=until)clearInterval(interval)},300);
    return ()=>clearInterval(interval);
  },[until]);
  const seconds=until?Math.max(0,Math.ceil((until-now)/1000)):left;
  const reset=t=>setTimer({kind:t,until:0,left:routines[t][1]});
  function play(){
    tick(Date.now());
    setTimer({kind,until:until&&seconds?0:Date.now()+1000*(seconds||total),left:seconds||total});
  }
  const log=demo?null:newest(sleepLog)[0];
  return <>
    <Hero label="Recovery" title="WIND DOWN" sub="Stretching and breathing timers"/>
    <div className="page">
      <Tabs options={Object.keys(routines)} selected={kind} onPick={t=>{if(kind!==t)reset(t)}}/>
      <div className="dial" style={{'--pct':(100*(total-seconds)/total)+'%'}}><div>
        <div className="big" role="timer">{clock(seconds)}</div><div className="small">{!seconds?'Done':until?'Running':seconds===total?'Ready':'Paused'}</div>
      </div></div>
      <div className="line section"><b>{label}</b><span className="small">{clock(total)}</span></div>
      <button className="primary" onClick={play}><Icon name={until&&seconds?'Pause':'Play'}/>{until&&seconds?'Pause':!seconds?'Restart':seconds===total?'Start timer':'Resume'}</button>
      <div className="line"><span className="small">{demo?'Personal data hidden':log?'Last log · '+dayLabel(dateKey(log.date)):'No sleep entry'}</span><button className="link" onClick={()=>reset(kind)}>Reset timer</button></div>
      <div className="plain">{[['Moon','Oura · Sleep',log?.hoursSlept,' h'],['HeartPulse','Resting heart rate',log?.heartRate,' bpm'],['Activity','HRV',log?.hrv,' ms']].map(([icon,title,value,unit])=><div className="mult line" key={title}><span className="tinyrow"><Icon name={icon}/>{title}</span><b>{demo?'Private':value?value+unit:'—'}</b></div>)}</div>
      {!demo&&<>
        <LinkRow icon="Moon" label="Oura & sleep" sub="Sync, log and review recovery" onClick={()=>go('sleep')}/>
        <LinkRow icon="Footprints" label="Steps & routine" sub="Log breathing, stretches and daily work" onClick={()=>go('daily')}/>
        <LinkRow icon="Lock" label="Connection settings" onClick={()=>go('account')}/>
      </>}
    </div>
  </>;
}
