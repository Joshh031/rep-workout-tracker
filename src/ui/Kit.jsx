import {createElement} from 'react';
import icons from './icons.json';

export function Icon({name}){
  return <svg data-lucide={name} aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {icons[name]?.map(([tag,attrs],i)=>createElement(tag,{key:i,...attrs}))}
  </svg>;
}
export function Hero({label,title,sub}){
  return <div className="hero"><div className="mast simple">
    <div className="eyebrow alt cap">{label}</div>
    <h1 className="display">{title}</h1>
    {sub&&<div className="sub">{sub}</div>}
  </div></div>;
}
export function Stats({values}){
  return <div className="metrics">{values.map(([label,value])=><div key={label}><div className="big">{value}</div><div className="label">{label}</div></div>)}</div>;
}
export function Tabs({options,selected,onPick}){
  return <div className="bands">{options.map(o=><button key={o} aria-pressed={o===selected} onClick={()=>onPick(o)}>{o}</button>)}</div>;
}
export function LinkRow({icon,label,onClick,sub}){
  return <button className="snap line" onClick={onClick}><span className="flex"><Icon name={icon}/><span><strong>{label}</strong>{sub&&<span className="small">{sub}</span>}</span></span><Icon name="ChevronRight"/></button>;
}
