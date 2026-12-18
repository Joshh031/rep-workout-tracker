import {useState} from 'react';
import {series,weekOf,dayLabel,dateKey,split,sum,fmt} from './metrics.js';
import {Hero,Tabs,LinkRow} from './Kit.jsx';
import {exerciseRecords} from '../pr-records.js';

function Insight({rows,focus}){
  const a=rows.at(-2),b=rows.at(-1);
  if(focus==='Run'){
    if(!a?.pace||!b.pace)return 'Pace uses the full recorded duration.';
    const delta=Math.round(b.pace-a.pace);
    return <>Your average pace {delta? 'was '+Math.abs(delta)+' seconds per mile '+(delta>0?'slower':'faster'):'held steady'} over {fmt(b.distance)} miles. {b.distance!==a.distance&&'The distances differed.'}</>;
  }
  if(!a)return 'First entry at this load. Your next session at the same weight will appear here.';
  const n=Math.min(a.reps.length,b.reps.length);
  const delta=sum(b.reps.slice(0,n))-sum(a.reps.slice(0,n));
  const extra=b.reps.length-n,missing=a.reps.length-n;
  return <>
    Across {n===1?'the first set':'the first '+n+' sets'}, you {delta===0?'matched your previous rep count': 'did '+Math.abs(delta)+(Math.abs(delta)===1?' rep':' reps')+(delta>0?' more':' fewer')}.
    {extra>0&&' The extra '+(extra===1?'set':'sets')+' added '+sum(b.reps.slice(n))+' reps.'}
    {missing>0&&' You did '+missing+' fewer '+(missing===1?'set':'sets')+' this time.'}
    {focus==='Incline'&&' You had done '+b.prior+' sets before incline, compared with '+a.prior+' last time.'}
  </>;
}

function MuscleMap({week}){
  const parts=split(week);
  const [selection,set]=useState(null);
  const groups=['Shoulders','Chest','Back','Biceps','Triceps','Abs','Glutes','Quads','Hamstrings','Calves',...(parts.Other?['Other']:[])];
  const count=g=>sum((parts[g]||[]).map(e=>e.count));
  const current=selection||groups.slice().sort((a,b)=>count(b)-count(a))[0];
  const fill=g=>g===current?'var(--done)':count(g)?'var(--blue)':'var(--faint)';
  function figure(rear){
    const group=(key,d)=><path fill={fill(key)} d={d} onClick={()=>set(key)} style={{cursor:'pointer'}}/>;
    return <g transform={'translate('+(rear?144:48)+' 3)'}>
      <ellipse cx="0" cy="14" rx="10" ry="13" fill="var(--faint)"/>
      {[1,-1].map(v=><g key={v} transform={'scale('+v+' 1)'} stroke="var(--surface)" strokeWidth="1.4" strokeLinejoin="round">
        {group('Shoulders','M14 30 Q37 30 33 52 L23 46Z')}
        {group(rear?'Triceps':'Biceps','M23 46 L33 52 L36 74 L27 71Z')}
        <path fill="var(--faint)" d="M27 71 L36 74 L41 107 L35 106Z"/>
        {group(rear?'Back':'Chest',rear?'M0 27 L14 30 L23 46 L20 70 L7 82 L0 70Z':'M0 27 L14 30 L23 46 L21 55 Q10 62 0 56Z')}
        {group(rear?'Back':'Abs',rear?'M0 70 L7 82 L20 70 L18 89 L0 94Z':'M0 56 Q10 62 21 55 L17 85 L0 102Z')}
        {group(rear?'Glutes':'Quads',rear?'M0 94 L18 89 Q25 99 20 113 Q4 118 0 108Z':'M0 102 L17 85 Q26 110 18 141 L7 141Z')}
        {rear&&group('Hamstrings','M0 108 Q4 118 20 113 L18 141 L7 141Z')}
        {group('Calves','M7 141 L18 141 Q24 155 16 180 L10 180 Q4 161 7 141Z')}
        <path fill="var(--faint)" d="M10 180 L16 180 L21 190 L8 190Z"/>
      </g>)}
    </g>;
  }
  return <>
    <div className="section line"><b>Muscle map</b><span className="small">This week · sets</span></div>
    <div className="map"><svg viewBox="0 0 192 197" role="img" aria-label="Front and back. Select a muscle group in the list for its exercises.">{figure(false)}{figure(true)}</svg>
      <div>{groups.map(g=><button className="line muscle" key={g} aria-pressed={g===current} onClick={()=>set(g)}>{g}<b>{count(g)}</b></button>)}</div>
    </div>
    <div className="plain">{(parts[current]||[]).map((e,i)=><div key={i} className="line mult"><span>{dayLabel(e.date)} · {e.name}</span><b>{e.count}</b></div>)}
      {!count(current)&&<div className="mult">No direct sets for {current.toLowerCase()} this week.</div>}</div>
    <p className="explain">Each set counts once, under its estimated primary muscle. Secondary work from compound lifts is excluded.</p>
  </>;
}

export default function Progress({history,day,go,demo,focus,setFocus}){
  const {name,weight,rows}=series(history,focus);
  const isRun=focus==='Run';
  const max=Math.max(...rows.map(r=>isRun?r.distance:r.total));
  const [records,toggle]=useState(false);
  const days=weekOf(day);
  return <>
    <Hero label={'Progress · '+name} title={isRun?(rows.at(-1)?.paceLabel||'—')+' / MI':weight==null?'NO LOG YET':fmt(weight)+' LB'} sub={isRun?'Average pace on the latest run':'Reps at the same weight'}/>
    <div className="page">
      <Tabs options={['Calves','Glutes','Incline','Run']} selected={focus} onPick={setFocus}/>
      {!rows.length?<p className="explain">Log {isRun?'a run':'this exercise'} to start a comparison.</p>:<>
        <div className="section line"><b>{isRun?'Distance':'Total reps'}</b><span className="small">{isRun?'Miles':'By set'}</span></div>
        <div className="col">{rows.map((r,i)=><div className="barrow" key={i}><span>{dayLabel(r.date)}</span>
          <div className="track">{(isRun?[r.distance]:r.reps).map((v,j)=><b key={j} className={i===rows.length-1?'later':''} style={{width:(100*v/max)+'%'}}/>)}</div>
          <span className="bw">{isRun?fmt(r.distance)+' mi':r.total+' reps'}</span>
        </div>)}</div>
        <div className="tint"><b>{name}</b><br/><Insight rows={rows} focus={focus}/></div>
        <div className="section line"><b>Session detail</b></div>
        <div className="plain">{rows.map((r,i)=><div className="mult line" key={i}><span>{dayLabel(r.date)}</span>
          <b>{isRun?r.duration+' · '+r.paceLabel+'/mi':r.reps.join(' + ')+' reps'}</b></div>)}</div>
      </>}
      <MuscleMap week={history.filter(w=>days.includes(dateKey(w.date)))}/>
      <LinkRow icon="Activity" label="Personal records" sub="Heaviest logged set by exercise" onClick={()=>toggle(!records)}/>
      {records&&<div className="plain">{Object.values(exerciseRecords(history)).map((e,i)=><div className="mult line" key={i}><span>{e.displayName}<br/>{e.date}</span><b>{fmt(e.maxWeight)} × {e.maxReps}</b></div>)}{!history.length&&<p>No entries yet</p>}</div>}
      {!demo&&<>
        <LinkRow icon="ChartNoAxesCombined" label="History & trends" sub="Charts, workout details and exports" onClick={()=>go('history')}/>
        <LinkRow icon="Lock" label="Measurements & photos" sub="Private to this browser" onClick={()=>go('measurements')}/>
      </>}
    </div>
  </>;
}
