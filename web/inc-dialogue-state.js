// A browser-local dialogue ledger. Real work messages are always sourced from
// the server; the ledger only remembers presentation, and never creates work.
export const DIALOGUE_KEY='arnold-hq.incubator.dialogue.v2';
const keyOf=b=>(b.kind==='work'?'work:':'rp:')+String(b.id||[b.roleId,b.text,b.at||''].join('::'));
const valid=b=>b&&typeof b==='object'&&typeof b.text==='string'&&b.text.trim()&&b.text.length<=24000&&typeof b.roleId==='string';
const secs=v=>Number.isFinite(v)?v:0;
const MAX_REPORT_VOICE_WAIT=12000,wallNow=()=>Date.now();
function parse(s){try{return JSON.parse(s||'null')}catch{return null}}
export function createDialogueLedger({storage=null,fallback=null,now=wallNow,monotonicNow=now===wallNow?()=>globalThis.performance?.now?.()??now():now,motionReduced=false}={}){
 const wall=()=>now()/1000,voiceDeadlineMono=new WeakMap();let persisted;for(const st of [storage,fallback]){try{const p=parse(st?.getItem(DIALOGUE_KEY));if(p?.v===2&&Number.isFinite(p.savedAt)&&now()-p.savedAt<7*86400000&&now()>=p.savedAt-60000&&(!persisted||p.savedAt>persisted.savedAt))persisted=p}catch{}}
 const history=(Array.isArray(persisted?.history)?persisted.history:[]).filter(valid).slice(-140),logged=new Set([...(Array.isArray(persisted?.logged)?persisted.logged:[]).filter(x=>typeof x==='string').slice(-1400),...history.map(keyOf)]),played=new Set((Array.isArray(persisted?.played)?persisted.played:[]).filter(x=>typeof x==='string').slice(-1400));
 let pending=(Array.isArray(persisted?.pending)?persisted.pending:[]).filter(x=>valid(x?.b)&&now()-secs(x.receivedAt)<45000&&now()>=secs(x.receivedAt)-5000).slice(-30),active=null,awaitingWorkVoice=false,unread=Math.min(999,Math.max(0,Number(persisted?.unread)||0));
 const a=persisted?.active;if(valid(a?.b)&&Number.isFinite(a.start)&&Number.isFinite(a.end)&&a.end>wall()&&a.start<=wall()+.5&&a.end-a.start<=60)active={b:a.b,start:a.start,end:a.end,scheduledEnd:Number.isFinite(a.scheduledEnd)?a.scheduledEnd:a.end,resume:true,typing:Math.max(0,Math.min(14,secs(a.typing)))};
 // A queued or active bubble is already recorded as played. Restoration is a
 // continuation, not a second emission, and elapsed wall time is respected.
 for(const x of pending)played.add(keyOf(x.b));if(active)played.add(keyOf(active.b));
 function trim(set,cap=1400){while(set.size>cap)set.delete(set.values().next().value)}
 function record(b,silent=false){if(!valid(b))return false;const k=keyOf(b);if(logged.has(k))return false;logged.add(k);trim(logged);history.push(b);if(history.length>140)history.shift();if(!silent)unread++;return true;}
 function enqueue(b){if(!valid(b))return false;const key=keyOf(b);if(played.has(key))return false;played.add(key);trim(played);const stamp=Date.parse(b.at||'');if(b.kind==='work'&&Number.isFinite(stamp)&&now()-stamp>45000)return false;pending.push({b,receivedAt:now()});if(pending.length>45)pending=pending.filter(x=>x.b.kind==='work').slice(-40);return true;}
 // Hydrate only the precise queued report from the authoritative snapshot.
 // Metadata updates do not re-enqueue a seen report or reset its wait deadline.
 function refreshWorkVoice(messages,serverNow){
  const rows=new Map((Array.isArray(messages)?messages:[]).filter(m=>m&&typeof m.id==='string'&&typeof m.text==='string').map(m=>[m.id,m]));
  const t=now(),clock=Number.isFinite(serverNow)?serverNow:Date.parse(serverNow||'');
  for(const p of pending){const b=p.b,m=rows.get(b.id);
   if(b.kind!=='work'||!m||m.jobId!==b.jobId||m.role!==b.roleId||m.text.trim()!==b.text.trim())continue;
   if(m.voiceId==='work:'+b.id&&Number.isFinite(m.voiceDurationMs)&&m.voiceDurationMs>0&&m.voiceDurationMs<=600000){b.voiceId=m.voiceId;b.voiceDurationMs=m.voiceDurationMs;b.voiceState='ready';continue;}
   if(m.voiceState==='unavailable'||m.voiceState==='none'){b.voiceState=m.voiceState;if(m.voiceState==='unavailable')b.voiceWaitExpired=true;continue;}
   if(m.voiceState==='pending'&&Number.isFinite(m.voiceWaitUntil)){
    const remaining=m.voiceWaitUntil-(Number.isFinite(clock)?clock:t),local=t+Math.max(0,Math.min(MAX_REPORT_VOICE_WAIT,remaining));
    b.voiceState='pending';b.voiceWaitUntil=m.voiceWaitUntil;b.voiceWaitLocalUntil=Math.min(Number.isFinite(b.voiceWaitLocalUntil)?b.voiceWaitLocalUntil:Infinity,p.receivedAt+MAX_REPORT_VOICE_WAIT,local);
    // Keep an independent monotonic deadline in this JS instance so NTP or
    // a system-clock correction cannot prolong a live 12-second wait.
    const mono=monotonicNow(),delta=Math.max(0,Math.min(MAX_REPORT_VOICE_WAIT,b.voiceWaitLocalUntil-t));
    voiceDeadlineMono.set(p,Math.min(voiceDeadlineMono.get(p)??Infinity,mono+delta));
   }
  }
 }
 function advance(charCount,{waitForVoice=false}={}){const t=wall();awaitingWorkVoice=false;if(active&&t>=active.end)active=null;if(!active&&pending.length){const head=pending[0],h=head.b;
  const deadline=Math.min(head.receivedAt+MAX_REPORT_VOICE_WAIT,Number.isFinite(h.voiceWaitLocalUntil)?h.voiceWaitLocalUntil:Number.isFinite(h.voiceWaitUntil)?h.voiceWaitUntil:0);
  if(h.kind==='work'&&!h.voiceId&&h.voiceState==='pending'){
   const mono=monotonicNow();if(!voiceDeadlineMono.has(head))voiceDeadlineMono.set(head,mono+Math.max(0,Math.min(MAX_REPORT_VOICE_WAIT,deadline-now())));const beforeDeadline=mono<voiceDeadlineMono.get(head);
   if(waitForVoice&&beforeDeadline){awaitingWorkVoice=true;return null;}
   // The line may be shown silently once, but it is never restarted by a
   // too-late clip after this explicit wait/fallback decision.
   if(waitForVoice||!beforeDeadline)h.voiceWaitExpired=true;
  }
  const p=pending.shift(),b=p.b,typing=motionReduced?0:Math.min(14,Math.max(0,charCount(b.text))*.025);const end=t+Math.max(typing+2.6,Math.min(45,Number(b.holdSeconds)||5),Math.min(45,(Number(b.voiceDurationMs)||0)/1000+.5));active={b,start:t,typing,end,scheduledEnd:end,resume:false};}return active;}
 // Timed scenes follow absolute server time rather than restarting on reload.
 function presentTimed(b,start,end,{resume=false,reconcile=false}={}){
  const t=wall();if(!valid(b)||!Number.isFinite(start)||!Number.isFinite(end)||t<start||t>=end)return false;
  if(active?.b.kind==='work'||pending.some(x=>x.b.kind==='work'))return false;
  if(active?.b.id===b.id){if(b.voiceId&&!active.b.voiceId){active.b.voiceId=b.voiceId;active.b.voiceDurationMs=b.voiceDurationMs;}if(reconcile){active.start=start;active.end=end;active.scheduledEnd=end;active.resume=true;}return true;}
  const k=keyOf(b);if(played.has(k))return false;
  if(active&&active.b.kind!=='work')active=null;
  played.add(k);trim(played);
  active={b,start,end,scheduledEnd:end,resume,typing:motionReduced?0:Math.min((end-start)*.74,Array.from(b.text).length*.033)};return true;
 }
 // A WebView suspension preserves JS arrays indefinitely; on a fresh snapshot
 // keep live/short-refresh messages only. The played/logged ledgers stay intact.
 function reconcileWork(liveJobs,finishedJobs=[]){
  const ids=new Set(liveJobs),finished=new Set(finishedJobs),t=now();
  const validWork=(b,at=t)=>b.kind==='work'&&(ids.has(String(b.jobId))||b.final===true&&finished.has(String(b.jobId)))&&t-(Date.parse(b.at||'')||at)<45000;
  pending=pending.filter(p=>validWork(p.b,p.receivedAt)&&t-p.receivedAt<45000);
  if(active&&(active.end<=wall()||active.b.kind==='work'&&!validWork(active.b,active.start*1000)))active=null;
 }
 function clearTimed(){if(active?.b.timed)active=null;}
 function dropLegacyRp(){pending=pending.filter(x=>x.b.kind==='work');if(active?.b.kind==='rp'&&!active.b.timed)active=null;}
 function markRead(){unread=0}
 function checkpoint(behavior,extra={}){return {v:2,savedAt:now(),history,logged:[...logged],played:[...played],pending,active,unread,behavior,...extra}}
 function save(behavior,extra={}){const data=JSON.stringify(checkpoint(behavior,extra));for(const st of [storage,fallback])try{st?.setItem(DIALOGUE_KEY,data)}catch{} }
 return {record,enqueue,advance,refreshWorkVoice,presentTimed,reconcileWork,clearTimed,dropLegacyRp,markRead,save,checkpoint,keyOf,get history(){return history.slice()},get active(){return active},get pending(){return pending.slice()},get awaitingWorkVoice(){return awaitingWorkVoice},get unread(){return unread},get behavior(){return persisted?.behavior||null},get restored(){return !!persisted},get savedAt(){return persisted?.savedAt||0},get lastSync(){return persisted?.lastSync||0}};
}
