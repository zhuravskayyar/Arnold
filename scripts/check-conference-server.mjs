import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../worker/api.js';

// Real SQLite + actual handler. No network, Site tokens, generated speech or mock tasks in live HQ.
const sql=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {async first(){return s.get(...args)??null},async all(){return {results:s.all(...args)}},exec(){return /^\s*(SELECT|WITH)/i.test(q)?{results:s.all(...args)}:{meta:{changes:Number(s.run(...args).changes)}}}}}}},async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sql.exec('COMMIT');return result}catch(error){sql.exec('ROLLBACK');throw error}}};
const owner={'oai-authenticated-user-id':'owner','Origin':'https://hq.example'};
async function run(path,body,headers={},status=200){
 const req=new Request('https://hq.example'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
 const res=await api(req,{DB:db}), result=await res.json();assert.equal(res.status,status,JSON.stringify(result));return result;
}
const office=()=>run('/api/office',null,owner);
const bridge=(action,data,status=200,headers={})=>run('/api/bridge',{action,...data},headers,status);
const id=(await run('/api/jobs',{role:'arnold',requestId:'server-conference-01',title:'Тест конференції',project:'QA'},owner,201)).job.id;
await bridge('claim',{id});
let snap=await office();
assert.deepEqual(snap.workers.map(w=>[w.role,w.stage]),[['arnold','meeting']]);
assert.equal(snap.messages.length,0); // Accepting a job is not a spoken message.
const assignment={id,role:'noks',status:'running',stage:'meeting',detail:'Хто перевірить черговість реплік?',requestId:'talk-question'};
const reply={id,role:'bit',status:'running',stage:'meeting',detail:'Я беру перевірку черговості.',requestId:'talk-reply'};
await bridge('report',assignment,403,owner);
const a=await bridge('report',assignment),b=await bridge('report',reply),retry=await bridge('report',reply);
assert.equal(retry.messageId,b.messageId);assert.equal(retry.replayed,true);
await bridge('report',{...reply,detail:'Інша репліка з тим самим ключем.'},409);
// Force identical timestamps and IDs whose lexical order conflicts with insertion order.
const fixedAt='2026-01-01T10:00:00.000Z';
const revise=sql.prepare('UPDATE office_messages SET at=?,id=? WHERE id=?');
revise.run(fixedAt,'zz-question',a.messageId);revise.run(fixedAt,'aa-answer',b.messageId);
snap=await office();
assert.deepEqual(snap.messages.map(m=>[m.id,m.text,m.role,m.stage,m.reportStatus]),[
 ['aa-answer',reply.detail,'bit','meeting','running'],['zz-question',assignment.detail,'noks','meeting','running']
]);
assert.deepEqual((await office()).messages,snap.messages); // polling is read-only
assert.deepEqual(snap.workers.filter(w=>w.jobId===id).map(w=>w.role).sort(),['arnold','bit','noks']);
await bridge('report',{...reply,stage:'review',status:'done',detail:'Черговість перевірено.',requestId:'review-result'});
assert.equal((await office()).messages[0].reportStatus,'done');
await bridge('finish',{id,status:'done',detail:'Нараду завершено.'});
snap=await office();
assert.equal(snap.jobs[0].status,'done');
assert(snap.workers.every(w=>w.status==='idle'&&w.jobId===null));
assert.deepEqual([snap.messages[0].stage,snap.messages[0].reportStatus],['review','done']);
await bridge('report',{...assignment,requestId:'late'},409);
// Individual ownership must remain unchanged when team conferences are enabled.
const individual=(await run('/api/jobs',{role:'bit',requestId:'individual-02',title:'Окрема перевірка'},owner,201)).job.id;
await bridge('claim',{id:individual});
assert.equal((await office()).workers.find(w=>w.role==='bit').stage,'work');
await bridge('report',{...assignment,id:individual,requestId:'wrong-worker'},403);
console.log('PASS conference server: team starts in meeting, no fabricated reports, authenticated write boundary, role/stage/outcome, retry idempotence & conflict, same-ms causal order, stable reload, final release, solo-role isolation.');
