// SQLite and the actual additive migration. Test series ordering even if later
// speech files are ready first. Local synthetic records only, no live writes.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../worker/api.js';
import {compileScene,tickRp,seedScenes,rpStatus} from '../worker/rp.js';
import {selectReadyRpScene} from '../worker/voice.js';
const NativeDate=Date;let clock=NativeDate.now()+3600000;
globalThis.Date=class extends NativeDate{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}};
const sql=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&!f.startsWith('0003')&&!f.startsWith('0006')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return {bind(...args){const s=sql.prepare(q);return {async first(){return s.get(...args)??null},async all(){return {results:s.all(...args)}},exec(){return /^\s*(SELECT|WITH)/i.test(q)?{results:s.all(...args)}:{meta:{changes:Number(s.run(...args).changes)}}}}}}},async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sql.exec('COMMIT');return result}catch(error){sql.exec('ROLLBACK');throw error}}};
const entries=new Map();const bucket={async put(){throw Error('No upload in local QA')},async get(){return null},async head(key){return entries.has(key)?{key,size:entries.get(key)}:null},async list({prefix,limit=1000,cursor='0'}){const all=[...entries].filter(([key])=>key.startsWith(prefix)),i=+cursor,slice=all.slice(i,i+limit);return {objects:slice.map(([key,size])=>({key,size})),truncated:i+slice.length<all.length,cursor:String(i+slice.length)}}};
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),bytesHash=hash('metadata fixture');
const all=Array.from({length:3},(_,i)=>({topic:'Тест арки · '+(i+1)+'/3',lines:Array.from({length:5},(_,j)=>({role:j%2?'bit':'noks',text:j===0&&i>0?'Ми вже завершили етап '+i+'. Тепер нове питання.':'Локальний сюжет '+i+' '+j})),arcKey:'causal-independent',episodeIndex:i+1,episodeCount:3}));
all.slice(1).forEach(s=>s.recap=s.lines[0].text);
const ordinary={topic:'Самостійна сцена',lines:Array.from({length:5},(_,j)=>({role:j%2?'bit':'noks',text:'Окрема розмова '+j}))};
// Install legacy ordinary row before applying actual migration.
const v=compileScene(ordinary);sql.prepare('INSERT INTO rp_scenes(id,topic,payload,roles,created_at,duration_ms,priority) VALUES(?,?,?,?,?,?,?)').run('legacy',v.topic,JSON.stringify(v.lines),','+v.roles.join(',')+',',clock-10,v.duration,1);
const old=sql.prepare('SELECT * FROM rp_scenes WHERE id=?').get('legacy');
const mig=readdirSync('drizzle').find(f=>f.startsWith('0006')&&f.endsWith('.sql'));assert(mig,'actual additive schema migration missing');sql.exec(readFileSync('drizzle/'+mig,'utf8'));
const retained=sql.prepare('SELECT * FROM rp_scenes WHERE id=?').get('legacy');for(const k of Object.keys(old))assert.deepEqual(retained[k],old[k],'migration must preserve legacy row '+k);
const seeded=await seedScenes(db,all,9);assert.equal(seeded.inserted,3);
assert.equal((await seedScenes(db,all,9)).inserted,0,'retry of identical whole series idempotent');
const rows=all.map(s=>sql.prepare('SELECT * FROM rp_scenes WHERE topic=?').get(s.topic));
assert(rows.every(Boolean));
async function invalid(scenes){await assert.rejects(async()=>seedScenes(db,scenes),undefined,'malformed/partial arc must not seed');assert.equal((await rpStatus(db)).total,4);}
await invalid([all[1]]);await invalid([{...all[0],arcKey:'duplicate-episode'}, {...all[0],arcKey:'duplicate-episode'}]);await invalid(all.map(s=>({...s,arcKey:'bad-recap',recap:s.episodeIndex===2?'wrong recap':s.recap})));
function ready(row){
 const lines=JSON.parse(row.payload);
 for(let i=0;i<lines.length;i++){
  const l=lines[i],id='gpt:'+row.id+':'+i,key='hq-voice/'+id+'/'+bytesHash+'.mp3';
  const size=320;entries.set(key,size);
  sql.prepare('INSERT INTO voice_clips(id,object_key,duration_ms,size_bytes,sha256,source_sha256,created_at) VALUES(?,?,?,?,?,?,?)').run(id,key,1600,size,bytesHash,hash(JSON.stringify([l.role,l.text])),clock-1);
 }
}
// Episode two and three clips arrive before one. They may not jump order.
ready(rows[1]);ready(rows[2]);ready(retained);
assert.equal(await selectReadyRpScene(db,bucket,clock),'legacy');
let snap=await tickRp(db,clock,true,bucket),scene=snap.scenes.at(-1);assert.equal(scene.id,'legacy');
clock=scene.endsAt+1;assert.equal(await selectReadyRpScene(db,bucket,clock),null,'later ready episodes blocked by pending first');
const wait=await tickRp(db,clock,true,bucket);assert(wait.voiceWaitingUntil>clock);
clock=wait.voiceWaitingUntil+1;snap=await tickRp(db,clock,true,bucket);scene=snap.scenes.at(-1);
assert.equal(scene.id,rows[0].id,'unvoiced first episode starts text fallback before ready successor');
assert.equal(scene.voiceMode,'text-only');
const firstStable=await tickRp(db,clock+2000,true,bucket);assert.equal(firstStable.scenes.at(-1).id,scene.id);assert.equal(firstStable.scenes.at(-1).startsAt,scene.startsAt);
// A real report interrupts the scene, without reordering or replay.
// The next episode supplies the already-authored recap.
clock=scene.startsAt+1500;
const owner={'oai-authenticated-user-id':'owner','Origin':'https://hq.example'};
async function run(path,body,headers={},status=200){const req=new Request('https://hq.example'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});const res=await api(req,{DB:db}),j=await res.json();assert.equal(res.status,status,JSON.stringify(j));return j;}
const job=(await run('/api/jobs',{role:'arnold',requestId:'arc-order-live',title:'Тест переривання арки',project:'QA'},owner,201)).job.id;
await run('/api/bridge',{action:'claim',id:job});
assert.equal(sql.prepare('SELECT ends_at FROM rp_scenes WHERE id=?').get(scene.id).ends_at,clock);
clock+=19999;snap=await tickRp(db,clock,true,bucket);assert.equal(snap.rpAllowed,false);
clock+=2;snap=await tickRp(db,clock,true,bucket);scene=snap.scenes.at(-1);
assert.equal(scene.id,rows[1].id);assert.equal(scene.lines[0].text,all[1].recap);assert.equal(scene.voiceVerifiedNow,true);
const refresh=await tickRp(db,clock+4000,true,bucket);assert.equal(refresh.scenes.at(-1).id,scene.id);assert.equal(refresh.scenes.at(-1).startsAt,scene.startsAt);
clock=scene.endsAt-1;snap=await tickRp(db,clock,true,bucket);assert.equal(snap.scenes.at(-1).id,scene.id,'elapsed deadline must not be bypassed');
clock+=2;snap=await tickRp(db,clock,true,bucket);scene=snap.scenes.at(-1);assert.equal(scene.id,rows[2].id);assert.equal(scene.lines[0].text,all[2].recap);assert.equal(scene.voiceVerifiedNow,true);
assert.equal((await rpStatus(db)).queued,0);assert.equal(sql.prepare('SELECT count(*) n FROM office_messages').get().n,0,'RP must never create actual work reports');
console.log(JSON.stringify({ok:true,previousMigrationFieldsPreserved:Object.keys(old).length,episodes:3,readyOutOfOrderPrevented:2,interruptedRecap:true,refreshStable:true}));
