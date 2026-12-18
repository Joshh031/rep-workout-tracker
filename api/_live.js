import {supabaseConfig, supabaseHeaders} from './_supabase.js';

const types = ['chest','back','legs','shoulders','biceps','triceps'];
const str = (s, n) => typeof s === 'string' && s.length <= n && !s.includes('\0');
const int = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
const weight = w => Number.isFinite(w) && w >= 0 && w <= 2000 && Math.abs(w*100-Math.round(w*100)) < 1e-6;
const setOK = s => Array.isArray(s) && s.length===5 && weight(s[0]) && int(s[1],1,999) &&
  [0,1].includes(s[2]) && weight(s[3]) && int(s[4],1,999);
const validKey = key => {
  if (!str(key,22) || !/^\d{4}-\d\d-\d\d_[a-z]+$/.test(key)) return false;
  const [day,type]=key.split('_'), d=new Date(day+'T12:00:00Z');
  return types.includes(type) && Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===day;
};

// In live snapshots each set is [lb, reps, checked (0/1), prescribed lb, prescribed reps].
// This format is never a completed workout. The server copies checked pairs on finish.
export function validSnapshot(o) {
  return !!o && validKey(o.key) && str(o.title,36) && str(o.duration,24) && str(o.note,350) &&
    Number.isSafeInteger(o.end) && o.end>=0 && Array.isArray(o.ex) && int(o.ex.length,1,12) &&
    int(o.a,0,o.ex.length-1) && o.ex.every(e=>e && str(e.n,48) && e.n.trim() &&
      int(e.t,15,300) && weight(e.i) && e.i>0 && int(e.k,-1,11) &&
      ['cue','history','form'].every(k=>str(e[k]??'',400)) &&
      Array.isArray(e.s) && int(e.s.length,1,12) && e.s.every(setOK)) &&
    int(o.b,0,o.ex[o.a].s.length-1) && Array.isArray(o.cuts) && o.cuts.length<=12 &&
    o.cuts.every(c=>c && int(c.k,0,11) && setOK(c.s) && !c.s[2]) &&
    Buffer.byteLength(JSON.stringify(o))<48000;
}

export function newPlan({date,type,title,duration,exercises}) {
  if(!Array.isArray(exercises) || !int(exercises.length,1,12)) return null;
  const ex=exercises.map((v,k)=>{
    if (!v || typeof v.name!=='string'||!Array.isArray(v.sets)) return null;
    return {k,n:v.name.trim(),t:v.restSeconds??90,i:v.stepLb??5,cue:v.cue??'',
      history:v.history??'',form:v.form??'',optionalLast:v.optionalLast===true,
      s:v.sets.map(s=>[s?.weight,s?.reps,0,s?.weight,s?.reps])};
  });
  return {key:date+'_'+type,title:title||type,duration:duration||'',ex,note:'',a:0,b:0,end:0,cuts:[]};
}

async function db(path, body) {
  const {url,key}=supabaseConfig();
  if(!url||!key) throw Error('Missing server configuration');
  const r=await fetch(url+'/rest/v1/'+path,{method:body?'POST':'GET',headers:supabaseHeaders(key),
    signal:AbortSignal.timeout(8500),...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok) throw Error('Live storage unavailable');
  return r.json();
}

const error=(status,message)=>({status,payload:{error:message}});
const ok=session=>({status:200,payload:{session}});
export async function liveRequest(action,args={}) {
  const owner=process.env.REP_USER_ID;
  if(!owner) return error(503,'REP account unavailable');
  if(!args || typeof args!=='object' || Array.isArray(args)) return error(400,'Invalid session');
  try {
    if(action==='read') {
      if(args.key!==undefined && !validKey(args.key)) return error(400,'Invalid session key');
      const query=new URLSearchParams({user_id:'eq.'+owner,select:'session_key,revision,snapshot,updated_at,workout_id',
        order:args.key?'revision.desc':'updated_at.desc',limit:'1'});
      if(args.key) query.set('session_key','eq.'+args.key);
      const rows=await db('rep_live_revisions?'+query);
      return ok(rows[0]??null);
    }
    if(!['start','save','finish'].includes(action)) return error(400,'Unknown action');
    const start=action==='start', finish=action==='finish';
    let state=start?newPlan(args):args.snapshot, base=start?0:args.revision;
    if(!validSnapshot(state)||!int(base,start?0:1,2147483646)) return error(400,'Invalid session or set');
    if(finish && (args.confirmed!==true || !state.ex.some(e=>e.s.some(s=>s[2]))))
      return error(422,'Review and confirm checked sets first');
    const row=await db('rpc/rep_live_commit',{p_owner:owner,p_key:state.key,p_base:base,p_state:state,p_finish:finish});
    if(row.alreadyRecorded) return error(409,'REP already has a different workout for that day and type. Your draft is intact.');
    if(row.conflict) {
      // Starting the same workout twice always resumes the existing edits.
      if(start && row.latest) return ok(row.latest);
      return {status:409,payload:{conflict:true,session:row.latest,error:'A newer REP version exists.'}};
    }
    if(!row.snapshot||!row.revision||row.session_key!==state.key||!!row.workout_id!==finish)
      throw Error('Unverified save');
    return ok(row);
  } catch { return error(503,'REP could not verify this change. Retry when connected.'); }
}
