import test from 'node:test';
import assert from 'node:assert/strict';
import {newPlan,liveRequest,validSnapshot} from '../api/_live.js';
import {liveTools,resourceBody} from '../api/_live-mcp.js';
import {syncSession} from '../src/session/sync.js';
import data from '../api/data.js';
import {stubFetch,mockRes} from './helpers.js';

const plan={date:'2001-01-01',type:'legs',exercises:[{name:'Lift',sets:[{weight:12.5,reps:10},{weight:14,reps:8}]}]};
const state=newPlan(plan);
const row={snapshot:state,session_key:state.key,revision:1,workout_id:null};
function memory(){
  const map=new Map();
  return {setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)};
}
const change=n=>({...state,note:String(n)});
const wait=()=>new Promise(r=>setTimeout(r,10));
test('plans are unchecked, and impossible dates and invalid sets are refused',()=>{
  assert.ok(validSnapshot(state));
  assert.deepEqual(state.ex[0].s,[[12.5,10,0,12.5,10],[14,8,0,14,8]]);
  assert.equal(validSnapshot({...state,key:'2001-02-29_back'}),false);
  assert.equal(validSnapshot({...state,ex:[{...state.ex[0],s:[[14,0,1,14,8]]}]}),false);
});
test('no app credentials or confirmation means no write',async()=>{
  process.env.APP_SECRET='demo';process.env.REP_USER_ID='demo';
  const response=mockRes();
  await data({method:'POST',query:{table:'live'},headers:{},body:{action:'start',args:plan}},response);
  assert.equal(response.statusCode,401);
  const a=await liveRequest('finish',{snapshot:state,revision:1,confirmed:true});
  assert.equal(a.status,422);
  const checked=structuredClone(state);checked.ex[0].s[1][2]=1;
  assert.equal((await liveRequest('finish',{snapshot:checked,revision:1})).status,422);
});
test('server binds user, resumes existing session on retry, preserves conflicts',async()=>{
  process.env.REP_USER_ID='demo';process.env.SUPABASE_URL='https://example.test';process.env.SUPABASE_SERVICE_KEY='fake';
  const mock=stubFetch([['rpc/rep_live_commit',()=>({conflict:true,latest:row})]]);
  try{
    const res=await liveRequest('start',{...plan,user_id:'bad'});
    assert.deepEqual(res.payload.session,row);
    assert.equal(mock.calls[0].body.p_owner,'demo');
    assert.equal(mock.calls[0].body.p_finish,false);
    assert.equal((await liveRequest('save',{snapshot:state,revision:1})).status,409);
  }finally{mock.restore()}
});
test('chat opens the read-only resume tool with editable draft controls',()=>{
  const resume=liveTools.find(t=>t.name==='rep_resume_session');
  const {uri,text}=resourceBody();
  assert.equal(resume.annotations.readOnlyHint,true);
  assert.deepEqual(resume.inputSchema.required,[]);
  assert.equal(resume._meta.ui.resourceUri,uri);
  assert.deepEqual(resume._meta['openai/ui'].entrypoints,[{type:'thread'},{type:'global'}]);
  for(const marker of ['Planned · Not started','Draft synced','quickEditor','openai/deepLink','Confirm & log']){
    assert.ok(text.includes(marker),marker);
  }
});
test('MCP card is self-contained and writes require write scope',()=>{
  const {text}=resourceBody();
  assert.ok(text.includes('connectSession(mountCard,syncSession)'));
  assert.doesNotMatch(text,/SUPABASE|APP_SECRET|rep_secret|fetch\(/);
  for(const tool of liveTools.filter(t=>!t.annotations.readOnlyHint)){
    assert.ok(tool.securitySchemes[0].scopes.includes('rep:write'));
    if(tool.name!=='rep_start_session')assert.deepEqual(tool._meta.ui.visibility,['app']);
  }
});
test('rapid edits use ordered revisions and only finish after acknowledgment',async()=>{
  const requests=[],store=memory();let counter=1;
  const transport=async (action,args)=>{
    requests.push([action,args.revision,args.snapshot.note]);
    await wait();
    return {session:{...row,revision:++counter,snapshot:args.snapshot,workout_id:action==='finish'?'completed':null}};
  };
  const q=syncSession(row,transport,store,()=>{});
  q.change(change(1));q.change(change(2));q.change(change(3));
  await q.flush();await q.flush();
  assert.equal(q.initial().head.snapshot.note,'3');
  assert.equal(await q.finish(),true);
  assert.equal(await q.finish(),false);
  assert.deepEqual(requests,[['save',1,'1'],['save',2,'3'],['finish',3,'3']]);
  q.close();
});
test('offline edits survive remount, are resent and cannot silently replace concurrent edits',async()=>{
  const store=memory();
  let q=syncSession(row,async()=>{throw Error('offline')},store,()=>{});
  q.change(change(5));await q.flush();q.close();
  const conflict={...row,revision:2,snapshot:{...change(6),editId:'other'}};
  q=syncSession(row,async()=>({conflict:true,session:conflict}),store,()=>{});
  assert.equal(q.initial().pending.snapshot.note,'5');
  await q.flush();
  assert.equal(q.initial().conflict.snapshot.note,'6');
  assert.equal(await q.finish(),false);
  q.resolve(false);assert.equal(q.initial().head.snapshot.note,'6');
  q.close();
});
test('lost response resumes without overwriting newer local input',async()=>{
  const store=memory();let ack;
  const q=syncSession(row,async(_,args)=>{ack={...row,snapshot:args.snapshot,revision:2};throw Error('disconnect')},store,()=>{});
  q.change(change(1));q.change(change(2));await q.flush();q.close();
  const r=syncSession(ack,async(_,args)=>({session:{...row,snapshot:args.snapshot,revision:3}}),store,()=>{});
  assert.equal(r.initial().pending.base,2);await r.flush();
  assert.equal(r.initial().head.snapshot.note,'2');r.close();
});
