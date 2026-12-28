import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {api} from '../worker/api.js';
import {compileScene,tickRp} from '../worker/rp.js';

const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&!f.startsWith('0003')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return {bind(...args){const s=sqlite.prepare(q);return {
 async all(){return {results:s.all(...args)}},
 exec(){if(/^\s*(SELECT|WITH)/i.test(q))return {results:s.all(...args)};return {meta:{changes:Number(s.run(...args).changes)}}}
}}}},async batch(stmts){sqlite.exec('BEGIN');try{const r=stmts.map(s=>s.exec());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const entries=new Map();let writes=0,failPut=false;
const bucket={
 async put(key,value,options){if(failPut)throw Error('R2 offline');const bytes=Uint8Array.from(value);entries.set(key,{bytes,options});writes++;return {key,size:bytes.length}},
 async head(key){const v=entries.get(key);return v?{key,size:v.bytes.length}:null},
 async get(key,{range}={}){const v=entries.get(key);if(!v)return null;const out=range?v.bytes.slice(range.offset,range.offset+range.length):v.bytes;return {key,size:v.bytes.length,body:new Response(out).body}},
 async list({prefix,limit=1000,cursor='0'}){const all=[...entries.entries()].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>a.localeCompare(b));const i=Number(cursor),slice=all.slice(i,i+limit);return {objects:slice.map(([key,v])=>({key,size:v.bytes.length})),truncated:i+limit<all.length,cursor:String(i+limit)}}
};
const env={DB:db,BUCKET:bucket},owner={'oai-authenticated-user-id':'owner','Origin':'https://hq.example'};
const url='https://hq.example';
const req=(path,body,headers={},method='POST')=>new Request(url+path,{method,headers:{'Content-Type':'application/json',...headers},...(body===null?{}:{body:JSON.stringify(body)})});
const bridge=(action,body={},headers={})=>api(req('/api/bridge',{action,...body},headers),env);
const upload=(id,bytes,duration,headers={})=>api(new Request(url+'/api/voice/upload',{method:'POST',headers:{'Content-Type':'audio/mpeg','X-Voice-Key':id,'X-Voice-Duration-MS':duration,...headers},body:bytes}),env);
const clip=(id,method='GET',headers=owner)=>api(new Request(url+'/api/voice/'+encodeURIComponent(id),{method,headers}),env);
const status=async(p,n)=>{const r=await p;if(r.status!==n)throw Error('expected '+n+', got '+r.status+': '+await r.text());return r};
const stored=id=>sqlite.prepare('SELECT * FROM voice_clips WHERE id=?').get(id);
const scene=(id,stamp)=>{const x=compileScene({topic:'Тест сцени '+id,lines:Array.from({length:5},(_,i)=>({role:i%2?'bit':'noks',text:'Тестова репліка '+i}))});sqlite.prepare('INSERT INTO rp_scenes(id,topic,payload,roles,created_at,duration_ms) VALUES(?,?,?,?,?,?)').run(id,x.topic,JSON.stringify(x.lines),','+x.roles.join(',')+',',stamp,x.duration);return x};
const now=Date.now(),a=scene('scene-a',now),b=scene('scene-b',now+1),c=scene('scene-c',now+2);
const rpA='gpt:scene-a:0',rpB='gpt:scene-b:0',rpC='gpt:scene-c:0';
sqlite.prepare('UPDATE rp_scenes SET starts_at=?,ends_at=? WHERE id=?').run(now-100000,now-1,'scene-c');

const temp=mkdtempSync(join(tmpdir(),'hq-voice-test-'));
function mp3(seconds,samplerate=22050){
 const p=join(temp,'fixture-'+seconds+'-'+samplerate+'.mp3');
 const ff=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','anullsrc=r='+samplerate+':cl=mono','-t',String(seconds),'-c:a','libmp3lame','-b:a','48k',p]);
 assert.equal(ff.status,0,ff.stderr.toString());
 const fp=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',p]);
 assert.equal(fp.status,0,fp.stderr.toString());const duration=Math.round(Number(fp.stdout.toString().trim())*1000);
 return {bytes:readFileSync(p),duration};
}
try{
 const sample=mp3(6),longer=mp3(7,44100),short=mp3(1.5);
 assert(sample.duration>6000&&sample.duration<6200);assert(sample.bytes.length<262144);
 const queue=(await (await status(bridge('voice_queue',{kind:'rp',limit:120}),200)).json()).items;
 assert.equal(queue.length,10);assert.equal(queue[0].id,rpA);assert.equal(queue[0].durationMs,a.lines[0].duration);assert.equal(queue[0].kind,'rp');assert(!queue.some(x=>x.id===rpC));
 await status(bridge('voice_queue',{limit:121}),400);await status(bridge('voice_queue',{kind:'wrong'}),400);
 await status(bridge('voice_queue',{kind:'rp'},owner),403);
 await status(bridge('voice_finalize',{},owner),403);
 await status(bridge('voice_queue',{}, {'origin':'https://hq.example'}),403);
 await status(api(req('/api/bridge',{action:'voice_queue'}),{DB:db}),503);
 await status(clip(rpA,'GET',{}),401);
 await status(clip(rpA,'GET',{'oai-authenticated-user-id':'owner','Origin':'https://evil.example'}),403);
 await status(clip(rpA),404);
 await status(upload(rpA,sample.bytes,sample.duration,owner),403);
 await status(upload(rpA,sample.bytes,sample.duration,{'Sec-Fetch-Site':'same-origin'}),403);
 await status(upload('gpt:../secret:0',sample.bytes,sample.duration),400);
 await status(upload('gpt:missing:0',sample.bytes,sample.duration),404);
 await status(upload('gpt:scene-a:8',sample.bytes,sample.duration),404);
 await status(upload('gpt:scene-a:9',sample.bytes,sample.duration),400);
 await status(upload(rpA,sample.bytes,'NaN'),400);
 await status(upload(rpA,sample.bytes,'240001'),400);
 await status(upload(rpA,sample.bytes,1000),400);
 await status(upload(rpA,longer.bytes,longer.duration-300),400);
 await status(upload(rpA,sample.bytes,sample.duration,{'Content-Type':'text/html'}),415);
 await status(upload(rpA,new Uint8Array(20),sample.duration),400);
 await status(upload(rpA,sample.bytes.subarray(0,sample.bytes.length-10),sample.duration),400);
 await status(upload(rpA,new Uint8Array(262145),sample.duration),413);
 await status(upload(rpA,sample.bytes,sample.duration,{'Content-Length':'262145'}),413);
 assert.equal(entries.size,0);

 failPut=true;await status(upload(rpA,sample.bytes,sample.duration),503);failPut=false;
 assert.equal(stored(rpA),undefined);
 const uploaded=await (await status(upload(rpA,sample.bytes,sample.duration),201)).json();
 assert.equal(uploaded.voiceId,rpA);assert.equal(uploaded.replayed,false);assert.equal(uploaded.durationMs,sample.duration);
 assert.equal(writes,1);const row=stored(rpA);assert.equal(row.size_bytes,sample.bytes.length);assert.equal(entries.get(row.object_key).options.httpMetadata.contentType,'audio/mpeg');
 const replay=await (await status(upload(rpA,sample.bytes,sample.duration),200)).json();assert(replay.replayed);assert.equal(writes,1);
 await status(upload(rpA,longer.bytes,longer.duration),409);
 const roundedReplay=await(await status(upload(rpA,sample.bytes,sample.duration+50),200)).json();assert(roundedReplay.replayed);assert.equal(roundedReplay.durationMs,sample.duration);
 assert.equal(stored(rpA).object_key,row.object_key);

 const get=await status(clip(rpA),200);assert.equal(get.headers.get('Content-Type'),'audio/mpeg');assert.equal(get.headers.get('Cache-Control'),'private, no-store');assert.equal(get.headers.get('Accept-Ranges'),'bytes');assert.equal(get.headers.get('Cross-Origin-Resource-Policy'),'same-origin');
 assert.deepEqual(new Uint8Array(await get.arrayBuffer()),new Uint8Array(sample.bytes));
 const head=await status(clip(rpA,'HEAD'),200);assert.equal(Number(head.headers.get('Content-Length')),sample.bytes.length);assert.equal((await head.arrayBuffer()).byteLength,0);
 for(const [range,start,end] of [['bytes=5-30',5,31],['bytes=10-',10,sample.bytes.length],['bytes=-99',sample.bytes.length-99,sample.bytes.length],['bytes=0-999999',0,sample.bytes.length]]){
  const rr=await status(clip(rpA,'GET',{...owner,Range:range}),206);
  assert.equal(rr.headers.get('Content-Range'),'bytes '+start+'-'+(end-1)+'/'+sample.bytes.length);
  assert.equal(Number(rr.headers.get('Content-Length')),end-start);assert.deepEqual(new Uint8Array(await rr.arrayBuffer()),new Uint8Array(sample.bytes.subarray(start,end)));
 }
 for(const range of ['bytes=0-1,4-5','bytes=1-0','bytes=999999-','bytes=-0','invalid']){
  const rr=await status(clip(rpA,'GET',{...owner,Range:range}),416);assert.equal(rr.headers.get('Content-Range'),'bytes */'+sample.bytes.length);
 }
 await status(clip('gpt:scene-a:0','POST'),405);
 await status(api(new Request(url+'/api/voice/%ZZ',{headers:owner}),env),400);

 // Started scenes can receive stored clips, never rewritten clocks.
 await status(upload(rpC,sample.bytes,sample.duration),201);
 const startedBefore=sqlite.prepare("SELECT payload,duration_ms FROM rp_scenes WHERE id='scene-c'").get();
 const f=await (await status(bridge('voice_finalize'),200)).json();assert.equal(f.updated,1);assert.equal(f.scenes[0].id,'scene-a');
 const revised=sqlite.prepare("SELECT payload,duration_ms FROM rp_scenes WHERE id='scene-a'").get(),lines=JSON.parse(revised.payload);
 assert.equal(lines[0].duration,Math.max(a.lines[0].duration,sample.duration+500));
 assert.equal(lines[1].offset,lines[0].duration+800);assert.equal(revised.duration_ms,lines.reduce((s,x)=>s+x.duration+800,0));
 assert.deepEqual(sqlite.prepare("SELECT payload,duration_ms FROM rp_scenes WHERE id='scene-c'").get(),startedBefore);
 assert.equal((await (await status(bridge('voice_finalize'),200)).json()).updated,0);
 const tick=await (await status(api(req('/api/rp/tick',{},owner),env),200)).json(),sr=tick.scenes.find(s=>s.id==='scene-a');
 assert(sr);assert.equal(sr.lines[0].voiceId,rpA);assert.equal(sr.lines[0].voiceDurationMs,sample.duration);assert.equal(sr.lines[0].voiceStartMs,0);assert.equal(sr.lines[0].voiceEndMs,sample.duration);assert(sr.lines[0].voiceReadyAt<=sr.startsAt-10000);assert(!('voiceId' in sr.lines[1]));
 assert.equal(tick.now,tick.serverSentAt);assert(tick.serverSentAt>=tick.serverReceivedAt);
 // Upload during the scene's pre-roll, even when short enough to fit:
 // a late voice must never appear halfway through an announced scene.
 await new Promise(resolve=>setTimeout(resolve,5));
 const lateId='gpt:scene-a:1';
 const lateUpload=await(await status(upload(lateId,short.bytes,short.duration+70),201)).json();assert.equal(lateUpload.durationMs,short.duration);assert.equal(stored(lateId).duration_ms,short.duration);
 const lateTick=await (await status(api(req('/api/rp/tick',{},owner),env),200)).json();
 const announced=lateTick.scenes.find(s=>s.id==='scene-a');
 assert(!('voiceId' in announced.lines[1]));assert.equal(announced.startsAt,sr.startsAt);assert.equal(announced.endsAt,sr.endsAt);
 assert.equal(announced.lines[0].voiceId,rpA);
 assert.equal((await(await status(bridge('voice_finalize'),200)).json()).updated,0);
 assert(!('voiceId' in tick.scenes.find(s=>s.id==='scene-c').lines[0]));

 // Metadata/R2 loss is recoverable; no audio route exposes orphan objects.
 await status(upload(rpB,sample.bytes,sample.duration),201);
 const bRow=stored(rpB);
 let q=(await (await status(bridge('voice_queue',{kind:'rp',limit:120}),200)).json()).items;
 assert.equal(q.length,4);assert(!q.some(x=>x.id===rpB));
 entries.delete(bRow.object_key);await status(clip(rpB),404);
 q=(await (await status(bridge('voice_queue',{kind:'rp',limit:120}),200)).json()).items;
 assert(q.some(x=>x.id===rpB));await status(upload(rpB,sample.bytes,sample.duration),201);
 sqlite.prepare('DELETE FROM voice_clips WHERE id=?').run(rpB);await status(clip(rpB),404);
 const beforeRepairWrites=writes;await status(upload(rpB,sample.bytes,sample.duration),201);assert.equal(writes,beforeRepairWrites);
 const changed=JSON.parse(sqlite.prepare("SELECT payload FROM rp_scenes WHERE id='scene-b'").get().payload);changed[0].text='Оновлена репліка';
 sqlite.prepare("UPDATE rp_scenes SET payload=? WHERE id='scene-b'").run(JSON.stringify(changed));
 await status(clip(rpB),404);
 q=(await (await status(bridge('voice_queue',{kind:'rp',limit:120}),200)).json()).items;assert(q.some(x=>x.id===rpB&&x.text==='Оновлена репліка'));
 await status(upload(rpB,sample.bytes,sample.duration),201);

 // Real reports produce an exact source message ID and replay that ID.
 const job=(await (await status(bridge('start_chat',{role:'arnold',title:'Тест',description:'QA',project:'hq',requestId:'voice-test'}),201)).json()).job;
 const report={id:job.id,role:'taras',status:'running',detail:'Реальний звіт для тесту.',requestId:'report-1',stage:'work'};
 const rep=await(await status(bridge('report',report),200)).json();assert(typeof rep.messageId==='string');
 const same=await(await status(bridge('report',report),200)).json();assert(same.replayed);assert.equal(same.messageId,rep.messageId);
 const next=await(await status(bridge('report',{...report,requestId:'report-2',detail:'Наступний звіт.'}),200)).json();assert.notEqual(next.messageId,rep.messageId);
 const work='work:'+rep.messageId;
 const qWork=(await (await status(bridge('voice_queue',{kind:'work'}),200)).json()).items;
 assert.equal(qWork.length,2);assert(qWork.every(x=>x.kind==='work'));assert(qWork.some(x=>x.id===work&&x.text===report.detail));
 await status(upload(work,longer.bytes,longer.duration),201);
 const office=await(await status(api(req('/api/office',null,owner,'GET'),env),200)).json();
 const m=office.messages.find(x=>x.id===rep.messageId);assert.equal(m.voiceId,work);assert.equal(m.voiceDurationMs,longer.duration);
 assert(!('voiceId' in office.messages.find(x=>x.id===next.messageId)));
 const q2=(await(await status(bridge('voice_queue',{kind:'work'}),200)).json()).items;
 assert.equal(q2.length,1);assert.equal(q2[0].id,'work:'+next.messageId);
 const oldTime=new Date(now-7200000).toISOString();sqlite.prepare('UPDATE office_messages SET at=? WHERE id=?').run(oldTime,next.messageId);
 assert.equal((await(await status(bridge('voice_queue',{kind:'work'}),200)).json()).count,0);

 // Cap does not delete previously stored objects (including intentional orphan).
 for(let i=0;i<1500;i++)entries.set('hq-voice/fake-'+i,{bytes:new Uint8Array(1)});
 const count=entries.size;await status(upload('work:'+next.messageId,sample.bytes,sample.duration),507);assert.equal(entries.size,count);assert.equal(stored('work:'+next.messageId),undefined);
 for(const k of [...entries.keys()])if(k.startsWith('hq-voice/fake-'))entries.delete(k);
 
 // Request-start timestamp once incorrectly leaked internal DB delay into
 // client clock skew. The response exposes both samples and now=send-time.
 const slowDb={...db,async batch(stmts){await new Promise(r=>setTimeout(r,45));return db.batch(stmts);}};
 const timeBefore=Date.now();const timed=await tickRp(slowDb,timeBefore,false);
 assert.equal(timed.serverReceivedAt,timeBefore);assert(timed.serverSentAt-timeBefore>=40);
 assert.equal(timed.now,timed.serverSentAt);

 // Simulated rolling migration: voice is optional for existing office/tick paths.
 sqlite.exec('DROP TABLE voice_clips');
 const degraded=await(await status(api(req('/api/office',null,owner,'GET'),env),200)).json();assert(degraded.messages.length>=2);assert(!degraded.messages.some(x=>'voiceId' in x));
 const downgraded=await(await status(api(req('/api/office',null,owner,'GET'),{DB:db}),200)).json();assert(downgraded.messages.length>=2);
 console.log('PASS voice server: auth, actual MP3 two rates, 256KiB, timing, replay, D1/R2 loss, stale source, byte range (4 legal/5 invalid), queue filters and age, report IDs, cap, optional migration, stable admitted clips and response timestamp.');
}finally{rmSync(temp,{recursive:true,force:true});}
