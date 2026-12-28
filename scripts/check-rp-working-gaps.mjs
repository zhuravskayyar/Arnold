import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../worker/api.js';
import {tickRp,compileScene} from '../worker/rp.js';
import {RP_WORK_QUIET_MS,interruptRpForRealEvent} from '../worker/rp-gate.js';
import {voiceQueue} from '../worker/voice.js';
// Actual source handlers on clean SQLite, no production credentials/data.
const sql=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&!f.startsWith('0003')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {async first(){return s.get(...args)??null},async all(){return {results:s.all(...args)}},exec(){return /^\s*(SELECT|WITH)/i.test(q)?{results:s.all(...args)}:{meta:{changes:Number(s.run(...args).changes)}}}}}}},async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sql.exec('COMMIT');return result}catch(error){sql.exec('ROLLBACK');throw error}}};
const owner={'oai-authenticated-user-id':'owner','Origin':'https://hq.example'};
async function run(path,body,headers={},status=200){const req=new Request('https://hq.example'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});const res=await api(req,{DB:db}),result=await res.json();assert.equal(res.status,status,JSON.stringify(result));return result}
const bridge=(action,data,status=200,headers={})=>run('/api/bridge',{action,...data},headers,status);
const seed=(id,topic,priority,createdAt)=>{const a=compileScene({topic,lines:Array.from({length:5},(_,i)=>({role:i%2?'bit':'noks',text:topic+' тестова фраза '+i}))});sql.prepare('INSERT INTO rp_scenes(id,topic,payload,duration_ms,created_at,roles,priority) VALUES(?,?,?,?,?,?,?)').run(id,topic,JSON.stringify(a.lines),a.duration,createdAt,',bit,noks,',priority)};
const start=(await bridge('start_chat',{role:'arnold',requestId:'rp-gap-new-task',title:'Реальне завдання'},201)).job;
const now=Date.now(),created=Date.parse(start.createdAt);
seed('previous-task','Робоче RP · Стара задача',10,created-10000);
seed('ordinary','Звичайна стара побутова сцена',8,created-5000);
seed('current-task','Робоче RP · Поточна задача, лише вигадане обговорення',1,created);
seed('current-second','Робоче RP · Поточна задача, інша дискусія',1,created+1);
const fresh=await tickRp(db,now,false);
assert.equal(fresh.rpAllowed,false);assert.equal(fresh.workQuietUntil,Date.parse(start.updatedAt)+RP_WORK_QUIET_MS);assert.equal(fresh.scenes.length,0);
const before=await tickRp(db,fresh.workQuietUntil-1,false);assert.equal(before.rpAllowed,false);assert.equal(before.scenes.length,0);
const bucket={async put(){throw Error('read only test')},async get(){return null},async head(){return null},async list(){return {objects:[],truncated:false}}};
const q=await voiceQueue(db,bucket,12,'rp',now);assert.equal(q.items[0].id,'gpt:current-task:0');
const sameReady=await Promise.all([tickRp(db,fresh.workQuietUntil,false),tickRp(db,fresh.workQuietUntil,false)]);
assert(sameReady.every(s=>s.rpAllowed&&s.scenes.at(-1).id==='current-task'));
assert.equal(sql.prepare('SELECT count(*) n FROM rp_scenes WHERE starts_at IS NOT NULL').get().n,1);
assert.equal(sql.prepare('SELECT status FROM office_jobs WHERE id=?').get(start.id).status,'running');
// Simulate passage of time without sleeping. The actual report handler must
// immediately cut an already-started scene at the report event timestamp.
const deadline=sameReady[0].scenes.at(-1).endsAt;
sql.prepare('UPDATE rp_scenes SET starts_at=?,ends_at=? WHERE id=?').run(now-1,now+60000,'current-task');
const report={id:start.id,role:'bit',status:'running',detail:'Реальна підтверджена репліка',stage:'work',requestId:'rp-gap-report'};
await bridge('report',report,403,owner);assert.equal(sql.prepare('SELECT ends_at FROM rp_scenes WHERE id=?').get('current-task').ends_at,now+60000);
const published=await bridge('report',report);
const reportAt=Date.parse(sql.prepare('SELECT at FROM office_messages WHERE id=?').get(published.messageId).at);
assert.equal(sql.prepare('SELECT ends_at FROM rp_scenes WHERE id=?').get('current-task').ends_at,reportAt);
const blocked=await tickRp(db,reportAt+500,false);assert.equal(blocked.rpAllowed,false);assert.equal(blocked.workQuietUntil,reportAt+RP_WORK_QUIET_MS);
const resumed=await tickRp(db,reportAt+RP_WORK_QUIET_MS,false);
assert.equal(resumed.scenes.at(-1).id,'current-second');assert.equal(resumed.rpAllowed,true);
const secondEnd=resumed.scenes.at(-1).endsAt;
// Stale retry and losing operation ID never truncate the second scene.
await interruptRpForRealEvent(db,new Date(reportAt+RP_WORK_QUIET_MS+1).toISOString(),start.id,'wrong-op');
await bridge('report',report);
await bridge('report',{...report,detail:'Conflicting stale replay'},409);
assert.equal(sql.prepare('SELECT ends_at FROM rp_scenes WHERE id=?').get('current-second').ends_at,secondEnd);
// Finish emits a genuine final report even though no job remains running.
sql.prepare('UPDATE rp_scenes SET starts_at=?,ends_at=? WHERE id=?').run(now-2,now+60000,'current-second');
await bridge('finish',{id:start.id,status:'done',detail:'Роботу завершено'});
const final=sql.prepare('SELECT at FROM office_messages WHERE job_id=? ORDER BY at DESC,rowid DESC LIMIT 1').get(start.id);
const finalAt=Date.parse(final.at);
assert.equal(sql.prepare('SELECT ends_at FROM rp_scenes WHERE id=?').get('current-second').ends_at,finalAt);
const finishHold=await tickRp(db,finalAt+1,false);assert.equal(finishHold.rpAllowed,false);assert.equal(finishHold.workQuietUntil,finalAt+RP_WORK_QUIET_MS);
const oldAfter=await tickRp(db,finalAt+RP_WORK_QUIET_MS,false);assert.equal(oldAfter.rpAllowed,true);assert.equal(oldAfter.scenes.at(-1).id,'previous-task');
// RP must not invalidate accepted office operations during a missing optional schema.
sql.exec('DROP TABLE rp_scenes');
const roll=(await bridge('start_chat',{role:'arnold',requestId:'rp-gap-rolling',title:'Працює без optional RP'},201)).job;
await bridge('report',{id:roll.id,role:'bit',status:'running',detail:'Звіт під час rolling schema',requestId:'rp-gap-roll-report'});
const snap=await run('/api/office',null,owner);
assert(snap.messages.some(m=>m.text==='Звіт під час rolling schema'));
console.log('PASS working gaps: protected acceptance/report/final windows; active quiet job contextual RP; same-state concurrency; voice queue parity; immediate report/finish cut; stale and forbidden writes do not preempt; old priority preserved; missing RP schema cannot lose a real report.');
