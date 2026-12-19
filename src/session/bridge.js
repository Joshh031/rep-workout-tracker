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
  // A deep link identifies an existing draft. Never create, edit or finish it on open.
  const template=root.innerHTML;
  let target='', current='', queued, cleanup, resize, opening=0;
  async function start(data){
    if(target==='invalid'||(!ready&&!window.openai?.callTool))return;
    const fallback=data?.session;
    const key=target||fallback?.session_key;
    if(!key){
      if(!active&&data?.session===null)status.textContent='No session yet. Ask for a workout to start.';
      return;
    }
    if(active&&current===key){if(cleanup)status.hidden=true;return}
    if(active&&cleanup&&!cleanup.canSwitch()){
      status.hidden=false;
      status.textContent='Keep this workout open until your edits sync, then reopen the link.';
      return;
    }
    if(cleanup){
      cleanup();cleanup=null;root.innerHTML=template;root.hidden=true;
      status.hidden=false;status.textContent='Restoring REP session…';
    }
    active=true;current=key;
    const attempt=++opening;
    let session, offline=false;
    try{session=(await request('read',{key})).session}
    catch{offline=true;session=fallback}
    if(attempt!==opening)return;
    if(session?.session_key!==key||session.snapshot?.key!==key){
      active=false;status.textContent='Could not load this workout. Reopen the link to retry.';return;
    }
    let storage;
    try{storage=window.localStorage}catch{}
    status.hidden=true;root.hidden=false;
    cleanup=mount(root,session,request,storage,sync,offline);
    if(ready&&!resize&&window.ResizeObserver){
      let last=0;
      resize=new ResizeObserver(()=>{
        const height=Math.ceil(document.body.getBoundingClientRect().height);
        if(height!==last){last=height;send({method:'ui/notifications/size-changed',params:{height}})}
      });
      resize.observe(document.body);
    }
  }
  function navigate(url){
    if(!url||url==='/')return;
    const match=/^\/session\/(\d{4}-\d\d-\d\d_(?:back|legs|chest|shoulders|biceps|triceps))(?:\?.*)?$/.exec(url);
    if(!match){
      if(!active){target='invalid';status.textContent='Invalid workout link.'}
      return;
    }
    target=match[1];
    if(ready)start(queued);
  }
  function context(ctx){
    if(ctx?.safeAreaInsets){
      document.body.style.padding=['top','right','bottom','left'].map(k=>Math.max(0,Number(ctx.safeAreaInsets[k])||0)+'px').join(' ');
    }
    navigate(ctx?.['openai/deepLink']?.url);
  }
  function result(data){
    if(data)queued=data;
    if(ready&&target!=='invalid')start(queued);
  }
  addEventListener('message',event=>{
    const msg=event.data;
    if(event.source!==window.parent||!msg||msg.jsonrpc!=='2.0'||(origin&&event.origin!==origin))return;
    if(msg.method==='ui/notifications/tool-result'){result(msg.params?.structuredContent);return}
    if(msg.method==='ui/notifications/host-context-changed'){context(msg.params);return}
    if(msg.method==='openai/notifications/navigate'){navigate(msg.params?.url);return}
    const task=pending.get(msg.id);
    if(!task||msg.method)return;
    if(event.origin!=='null')origin=event.origin;
    pending.delete(msg.id);clearTimeout(task.timer);
    if(msg.error)task.reject(Error('REP connection unavailable'));else task.resolve(msg.result);
  });
  let fallbackReady=false;
  addEventListener('openai:set_globals',e=>{
    result(e.detail?.globals?.toolOutput);
    if(fallbackReady)legacy();
  });
  const legacy=()=>{if(!ready&&window.openai?.callTool&&target!=='invalid')start(queued??window.openai.toolOutput)};
  rpc('ui/initialize',{protocolVersion:'2026-01-26',appInfo:{name:'REP Live',version:'1.3.0'},appCapabilities:{}})
    .then(init=>{
      context(init?.hostContext);ready=true;
      send({method:'ui/notifications/initialized',params:{}});
      result(queued??window.openai?.toolOutput);
    })
    .catch(()=>{legacy();if(!active)status.textContent='Reopen your workout in REP Live to reconnect.'});
  setTimeout(()=>{fallbackReady=true;legacy()},1500);
}
