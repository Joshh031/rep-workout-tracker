import {readFileSync} from 'node:fs';
import {liveRequest} from './_live.js';

const uri='ui://rep/live-v3.html';
export const liveResource={uri,name:'REP Live',mimeType:'text/html;profile=mcp-app'};
export function resourceBody(){
  const layout=readFileSync('src/session/layout.html','utf8').replace('id="rep-live"','id="rep-live" hidden');
  const source=['sync','scenario','card','bridge'].map(f=>readFileSync('src/session/'+f+'.js','utf8').replace(/^import .*?;$/gm,'').replace(/^export function /gm,'function ')).join('\n');
  return {...liveResource,_meta:{ui:{prefersBorder:false,csp:{connectDomains:[],resourceDomains:[]}}},
    text:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font:15px system-ui;color-scheme:light dark}#loading{padding:16px}</style><div id="loading">Restoring REP session…</div>'+layout+'<script type="module">'+source+'\nconnectSession(mountCard,syncSession)</script>'};
}
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const number={type:'number',minimum:0,maximum:2000},string={type:'string'};
const exercises={type:'array',minItems:1,maxItems:12,items:object({
  name:{type:'string',maxLength:48},restSeconds:{type:'integer',minimum:15,maximum:300},
  stepLb:{type:'number',exclusiveMinimum:0,maximum:2000},
  history:{...string,maxLength:400,description:'Verified REP benchmarks only'},
  cue:{...string,maxLength:400,description:'Progression goal and fallback'},
  form:{...string,maxLength:400},optionalLast:{type:'boolean'},
  sets:{type:'array',minItems:1,maxItems:12,items:object({weight:number,reps:{type:'integer',minimum:1,maximum:999}},['weight','reps'])}
},['name','sets'])};
const key={type:'string',description:'YYYY-MM-DD_type, for example 2025-01-01_legs'};
const version={revision:{type:'integer',minimum:1},snapshot:{type:'object',additionalProperties:true}};
export const actions={
  rep_start_session:'start',rep_resume_session:'read',rep_read_draft:'read',rep_sync_draft:'save',rep_finish_session:'finish'
};
function tool(name,title,description,inputSchema,render){
  const readOnlyHint=actions[name]==='read';
  const ui=render?{resourceUri:uri,visibility:['model','app']}:{visibility:['app']};
  return {name,title,description,inputSchema,
    annotations:{readOnlyHint,destructiveHint:false,idempotentHint:true,openWorldHint:false},
    securitySchemes:[{type:'oauth2',scopes:readOnlyHint?['rep:read']:['rep:read','rep:write']}],
    _meta:{ui,...(name==='rep_resume_session'?{'openai/ui':{entrypoints:[{type:'thread'},{type:'global'}]}}:{}),'openai/widgetAccessible':true,...(render?{'openai/outputTemplate':uri}:{'openai/visibility':'private'})}};
}
export const liveTools=[
  tool('rep_start_session','Start REP Live','Start a private in-progress strength workout with unchecked targets. Reopening the same date and type preserves existing edits. Does not record a completed workout.',
    object({date:{...string,description:'YYYY-MM-DD, New York time'},type:{...string,enum:['back','legs','chest','shoulders','biceps','triceps']},title:{...string,maxLength:36},duration:{...string,maxLength:24},minutes:{type:'integer',enum:[30,40,50],description:'Available training minutes. Supply the full program. REP keeps the complete plan for restoration.'},exercises},['date','type','exercises']),true),
  tool('rep_resume_session','REP Live','Show the interactive REP Live card. Open the latest session or supply a key. Check off sets and edit pounds and reps in chat. Draft changes never log a completed workout.',object({key}),true),
  tool('rep_read_draft','Refresh session','Read the most recent revision of this session.',object({key},['key'])),
  tool('rep_sync_draft','Save edits','Keep changes in the private draft only. Never adds a workout to history.',object(version,['snapshot','revision'])),
  tool('rep_finish_session','Record checked sets','After the user reviews and confirms the displayed date, type and sets, record only checked sets.',object({...version,confirmed:{type:'boolean',const:true}},['snapshot','revision','confirmed']))
];
export async function callLive(tool,args){
  const {status,payload}=await liveRequest(actions[tool.name],args);
  const info=payload.session;
  const text=payload.error||(!info?'No live session.':info.workout_id?'Workout recorded.':info.snapshot.ex.some(e=>e.s.some(s=>s[2]))?'In progress. Only checked sets count after confirmation.':'Planned. No sets checked. This workout has not been logged.');
  return {isError:status>=400&&!payload.conflict,structuredContent:payload,content:[{type:'text',text}]};
}
