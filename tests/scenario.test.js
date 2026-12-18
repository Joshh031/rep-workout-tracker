import test from 'node:test';
import assert from 'node:assert/strict';
import {newPlan,validSnapshot} from '../api/_live.js';
import {scenario,visibleCounts,applyTime,mirrorSled,remainingTime} from '../src/session/scenario.js';
import {practice} from '../src/ui/demo.js';
import {weekOf,totals,series,run,split,newest,dateKey} from '../src/ui/metrics.js';

const build=()=>practice('2024-01-12').read().snapshot;
test('scenarios trade accessory work for time and retain the full prescription',()=>{
  const d=build(),all=structuredClone(d.ex);
  let previous=0;
  for(const minutes of [30,40,50]){
    applyTime(d,minutes);
    const count=visibleCounts(d).reduce((a,b)=>a+b,0);
    assert.ok(count>previous);
    assert.ok(remainingTime(d)<=minutes);
    assert.equal(visibleCounts(d).at(-1),4);
    assert.ok(validSnapshot(d));
    previous=count;
  }
  applyTime(d,0);
  assert.equal(d.scenario,undefined);
  assert.deepEqual(visibleCounts(d),[5,4,3,3,4]);
  assert.deepEqual(d.ex,all);
});
test('checked, edited and pinned sets survive repeated cuts, including mid-workout',()=>{
  const d=build();
  d.ex[2].s[2][2]=1;
  d.ex[3].s[2][1]++;
  d.ex[1].pin=true;
  const before=structuredClone(d.ex);
  for(const choice of [30,50,30,0,40]){
    applyTime(d,choice);
    assert.deepEqual(visibleCounts(d).slice(1,4),[4,3,3]);
    assert.deepEqual(d.ex,before);
  }
  d.ex.forEach(e=>e.pin=true);
  applyTime(d,30);
  assert.ok(remainingTime(d)>30);
  assert.deepEqual(d.scenario.limits,[5,4,3,3,4]);
  d.scenario.minutes='30';
  assert.equal(validSnapshot(d),false);
});
test('estimate accounts for remaining rest, checked work, and equipment changes',()=>{
  const d=build();
  const full=scenario(d,0,0);
  d.ex[0].s[0][2]=1;
  const partial=scenario(d,0,0);
  assert.ok(partial.estimate<full.estimate);
  d.end=120000;
  assert.equal(scenario(d,0,0).estimate,partial.estimate+2);
  for(const e of d.ex)for(const s of e.s)s[2]=1;
  assert.equal(scenario(d,30,0).estimate,0);
});
test('leg press stays beside its matching calf work and never overwrites a logged set',()=>{
  const exercises=['Leg press calf raises','Hamstring curl','Leg press','Glute drive'].map((name,i)=>({name,restSeconds:135,sets:Array.from({length:5},(_,j)=>({weight:80*i+10*j,reps:12}))}));
  const d=newPlan({date:'2024-01-04',type:'legs',exercises});
  assert.deepEqual(d.ex.map(e=>e.n),['Hamstring curl','Leg press','Leg press calf raises','Glute drive']);
  assert.deepEqual(d.ex[1].s,d.ex[2].s);
  d.a=1;d.b=1;d.ex[1].s[1][0]=175;mirrorSled(d,170);
  assert.equal(d.ex[2].s[1][0],175);
  d.ex[2].s[1][2]=1;
  d.ex[1].s[1][0]=180;mirrorSled(d,175);
  assert.equal(d.ex[2].s[1][0],175);
  applyTime(d,30);
  assert.equal(d.scenario.limits[1],d.scenario.limits[2]);
  assert.ok(validSnapshot(d));
});
test('New York calendar keys survive year boundaries and the daylight change',()=>{
  assert.equal(weekOf('2024-03-10')[0],'2024-03-04');
  assert.equal(weekOf('2025-01-01')[0],'2024-12-30');
  assert.equal(dateKey('1/2/2025'),'2025-01-02');
});
test('focus comparison respects load, equipment, ordering and units in either run format',()=>{
  const list=practice('2024-01-12').history;
  assert.deepEqual(series(list,'Calves').rows.map(x=>x.total),[31,36]);
  assert.deepEqual(series(newest(list),'Glutes').rows.map(x=>x.total),[31,35]);
  assert.equal(series(list,'Incline').rows.at(-1).total,30);
  assert.equal(totals(list.slice(0,1)).count,9);
  assert.equal(split(list).Calves.length,3);
  assert.equal(run(list[1]).paceLabel,'8:50');
  assert.equal(run({running:{distanceMiles:2.5,durationSeconds:1325}}).paceLabel,'8:50');
});
test('demo changes are isolated and reset with a fresh instance',async()=>{
  const demo=practice('2024-01-12');
  const d=structuredClone(demo.read().snapshot);
  d.ex[0].s[0][2]=1;
  await demo.request('save',{snapshot:d});
  assert.equal(demo.read().snapshot.ex[0].s[0][2],1);
  assert.equal(build().ex[0].s[0][2],0);
});
