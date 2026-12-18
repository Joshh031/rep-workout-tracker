// One writer at a time. Store the latest input synchronously before waiting for I/O.
// A successful save of an older snapshot must never clear a more recent edit.
export function syncSession(initial, request, storage, notify) {
  const key=initial.session_key, slot='rep.live.v1:'+key;
  let head=initial, pending=null, inFlight=null, timer, attempts=0, conflict=null, closed=false, busy=false;
  const same=(a,b)=>a!=null && b!=null && a.editId && a.editId===b.editId;
  const canonical=value=>JSON.stringify(value,(_,x)=>x && typeof x==='object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])) : x);
  const read=()=>{try{return JSON.parse(storage.getItem(slot))}catch{return null}};
  const persist=()=>{
    try {
      storage.setItem(slot,JSON.stringify({head,pending}));
      storage.setItem('rep.live.last',key);
      return true;
    } catch {return false}
  };
  const tell=(state,extra={})=>{if(!closed)notify({state,head,pending,conflict,...extra})};
  function reconcile(remote) {
    if(!remote || remote.session_key!==key || remote.revision<head.revision)return;
    head=remote;
    if(!pending) return;
    if(same(remote.snapshot,pending.snapshot) && canonical(remote.snapshot)===canonical(pending.snapshot)) {pending=null;conflict=null;return}
    if(!head.workout_id && pending.base===head.revision)return;
    // A response may have been lost after the server committed the previous edit.
    if(!head.workout_id && pending.sent===head.snapshot.editId && pending.sent) {
      pending.base=head.revision; pending.sent=null;return;
    }
    conflict=head;
  }
  const cached=read();
  if(cached?.head?.session_key===key && cached.pending?.snapshot?.key===key) {
    pending=cached.pending;
    if(cached.head.revision>head.revision)head=cached.head;
    reconcile(head);
  }
  if(!pending && !cached?.pending)persist();
  async function flush() {
    clearTimeout(timer);
    if(inFlight)return inFlight;
    if(!pending||conflict||closed||busy)return;
    const edit=pending.snapshot, revision=pending.base;
    pending.sent=edit.editId;
    const local=persist();
    tell('saving',{local});
    inFlight=Promise.resolve().then(()=>request('save',{snapshot:edit,revision})).then(result=>{
      if(!result?.session || result.session.session_key!==key)throw Error('Unverified save');
      reconcile(result.session);
      if(!conflict && pending?.snapshot===edit)throw Error('Unexpected response');
      attempts=0;
      const disk=read();
      if(!disk?.pending || disk.pending.snapshot.editId===edit.editId || same(disk.pending.snapshot,pending?.snapshot))persist();
      if(conflict)tell('conflict');
      else if(!pending)tell('saved');
    }).catch(()=>{
      tell('offline',{local});
      if(!closed)timer=setTimeout(flush,Math.min(30000,1200*2**attempts++));
    }).finally(()=>{
      inFlight=null;
      if(!closed && !conflict && pending && pending.snapshot!==edit && !attempts)flush();
    });
    return inFlight;
  }
  function change(data) {
    if(head.workout_id || busy || closed || conflict)return;
    const snapshot=JSON.parse(JSON.stringify(data));
    snapshot.editId=crypto.randomUUID();
    pending={snapshot,base:head.revision,sent:pending?.sent||null};
    persist();
    flush();
  }
  async function refresh() {
    if(closed||conflict||inFlight||busy)return;
    if(pending)return flush();
    try{
      const {session}=await request('read',{key});
      if(!session||session.session_key!==key||busy||pending||closed||inFlight)return;
      if(session.revision>head.revision) {
        head=session;
        if(!read()?.pending)persist();
        tell('reload');
      }else if(session.revision===head.revision)tell('saved');
    }catch{tell('unreachable')}
  }
  async function finish() {
    if(inFlight)await inFlight;
    if(pending||busy||conflict||closed||head.workout_id)return false;
    busy=true;
    try {
      const result=await request('finish',{revision:head.revision,snapshot:head.snapshot,confirmed:true});
      if(result?.conflict && result.session){head=result.session;tell('reload');return false}
      if(!result?.session?.workout_id||result.session.session_key!==key)throw Error(result?.error||'Finish unverified. Reopen REP to check before retrying.');
      head=result.session;persist();tell('reload');return true;
    }finally{busy=false}
  }
  function resolve(useLocal) {
    if(!conflict||busy||inFlight)return;
    if(useLocal && head.workout_id)return;
    // Keep an independent copy even when the user chooses the server draft.
    try{storage.setItem(slot+':conflict:'+pending.snapshot.editId,JSON.stringify(pending.snapshot))}catch{}
    conflict=null;
    if(useLocal){pending.base=head.revision;pending.sent=null;persist();tell('resolved');flush()}
    else{pending=null;persist();tell('reload')}
  }
  return {change,flush,refresh,finish,resolve,initial:()=>({head,pending,conflict}),
    close(){closed=true;clearTimeout(timer)}};
}
