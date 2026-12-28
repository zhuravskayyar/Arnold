// Independent real report → upload → same-ID metadata race.
// Uses SQLite, actual worker API and local generated PCM fixture, not live HQ.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import * as T from '../web/arnold-three.js';
import {buildGround} from '../web/inc-ground.js';
import {buildUpper} from '../web/inc-upper.js';
import {buildYard} from '../web/inc-yard.js';
import {createBehavior} from '../web/inc-behavior.js';
import {createDialogueLedger} from '../web/inc-dialogue-state.js';
import {createVoicePlayback} from '../web/inc-voice.js';
import {api} from '../worker/api.js';
const RealDate=Date;let clock=RealDate.now()+3600000,elapsed=0;
globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}};
const sql=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&!f.startsWith('0003')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {async first(){return s.get(...args)??null},async all(){return {results:s.all(...args)}},exec(){return /^\s*(SELECT|WITH)/i.test(q)?{results:s.all(...args)}:{meta:{changes:Number(s.run(...args).changes)}}}}}}},async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sql.exec('COMMIT');return result}catch(error){sql.exec('ROLLBACK');throw error}}};
const entries=new Map();const bucket={async put(key,v){const bytes=Uint8Array.from(v);entries.set(key,bytes);return{key,size:bytes.length}},async head(key){const v=entries.get(key);return v?{key,size:v.length}:null},async get(key,{range}={}){const v=entries.get(key);return v?{key,size:v.length,body:new Response(range?v.slice(range.offset,range.offset+range.length):v).body}:null},async list({prefix,limit=1000,cursor='0'}){const all=[...entries].filter(([key])=>key.startsWith(prefix)),i=+cursor,slice=all.slice(i,i+limit);return {objects:slice.map(([key,v])=>({key,size:v.length})),truncated:i+slice.length<all.length,cursor:String(i+slice.length)}}};
const owner={'oai-authenticated-user-id':'owner','Origin':'https://hq.example'};
const env={DB:db,BUCKET:bucket};
async function run(path,body,headers={},status=200){
 const req=new Request('https://hq.example'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
 const res=await api(req,env),j=await res.json();assert.equal(res.status,status,JSON.stringify(j));return j;
}
const office=()=>run('/api/office',null,owner),bridge=(action,data,status=200)=>run('/api/bridge',{action,...data},{},status);
const root=new T.Group(),items=new Map(),add=x=>items.set(x.id,x);
buildGround(root,add);buildUpper(root,add);buildYard(root,add);
const people=new Map(['arnold','bit','noks'].map(id=>[id,{group:new T.Group()}]));root.updateMatrixWorld(true);
const storage={map:new Map(),getItem(k){return this.map.get(k)||null},setItem(k,v){this.map.set(k,v)}};
let events=[],lastState=null,ledger=createDialogueLedger({storage,now:()=>clock});
const sim=createBehavior({people,interactions:items,wallClock:()=>clock,onBubble:b=>{events.push(b);ledger.record(b);if(ledger.enqueue(b)){ledger.refreshWorkVoice?.(lastState?.messages,lastState?.now);sim.deferSpeech?.(b);}}});
async function snap(){const state=await office();lastState=state;sim.setState({...state,connected:true});ledger.refreshWorkVoice?.(state.messages,state.now);for(const m of [...state.messages].reverse())ledger.record({id:m.id,roleId:m.role,kind:'work',text:m.text,at:m.at});return state;}
function tick(seconds){const count=Math.round(seconds*20);for(let n=0;n<count;n++){clock+=50;elapsed+=.05;sim.update(.05,elapsed);ledger.advance(x=>x.length,{waitForVoice:true});}}
const job=(await run('/api/jobs',{role:'arnold',requestId:'work-voice-race',title:'Тест голосу',project:'Local QA'},owner,201)).job.id;
await bridge('claim',{id:job});await snap();
const report=await bridge('report',{id:job,role:'bit',status:'running',stage:'work',detail:'Є результат.',requestId:'q-voice-one',voiceExpected:true});
const noClip=await snap(),m0=noClip.messages.find(m=>m.id===report.messageId);assert(m0&&!m0.voiceId);
assert.equal(m0.voiceState,'pending');const originalDeadline=m0.voiceWaitUntil;assert.equal(originalDeadline,clock+12000);
assert(ledger.history.some(m=>m.id===m0.id),'history immediate before upload');
tick(.2);assert.equal(ledger.active,null,'pending expectation must not open a silent bubble immediately');tick(5.8);
assert.equal(ledger.active,null,'expectation holds report at most bounded wait, no premature text-only spoken bubble');
const replay=await bridge('report',{id:job,role:'bit',status:'running',stage:'work',detail:'Є результат.',requestId:'q-voice-one',voiceExpected:true});
assert.equal(replay.messageId,report.messageId);
assert.equal((await office()).messages.find(m=>m.id===report.messageId).voiceWaitUntil,originalDeadline);
// Real MP3 bytes go through the actual API (silent synthetic local fixture).
const p=join(mkdtempSync(join(tmpdir(),'hq-qa-work-')), 'fixture.mp3');
let ff=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','anullsrc=r=22050:cl=mono','-t','1.5','-c:a','libmp3lame','-b:a','48k',p]);assert.equal(ff.status,0,ff.stderr.toString());
ff=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',p]);assert.equal(ff.status,0);
const bytes=readFileSync(p),ms=Math.round(Number(ff.stdout.toString().trim())*1000);
const addVoice=async mid=>{const result=await api(new Request('https://hq.example/api/voice/upload',{method:'POST',headers:{'Content-Type':'audio/mpeg','X-Voice-Key':'work:'+mid,'X-Voice-Duration-MS':String(ms)},body:bytes}),env);assert.equal(result.status,201,await result.clone().text());};
await addVoice(report.messageId);
const ready=await snap(),m1=ready.messages.find(m=>m.id===report.messageId);
assert.equal(m1.voiceId,'work:'+report.messageId);assert.equal(m1.voiceState,'ready');tick(.5);
assert.equal(events.filter(x=>x.id===report.messageId).length,1);assert.equal(ledger.active?.b.id,report.messageId,'same report now emitted exactly once');assert.equal(ledger.active.b.voiceId,m1.voiceId);
// Synthetic decoder gets the original audio ID and fresh slot (not seek
// to the time already spent waiting for the producer).
class Media extends EventTarget{constructor(){super();this.duration=NaN;this.src='';this._time=0;this.paused=true;}set src(v){this._src=v;this.duration=ms/1000;this._time=0;}get src(){return this._src;}set currentTime(t){this._time=t;}get currentTime(){return this._time;}
 removeAttribute(k){if(k==='src')this._src='';}load(){}play(){this.paused=false;this.plays??=[];this.plays.push([this.src,this._time]);return Promise.resolve();}pause(){this.paused=true;}}
const audio=new Media,voice=createVoicePlayback({storage,now:()=>clock,baseUrl:'https://hq.example/incubator.html',audioFactory:()=>audio});
voice.sync(ledger.active);voice.enable();await new Promise(r=>setImmediate(r));
assert.equal(voice.getStatus().state,'playing');assert.equal(audio.plays.at(-1)[1],0,'waiting for voice is not an elapsed speech offset');assert(audio.plays.at(-1)[0].includes(encodeURIComponent(m1.voiceId)));
tick(8);voice.sync(null);
assert.equal(ledger.active,null);
const textOnly=await bridge('report',{id:job,role:'noks',status:'running',stage:'work',detail:'Лише текст.',requestId:'q-text'});
const txt=await snap();assert.equal(txt.messages.find(m=>m.id===textOnly.messageId).voiceState,'none');tick(.4);
assert.equal(ledger.active?.b.id,textOnly.messageId,'ordinary report should not wait by default');tick(8);
const expired=await bridge('report',{id:job,role:'bit',status:'running',stage:'work',detail:'Тут запис не готовий.',requestId:'q-expired',voiceExpected:true});
await snap();tick(11.9);assert(!ledger.active,'expected clip has not passed frozen deadline');tick(.5);
const expiredMeta=(await snap()).messages.find(m=>m.id===expired.messageId);assert.equal(expiredMeta.voiceState,'unavailable');
assert.equal(ledger.active?.b.id,expired.messageId,'expired voice wait must fall back promptly');
await addVoice(expired.messageId);await snap();
assert(!ledger.active.b.voiceId,'expired deadline makes text fallback final, late upload never restarts it');
tick(8);assert.equal(events.filter(x=>x.id===expired.messageId).length,1);
const fin=await bridge('finish',{id:job,status:'done',detail:'Фінал локального доручення.',voiceExpected:true});
const end=await snap(),final=end.messages[0];assert.equal(fin.messageId,final.id);assert.equal(final.reportStatus,'done');assert.equal(final.voiceState,'pending');assert(ledger.history.some(m=>m.id===final.id));
tick(2);assert.equal(ledger.active,null);await addVoice(final.id);await snap();tick(.5);
assert.equal(ledger.active?.b.id,final.id);assert.equal(ledger.active.b.voiceId,'work:'+final.id);
assert.equal(events.filter(m=>m.id===final.id).length,1,'fresh terminal report emits once, not fake running state');
for(const n of Object.values(sim.getStatus()))assert.notEqual(n.status,'running');
console.log(JSON.stringify({ok:true,historyImmediate:true,uploadConfirmed:true,metadataFetched:true,waitingReportPlayed:true,deadlineStable:true,textOnlyImmediate:true,lateUploadNoReplay:true,terminalVoice:true}));
