import {useEffect,useState} from 'react';
import {dateKey,dayLabel,fmt,isRun,moves,run,series,sets,shift,split,sum,title,totals,weekOf} from './metrics.js';
import {Icon,Stats,LinkRow} from './Kit.jsx';
import back from './back.svg';
import {visibleCounts} from '../session/scenario.js';

function Summary({items}){
  return items.map((w,i)=><div key={i}>
    <div className="section line"><b>{title(w)}</b><span className="small">{isRun(w)?'Treadmill / road':'Lb × reps'}</span></div>
    {isRun(w)?<div className="plain">
      {Object.entries({'Miles':run(w).distance,'Time':run(w).duration,'Pace per mile':run(w).paceLabel,
        'Stops':Array.isArray(run(w).stops)?run(w).stops.length:run(w).stops}).map(([name,v])=>v!=null&&v!==''&&<div className="mult line" key={name}>{name}<b>{String(v)}</b></div>)}
    </div>:moves(w).map((e,j)=><div className="lift" key={j}><strong>{e.name}</strong>
      <div className="pairrow">{sets(e).map((s,k)=><span className="pair" key={k}>{s.weight} × {s.reps}</span>)}</div></div>)}
    {(w.notes||w.running?.notes)&&<p className="explain">{w.notes||w.running.notes}</p>}
  </div>);
}
function useCurrent(apiFetch,demo){
  const [draft,setDraft]=useState(null);
  useEffect(()=>{
    if(demo)return;
    let ignore=false;
    async function load(){
      let cached;
      try{cached=JSON.parse(localStorage.getItem('rep.live.v1:'+localStorage.getItem('rep.live.last')))}catch{}
      if(cached?.pending?.snapshot){if(!ignore)setDraft(cached.pending.snapshot);return}
      try{
        const res=await apiFetch('/api/data?table=live',{method:'POST',body:JSON.stringify({action:'read',args:{}})});
        if(!res.ok)throw Error();
        const {session}=await res.json();
        if(!ignore)setDraft(session&&!session.workout_id?session.snapshot:null);
      }catch{if(!ignore)setDraft(!cached?.head?.workout_id?cached?.head?.snapshot:null)}
    }
    load();
    window.addEventListener('focus',load);
    return ()=>{ignore=true;window.removeEventListener('focus',load)};
  },[apiFetch,demo]);
  return draft;
}
export default function Home({history,day,demo,apiFetch,go,focus}){
  const [date,select]=useState(day),[show,details]=useState(false),[report,preview]=useState(false);
  const draft=useCurrent(apiFetch,demo);
  const days=weekOf(date),week=history.filter(w=>days.includes(dateKey(w.date))),items=week.filter(w=>dateKey(w.date)===date);
  const numbers=totals(items),stats=totals(week),r=items.length===1&&isRun(items[0])?run(items[0]):null;
  const calves=split(week).Calves||[],glute=series(history.filter(w=>dateKey(w.date)<=day),'Glutes'),latest=glute.rows.at(-1);
  const blocks=days.map(d=>[sum(calves.filter(e=>e.date===d).map(e=>e.count)),d]).filter(([v])=>v);
  const rest=date<day&&!items.length,active=draft&&date===day;
  const checked=active?draft.ex.flatMap(e=>e.s).filter(s=>s[2]).length:0;
  const head=active?draft.title.toUpperCase():items.length>1?'DAILY TOTAL':items.length?title(items[0]):rest?'NO WORKOUT':'READY TO TRAIN';
  const lines=[(demo?'REP · Demo':'REP')+' · '+dayLabel(days[0])+' – '+dayLabel(days[6]),stats.lifts+' lifts · '+stats.count+' sets · '+fmt(stats.load)+' lb',stats.runs+' runs · '+fmt(stats.miles)+' mi',
    ...week.slice().reverse().map(w=>dayLabel(dateKey(w.date))+' · '+title(w)+' · '+(isRun(w)?run(w).distance+' mi':totals([w]).count+' sets'))];
  const [copy,feedback]=useState('');
  const pick=d=>{select(d);details(false);preview(false);feedback('')};
  async function share(){
    const text=lines.join('\n');
    try{
      if(navigator.share)await navigator.share({text});
      else {await navigator.clipboard.writeText(text);feedback('Copied')}
    }catch(e){if(e.name!=='AbortError')feedback('Select the text above to copy it.')}
  }
  return <>
    <div className="hero">
      <div className="mast">
        {/BACK/.test(head)?<img className="anatomy" src={back} alt=""/>:<div className="stripes" aria-hidden="true"/>}
        <div className="eyebrow cap"><Icon name={active?'Timer':items.length?'CircleCheck':'Activity'}/>{active?dayLabel(draft.key.split('_')[0],true):dayLabel(date,true)} · {active?(checked?'In progress':'Planned · Not started'):items.length?'Complete':rest?'No log':'Training'}</div>
        <h1 className="display">{head.split(' + ').map((t,i)=><span className="words" key={i}>{i>0&&<span> + </span>}{t}</span>)}</h1>
        <button className="onblue" onClick={()=>active?go('live',draft.key):items.length?details(!show):go('live',date+'_back',true)}>{active?(checked?'Resume workout':'View plan'):items.length?show?'Hide workout':'View workout':'Plan workout'}<Icon name="ArrowRight"/></button>
      </div>
      {active?<Stats values={[['Checked',checked],['Sets',sum(visibleCounts(draft))],['Plan',draft.scenario?.minutes?draft.scenario.minutes+' min':'Full']]}/>:
       items.length>0&&<Stats values={r?[['Miles',fmt(r.distance)],['Duration',r.duration],['Pace / mi',r.paceLabel]]:[['Sets',numbers.count],['Reps',fmt(numbers.reps)],['Lb lifted',fmt(numbers.load)]]}/>}
    </div>
    <div className="page">
      {active&&items.length>0&&<button className="link minoraction" onClick={()=>details(!show)}>{show?'Hide':'View'} completed sessions</button>}
      {show&&<Summary items={items}/>}
      <div className="section line"><b>{days.includes(day)?'This week':dayLabel(days[0])+' – '+dayLabel(days[6])}</b><span className="small">{stats.lifts} {stats.lifts===1?'lift':'lifts'} · {stats.runs} {stats.runs===1?'run':'runs'} · {stats.count} sets</span></div>
      <div className="week">{days.map((d,i)=>{
        const list=week.filter(w=>dateKey(w.date)===d);
        return <button className="day" key={d} aria-pressed={date===d} onClick={()=>pick(d)} aria-label={dayLabel(d,true)+' '+(list.map(title).join(', ')||'No log')}>
          <span>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]}</span><strong>{+d.slice(-2)}</strong>
          <Icon name={list.some(w=>!isRun(w))?'Dumbbell':list.length?'Footprints':d<day?'Moon':'Minus'}/>
        </button>;
      })}</div>
      <div className="section line"><b>Training focus</b><button className="link" onClick={()=>go('progress')}>Progress <Icon name="ArrowRight"/></button></div>
      <div className="twin">
        <button className="spot" onClick={()=>focus('Calves')}><div className="label line">Calves <Icon name="ChevronRight"/></div>
          <div className="big">{sum(blocks.map(([v])=>v))} <span className="suf">sets</span></div>
          <div className="seg">{blocks.length?blocks.map(([v,d],i)=>Array.from({length:v},(_,j)=><b key={d+j} className={i%2?'done':''}/>)):<b className="empty"/>}</div>
          <span className="small">{blocks.map(([n,d])=>n+' '+dayLabel(d,true).split(',')[0]).join(' · ')||'This week'}</span></button>
        <button className="spot" onClick={()=>focus('Glutes')}><div className="label line">Glute drive <Icon name="ChevronRight"/></div>
          <div className="big">{glute.weight??'—'} <span className="suf">lb</span></div>
          <div className="seg">{latest?latest.reps.map((v,j)=><b key={j} className="done" style={{flex:v}}/>):<b className="empty"/>}</div>
          <span className="small">{latest?latest.reps.join(' / ')+' reps · '+dayLabel(latest.date):'No sets yet'}</span></button>
      </div>
      <div className="line"><button className="link" onClick={()=>pick(shift(date,-7))}>‹ Previous week</button>{!days.includes(day)&&<button className="link" onClick={()=>pick(day)}>Today</button>}<button className="link" onClick={()=>pick(shift(date,7))}>Next week ›</button></div>
      <LinkRow icon="Share2" label="Weekly report" sub="Preview before sharing" onClick={()=>preview(!report)}/>
      {report&&<div className="tint"><div style={{whiteSpace:'pre-line'}}>{lines.join('\n')}</div><button className="link" onClick={share}>{navigator.share?'Share summary':'Copy summary'}</button> {copy}</div>}
    </div>
  </>;
}
