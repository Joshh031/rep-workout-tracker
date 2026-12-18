import {shift} from './metrics.js';
import {applyTime} from '../session/scenario.js';

// Synthetic practice data. No account storage or network requests are used.
export function practice(day){
  const lift=(name,weight,reps)=>({name,sets:reps.map(r=>({weight,reps:r}))});
  const history=[
    {type:'back',date:day,exercises:[lift('Seated row',105,[12,11,10]),lift('Lat pulldown',95,[12,11,10]),lift('Standing calf raise',155,[14,12,10])]},
    {type:'run',date:shift(day,-2),runData:{duration:'22:05',distance:'2.5'}},
    {type:'chest',date:shift(day,-3),exercises:[lift('Incline press',135,[11,10,9])]},
    {type:'legs',date:shift(day,-4),exercises:[lift('Glute drive',110,[12,12,11]),lift('Leg press calf raise',185,[10,10,9])]},
    {type:'back',date:shift(day,-7),exercises:[lift('Standing calf raise',155,[11,10,10])]},
    {type:'run',date:shift(day,-8),runData:{duration:'22:40',distance:'2.5'}},
    {type:'chest',date:shift(day,-10),exercises:[lift('Incline press',135,[10,9,8])]},
    {type:'legs',date:shift(day,-11),exercises:[lift('Glute drive',110,[11,10,10])]}
  ];
  const key=day+'_back';
  const ex=[['Seated row',120,[65,85,105,110,95]],['Lat pulldown',105,[75,95,95,95]],['Face pulls',75,[20,20,20]],['Straight-arm pulldown',75,[25,25,25]],['Standing calf raise',75,[115,135,155,155]]]
    .map(([n,t,weights],k)=>({n,t,k,i:5,s:weights.map(w=>[w,12,0,w,12])}));
  const snapshot={key,ex,a:0,b:0,title:'Back + calves',duration:'',end:0,note:'',cuts:[]};
  applyTime(snapshot,30);
  let session={snapshot,session_key:key,revision:1};
  const mem=new Map();
  return {history,storage:{getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)},
    read:()=>session,request:async(action,args)=>{
      if(action!=='read')session={...session,snapshot:args.snapshot,revision:session.revision+1,workout_id:action==='finish'?'demo':null};
      return {session};
    }};
}
