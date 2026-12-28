import assert from 'node:assert/strict';
import {createVoicePlayback,safeVoiceURL,voiceTextCount,VOICE_KEY} from '../web/inc-voice.js';
const BASE='https://hq.example.test/incubator.html';
class MemoryStorage{constructor(){this.map=new Map()}getItem(k){return this.map.get(k)??null}setItem(k,v){this.map.set(k,String(v))}}
class MockMedia extends EventTarget{
 constructor({metadata=true,seekBeforeMetadata=true}={}){super();this.metadata=metadata;this.seekBeforeMetadata=seekBeforeMetadata;this.readyState=0;this.duration=NaN;this._src='';this._time=0;this.volume=1;this.muted=false;this.paused=true;this.playCalls=[];this.srcCalls=[];this.seekCalls=[];this.pauseCalls=0;this.queue=[];}
 set src(v){this._src=v;this.srcCalls.push(v);this._time=0;this.readyState=this.metadata?1:0;this.duration=this.metadata?10:NaN;this.paused=true;}
 get src(){return this._src}
 set currentTime(n){if(this.readyState===0&&!this.seekBeforeMetadata)throw new DOMException('Wait for metadata','InvalidStateError');this._time=n;this.seekCalls.push(n)}
 get currentTime(){return this._time}
 removeAttribute(k){if(k==='src'){this._src='';this._time=0;this.readyState=0;this.duration=NaN}}
 load(){}
 play(){this.playCalls.push({url:this._src,time:this._time,muted:this.muted,volume:this.volume});const result=this.queue.shift();if(result instanceof Error)return Promise.reject(result);if(result?.promise)return result.promise.then(()=>{this.paused=false});this.paused=false;return Promise.resolve()}
 pause(){this.paused=true;this.pauseCalls++}
 fire(name){this.dispatchEvent(new Event(name))}
 ready(duration=10){this.readyState=1;this.duration=duration;this.fire('loadedmetadata')}
}
const flush=()=>new Promise(r=>setImmediate(r));
const mk=(id='gpt:scene-1:0',start=100,end=110,meta=true,kind='rp')=>({b:{id:kind==='work'?id.replace(/^work:/,''):id,kind,roleId:'noks',text:'Перевіряю звукову шкалу.',...(meta?{voiceId:kind==='work'?'work:'+id.replace(/^work:/,''):id,voiceDurationMs:5000}:{})},start,end});
function setup(opts={}){let t=100000;const storage=opts.storage||new MemoryStorage(),audio=opts.audio||new MockMedia(),notices=[];const voice=createVoicePlayback({storage,baseUrl:BASE,now:()=>t,audioFactory:()=>audio,onChange:s=>notices.push(s),...opts.voice});return {voice,audio,storage,notices,time:v=>t=v,advance:n=>t+=n};}
const assertNear=(a,b,tol=.001)=>assert(Math.abs(a-b)<tol,`${a} != ${b}`);let count=0;
// 1. No source or network request before explicit user click. Work and RP
// share the ledger queue; only the currently visible active line is voiced.
{
 const s=setup();s.time(101250);s.voice.sync(mk());assert.equal(s.voice.getStatus().state,'off');assert.equal(s.audio.srcCalls.length,0);s.voice.enable();await flush();assert.equal(s.voice.getStatus().state,'playing');assert.equal(s.audio.playCalls.length,1);assert.equal(s.audio.src,'https://hq.example.test/api/voice/gpt%3Ascene-1%3A0');assertNear(s.audio.playCalls[0].time,1.25);
 for(let i=0;i<30;i++)s.voice.sync(mk());await flush();assert.equal(s.audio.playCalls.length,1);s.voice.dispose();count++;
}
// 2. New line replaces prior audio and cannot replay a completed clip.
{
 const s=setup();const a=mk();s.voice.sync(a);s.voice.enable();await flush();s.audio.fire('ended');assert.equal(s.voice.getStatus().state,'complete');s.voice.sync(a);await flush();assert.equal(s.audio.playCalls.length,1);const b=mk('work:123e4567-e89b-12d3-a456-426614174000',100.9,112,true,'work');s.advance(1000);s.voice.sync(b);await flush();assert.equal(s.audio.playCalls.length,2);assertNear(s.audio.playCalls.at(-1).time,0);assert.equal(s.voice.getStatus().playing,true);s.voice.dispose();count++;
}
// 3. F5 resumes at original elapsed timestamp, never at zero. Completion and
// preferences survive refresh. A finished historical line cannot be replayed.
{
 const s=setup();s.voice.sync(mk());s.voice.enable();s.voice.setVolume(.37);await flush();s.voice.dispose();const r=setup({storage:s.storage});r.time(102400);r.voice.sync(mk());await flush();assert.equal(r.voice.getStatus().enabled,true);assertNear(r.audio.volume,.37);assertNear(r.audio.playCalls[0].time,2.4);r.audio.fire('ended');r.voice.dispose();const again=setup({storage:s.storage});again.time(103000);again.voice.sync(mk());await flush();assert.equal(again.audio.playCalls.length,0);assert.equal(again.voice.getStatus().state,'complete');count++;
}
// 4. A shorter actual media duration stops before the bubble ends.
{
 const s=setup();const a=mk();s.voice.sync(a);s.voice.enable();await flush();s.audio.duration=1.2;s.audio._time=1.2;s.advance(1300);s.voice.sync(a);await flush();assert.equal(s.voice.getStatus().state,'complete');assert.equal(s.audio.paused,true);assert.equal(s.audio.playCalls.length,1);count++;
}
// 5. No metadata or stale line never fetches server. Mid-line ready metadata
// is recognized without restarting the textual bubble.
{
 const s=setup();s.voice.sync(mk('gpt:scene-2:0',100,110,false));s.voice.enable();await flush();assert(!s.audio.srcCalls.some(x=>x.startsWith('http')));s.time(101800);s.voice.sync(mk('gpt:scene-2:0'));await flush();assertNear(s.audio.playCalls.at(-1).time,0);s.time(111600);s.voice.sync(mk('gpt:scene-2:0'));assert.equal(s.voice.getStatus().state,'complete');assert.equal(s.audio.paused,true);const n=s.audio.playCalls.length;s.voice.sync(mk('gpt:scene-old:0',80,90,true));assert.equal(s.audio.playCalls.length,n);count++;
}
// 6. Autoplay policy denial is visible and not retried on each render frame.
// A direct click retries from current timeline, not the failed earlier offset.
{
 const s=setup();s.audio.queue.push(new DOMException('User gesture required','NotAllowedError'));s.voice.sync(mk());s.voice.enable();await flush();assert.equal(s.voice.getStatus().state,'blocked');assert.equal(s.voice.getStatus().needsGesture,true);assert.equal(s.voice.getStatus().playing,false);for(let i=0;i<20;i++)s.voice.sync(mk());await flush();assert.equal(s.audio.playCalls.length,1);s.advance(950);s.voice.retry();await flush();assert.equal(s.voice.getStatus().state,'playing');assertNear(s.audio.playCalls.at(-1).time,.95);count++;
}
// 7. Missing/R2-invalid/decoder error does not claim voice or spam requests.
{
 const s=setup();s.voice.sync(mk());s.audio.queue.push(new DOMException('Bad source','NotSupportedError'));s.voice.enable();await flush();assert.equal(s.voice.getStatus().state,'text-only');assert.equal(s.voice.getStatus().playing,false);for(let i=0;i<20;i++)s.voice.sync(mk());await flush();assert.equal(s.audio.playCalls.length,1);s.voice.retry();await flush();assert.equal(s.audio.playCalls.length,2);assert.equal(s.voice.getStatus().state,'playing');s.audio.fire('error');assert.equal(s.voice.getStatus().state,'text-only');count++;
}
// 8. Mute and visibility pause playback, then catch up elapsed time; never
// replay lines expired in a hidden tab. Persist mute and volume independently.
{
 const s=setup();s.voice.sync(mk());s.voice.enable();await flush();s.voice.setMuted(true);s.voice.setVolume(.2);assert.equal(s.audio.paused,true);assert.equal(s.voice.getStatus().state,'muted');s.advance(1100);s.voice.sync(mk());assert.equal(s.audio.playCalls.length,1);s.voice.setMuted(false);await flush();assertNear(s.audio.playCalls.at(-1).time,1.1);s.voice.setHidden(true);assert.equal(s.voice.getStatus().state,'paused');s.advance(10200);s.voice.setHidden(false);assert.equal(s.voice.getStatus().state,'complete');assert.equal(s.audio.paused,true);s.voice.setMuted(true);s.voice.dispose();const r=setup({storage:s.storage});assert.equal(r.voice.getStatus().muted,true);assertNear(r.voice.getStatus().volume,.2);count++;
}
// 9. Security: decode and validate voice ID, same origin, allowed voice/audio
// path only. Never fetch external URL, javascript or arbitrary owner endpoint.
{
 assert.equal(safeVoiceURL('/api/voice/gpt%3Ascene-1%3A2',BASE),'https://hq.example.test/api/voice/gpt%3Ascene-1%3A2');
 assert.equal(safeVoiceURL('/assets/voices/clip.ogg',BASE),'https://hq.example.test/assets/voices/clip.ogg');
 for(const x of ['https://evil.test/voice/clip.mp3','//evil.test/api/voice/work:123','http://hq.example.test/voice/clip.mp3','/api/office','/api/voice/..','/api/voice/work%3A%2Fetc%2Fpasswd','data:audio/wav;base64,x','blob:https://hq.example.test/x','javascript:alert(1)','https://user@hq.example.test/voice/clip.mp3','/api/voice/gpt%3Ascene-1%3A2?token=unexpected','/assets/voices/clip.ogg?x=1'])assert.equal(safeVoiceURL(x,BASE),null,x);
 const s=setup({voice:{resolveAudio:()=>({url:'https://evil.test/voice/clip.ogg',durationMs:4000})}});s.voice.sync(mk());s.voice.enable();await flush();assert(!s.audio.srcCalls.some(x=>x.includes('evil.test')));s.voice.dispose();count++;
}
// 10. Race: a late old playback promise cannot override the next line's
// state, and requesting replacement does not let the old line reappear.
{
 const s=setup();let resolve;const promise=new Promise(r=>{resolve=r});s.audio.queue.push({promise});s.voice.sync(mk());s.voice.enable();assert.equal(s.voice.getStatus().state,'loading');s.time(101000);s.voice.sync(mk('gpt:scene-1:1',101,111));await flush();assert.equal(s.voice.getStatus().key,'rp:gpt:scene-1:1');assert.equal(s.voice.getStatus().state,'playing');resolve();await flush();assert.equal(s.voice.getStatus().key,'rp:gpt:scene-1:1');assert.equal(s.voice.getStatus().state,'playing');assert.equal(s.audio.playCalls.length,2);count++;
}
// 11. When initial seek requires loaded metadata, never start at zero on F5.
{
 const a=new MockMedia({metadata:false,seekBeforeMetadata:false}),s=setup({audio:a});s.time(101410);s.voice.sync(mk());s.voice.enable();assert.equal(a.playCalls.length,0);a.ready(5);await flush();assert.equal(a.playCalls.length,1);assertNear(a.playCalls[0].time,1.41);assert.equal(s.voice.getStatus().state,'playing');count++;
}
// 12. User activation with no line uses a silent local clip, not downloaded
// audio. Repeated idle frames don't cancel priming before play resolves.
{
 const s=setup();s.voice.enable();s.voice.sync(null);await flush();assert.equal(s.voice.getStatus().state,'idle');assert(s.audio.playCalls.every(x=>x.url.startsWith('data:audio/wav')&&x.muted));assert.equal(s.audio.paused,true);s.voice.sync(mk());await flush();assert.equal(s.voice.getStatus().state,'playing');assert.equal(s.audio.playCalls.length,2);count++;
}
// 13. No media engine available: text still works, no exceptions, no claim of audio.
{
 const s=setup({voice:{audioFactory:()=>{throw Error('No media engine')}}});s.voice.sync(mk());s.voice.enable();assert.equal(s.voice.getStatus().state,'unsupported');assert.equal(s.voice.getStatus().playing,false);count++;
}
// 14. Independent review: bind clip ID to exact visible line and reject
// valid-looking but wrong work/RP IDs, including a custom resolver mismatch.
{
 for(const pair of [{id:'gpt:scene-1:0',voiceId:'work:someone-elses-message',kind:'rp'},{id:'gpt:scene-2:0',voiceId:'gpt:scene-1:0',kind:'rp'},{id:'actual-message',voiceId:'work:other-message',kind:'work'}]){
  const s=setup();s.voice.sync({b:{...mk().b,...pair},start:100,end:110});s.voice.enable();await flush();assert.equal(s.voice.getStatus().hasAudio,false);assert(!s.audio.srcCalls.some(x=>x.startsWith('http')));s.voice.dispose();
 }
 const s=setup({voice:{resolveAudio:()=>({url:'/api/voice/work:other-message',durationMs:4000})}});s.voice.sync(mk());s.voice.enable();await flush();assert(!s.audio.srcCalls.some(x=>x.startsWith('http')));count++;
}
// 15. Independent review: returning to a hidden tab or changing mute must
// not silently retry a NotAllowedError; only a deliberate gesture may retry.
{
 const s=setup();s.audio.queue.push(new DOMException('Gesture','NotAllowedError'));s.voice.sync(mk());s.voice.enable();await flush();assert.equal(s.voice.getStatus().state,'blocked');s.voice.setHidden(true);s.time(100800);s.voice.setHidden(false);s.voice.sync(mk());await flush();assert.equal(s.voice.getStatus().state,'blocked');assert.equal(s.audio.playCalls.length,1);
 s.voice.setMuted(true);s.voice.setMuted(false);await flush();assert.equal(s.audio.playCalls.length,1);s.voice.retry();await flush();assert.equal(s.audio.playCalls.length,2);assert.equal(s.voice.getStatus().state,'playing');assertNear(s.audio.playCalls.at(-1).time,.8);count++;
}
// 16. Independent review: a late old play() can complete after disable/hide/
// mute or page closure. Pause that stale media, without pausing a valid next
// line (the separate case above verifies the replacement line survives).
{
 for(const stop of [v=>v.setEnabled(false),v=>v.setHidden(true),v=>v.setMuted(true),v=>v.dispose()]){
  const s=setup();let resolve;const promise=new Promise(r=>{resolve=r});s.audio.queue.push({promise});s.voice.sync(mk());s.voice.enable();assert.equal(s.voice.getStatus().state,'loading');stop(s.voice);resolve();await flush();assert.equal(s.audio.paused,true);assert.equal(s.voice.getStatus().playing,false);
 }
 const s=setup();let resolve;const promise=new Promise(r=>{resolve=r});s.audio.queue.push({promise});s.voice.enable();s.voice.setEnabled(false);resolve();await flush();assert.equal(s.audio.paused,true);count++;
}
// 17. Late real metadata/canplay after autoplay rejection is not a gesture.
{
 const a=new MockMedia({metadata:false,seekBeforeMetadata:true}),s=setup({audio:a});a.queue.push(new DOMException('Gesture','NotAllowedError'));s.voice.sync(mk());s.voice.enable();await flush();assert.equal(s.voice.getStatus().state,'blocked');assert.equal(a.playCalls.length,1);
 s.advance(400);a.ready(5);a.fire('canplay');await flush();assert.equal(a.playCalls.length,1);assert.equal(s.voice.getStatus().state,'blocked');s.voice.retry();await flush();assert.equal(a.playCalls.length,2);assertNear(a.playCalls.at(-1).time,.4);assert.equal(s.voice.getStatus().state,'playing');count++;
}
// 18. Exact user-reported bug: 650ms metadata delay while fresh play pending.
// First syllable must survive; no seek at metadata or during playback skew.
{
 const a=new MockMedia({metadata:false,seekBeforeMetadata:true}),s=setup({audio:a});let release;const promise=new Promise(r=>release=r);a.queue.push({promise});s.voice.sync(mk());s.voice.enable();assert.equal(a.playCalls.length,1);s.advance(650);a.ready(5);a.fire('canplay');release();await flush();assert.equal(a.seekCalls.length,0);assert.equal(a.playCalls.length,1);assert.equal(s.voice.getStatus().positionSeconds,0);
 a._time=1.61;s.time(101000);s.voice.sync(mk());a._time=1.62;s.time(102400);s.voice.sync(mk());assert.equal(a.seekCalls.length,0);assert.equal(a.playCalls.length,1);assertNear(s.voice.getStatus().positionSeconds,1.62);count++;
}
// 19. Actual recording ending, not wall-based clip duration; late tail stays
// audible within the reserved server slot, and only actual end completes it.
{
 const s=setup();const b=mk();b.b.voiceDurationMs=4000;s.voice.sync(b);s.voice.enable();await flush();s.audio.duration=4;s.audio._time=3.55;s.time(104010);s.voice.sync(b);assert.equal(s.voice.getStatus().state,'playing');assert.equal(s.audio.paused,false);s.audio._time=4;s.voice.sync(b);assert.equal(s.voice.getStatus().state,'complete');count++;
}
// 20. Future clip fetched once into bounded RAM before activation, without
// audible playback, no origin redirects, revoke object URLs on toggle off.
{
 const gets=[],revokes=[],blobs=[];const s=setup({voice:{fetchAudio:async(url,options)=>{gets.push({url,options});return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'audio/mpeg','Content-Length':'3'}})},makeObjectURL:blob=>{blobs.push(blob);return 'blob:memory:'+blobs.length},revokeObjectURL:url=>revokes.push(url)}});const future=Array.from({length:6},(_,i)=>mk('gpt:qa-next:'+i,102+i*8,110+i*8));s.voice.preload(future);assert.equal(gets.length,0);s.voice.enable();await flush();s.voice.preload(future);s.voice.preload(future);await flush();assert.equal(gets.length,3);assert.equal(s.voice.getStatus().preloaded,3);assert(gets.every(g=>g.options.credentials==='same-origin'&&g.options.redirect==='error'));assert(s.audio.playCalls.every(x=>x.url.startsWith('data:')));s.time(102100);s.voice.sync(future[0]);await flush();assert.equal(s.audio.playCalls.at(-1).url,'blob:memory:1');assert.equal(s.audio.playCalls.at(-1).time,0);assert.equal(gets.length,3);s.voice.setEnabled(false);assert.equal(revokes.length,3);assert.equal(s.audio.paused,true);count++;
}
// 21. Audio is the typing clock; loading retains zero chars, live decoder
// progression drives text, buffering cannot unwind already printed graphemes.
{
 const v={enabled:true,muted:false,hasAudio:true,state:'loading',positionSeconds:0,durationSeconds:4};const a={length:80,typing:2,wall:100.6,start:100,voice:v};assert.equal(voiceTextCount(a),0);assert.equal(voiceTextCount({...a,wall:100.8,voice:{...v,state:'playing',positionSeconds:.5}}),10);assert.equal(voiceTextCount({...a,previous:10,wall:101.1,voice:{...v,reason:'buffering',positionSeconds:.4}}),10);assert([23,24].includes(voiceTextCount({...a,voice:{...v,muted:true}})));assert.equal(voiceTextCount({...a,voice:{...v,state:'complete'}}),80);count++;
}
// 22. Scene clock sample changed while speaking, server metadata temporarily
// gone, then fresh: preserve active media. Superseded line cannot reappear.
{
 const s=setup();s.voice.sync(mk());s.voice.enable();await flush();s.time(101000);s.audio._time=.8;s.voice.sync(mk('gpt:scene-1:0',100.6,110.6,false));s.voice.sync(mk('gpt:scene-1:0',99.6,109.6,true));assert.equal(s.audio.playCalls.length,1);assert.equal(s.audio.seekCalls.length,0);s.voice.sync(mk('gpt:scene-1:1',101,111));await flush();s.voice.sync(mk());await flush();assert.equal(s.audio.playCalls.length,2);assert.equal(s.voice.getStatus().state,'complete');count++;
}
// 23. Explicit fresh live line observed 650ms after schedule still starts
// at zero; a restored F5 line instead resumes its intentional elapsed seek.
{
 const s=setup();s.voice.enable();await flush();s.time(100650);const fresh={...mk(),resume:false};s.voice.sync(fresh);await flush();assertNear(s.audio.playCalls.at(-1).time,0);s.voice.dispose();const r=setup({storage:s.storage});r.time(101800);r.voice.sync({...mk(),resume:true});await flush();assertNear(r.audio.playCalls.at(-1).time,1.8);count++;
}
// 24. A delayed audible tail is held for bounded grace after reserved slot.
{
 const s=setup();const a={...mk('gpt:qa-tail:0',100,104.5),scheduledEnd:104.5,resume:false};a.b.voiceDurationMs=4000;s.voice.sync(a);s.voice.enable();await flush();s.audio.duration=4;s.audio._time=3.55;s.time(104510);assert.equal(s.voice.shouldHold(a),true);a.end=104.66;s.voice.sync(a);assert.equal(s.voice.getStatus().state,'playing');s.audio._time=4;assert.equal(s.voice.shouldHold(a),false);s.voice.sync(a);assert.equal(s.voice.getStatus().state,'complete');s.time(106100);assert.equal(s.voice.shouldHold(a),false);count++;
}
// 25. Decoder paused without visibility/mute event, e.g. OS audio focus.
// Resume once on the same loaded source without any seek; a persistent pause
// falls back visibly to text. A future valid line remains independently playable.
{
 const s=setup();const a=mk('gpt:qa-interrupt:0');s.voice.sync(a);s.voice.enable();await flush();
 s.audio._time=1.2;s.audio.pause();s.voice.sync(a);s.advance(310);s.voice.sync(a);await flush();
 assert.equal(s.voice.getStatus().state,'playing');assert.equal(s.audio.playCalls.length,2);assertNear(s.audio.playCalls[1].time,1.2);assert.equal(s.audio.seekCalls.length,0);
 s.audio.pause();s.voice.sync(a);s.advance(310);s.voice.sync(a);assert.equal(s.voice.getStatus().state,'text-only');
 for(let i=0;i<50;i++)s.voice.sync(a);assert.equal(s.audio.playCalls.length,2);
 const b=mk('gpt:qa-interrupt:1',101,111);s.time(101010);s.voice.sync(b);await flush();assert.equal(s.voice.getStatus().state,'playing');assert.equal(s.audio.playCalls.length,3);count++;
}
// 26. Three hours of activity with new IDs must not permanently starve voice
// because either the persisted completion ledger or the one-media reuse fills.
{
 const s=setup();const N=1450;s.voice.enable();await flush();for(let i=0;i<N;i++){
  const start=100+i*7;s.time(start*1000);let a={...mk('gpt:long-session:'+i,start,start+6),resume:false};s.voice.sync(a);await flush();assert.equal(s.voice.getStatus().state,'playing',i);s.audio.fire('ended');s.voice.sync(null);
 }
 const done=JSON.parse(s.storage.getItem(VOICE_KEY)).done;assert.equal(done.length,1200);assert.equal(s.audio.playCalls.filter(x=>x.url.startsWith('http')).length,N);s.voice.dispose();count++;
}
console.log(`PASS ${count} voice playback cases: timeline, refresh, completion dedupe, metadata readiness, line-bound private URL, autoplay, mute/volume, hidden tab, stale promise/disable, missing source and text fallback`);
