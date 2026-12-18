// This module is inlined in the authenticated MCP App resource. All traffic goes
// through the host's scoped tool bridge. No authentication material enters the card.
function connectSession(mount, sync) {
  const pending=new Map(), root=document.getElementById('rep-live'), status=document.getElementById('loading');
  let origin, nextId=0, ready=false, active=false;
  const send=msg=>window.parent.postMessage({jsonrpc:'2.0',...msg},origin||'*');
  function rpc(method,params){
    return new Promise((resolve,reject)=>{
      const id=++nextId;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Reconnect to REP.'))},16000);
      pending.set(id,{resolve,reject,timer});
      send({id,method,params});
    });
  }
  async function request(action,args){
    const name={read:'rep_read_draft',save:'rep_sync_draft',finish:'rep_finish_session'}[action];
    const params={name,arguments:args};
    const r=ready?await rpc('tools/call',params):await window.openai.callTool(name,args);
    const data=r?.structuredContent??r;
    if(!data?.session)throw Error(data?.error||'REP did not verify the change.');
    return data;
  }
  async function start(data){
    if(active||!data||!Object.hasOwn(data,'session'))return;
    if(!data.session){status.textContent='No session yet. Ask for a workout to start.';return}
    active=true;
    let session=data.session, offline=false;
    // Host tool results can be from the initial render of yesterday's chat.
    try{session=(await request('read',{key:session.session_key})).session}
    catch{offline=true}
    let storage;
    try{storage=window.localStorage}catch{}
    status.hidden=true;root.hidden=false;
    mount(root,session,request,storage,sync,offline);
    if(ready && window.ResizeObserver){
      let last=0;
      new ResizeObserver(()=>{
        const height=Math.ceil(document.body.getBoundingClientRect().height);
        if(height!==last){last=height;send({method:'ui/notifications/size-changed',params:{height}})}
      }).observe(document.body);
    }
  }
  addEventListener('message',event=>{
    const msg=event.data;
    if(event.source!==window.parent||!msg||msg.jsonrpc!=='2.0'||(origin&&event.origin!==origin))return;
    if(msg.method==='ui/notifications/tool-result'){start(msg.params?.structuredContent);return}
    const task=pending.get(msg.id);
    if(!task||msg.method)return;
    if(event.origin!=='null')origin=event.origin;
    pending.delete(msg.id);clearTimeout(task.timer);
    if(msg.error)task.reject(Error('REP connection unavailable'));else task.resolve(msg.result);
  });
  addEventListener('openai:set_globals',e=>start(e.detail?.globals?.toolOutput));
  rpc('ui/initialize',{protocolVersion:'2026-01-26',appInfo:{name:'REP Live',version:'1.0.0'},appCapabilities:{}})
    .then(()=>{ready=true;send({method:'ui/notifications/initialized',params:{}})})
    .catch(()=>{if(!active)status.textContent='Reopen your workout in REP Live to reconnect.'});
  if(window.openai?.callTool)start(window.openai.toolOutput);
}
