import {useEffect,useState} from 'react';
import {dateKey,dayLabel,newest} from './metrics.js';

const fields=['Calves','Glutes','Arm','Waist','Chest'];
function update(owner,add,remove){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('rep-measurements',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('entries',{keyPath:'id'});
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('entries','readwrite');
      const store=tx.objectStore('entries');
      if(add)store.add({...add,owner});
      if(remove)store.delete(remove);
      const results=store.getAll();
      tx.oncomplete=()=>{db.close();resolve(newest(results.result.filter(e=>e.owner===owner).reverse()))};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  });
}
function Picture({file}){
  const [url,set]=useState('');
  useEffect(()=>{
    if(!file)return;
    const src=URL.createObjectURL(file);set(src);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  return file&&url?<img style={{width:'100%',borderRadius:10}} src={url} alt="Progress"/>:null;
}
export default function Journal({day,userId}){
  const [entries,set]=useState([]),[error,warn]=useState(''),[busy,block]=useState(false);
  async function sync(add,remove){
    block(true);warn('');
    try{set(await update(userId,add,remove));return true}
    catch{warn('Could not access device storage. Check available space and browser privacy settings.');return false}
    finally{block(false)}
  }
  useEffect(()=>{sync()},[userId]);
  async function save(ev){
    ev.preventDefault();
    const form=ev.currentTarget,data=new FormData(form);
    const values=Object.fromEntries(fields.filter(f=>data.get(f)).map(f=>[f,+data.get(f)]));
    const photo=data.get('photo');
    if(!Object.keys(values).length&&!photo?.size)return warn('Add a measurement or a photo.');
    if(photo?.size>15000000||photo?.size&&!/^image\/(jpeg|png|webp)$/i.test(photo.type))return warn('Use a JPEG, PNG or WebP up to 15 MB.');
    if(await sync({id:crypto.randomUUID(),date:data.get('day'),values,photo:photo?.size?photo:null}))form.reset();
  }
  const [compare,pick]=useState('');
  const prior=entries.slice(1).find(e=>e.id===compare)||entries[1];
  return <div className="page">
    <p className="tint">Stored in this browser on this device only. Clearing site data deletes these entries. Keep a separate copy of your originals.</p>
    <form className="journal" onSubmit={save}>
      <label>Check-in date<input type="date" required name="day" max={day} defaultValue={day}/></label>
      <div className="twin">{fields.map(f=><label key={f}>{f} (in)<input name={f} type="number" inputMode="decimal" step=".01" min=".01" max="150"/></label>)}</div>
      <label>Optional photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"/></label>
      <button className="primary" disabled={busy}>Save on this device</button>
      {error&&<p role="alert">{error}</p>}
    </form>
    {entries.length>0&&<>
      <div className="section line"><b>Timeline</b></div>
      {prior&&<label>Compare latest with<select className="choice" value={prior.id} onChange={e=>pick(e.target.value)}>
        {entries.slice(1).map((x,i)=><option key={x.id} value={x.id}>{x.date} · #{entries.length-i-1}</option>)}</select></label>}
      <div className="twin">{[prior,entries[0]].filter(Boolean).map(x=><div className="spot" key={x.id}><strong>{dayLabel(dateKey(x.date))}</strong>
        <Picture file={x.photo}/>
        {Object.entries(x.values).map(([k,v])=><div className="mult line" key={k}>{k}<b>{v}″</b></div>)}
        <button disabled={busy} className="link" onClick={()=>{if(window.confirm('Delete this check-in and its photo from this browser?'))sync(null,x.id)}}>Delete</button></div>)}</div>
    </>}
  </div>;
}
