// Independent review of the real priority migration/worker. Local SQLite and
// in-memory R2 inventory, no external service or live office mutation.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {seedScenes,tickRp,rpStatus} from '../worker/rp.js';
import {voiceQueue} from '../worker/voice.js';
import {api} from '../worker/api.js';
const dir=new URL('../drizzle/',import.meta.url),sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')&&!x.startsWith('0003')&&!x.startsWith('0005')).sort())sqlite.exec(readFileSync(new URL(f,dir),'utf8'));
const db={prepare(q){return{bind(...params){const p=sqlite.prepare(q);return{async all(){return{results:p.all(...params)}},exec(){if(/^\s*(SELECT|WITH)/i.test(q))return{results:p.all(...params)};return{meta:{changes:Number(p.run(...params).changes)}}}}}}},async batch(stmts){sqlite.exec('BEGIN');try{const out=stmts.map(s=>s.exec());sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const entries=new Map(),bucket={async put(){throw Error('review read only')},async get(){return null},async head(){return null},async list({prefix,limit=1000,cursor='0'}){const all=[...entries].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>a.localeCompare(b)),at=Number(cursor),rows=all.slice(at,at+limit);return {objects:rows.map(([key,size])=>({key,size})),truncated:at+rows.length<all.length,cursor:String(at+rows.length)}}};
const make=(topic,n=9)=>({topic,lines:Array.from({length:n},(_,i)=>({role:i%2?'bit':'noks',text:topic+' — фраза '+i}))});
// Add a real old-format row before migration. No id/topic/clock changed.
const old=make('До міграції',5),oldLines=old.lines.map((l,i)=>({...l,offset:i*4900,duration:4100}));const oldInserted=Date.now()-40000;
sqlite.prepare('INSERT INTO rp_scenes(id,topic,payload,roles,created_at,duration_ms) VALUES(?,?,?,?,?,?)').run('legacy-pending',old.topic,JSON.stringify(oldLines),',noks,bit,',oldInserted,24500);
const before=sqlite.prepare('SELECT * FROM rp_scenes WHERE id=?').get('legacy-pending');sqlite.exec(readFileSync(new URL('0005_rp_priority.sql',dir),'utf8'));
const {priority,...after}=sqlite.prepare('SELECT * FROM rp_scenes WHERE id=?').get('legacy-pending');assert.equal(priority,0);assert.deepEqual({...before},after);
const now=Date.now(),first=await tickRp(db,now,false);assert.equal(first.scenes.at(-1).id,'legacy-pending');assert(first.scenes.at(-1).startsAt>now);
// New high-priority seeds cannot steal a scene already scheduled in the
// ten-second preparation interval, even before its first text appears.
await seedScenes(db,[make('Новий пріоритет після початку')],10);await seedScenes(db,Array.from({length:12},(_,i)=>make('Пакет A '+String(i).padStart(2,'0'))),9);await seedScenes(db,Array.from({length:5},(_,i)=>make('Пакет B '+String(i).padStart(2,'0'))),9);await seedScenes(db,[make('Нижчий пріоритет',5)],3);
const current=await tickRp(db,now+7000,false);assert.equal(current.scenes.at(-1).id,'legacy-pending');assert.equal((await rpStatus(db)).priorityQueued,19);
// Force many tied timestamps across batches to exercise numeric line index
// and complete scene ordering, especially past the 120-row SQL page.
sqlite.prepare('UPDATE rp_scenes SET created_at=? WHERE starts_at IS NULL AND priority=9').run(now+1);
const rows=sqlite.prepare('SELECT id,payload,priority FROM rp_scenes WHERE starts_at IS NULL ORDER BY priority DESC,created_at,id').all(),expected=rows.flatMap(row=>JSON.parse(row.payload).map((l,i)=>({id:'gpt:'+row.id+':'+i,role:l.role,text:l.text,priority:row.priority})));assert(expected.length>150);
const q1=await voiceQueue(db,bucket,120,'rp',now);assert.deepEqual(q1.items.map(({id,priority})=>({id,priority})),expected.slice(0,120).map(({id,priority})=>({id,priority})));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),bytesHash=hash('voice ordering fixture only');
const mark=x=>{const key='hq-voice/'+x.id+'/'+bytesHash+'.mp3';entries.set(key,64);sqlite.prepare('INSERT INTO voice_clips(id,object_key,duration_ms,size_bytes,sha256,source_sha256,created_at) VALUES(?,?,?,?,?,?,?)').run(x.id,key,100,64,bytesHash,hash(JSON.stringify([x.role,x.text])),now);return key};
for(const x of expected.slice(0,120))mark(x);
const q2=await voiceQueue(db,bucket,120,'rp',now);assert.deepEqual(q2.items.map(x=>x.id),expected.slice(120).map(x=>x.id));
// A high priority cached audio record with a lost object and another stale
// text hash re-enter ahead of lower-priority missing lines, despite pagination.
const missing=expected[3],stale=expected[80];entries.delete('hq-voice/'+missing.id+'/'+bytesHash+'.mp3');sqlite.prepare('UPDATE voice_clips SET source_sha256=? WHERE id=?').run('0'.repeat(64),stale.id);
const q3=await voiceQueue(db,bucket,120,'rp',now);assert.deepEqual(q3.items.map(x=>x.id),[missing.id,stale.id,...expected.slice(120).map(x=>x.id)]);
// Actual API rejects non-service seed despite legal priority.
const response=await api(new Request('https://hq.example/api/bridge',{method:'POST',headers:{'Content-Type':'application/json','oai-authenticated-user-id':'owner','Origin':'https://hq.example'},body:JSON.stringify({action:'rp_seed',scenes:[make('Заборонено власнику напряму')],priority:10})}),{DB:db,BUCKET:bucket});assert.equal(response.status,403);
// Confirm time gate and work precedence even on pending high-priority scenes.
const oldEnd=first.scenes.at(-1).endsAt,high=await tickRp(db,oldEnd+1,false);assert.equal(high.scenes.at(-1).id,rows[0].id);assert.equal(high.scenes.at(-1).priority,10);
sqlite.prepare("INSERT INTO office_jobs(id,owner_id,request_id,role,title,description,project,status,created_at,updated_at,detail,operation_id) VALUES('qa-work','owner','rq','arnold','test','test','hq','running','2026','2026','test','op')").run();
const beforeWork=await rpStatus(db);const paused=await tickRp(db,oldEnd+8,false);assert.equal((await rpStatus(db)).priorityQueued,beforeWork.priorityQueued);assert.equal(paused.scenes.at(-1).endsAt,oldEnd+8);
// Work interruption truncates the scheduled RP. Once work is over, no
// started scene is replayed; the next original pending priority scene starts.
sqlite.prepare("UPDATE office_jobs SET status='done' WHERE id='qa-work'").run();const resumed=await tickRp(db,oldEnd+9,false);assert.equal(resumed.scenes.at(-1).id,rows[1].id);assert.equal(resumed.scenes.at(-1).priority,9);
console.log(`PASS independent RP priority: additive old row, late high seed not preempting scheduled scene, ${expected.length} lines across SQL pagination, 120 cached metadata rows skipped, missing/stale high priority requeued ahead, service auth, work interruption and next pending scene.`);
