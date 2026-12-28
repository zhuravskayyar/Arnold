// Display state only. The queue is the authority; the view never creates a message, a task, or a spoken line.
const roles=new Set(['arnold','mira','sova','bit','noks','leia','taras']);
const stages={meeting:'Обговорення',work:'Виконання',review:'Перевірка'};
const statuses={queued:'Очікує на прийняття',running:'У роботі',done:'Завершено',failed:'Не виконано',cancelled:'Скасовано',needs_attention:'Потребує уваги'};
const list=x=>Array.isArray(x)?x:[];
const time=x=>{const t=Date.parse(x);return Number.isFinite(t)?t:0};
export const conferenceStage=s=>Object.hasOwn(stages,s)?stages[s]:'';
export const conferenceStatus=s=>Object.hasOwn(statuses,s)?statuses[s]:'';
export function conferenceView(state,requested=''){
 const jobs=list(state?.jobs).filter(j=>j&&typeof j.id==='string'&&typeof j.title==='string');
 const running=jobs.filter(j=>j.status==='running');
 const recent=(a,b)=>time(b.updatedAt||b.createdAt)-time(a.updatedAt||a.createdAt);
 const job=jobs.find(j=>j.id===requested)||[...running].sort(recent)[0]||[...jobs].filter(j=>j.status!=='queued').sort(recent)[0]||[...jobs].sort(recent)[0]||null;
 if(!job)return {job:null,runningCount:running.length,live:false,roster:[],lines:[],phase:'',source:state?.connected?'empty':'offline'};
 const active=job.status==='running', live=active&&state?.connected===true;
 const seen=new Set(), lines=[];
 // Server returns newest first, including its insertion-order tie break. Do not sort by UUID.
 for(const m of list(state.messages).slice().reverse())if(m&&m.jobId===job.id&&roles.has(m.role)&&
   typeof m.id==='string'&&m.id&&!seen.has(m.id)&&typeof m.text==='string'&&m.text.trim()){
   seen.add(m.id);lines.push({id:m.id,role:m.role,stage:conferenceStage(m.stage),status:conferenceStatus(m.reportStatus),at:m.at||'',text:m.text});
 }
 const workers=list(state.workers).filter(w=>w&&w.jobId===job.id&&roles.has(w.role));
 const roster=new Map();
 for(const m of lines)roster.set(m.role,{role:m.role,active:false,stage:m.stage});
 for(const w of workers)roster.set(w.role,{role:w.role,active:live&&w.status==='running',stage:conferenceStage(w.stage)});
 const current=workers.filter(w=>w.status==='running').sort((a,b)=>time(b.updatedAt)-time(a.updatedAt))[0];
 const phase=active?(conferenceStage(current?.stage)||lines.at(-1)?.stage||'Прийнято'):(conferenceStatus(job.status)||'Невідомий стан');
 return {job,runningCount:running.length,live,phase,roster:[...roster.values()],lines,source:!state.connected?'offline':active?'live':job.status==='queued'?'queued':'archive'};
}
