import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {api} from '../worker/api.js';
const sql=new DatabaseSync(':memory:');
const migrations=readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&!f.startsWith('0003')&&!f.startsWith('0007')).sort();
for(const f of migrations)sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {async first(){return s.get(...args)??null},async all(){return {results:s.all(...args)}},exec(){return /^\s*(SELECT|WITH)/i.test(q)?{results:s.all(...args)}:{meta:{changes:Number(s.run(...args).changes)}}}}}}},async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sql.exec('COMMIT');return result}catch(error){sql.exec('ROLLBACK');throw error}}};
const entries=new Map();
const bucket={
 async put(k,v){const b=Uint8Array.from(v);entries.set(k,b);return {key:k,size:b.length}},
 async head(k){const b=entries.get(k);return b?{key:k,size:b.length}:null},
 async get(k,{range}={}){const b=entries.get(k);if(!b)return null;return {key:k,size:b.length,body:new Response(range?b.slice(range.offset,range.offset+range.length):b).body}},
 async list({prefix}){return {objects:[...entries].filter(([k])=>k.startsWith(prefix)).map(([key,b])=>({key,size:b.length})),truncated:false}}
};
const env={DB:db,BUCKET:bucket},owner={'oai-authenticated-user-id':'owner','Origin':'https://hq.example'};
async function run(path,body,headers={},status=200,chosenEnv=env){
 const req=new Request('https://hq.example'+path,{method:body===null?'GET':'POST',headers:{'Content-Type':'application/json',...headers},...(body===null?{}:{body:JSON.stringify(body)})});
 const res=await api(req,chosenEnv),result=await res.json();assert.equal(res.status,status,JSON.stringify(result));return result;
}
const bridge=(action,data={},status=200,headers={})=>run('/api/bridge',{action,...data},headers,status);
const office=chosen=>run('/api/office',null,owner,200,chosen||env);
const row=id=>sql.prepare('SELECT * FROM office_messages WHERE id=?').get(id);
const msg=async id=>(await office()).messages.find(m=>m.id===id);
await bridge('voice_protocol',{},403,owner);
assert.equal((await bridge('voice_protocol')).workVoiceProtocol,0);
const job=(await bridge('start_chat',{role:'arnold',requestId:'voice-new-work',title:'Real QA fixture'},201)).job;
const base={id:job.id,role:'bit',status:'running',stage:'work',detail:'Підтверджений робочий факт.',requestId:'work-old-key'};
const old=(await bridge('report',{...base,voiceExpected:true})).messageId;
assert.equal((await msg(old)).voiceState,'none');const preserved=row(old);
// The existing service can remain in use while the optional additive migration rolls out.
sql.exec(readFileSync('drizzle/0007_work_voice_wait.sql','utf8'));
const {voice_wait_until,...oldFields}=row(old);assert.equal(voice_wait_until,null);assert.deepEqual({...preserved},{...oldFields});
assert.deepEqual(await bridge('voice_protocol'),{ok:true,workVoiceProtocol:1,workVoiceWaitMs:12000});
const marked={...base,requestId:'work-expected-key',detail:'Наступна справжня репліка.',voiceExpected:true};
await bridge('report',{...marked,voiceExpected:'true'},400);
await bridge('report',marked,403,owner);
const rep=await bridge('report',marked);
const id=rep.messageId,m=await msg(id);
assert.equal(m.voiceWaitUntil,Date.parse(m.at)+12000);assert.equal(rep.voiceWaitUntil,m.voiceWaitUntil);assert.equal(m.voiceState,'pending');assert(!m.voiceId);
assert.equal((await office({DB:db})).messages.find(x=>x.id===id).voiceState,'unavailable');
const retry=await bridge('report',{...marked,voiceExpected:false});
assert.equal(retry.messageId,id);assert.equal(retry.replayed,true);assert.equal(retry.voiceWaitUntil,rep.voiceWaitUntil);
assert.equal((await office()).messages.filter(m=>m.id===id).length,1);
const ordinary=await bridge('report',{...base,requestId:'work-unmarked',detail:'Інша репліка без очікування.'});assert.equal((await msg(ordinary.messageId)).voiceState,'none');
const missing=await bridge('report',{...marked,requestId:'work-expired',detail:'Запис не готовий.'});sql.prepare('UPDATE office_messages SET voice_wait_until=? WHERE id=?').run(Date.now()-1,missing.messageId);
assert.equal((await msg(missing.messageId)).voiceState,'unavailable');
const temp=mkdtempSync(join(tmpdir(),'hq-work-voice-'));
try{
 const file=join(temp,'line.mp3');
 const ff=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','anullsrc=r=22050:cl=mono','-t','1.25','-c:a','libmp3lame','-b:a','48k',file]);assert.equal(ff.status,0,ff.stderr.toString());
 const fp=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file]);assert.equal(fp.status,0);
 const bytes=readFileSync(file),duration=String(Math.round(Number(fp.stdout.toString().trim())*1000));
 const upload=async(mid)=>{
  const res=await api(new Request('https://hq.example/api/voice/upload',{method:'POST',headers:{'Content-Type':'audio/mpeg','X-Voice-Key':'work:'+mid,'X-Voice-Duration-MS':duration},body:bytes}),env);
  assert.equal(res.status,201,await res.clone().text());
 };
 await upload(id);
 const ready=await msg(id);assert.equal(ready.voiceState,'ready');assert.equal(ready.voiceId,'work:'+id);assert.equal(ready.voiceWaitUntil,rep.voiceWaitUntil);
 const get=await api(new Request('https://hq.example/api/voice/'+encodeURIComponent(ready.voiceId),{headers:owner}),env);assert.equal(get.status,200);assert.equal((await get.arrayBuffer()).byteLength,bytes.length);
 // Finished job must retain the final real message, and the producer must have
 // its exact source ID immediately even when no running job remains.
 const final=await bridge('finish',{id:job.id,status:'done',detail:'Завершення справжньої роботи.',voiceExpected:true});
 assert.equal(final.job.status,'done');assert(final.messageId);
 let finalMsg=await msg(final.messageId);assert.equal(finalMsg.role,job.role);assert.equal(finalMsg.voiceState,'pending');assert.equal(finalMsg.reportStatus,'done');
 await bridge('finish',{id:job.id,status:'done',detail:'Завершення справжньої роботи.',voiceExpected:true},409);
 await upload(final.messageId);
 finalMsg=await msg(final.messageId);assert.equal(finalMsg.voiceState,'ready');assert.equal(finalMsg.voiceId,'work:'+final.messageId);
 assert.equal((await office()).messages.filter(x=>x.text===finalMsg.text).length,1);
 assert.equal((await office()).workers.every(w=>w.jobId===null),true);
 console.log('PASS work voice rendezvous: optional 0007 preserves existing row, service negotiation/auth, immutable bounded deadline, immediate history, pending/ready/unavailable/no marker, actual MP3 GET, replay preserves ID/expiry, final row source and upload, no duplicate finish.');
}finally{rmSync(temp,{recursive:true,force:true});}
