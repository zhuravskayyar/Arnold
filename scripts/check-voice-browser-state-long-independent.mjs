// Fast state-machine endurance; a synthetic media adapter exercises the
// actual browser playback/ledger modules. No claims of actual decoder sound.
import assert from 'node:assert/strict';
import {createVoicePlayback,VOICE_KEY} from '../web/inc-voice.js';
import {createDialogueLedger} from '../web/inc-dialogue-state.js';
const BASE='https://hq.test/incubator.html';
const store={map:new Map(),getItem(k){return this.map.get(k)||null},setItem(k,v){this.map.set(k,v)}};
let now=Date.now(),seen=[],seeked=[],revoked=0,nextURL=0,liveURLs=new Set(),downloads=0,paused=0;
class Media extends EventTarget{
 constructor(){super();this.duration=NaN;this.src='';this._time=0;this.paused=true;this.volume=.7;}
 set src(v){this._src=v;this.duration=4;this._time=0;this.paused=true;}
 get src(){return this._src;}
 set currentTime(t){seeked.push(t);this._time=t;}get currentTime(){return this._time;}
 removeAttribute(k){if(k==='src'){this._src='';this.duration=NaN;this._time=0;}}
 load(){}
 play(){seen.push({src:this.src,offset:this._time});if(this.block){this.block=false;return Promise.reject(new DOMException('Gesture','NotAllowedError'));}this.paused=false;return Promise.resolve()}
 pause(){paused++;this.paused=true;}end(){this._time=this.duration;this.paused=true;this.dispatchEvent(new Event('ended'));}
}
const audio=new Media(),voiceArgs={storage:store,now:()=>now,baseUrl:BASE,audioFactory:()=>audio,
 fetchAudio:async()=>{downloads++;return new Response(Uint8Array.from([1,2,3,4]),{headers:{'Content-Type':'audio/mpeg'}})},
 makeObjectURL:()=>{const key='blob:https://hq.test/'+nextURL++;liveURLs.add(key);return key},
 revokeObjectURL:key=>{assert(liveURLs.delete(key),'double revoke');revoked++}};
let voice=createVoicePlayback(voiceArgs),ledger=createDialogueLedger({storage:store,now:()=>now});
const flush=()=>new Promise(r=>setImmediate(r));
function make(i){
 const job=i%2===0;
 const index=i%8,id=job?'gpt-'+i:'gpt:independent-'+Math.floor(i/8)+':'+index;
 const b={id,roleId:'bit',text:'Незалежна локальна QA репліка '+i,kind:job?'work':'rp',voiceId:job?'work:'+id:id,voiceDurationMs:4000,at:new Date(now).toISOString()};
 const start=now/1000;return {b,start,end:start+6,scheduledEnd:start+6,resume:false};
}
voice.enable();await flush();
const plays=seen.length,N=1600,seenIds=new Set();let repeated=0;
for(let i=0;i<N;i++){
 const a=make(i),key=ledger.keyOf(a.b);
 assert(!seenIds.has(key));seenIds.add(key);
 for(const duplicate of [a.b,a.b]){const n=ledger.record(duplicate);if(!n)repeated++;}
 voice.preload([a,make(i+1),make(i+2),make(i+3)]);await flush();
 assert(liveURLs.size<=3,'object URL budget');
 voice.sync(a);await flush();assert.equal(voice.getStatus().state,'playing','silence at line '+i);
 assert.equal(voice.getStatus().key,(a.b.kind==='work'?'work:':'rp:')+a.b.id);
 if(i===317){ // Unexpected OS pause while the tab remains visible. 
   audio._time=1.5;audio.pause();voice.sync(a);now+=350;voice.sync(a);await flush();assert.equal(voice.getStatus().state,'playing');assert.equal(seen.at(-1).offset,1.5);
 }
 if(i===807){ // Hidden then visible; resume to current line once.
   voice.setHidden(true);now+=1000;assert.equal(voice.getStatus().state,'paused');assert(audio.paused);assert(liveURLs.size===0);
   voice.setHidden(false);await flush();assert.equal(voice.getStatus().state,'playing');assert.equal(seen.at(-1).offset,1);
 }
 audio.end();voice.sync(a);assert.equal(voice.getStatus().state,'complete');
 voice.sync(null);now+=7000;
 if(i===1199){ledger.save(null);voice.dispose();ledger=createDialogueLedger({storage:store,now:()=>now});voice=createVoicePlayback(voiceArgs);assert(voice.getStatus().enabled);}
}
assert.equal(repeated,N);const done=JSON.parse(store.getItem(VOICE_KEY)).done;assert(done.length<=1200);
assert(seen.length>=plays+N,'audio calls unexpectedly absent');voice.dispose();assert.equal(liveURLs.size,0);
console.log(JSON.stringify({ok:true,lines:N,minutesSimulated:N*7/60,sourceFetches:downloads,cachedURLsReleased:revoked,completionLedger:done.length,duplicateTextBlocked:repeated,recoveredAudioCalls:seen.length-plays-N,fixture:'synthetic browser media'}));
