import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../worker/api.js';
import {seedScenes,rpStatus,tickRp} from '../worker/rp.js';
import {voiceQueue} from '../worker/voice.js';

// Exercise the real SQL migration and queries on a database with existing
// production-like queued/played data, not a string-matching SQL mock.
const dbfile=new URL('../drizzle/',import.meta.url),sqlite=new DatabaseSync(':memory:');
const migration=f=>sqlite.exec(readFileSync(new URL(f,dbfile),'utf8'));
const old=readdirSync(dbfile).filter(f=>f.endsWith('.sql')&&f<'0005').sort();
for(const f of old)migration(f);
const existing=sqlite.prepare('SELECT * FROM rp_scenes ORDER BY created_at,id').all();
assert(existing.length>=30,'initial RP must be present before migration');
sqlite.prepare('UPDATE rp_scenes SET starts_at=?,ends_at=? WHERE id=?').run(1,2,existing[0].id);
const prior=sqlite.prepare('SELECT * FROM rp_scenes ORDER BY created_at,id').all();
migration('0005_rp_priority.sql');
const migrated=sqlite.prepare('SELECT * FROM rp_scenes ORDER BY created_at,id').all();
assert.equal(JSON.stringify(migrated.map(({priority,...rest})=>rest)),JSON.stringify(prior),'all existing fields preserved');
assert(migrated.every(r=>r.priority===0));
assert.throws(()=>sqlite.prepare('UPDATE rp_scenes SET priority=11 WHERE id=?').run(prior[0].id));
assert.throws(()=>sqlite.prepare('UPDATE rp_scenes SET priority=1.5 WHERE id=?').run(prior[0].id));
assert.throws(()=>sqlite.prepare('UPDATE rp_scenes SET priority=NULL WHERE id=?').run(prior[0].id));

const db={prepare(q){return {bind(...params){const p=sqlite.prepare(q);return {
 async all(){return {results:p.all(...params)}},
 exec(){if(/^\s*(SELECT|WITH)/i.test(q))return {results:p.all(...params)};return {meta:{changes:Number(p.run(...params).changes)}}}
}}}},async batch(stmts){sqlite.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const bucket={async put(){throw Error('voice queue is read-only')},async get(){return null},async head(){return null},async list(){return {objects:[],truncated:false}}};
const env={DB:db,BUCKET:bucket},url='https://hq.example',owner={'oai-authenticated-user-id':'owner','Origin':url};
const request=(path,body,h={})=>new Request(url+path,{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(body)});
const bridge=(action,data={},headers={})=>api(request('/api/bridge',{action,...data},headers),env);
const ok=async(p,status)=>{const r=await p;assert.equal(r.status,status,await r.clone().text());return r.json()};
const scene=topic=>({topic,lines:Array.from({length:5},(_,i)=>({role:i%2?'bit':'noks',text:topic+' вигадана репліка '+i}))});
const topic='Priority regression ',zero=topic+'default',mid=topic+'middle',tieA=topic+'tie A',tieB=topic+'tie B',high=topic+'highest';
const baseline=await rpStatus(db);assert.equal(baseline.priorityQueued,0);
assert.equal((await ok(bridge('rp_seed',{scenes:[scene(zero)]}),200)).priority,0);
assert.equal((await ok(bridge('rp_seed',{scenes:[scene(mid)],priority:4}),200)).inserted,1);
assert.equal((await ok(bridge('rp_seed',{scenes:[scene(tieA),scene(tieB)],priority:9}),200)).inserted,2);
assert.equal((await ok(bridge('rp_seed',{scenes:[scene(high)],priority:10}),200)).inserted,1);
for(const value of [-1,11,2.1,'10',true,null,{}]){
 await ok(bridge('rp_seed',{scenes:[scene(topic+'invalid')],priority:value}),400);
 await assert.rejects(seedScenes(db,[scene(topic+'invalid direct')],value),/priority/);
}
await ok(bridge('rp_seed',{scenes:[scene(topic+'unauthorized')],priority:10},owner),403);
await ok(bridge('rp_seed',{scenes:[scene(topic+'unknown field')],priority:10,unexpected:true}),400);
const duplicate=await ok(bridge('rp_seed',{scenes:[scene(tieA)],priority:10}),200);
assert.equal(duplicate.inserted,0,'duplicate may not replace prior priority or content');
assert.equal(sqlite.prepare('SELECT priority FROM rp_scenes WHERE topic=?').get(tieA).priority,9);

// Make equal-priority, equal-time rows and verify deterministic id tie-breaker.
const ts=Date.now()-1;sqlite.prepare('UPDATE rp_scenes SET created_at=? WHERE topic IN (?,?)').run(ts,tieA,tieB);
const wanted=sqlite.prepare('SELECT id,topic,priority FROM rp_scenes WHERE starts_at IS NULL ORDER BY priority DESC,created_at,id').all();
assert.deepEqual(wanted.slice(0,4).map(x=>x.priority),[10,9,9,4]);
assert.equal(wanted[0].topic,high);
assert(wanted[1].id<wanted[2].id);
let status=await ok(bridge('rp_status'),200);
assert.equal(status.queued,baseline.queued+5);assert.equal(status.priorityQueued,4);
assert.equal(status.recent.find(x=>x.topic===high).priority,10);
assert.equal(status.recent.find(x=>x.topic===zero).priority,0);

// Voice preparation must order the entirety of the same first scene before the
// next, not interleave line zero across tied scene timestamps.
const vr=await voiceQueue(db,bucket,21,'rp');
const expected=wanted.slice(0,4).flatMap(s=>Array.from({length:5},(_,i)=>({id:'gpt:'+s.id+':'+i,priority:s.priority})));
assert.deepEqual(vr.items.slice(0,20).map(({id,priority})=>({id,priority})),expected);
assert.equal(vr.items[20].priority,0);
const va=await ok(bridge('voice_queue',{kind:'rp',limit:6}),200);
assert.deepEqual(va.items.map(x=>x.id),expected.slice(0,6).map(x=>x.id));

// Real work remains above any RP priority and blocks starts as before.
const work=await ok(bridge('start_chat',{role:'arnold',title:'QA fixture',description:'Priority regression',project:'hq',requestId:'rp-priority-regression'}),201);
const report=await ok(bridge('report',{id:work.job.id,role:'bit',status:'running',detail:'Тестова репліка робочого звіту.',requestId:'rp-priority-report',stage:'work'}),200);
const combined=await voiceQueue(db,bucket,6,'all');
assert.equal(combined.items[0].id,'work:'+report.messageId);
assert.deepEqual(combined.items.slice(1).map(x=>x.id),expected.slice(0,5).map(x=>x.id));
const now=Date.now();
await tickRp(db,now,false);
assert.equal((await rpStatus(db)).priorityQueued,4);
sqlite.prepare("UPDATE office_jobs SET status='done' WHERE id=?").run(work.job.id);
// A recent genuine report now protects its final utterance even if the job is done.
const stillQuiet=await tickRp(db,now+1,false);assert.equal(stillQuiet.rpAllowed,false);assert.equal((await rpStatus(db)).priorityQueued,4);
const first=await tickRp(db,now+20001,false);
assert.equal(first.scenes.at(-1).id,wanted[0].id);assert.equal(first.scenes.at(-1).priority,10);
assert.equal((await rpStatus(db)).priorityQueued,3);
const same=await tickRp(db,now+20002,false);
assert.equal(same.scenes.at(-1).id,wanted[0].id);
assert.equal((await rpStatus(db)).priorityQueued,3);
const second=await tickRp(db,first.scenes.at(-1).endsAt+1,false);
assert.equal(second.scenes.at(-1).id,wanted[1].id);
assert.equal((await rpStatus(db)).priorityQueued,2);
const third=await tickRp(db,second.scenes.at(-1).endsAt+1,false);
assert.equal(third.scenes.at(-1).id,wanted[2].id);
const fourth=await tickRp(db,third.scenes.at(-1).endsAt+1,false);
assert.equal(fourth.scenes.at(-1).id,wanted[3].id);
assert.equal((await rpStatus(db)).priorityQueued,0);
const oldNext=await tickRp(db,fourth.scenes.at(-1).endsAt+1,false);
assert.equal(oldNext.scenes.at(-1).id,wanted[4].id,'old FIFO retained once priority scenes finish');
console.log('PASS RP priority: additive migration, integer 0..10, strict service validation, duplicate preservation, status counter, deterministic FIFO/ties, RP voice queue parity, real-work precedence, active scene non-preemption; '+prior.length+' previous scene rows preserved.');
