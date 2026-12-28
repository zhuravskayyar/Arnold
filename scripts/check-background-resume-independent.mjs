// Nea/WebView2 lifecycle regression. This is a local simulated adapter,
// not an actual Nea instance; clocks, storage, and decoder events are controlled.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createVoicePlayback,VOICE_KEY} from '../web/inc-voice.js';
import {createDialogueLedger} from '../web/inc-dialogue-state.js';
const map=new Map(),storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
const day=Date.UTC(2026,1,1);
let now=day,plays=[],seeks=[];
class Media extends EventTarget{
 constructor(){super();this.duration=NaN;this.src='';this._time=0;this.paused=true;this.volume=.7;}
 set src(v){this._src=v;this.duration=8;this._time=0;this.paused=true;}
 get src(){return this._src;}
 set currentTime(t){seeks.push(t);this._time=t;}get currentTime(){return this._time;}
 removeAttribute(k){if(k==='src'){this._src='';this.duration=NaN;this._time=0;}}
 load(){}
 play(){plays.push({url:this.src,offset:this._time});if(this.block){this.block=false;return Promise.reject(new DOMException('Gesture','NotAllowedError'));}this.paused=false;return Promise.resolve()}
 pause(){this.paused=true;}end(){this._time=this.duration;this.paused=true;this.dispatchEvent(new Event('ended'));}
}
const audio=new Media(),args={storage,now:()=>now},newVoice=()=>createVoicePlayback({...args,baseUrl:'https://hq.test/incubator.html',audioFactory:()=>audio}),flush=()=>new Promise(r=>setImmediate(r));
const p=(id,start,end)=>({b:{id,roleId:'bit',text:'Локальний тест '+id,kind:'rp',timed:true,voiceId:id,voiceDurationMs:8000,at:new Date(start*1000).toISOString()},start,end,scheduledEnd:end});
let ledger=createDialogueLedger(args),voice=newVoice();
voice.enable();await flush();
const first=p('gpt:abc:0',now/1000,now/1000+12);
assert(ledger.presentTimed(first.b,first.start,first.end));
voice.sync(ledger.active);await flush();
assert.equal(plays.at(-1).offset,0);
audio._time=1.5;now+=1500;
ledger.save(null);voice.setHidden(true);voice.dispose();
// Browser re-created WebView while the same active line remains current.
now+=1300;ledger=createDialogueLedger(args);voice=newVoice();
assert.equal(ledger.active.b.id,first.b.id);
assert.equal(ledger.active.resume,true);
audio.block=true;
voice.sync(ledger.active);await flush();
assert.equal(voice.getStatus().state,'blocked');assert.equal(voice.getStatus().needsGesture,true);
assert(plays.at(-1).offset>=2.79,'discard resumes from elapsed time');
voice.retry();await flush();
assert.equal(voice.getStatus().state,'playing');
assert(plays.at(-1).offset>=2.79);
audio.end();voice.sync(ledger.active);assert.equal(voice.getStatus().state,'complete');
voice.setHidden(true);ledger.save(null);voice.dispose();
// Browser discarded tab for an hour. Server now has a different scene in
// mid-utterance; no old line, source, or stale report should replay.
now+=3600000;
ledger=createDialogueLedger(args);voice=newVoice();
assert.equal(ledger.active,null);
const current=p('gpt:next:0',now/1000-3.1,now/1000+8.9);
assert(ledger.presentTimed(current.b,current.start,current.end,{resume:true}));
assert.equal(ledger.active.resume,true,'server catch-up must distinguish mid-line from a fresh scheduled start');
voice.sync(ledger.active);await flush();
assert.equal(voice.getStatus().state,'playing');
assert(plays.at(-1).url.includes('gpt%3Anext%3A0'));
assert(Math.abs(plays.at(-1).offset-3.1)<.01,'catch-up resumed from current slot, not zero');
// Live suspended process retains existing pending arrays (not a reload).
// Reconcile them against real current jobs upon wake. Older queued reports
// and a recently received report for an ended job must not burst into audio.
let work=createDialogueLedger({now:()=>now});const workMsg=(id,jobId)=>({id,jobId,kind:'work',roleId:'bit',text:'Локальний звіт '+id,at:new Date(now).toISOString(),holdSeconds:12});
assert(work.enqueue(workMsg('old-a','live-job')));assert(work.enqueue(workMsg('old-b','ended-job')));
now+=3600000;
assert(work.enqueue(workMsg('ended-recent','ended-job')));assert(work.enqueue(workMsg('live-recent','live-job')));
work.reconcileWork(new Set(['live-job']));
assert.equal(work.pending.length,1);assert.equal(work.pending[0].b.id,'live-recent');assert.equal(work.advance(x=>x.length).b.id,'live-recent');
// Once a real clip completed, browser recovery must not replay even if a
// delayed snapshot repeats the just-finished ID.
voice.sync(null);
voice.sync(first);await flush();
assert.notEqual(voice.getStatus().state,'playing');
// Nea parking produces a temporary visible 1px-high WebView before its
// hidden/frozen callbacks. Exercise the actual runtime lifecycle functions,
// with synthetic browser signals instead of launching WebView2.
const src=readFileSync(new URL('../web/inc-runtime.js',import.meta.url),'utf8'),from=src.indexOf('let retryTimer,request=null,'),to=src.indexOf('async function sync()',from);
assert(from>=0&&to>from,'lifecycle functions not found');
let viewportHeight=720,requests=0,aborts=0,uiFrozen=0,snapshotWrites=0,autoplayReleases=0,timerId=0,timers=new Map();
const c={document:{hidden:false},window:{innerHeight:720},rect:()=>({height:viewportHeight}),
 voice:{setHidden(v){v?uiFrozen++:autoplayReleases++}},bubble:{hidden:false},
 currentUi:{},rpHasSync:true,rpClockScene:'old-scene',rpScenes:[{id:'old-scene'}],
 rpBusy:false,rpServerAllows:null,rpVoiceWaitUntil:0,setRpVoiceWaiting(){},setWorkVoiceWaiting(){},last:0,lastDrawWall:0,fpsFrom:0,fpsFrames:0,persistNow(){snapshotWrites++},behavior:{reconcileFresh(){}},netState:null,
 sync(){requests++},setTimeout(fn){const id=++timerId;timers.set(id,fn);return id},clearTimeout(id){timers.delete(id)}};
const drain=()=>{const f=[...timers.values()];timers.clear();f.forEach(v=>v())};
vm.createContext(c);vm.runInContext(src.slice(from,to),c);
c.abortFn=()=>{aborts++};vm.runInContext('presentationReady=true;request={abort:abortFn};',c);
c.window.innerHeight=1;viewportHeight=1;c.document.hidden=false;
vm.runInContext('requestFreshPresentation()',c);drain();
assert.equal(aborts,1,'parked page aborts stale fetch');
assert.equal(uiFrozen,1,'parked page halts voice');
assert.equal(requests,0,'parked page must not tick RP server');
assert.equal(autoplayReleases,0);assert.equal(c.rpScenes.length,0);
c.document.hidden=true;vm.runInContext('requestFreshPresentation()',c);drain();
assert.equal(requests,0);
c.document.hidden=false;c.window.innerHeight=720;viewportHeight=720;
vm.runInContext('requestFreshPresentation();requestFreshPresentation()',c);drain();
assert.equal(requests,1,'multiple reopen callbacks trigger only one fresh sync');
assert.equal(autoplayReleases,0,'no voice before confirmed snapshot');
assert(snapshotWrites>=1);
// A transient failed RP tick, right after a successful office snapshot,
// must not discard the restored timed ledger (played IDs intentionally
// prevent another emission). No audio until a current RP tick confirms it.
const endSync=src.indexOf('function updateActors',to);
assert(endSync>to);
let rpOK=false,consumeCalls=0,voiceSyncs=0,voiceUnhide=0,fetches=0;
const resumedActive={...current,resume:true},textLabel={textContent:''};
const k={document:{hidden:false},window:{innerHeight:720},rect:()=>({height:720}),Date,AbortController,
 voice:{sync(v){voiceSyncs++;assert.equal(v.b.id,resumedActive.b.id)},setHidden(v){if(!v)voiceUnhide++;}},
 bubble:{hidden:true},rpHasSync:false,rpClockScene:null,rpScenes:[],rpSkew:0,rpBusy:false,
 rpServerAllows:null,rpVoiceWaitUntil:0,tab:'none',hasPendingRealReport(){return false},interruptInterlude(){},setWorkVoiceWaiting(){},currentUi:null,last:0,lastDrawWall:0,fpsFrom:0,fpsFrames:0,
 cast:{},names:{},netState:null,bootSynced:false,lastRead:0,stale:false,
 dialogue:{active:resumedActive,reconcileWork(){},restored:true},behavior:{reconcileFresh(){},setState(){}},
 inc:{dataset:{}},$(){return{querySelector(){return textLabel}}},renderWork(){},refreshConferenceIndicator(){},
 persistNow(){},persistSoon(){},setRpVoiceWaiting(){},consumeRp(reconcile){consumeCalls++;assert.equal(reconcile,true)},
 fetch:async(path)=>{fetches++;if(path==='/api/office')return{ok:true,json:async()=>({jobs:[],workers:[],messages:[],artifacts:[]})};
  return {ok:rpOK,json:async()=>({now:Date.now(),scenes:[]})}},
 setTimeout(){return 1},clearTimeout(){}};
vm.createContext(k);vm.runInContext(src.slice(from,endSync),k);
await vm.runInContext('sync()',k);assert.equal(fetches,2);
assert.equal(consumeCalls,0);assert.equal(voiceUnhide,0);assert.equal(voiceSyncs,0);
assert.equal(vm.runInContext('presentationReady',k),false);
assert.equal(k.dialogue.active,resumedActive);
rpOK=true;await vm.runInContext('sync()',k);
assert.equal(vm.runInContext('presentationReady',k),true);
assert.equal(voiceUnhide,1);assert.equal(voiceSyncs,1);assert.equal(consumeCalls,1);
console.log(JSON.stringify({ok:true,playedRequests:plays.length,seekOffsets:seeks,resumeMinutes:60,autoplayWasBlocked:true,parkedRequests:0,parkedAborts:aborts,reopenRequests:requests,rpTransientFailureRecovered:true}));
