// Keep the canonical sets intact. A scenario only changes the visible prefixes.
// Indices stay stable across phone, chat, the rest timer and the final review.
export function scenario(draft, minutes, now = Date.now()) {
  const moves=draft.ex;
  const lengths=moves.map(e=>e.s.length);
  const edited=s=>s[2] || s[0]!==s[3] || s[1]!==s[4];
  const fixed=moves.map((e,i)=>e.pin || e.k===-1 ? lengths[i] :
    e.s.reduce((n,s,j)=>edited(s) ? j+1 : n,0));
  const isCalf=n=>/calf|calves/i.test(n);
  const isGlute=n=>/glute|hip[ -]?(thrust|abduct)/i.test(n);
  const press=moves.findIndex(e=>/leg[ -]?press/i.test(e.n)&&!isCalf(e.n));
  const calves=moves.findIndex(e=>/leg[ -]?press/i.test(e.n)&&isCalf(e.n));
  const paired=press>=0&&calves>=0&&lengths[press]===lengths[calves];
  if(paired)fixed[press]=fixed[calves]=Math.max(fixed[press],fixed[calves]);
  const done=moves.flatMap(e=>e.s).filter(s=>s[2]).length;
  function estimate(counts) {
    let seconds=0,stations=0;
    for(let i=0;i<moves.length;i++){
      const e=moves[i],open=e.s.slice(0,counts[i]).filter(s=>!s[2]);
      if(!open.length)continue;
      stations++;
      // Setup + controlled repetitions, full programmed rests and equipment changes.
      seconds+=open.reduce((a,s)=>a+12+Math.max(24,Math.min(90,3*s[1])),0);
      seconds+=(open.length-1)*e.t;
    }
    if(!stations)return 0;
    return Math.ceil((seconds+(stations-1)*90+(done?Math.max(0,(draft.end-now)/1000):180))/60);
  }
  const protect=(e,i)=>{
    if(isCalf(e.n)||isGlute(e.n))return 110;
    if(i===0||/incline.*press|belt squat|leg press|bayesian/i.test(e.n))return 84;
    if(/straight.arm|shrug|front raise|finisher|burnout/i.test(e.n))return 15;
    if(i===1||/lat pull|row|shoulder press|pushdown/i.test(e.n))return 70;
    return 44;
  };
  const limits=lengths.slice();
  if(minutes){
    while(estimate(limits)>minutes){
      let best=Infinity,choice=-1;
      moves.forEach((e,i)=>{
        const n=limits[i],priority=protect(e,i);
        if(n<=fixed[i] || (paired && i===calves))return;
        if(n===1 && (i===0 || priority>=84))return;
        if(!moves.some((m,j)=>m.s.slice(0,limits[j]-(j===i||(paired&&i===press&&j===calves)?1:0)).some(s=>!s[2])))return;
        // Prefer trimming optional or low-impact work before a primary top set.
        const peak=n===e.s.length && n>1 && e.s[n-1][0]>Math.max(...e.s.slice(0,n-1).map(s=>s[0]));
        const score=priority-(n-1)*12+(n<=2&&priority>=40?30:0)+(peak?20:0)
           -(n===lengths[i]&&e.optionalLast?60:0)+(i===0&&n<=3?65:0);
        if(score<=best){best=score;choice=i}
      });
      if(choice<0)break;
      limits[choice]--;
      if(paired&&choice===press)limits[calves]--;
    }
  }
  return {minutes,limits,estimate:estimate(limits),done};
}

export function visibleCounts(d) {
  const limits=d.scenario?.limits;
  return d.ex.map((e,i)=>{
    const n=limits?.[i];
    if(!Number.isInteger(n)||n<0||n>e.s.length)return e.s.length;
    return e.s.reduce((count,s,j)=>s[2]||s[0]!==s[3]||s[1]!==s[4]?Math.max(count,j+1):count,n);
  });
}

export function remainingTime(d) {
  const limits=visibleCounts(d);
  return scenario({...d,ex:d.ex.map((e,i)=>({...e,s:e.s.slice(0,limits[i])})).filter(e=>e.s.length)},0).estimate;
}

export function applyTime(d,minutes) {
  // Migrate drafts shortened by the previous one-off "shorten" button.
  for(const cut of d.cuts||[]){
    const e=d.ex.find(x=>x.k===cut.k);
    if(e&&e.s.length<12)e.s.push(cut.s);
  }
  d.cuts=[];
  if(minutes)d.scenario=scenario(d,minutes);
  else delete d.scenario;
  const limits=visibleCounts(d);
  if(d.b>=limits[d.a]){
    d.a=limits.findIndex((n,i)=>d.ex[i].s.slice(0,n).some(s=>!s[2]));
    if(d.a<0)d.a=limits.findIndex(Boolean);
    d.b=Math.max(0,d.ex[d.a].s.findIndex(s=>!s[2]));
  }
}

// A load adjustment on the sled carries over to the matching unchecked set.
// A previously logged load, or an independently edited one, always wins.
export function mirrorSled(d,oldWeight){
  const name=d.ex[d.a].n, calf=n=>/calf|calves/i.test(n),press=n=>/leg[ -]?press/i.test(n);
  if(!press(name))return;
  const mate=d.ex.find(e=>press(e.n)&&calf(e.n)!==calf(name));
  const partner=mate?.s[d.b];
  if(partner&&!partner[2]&&partner[0]===oldWeight)partner[0]=d.ex[d.a].s[d.b][0];
}

export function pairSled(exercises){
  const out=exercises.slice();
  const sled=n=>/leg[ -]?press/i.test(n),calf=n=>/calf|calves/i.test(n);
  const press=out.find(e=>sled(e.name)&&!calf(e.name)),index=out.findIndex(e=>sled(e.name)&&calf(e.name));
  if(!press||index<0)return out;
  const [pair]=out.splice(index,1);
  out.splice(out.indexOf(press)+1,0,{...pair,sets:pair.sets.map((s,j)=>({...s,weight:press.sets[j]?.weight??s.weight}))});
  return out;
}

export function newPlan({date,type,title,duration,exercises,minutes}) {
  if(!Array.isArray(exercises) || exercises.length<1||exercises.length>12) return null;
  if(exercises.some(e=>!e||typeof e.name!=='string'||!Array.isArray(e.sets)||!e.sets.length||e.sets.length>12||e.sets.some(s=>!s||typeof s.weight!=='number'||typeof s.reps!=='number')))return null;
  const ex=pairSled(exercises).map((v,k)=>{
    if (!v || typeof v.name!=='string'||!Array.isArray(v.sets)) return null;
    return {k,n:v.name.trim(),t:v.restSeconds??90,i:v.stepLb??5,cue:v.cue??'',
      history:v.history??'',form:v.form??'',optionalLast:v.optionalLast===true,
      s:v.sets.map(s=>[s?.weight,s?.reps,0,s?.weight,s?.reps])};
  });
  const draft={key:date+'_'+type,title:title||type,duration:duration||'',ex,note:'',a:0,b:0,end:0,cuts:[]};
  if([30,40,50].includes(minutes))applyTime(draft,minutes);
  return draft;
}

