// Calendar keys are New York training dates. Do arithmetic at UTC noon to ignore DST.
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
export const dateKey=value=>{
  const s=String(value||'');
  if(/^\d{4}-\d\d-\d\d/.test(s))return s.slice(0,10);
  const [month,day,year]=s.split('/');
  return year&&month&&day?[year,month.padStart(2,'0'),day.padStart(2,'0')].join('-'):'';
};
export const dateObj=k=>new Date(k+'T12:00Z');
export function dayLabel(k,weekday=false){
  return k?dateObj(k).toLocaleDateString('en-US',{timeZone:'UTC',weekday:weekday?'short':undefined,month:'short',day:'numeric'}):'';
}
export function shift(k,n){
  const d=dateObj(k);
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export const weekOf=k=>Array.from({length:7},(_,i)=>shift(k,i-(dateObj(k).getUTCDay()+6)%7));
export const newest=rows=>rows.slice().sort((a,b)=>dateKey(b.date).localeCompare(dateKey(a.date)));
export const sum=items=>items.reduce((x,y)=>x+y,0);
export const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
export const isRun=w=>w.type==='run'||w.type==='running';
export const sets=e=>(e.sets||[]).filter(s=>Number(s.reps)>0&&Number(s.weight)>=0&&s.weight!=='');
export const moves=w=>(w.exercises||[]).filter(e=>e?.name&&sets(e).length);
export const calf=n=>/calf|calves/i.test(n);
export const drive=n=>/glute[ -]?drive|hip[ -]?thrust/i.test(n);
export function title(w){
  const name=isRun(w)?'Run':w.type||'Workout';
  return (name==='back'&&moves(w).some(e=>calf(e.name))?'Back + calves':name).toUpperCase();
}
export function totals(list){
  const all=list.flatMap(moves).flatMap(sets);
  const runs=list.filter(isRun);
  return {count:all.length,reps:sum(all.map(s=>+s.reps)),load:sum(all.map(s=>s.weight*s.reps)),
    runs:runs.length,lifts:list.length-runs.length,miles:sum(runs.map(w=>run(w).distance))};
}
export const clock=n=>Math.floor(Math.round(n)/60)+':'+String(Math.round(n)%60).padStart(2,'0');
export function run(w){
  const r=w.runData||{},a=w.running||{};
  const distance=parseFloat(a.distanceMiles??r.distance)||0;
  const parts=String(r.duration||'').trim().split(':').map(Number);
  const seconds=Number(a.durationSeconds)||(parts.length>1?parts.reduce((m,s)=>m*60+s,0):parts[0]*60)||0;
  const pace=distance&&seconds?seconds/distance:0;
  return {distance,duration:seconds?clock(seconds):'—',pace,paceLabel:pace?clock(pace):r.pace||'—',stops:a.stops??r.stops,close:a.closingSpeedMph??r.closingSpeedMph};
}
export function muscle(name,type){
  if(calf(name))return 'Calves';
  if(drive(name)||/abduct|kickback.*glute/i.test(name))return 'Glutes';
  if(/hamstring|leg curl|good morning|deadlift/i.test(name))return 'Hamstrings';
  if(/leg press|squat|leg extension|lunge/i.test(name))return 'Quads';
  if(/shoulder|delt|lateral raise|face pull|front raise/i.test(name))return 'Shoulders';
  if(/tricep|push[ -]?down|dip/i.test(name))return 'Triceps';
  if(/bicep|curl/i.test(name))return 'Biceps';
  if(/row|pull[ -]?down|shrug|pull[ -]?up/i.test(name))return 'Back';
  if(/chest|bench|incline|decline|fly/i.test(name))return 'Chest';
  if(/crunch|plank|ab wheel|rollout/i.test(name))return 'Abs';
  return ({chest:'Chest',back:'Back',biceps:'Biceps',triceps:'Triceps',shoulders:'Shoulders'})[type]||'Other';
}
export function split(list){
  const parts={};
  for(const w of list)for(const e of moves(w)){
    const part=muscle(e.name,w.type);
    (parts[part]??=[]).push({name:e.name,date:dateKey(w.date),count:sets(e).length});
  }
  return parts;
}
// Keep machine variants distinct, and compare only the latest top load on that exercise.
export function series(list,focus){
  if(focus==='Run')return {name:'Run',rows:list.filter(isRun).map(w=>({date:dateKey(w.date),...run(w)})).filter(r=>r.distance>0).slice(0,5).reverse()};
  const accept=(e,w)=>focus==='Glutes'?drive(e.name):focus==='Calves'?calf(e.name):/incline/i.test(e.name)&&!/(curl|fly|raise)/i.test(e.name)&&w.type==='chest';
  const results=list.flatMap(w=>moves(w).flatMap((e,i)=>accept(e,w)?[{date:dateKey(w.date),name:e.name,sets:sets(e),prior:sum(moves(w).slice(0,i).map(x=>sets(x).length))}]:[]));
  const latest=(focus==='Calves'&&results.find(e=>/standing/i.test(e.name)))||results[0];
  if(!latest)return {name:focus,rows:[]};
  const normalize=s=>s.toLowerCase().replace(/\(hip thrust\)/g,'').replace(/calves/g,'calf').replace(/\braises?\b/g,'raise').replace(/[^a-z0-9]/g,'');
  const weight=Math.max(...latest.sets.map(s=>+s.weight));
  const rows=results.filter(r=>normalize(r.name)===normalize(latest.name)).map(r=>{
    const reps=r.sets.filter(s=>+s.weight===weight).map(s=>+s.reps);
    return {...r,reps,total:sum(reps)};
  }).filter(r=>r.total).slice(0,5).reverse();
  return {name:latest.name,weight,rows};
}
