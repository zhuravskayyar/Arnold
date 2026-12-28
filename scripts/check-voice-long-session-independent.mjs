// Independent local regression: a visitor outlasts several pre-rendered scenes.
// Synthetic database/metadata and fake storage; no uploads, no private text.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {compileScene,tickRp,rpStatus} from '../worker/rp.js';
import {voiceQueue} from '../worker/voice.js';
const sql=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&!f.startsWith('0003')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){return{bind(...params){const p=sql.prepare(q);return{async first(){return p.get(...params)??null},async all(){return {results:p.all(...params)}},exec(){return /^\s*(SELECT|WITH)/i.test(q)?{results:p.all(...params)}:{meta:{changes:Number(p.run(...params).changes)}}}}}}},async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(s=>s.exec());sql.exec('COMMIT');return result}catch(error){sql.exec('ROLLBACK');throw error}}};
const entries=new Map();
const bucket={async put(){throw Error('Local test is read-only storage')},async get(){return null},async head(key){return entries.has(key)?{key,size:entries.get(key)}:null},async list({prefix,limit=1000,cursor='0'}){const all=[...entries].filter(([key])=>key.startsWith(prefix)),i=Number(cursor),slice=all.slice(i,i+limit);return {objects:slice.map(([key,size])=>({key,size})),truncated:i+slice.length<all.length,cursor:String(i+slice.length)}}};
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),bytesHash=hash('test audio fixture');
const base=Date.now()-400000;
function scene(id,priority,ready=5,broken=null){
 const v=compileScene({topic:'Тест сцени '+id,lines:Array.from({length:5},(_,i)=>({role:i%2?'bit':'noks',text:'Локальний тест '+id+' / '+i}))});
 sql.prepare('INSERT INTO rp_scenes(id,topic,payload,roles,created_at,duration_ms,priority) VALUES(?,?,?,?,?,?,?)').run(id,v.topic,JSON.stringify(v.lines),','+v.roles.join(',')+',',base,v.duration,priority);
 for(let i=0;i<ready;i++){
 const l=v.lines[i],voiceId='gpt:'+id+':'+i,key='hq-voice/'+voiceId+'/'+bytesHash+'.mp3';
 const validSize=640;entries.set(key,validSize);
 if(i===0&&broken==='missing')entries.delete(key);
 if(i===0&&broken==='wrong-size')entries.set(key,validSize-1);
 const srcHash=i===0&&broken==='hash'?'0'.repeat(64):hash(JSON.stringify([l.role,l.text]));
 sql.prepare('INSERT INTO voice_clips(id,object_key,duration_ms,size_bytes,sha256,source_sha256,created_at) VALUES(?,?,?,?,?,?,?)').run(voiceId,key,i===0&&broken==='too-long'?l.duration+1:1900,validSize,bytesHash,srcHash,i===0&&broken==='late'?Date.now()+3_600_000:base);
 }return v;
}
const defectiveIds=['top-unvoiced','top-partial','top-missing','top-wrong-size','top-stale','top-long','top-late'];
scene(defectiveIds[0],10,0);
scene(defectiveIds[1],9,4);
scene(defectiveIds[2],8,5,'missing');
scene(defectiveIds[3],7,5,'wrong-size');
scene(defectiveIds[4],6,5,'hash');
scene(defectiveIds[5],5,5,'too-long');
scene(defectiveIds[6],5,5,'late');
const fullyReady=Array.from({length:8},(_,i)=>'ready-'+i);
for(let i=0;i<fullyReady.length;i++)scene(fullyReady[i],4);
let now=Date.now(),presented=[],voiceCount=0;
for(let i=0;i<fullyReady.length;i++){
 const snap=await tickRp(db,now,true,bucket),current=snap.scenes.at(-1);
 assert(fullyReady.includes(current.id),'unready dialogue scheduled first: '+current.id);
 assert(!presented.includes(current.id),'repeat scene '+current.id);
 assert(current.lines.every(l=>l.voiceId&&l.voiceDurationMs>0),'scene not fully voiced: '+current.id);
 assert.equal(current.voiceVerifiedNow,true,'freshly reserved ready scene verified against R2');
 presented.push(current.id);voiceCount+=current.lines.length;
 const stable=await tickRp(db,now+3000,true,bucket);
 assert.equal(stable.scenes.at(-1).id,current.id,'pre-start scheduling must remain stable');
 assert.equal(stable.scenes.at(-1).startsAt,current.startsAt);
 now=current.endsAt+1;
}
// Complete exhaustion must either give an explicit waiting state or continue
// with intentional text (separately labelled), rather than fabricate MP3.
const missing=await voiceQueue(db,bucket,120,'rp',now);
assert(missing.items.some(x=>x.id==='gpt:top-unvoiced:0'),'future unvoiced scene may still be generated');
// A producer may catch up during the bounded refill grace. The deadline must
// survive reload/poll and then permit a new ready scene immediately.
const wait=await tickRp(db,now,true,bucket);
const oldDeadline=wait.voiceWaitingUntil;
assert(Number.isFinite(oldDeadline)&&oldDeadline>now,'producer wait announced');
assert(wait.scenes.at(-1)?.endsAt<=now,'no text-only scene prematurely started');
const waitingAgain=await tickRp(db,now+3000,true,bucket);
assert.equal(waitingAgain.voiceWaitingUntil,oldDeadline,'poll cannot extend refill grace');
scene('ready-refilled',1);
const refilled=await tickRp(db,now+4000,true,bucket);
assert.equal(refilled.scenes.at(-1).id,'ready-refilled');
assert(refilled.scenes.at(-1).lines.every(l=>l.voiceId));
assert.equal(refilled.voiceWaitingUntil,null);
now=refilled.scenes.at(-1).endsAt+1;
const empty=await tickRp(db,now,true,bucket);
assert(empty.voiceWaitingUntil>now);
const fallback=await tickRp(db,empty.voiceWaitingUntil+1,true,bucket);
assert(defectiveIds.includes(fallback.scenes.at(-1).id),'text fallback needs actual pending scene');
assert(fallback.scenes.at(-1).lines.some(l=>!l.voiceId),'fallback scene must not synthesize nonexistent metadata');
assert.equal(fallback.scenes.at(-1).voiceMode,'text-only');
console.log(JSON.stringify({ok:true,voicedScenes:presented.length,realClipMetadata:voiceCount,sameSceneReservations:presented.length,minutesSimulated:+((now-Date.now())/60000).toFixed(2),remainingPending:(await rpStatus(db)).queued,fixture:'local synthetic storage'}));
