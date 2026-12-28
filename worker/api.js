import {seedScenes,rpStatus,tickRp} from './rp.js';
import {interruptRpForRealEvent} from './rp-gate.js';
import {VoiceFault,voiceQueue,voiceUpload,voiceGet,voiceFinalize,addVoiceMetadata} from './voice.js';
// Private Site dispatch establishes visitor identity OR non-user service access.
// Keep this endpoint owner-private. Never trust an identity or role supplied in JSON.
const ROLES = new Set(['mira','taras','leia','noks','bit','sova','arnold']);
const REPORT_STATES = new Set(['running','done','needs_attention','failed']);
const STAGES = new Set(['meeting','work','review']);
const FINISH_STATES = new Set(['done','needs_attention','failed']);
const JOB_FIELDS = 'id,role,title,description,project,status,created_at AS createdAt,updated_at AS updatedAt,detail';
const WORKER_FIELDS = 'role,status,detail,updated_at AS updatedAt,stage,job_id AS jobId';
const MESSAGE_FIELDS = 'id,job_id AS jobId,role,text,at,stage,report_status AS reportStatus';
const ARTIFACT_FIELDS = 'id,job_id AS jobId,role,title,url,at';
const BODY_LIMIT=32768, MAX_ARTIFACTS=16;
class ApiFault extends Error {
  constructor(status,code,message) {super(message);this.status=status;this.code=code;}
}
const fault=(status,code,message)=>{throw new ApiFault(status,code,message);};
const bad=(message)=>fault(400,'invalid_input',message);
const response=(payload,status=200,extra={})=>new Response(JSON.stringify(payload),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private',
  'X-Content-Type-Options':'nosniff',...extra
}});
const stm=(db,sql,...params)=>db.prepare(sql).bind(...params);
const uuid=()=>crypto.randomUUID();
const iso=()=>new Date().toISOString();
const changed=r=>Number(r?.meta?.changes||0);
const WORK_VOICE_WAIT_MS=12000,workVoiceSchemaCache=new WeakSet();
async function workVoiceSchema(db){
 if(workVoiceSchemaCache.has(db))return true;
 try{
  await stm(db,'SELECT voice_wait_until FROM office_messages LIMIT 0').all();
  workVoiceSchemaCache.add(db);return true;
 }catch(error){
  if(/no such column:\s*(?:\w+\.)?voice_wait_until\b/i.test([error?.message,error?.cause?.message].join(' ')))return false;
  throw error;
 }
}
function workVoiceExpected(b){
 if(b.voiceExpected!==undefined&&typeof b.voiceExpected!=='boolean')bad('Позначка очікуваної озвучки має бути логічним значенням.');
 return b.voiceExpected===true;
}
function ownerId(request) {
  const id=request.headers.get('oai-authenticated-user-id');
  if(id===null)return null;
  if(!id||id.length>512||!id.trim())fault(401,'identity_required','Потрібно увійти у свій обліковий запис.');
  return id;
}
function browserContext(req) {
  return ['origin','referer','sec-fetch-mode','sec-fetch-site','sec-fetch-dest','sec-fetch-user'].some(h=>req.headers.has(h));
}
function requireOwner(req) {
  const id=ownerId(req);
  if(!id)fault(401,'identity_required','Ця дія доступна лише після входу до штабу.');
  const origin=req.headers.get('Origin');
  if(origin!==null&&origin!==new URL(req.url).origin)fault(403,'origin_not_allowed','Дія з іншого сайту заборонена.');
  const ref=req.headers.get('Referer');
  if(ref!==null){let refOrigin;try{refOrigin=new URL(ref).origin;}catch{refOrigin='';}if(refOrigin!==new URL(req.url).origin)fault(403,'origin_not_allowed','Дія з іншого сайту заборонена.');}
  const site=req.headers.get('Sec-Fetch-Site');
  if(site==='cross-site')fault(403,'origin_not_allowed','Дія з іншого сайту заборонена.');
  return id;
}
function requireService(req) {
  // Hosted private dispatch validates and consumes the service bearer. A signed-in
  // visitor or any browser-originated request cannot invoke the bridge.
  if(ownerId(req)!==null||req.headers.has('oai-authenticated-user-email')||
     req.headers.has('oai-authenticated-user-full-name')||browserContext(req))
    fault(403,'bridge_service_only','Ця операція доступна лише службовому виконавцю.');
}
function checkFields(body,allowed) {
  for(const key of Object.keys(body))if(!allowed.includes(key))bad('Непідтримуване поле: '+String(key).slice(0,40));
}
async function bodyJson(req) {
  if(req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')
    fault(415,'json_required','Дані потрібно передати у форматі JSON.');
  const len=Number(req.headers.get('Content-Length'));
  if(Number.isFinite(len)&&len>BODY_LIMIT)fault(413,'body_too_large','Забагато даних у запиті.');
  if(!req.body)bad('Відсутній вміст запиту.');
  const reader=req.body.getReader();const parts=[];let total=0;
  try {
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>BODY_LIMIT){reader.cancel().catch(()=>{});fault(413,'body_too_large','Забагато даних у запиті.');}parts.push(value);}
  } finally {reader.releaseLock();}
  const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{bad('Не вдалося прочитати JSON.');}
  if(!body||typeof body!=='object'||Array.isArray(body))bad('Потрібен один об’єкт JSON.');
  return body;
}
function field(val,name,max,{optional=false}={}) {
  if(optional&&(val===undefined||val===null))return '';
  if(typeof val!=='string')bad('Поле «'+name+'» має бути текстом.');
  if(val.length>max)bad('Поле «'+name+'» завелике (до '+max+' символів).');
  const s=val.trim();
  if(!optional&&!s)bad('Заповни поле «'+name+'».');
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(s))bad('Некоректні символи у полі «'+name+'».');
  return s;
}
function role(val){if(!ROLES.has(val))bad('Невідома роль виконавця.');return val;}
function key(val) {const s=field(val,'ключ запиту',160);if(!/^[A-Za-z0-9._:-]+$/.test(s))bad('Некоректний ключ запиту.');return s;}
function idField(val){const s=field(val,'ідентифікатор завдання',36);if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s))bad('Некоректний ідентифікатор завдання.');return s;}
function artifact(v) {
  if(!v||typeof v!=='object'||Array.isArray(v))bad('Некоректний результат роботи.');
  checkFields(v,['role','title','url']);const title=field(v.title,'назва матеріалу',180);
  const raw=field(v.url,'посилання',2048); let url;
  try{const u=new URL(raw);if(u.protocol==='https:'&&u.hostname&&!u.username&&!u.password)url=u.href;}catch{}
  if(!url||url.length>2048)bad('Для результату потрібне дійсне HTTPS-посилання.');
  return {role:role(v.role),title,url};
}
const getJob=(db,id)=>stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs WHERE id=?',id).first();
const notActive=()=>fault(409,'job_not_running','Доручення не виконується або вже завершилося.');
// This is a private, explicitly reported observation, not a proxy or a live feed.
// A reporter may only submit its task's public page with secrets already removed.
const MONITOR_RECENT_MS=2*60*1000, MONITOR_LAST_MS=30*60*1000;
function monitorURL(value) {
  const raw=field(value,'посилання на сторінку',4096);
  let u;try{u=new URL(raw);}catch{bad('Некоректна адреса сторінки.');}
  const host=u.hostname.toLowerCase().replace(/\.$/,'');
  if(u.protocol!=='https:'||u.port||u.username||u.password||!host.includes('.')||
    !/^[a-z0-9.-]+$/.test(host)||/^\d+(?:\.\d+){3}$/.test(host)||
    /(?:^|\.)(?:localhost|local|internal|localdomain|test|invalid|lan|home|onion)$/.test(host))
    bad('Монітор підтримує тільки звичайні публічні HTTPS-сторінки.');
  let path;try{path=decodeURIComponent(u.pathname);}catch{bad('Некоректний шлях сторінки.');}
  // Do not store sensitive routes, account URLs or credential-like path segments.
  if(/(?:^|\/)(?:login|signin|sign-in|oauth2?|auth|authorize|callback|password|reset|token|session|inbox|mail|billing|checkout|settings|account)(?:\/|$)/i.test(path)||
     /[?&#@\\\u0000-\u001f]/u.test(path)||path.split('/').some(s=>s.length>75||/^[a-z0-9_-]{32,}$/i.test(s)))
    bad('Приватні сторінки та секретні посилання не передаються на монітор.');
  u.search='';u.hash='';u.hostname=host;
  if(u.href.length>1500)bad('Посилання на сторінку задовге.');
  return u.href;
}
function monitorPicture(value) {
  if(value===undefined||value===null||value==='')return null;
  if(typeof value!=='string'||value.length>24576)bad('Завеликий кадр монітора (до 24 КіБ у data URL).');
  const m=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!m||m[2].length%4!==0)bad('Кадр має бути вбудованим PNG або JPEG.');
  let bin;try{bin=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));}catch{bad('Некоректний кадр монітора.');}
  const v=new DataView(bin.buffer); let w=0,h=0;
  if(m[1]==='png'&&bin.length>=45&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&v.getUint32(8)===13&&v.getUint32(12)===0x49484452) {
    w=v.getUint32(16);h=v.getUint32(20);
    let at=8,foundData=false,ended=false;
    while(at+12<=bin.length){const n=v.getUint32(at),k=v.getUint32(at+4);
      if(n>bin.length-at-12)break;
      if([0x65584966,0x74455874,0x69545874,0x7a545874].includes(k))bad('Очисти метадані знімка.');
      if(k===0x49444154&&n>0)foundData=true;
      at+=n+12;if(k===0x49454e44){ended=n===0&&at===bin.length;break;}
    }
    if(!foundData||!ended)bad('Некоректні дані PNG.');
  } else if(m[1]==='jpeg'&&bin.length>15&&v.getUint16(0)===0xffd8&&v.getUint16(bin.length-2)===0xffd9) {
    for(let i=2;i+4<bin.length;){if(bin[i++]!==255)break;while(bin[i]===255)i++;const marker=bin[i++];if(marker===0xda||marker===0xd9)break;
      if(i+2>bin.length)break;const n=v.getUint16(i);if(n<2||n>bin.length-i)break;
      if([0xe1,0xed,0xfe].includes(marker))bad('Очисти метадані знімка.');
      if([0xc0,0xc1,0xc2].includes(marker)&&n>=8){h=v.getUint16(i+3);w=v.getUint16(i+5);}
      i+=n;
    }
  }
  if(!w||!h||w>1280||h>960)bad('Некоректний формат або розмір кадру (максимум 1280×960).');
  return value;
}
const MONITOR_SELECT=`SELECT m.job_id AS jobId,m.role,m.title,m.url,m.summary,m.screenshot,m.observed_at AS observedAt,
  CASE WHEN j.status='running' AND m.observed_at>=? THEN 'recent' ELSE 'last' END AS state
  FROM office_monitor m JOIN office_jobs j ON j.id=m.job_id
  WHERE m.slot=1 AND m.observed_at>=? AND (j.status='running' OR NOT EXISTS(SELECT 1 FROM office_jobs WHERE status='running')) LIMIT 1`;
async function monitorReport(db,b,clear=false) {
  checkFields(b,clear?['action','id','role','requestId']:['action','id','role','requestId','url','title','summary','screenshot']);
  const id=idField(b.id),r=role(b.role),rid=b.requestId===undefined?uuid():key(b.requestId),op=uuid(),now=iso();
  const url=clear?'':monitorURL(b.url),title=clear?'':field(b.title,'назва сторінки',160),summary=clear?'':field(b.summary,'опис сторінки',320,{optional:true}),picture=clear?null:monitorPicture(b.screenshot);
  const bytes=new TextEncoder().encode(JSON.stringify([b.action,url,title,summary,picture]));
  const fp=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const args=[
    stm(db,`INSERT INTO office_monitor_receipts(job_id,role,request_id,op,fingerprint,at)
      SELECT j.id,?,?,?,?,? FROM office_jobs j WHERE j.id=? AND j.status='running'
      AND (j.role=? OR j.role='arnold')
      AND EXISTS(SELECT 1 FROM office_workers w WHERE w.role=? AND w.job_id=j.id AND w.status='running')
      ON CONFLICT(job_id,role,request_id) DO NOTHING`,r,rid,op,fp,now,id,r,r),
    clear?stm(db,`DELETE FROM office_monitor WHERE slot=1 AND job_id=? AND (role=? OR ?='arnold')
      AND EXISTS(SELECT 1 FROM office_monitor_receipts WHERE op=? AND job_id=? AND role=? AND request_id=?)`,
      id,r,r,op,id,r,rid):
    stm(db,`INSERT INTO office_monitor(slot,job_id,role,title,url,summary,screenshot,observed_at)
      SELECT 1,job_id,role,?,?,?,?,at FROM office_monitor_receipts WHERE job_id=? AND role=? AND request_id=? AND op=?
      ON CONFLICT(slot) DO UPDATE SET job_id=excluded.job_id,role=excluded.role,title=excluded.title,url=excluded.url,
      summary=excluded.summary,screenshot=excluded.screenshot,observed_at=excluded.observed_at`,title,url,summary,picture,id,r,rid,op),
    stm(db,`SELECT j.status,j.role,EXISTS(SELECT 1 FROM office_workers w WHERE w.role=? AND w.job_id=j.id AND w.status='running') AS assigned FROM office_jobs j WHERE j.id=?`,r,id),
    stm(db,'SELECT fingerprint,at FROM office_monitor_receipts WHERE job_id=? AND role=? AND request_id=?',id,r,rid),
    stm(db,`DELETE FROM office_monitor_receipts WHERE job_id IN(SELECT id FROM office_jobs WHERE status<>'running')`)
  ];
  const rr=await db.batch(args),job=rr[2].results[0],receipt=rr[3].results[0];
  if(!job)fault(404,'job_not_found','Доручення не знайдено.');
  if(job.status!=='running')notActive();
  if((job.role!==r&&job.role!=='arnold')||!job.assigned)fault(403,'role_not_assigned','Монітор доступний лише виконавцю, який працює над цим дорученням.');
  if(!changed(rr[0])&&receipt?.fingerprint!==fp)fault(409,'report_conflict','Цей ключ уже належить іншому кадру.');
  return response({ok:true,id,role:r,observedAt:receipt.at,replayed:!changed(rr[0]),cleared:clear});
}

async function office(db,voiceEnabled=false) {
  const now=Date.now(),waitSupported=await workVoiceSchema(db);
  const base=[
    stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs ORDER BY CASE status WHEN \'running\' THEN 0 WHEN \'queued\' THEN 1 ELSE 2 END, updated_at DESC,id DESC LIMIT 300'),
    stm(db,'SELECT '+WORKER_FIELDS+' FROM office_workers ORDER BY role'),
    // UUIDs have no temporal ordering; insertion order breaks ties between simultaneous turns.
    stm(db,'SELECT '+MESSAGE_FIELDS+(waitSupported?',voice_wait_until AS voiceWaitUntil':'')+' FROM office_messages ORDER BY at DESC,rowid DESC LIMIT 300'),
    stm(db,'SELECT '+ARTIFACT_FIELDS+' FROM office_artifacts ORDER BY at DESC,id DESC LIMIT 200'),
  ];
  let result;
  try {result=await db.batch([...base,stm(db,MONITOR_SELECT,new Date(now-MONITOR_RECENT_MS).toISOString(),new Date(now-MONITOR_LAST_MS).toISOString())]);}
  catch(e){
    // During a rolling D1 migration the old queue must never disappear with its optional display.
    if(!/no such table:\s*(?:main\.)?office_monitor\b/i.test([e?.message,e?.cause?.message].join(' ')))throw e;
    result=await db.batch(base);
  }
  const decorated=await addVoiceMetadata(db,result[2].results||[],x=>'work:'+x.id,{enabled:voiceEnabled});
  // Journal is immediate. The optional marker affects only client speech.
  // Expiry is absolute/immutable; repeated polling or report retries cannot
  // extend it. 'ready' means admitted audio metadata; GET verifies actual R2.
  const messages=decorated.map(m=>{
    const deadline=Number.isFinite(m.voiceWaitUntil)?m.voiceWaitUntil:null;
    return {...m,voiceWaitUntil:deadline,voiceState:m.voiceId?'ready':deadline===null?'none':voiceEnabled&&now<deadline?'pending':'unavailable'};
  });
  return response({jobs:result[0].results||[],workers:result[1].results||[],messages,artifacts:result[3].results||[],monitor:result[4]?.results?.[0]??null,now:new Date(now).toISOString()});
}
async function enqueue(db,owner,b) {
  checkFields(b,['role','title','description','project','requestId']);
  const requestId=key(b.requestId), title=field(b.title,'назва',160),
    description=field(b.description,'опис',5000,{optional:true}), project=field(b.project,'проєкт',100,{optional:true}),
    assigned=role(b.role);
  const id=uuid(), now=iso();
  const result=await db.batch([
    stm(db,`INSERT INTO office_jobs(id,owner_id,request_id,role,title,description,project,status,created_at,updated_at,detail,operation_id)
      VALUES (?,?,?,?,?,?,?,'queued',?,?,?,?) ON CONFLICT(owner_id,request_id) DO NOTHING`,
      id,owner,requestId,assigned,title,description,project,now,now,'Очікує прийняття виконавцем.',uuid()),
    stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs WHERE owner_id=? AND request_id=?',owner,requestId),
  ]);
  const job=result[1].results?.[0];
  if(!job)fault(503,'queue_unavailable','Доручення не збережено. Спробуй ще раз із тим самим ключем.');
  if(job.role!==assigned||job.title!==title||job.description!==description||job.project!==project)
    fault(409,'request_id_conflict','Цей ключ уже належить іншому дорученню.');
  return response({ok:true,job},changed(result[0])?201:200);
}
async function cancel(db,owner,b) {
  checkFields(b,['id']);const id=idField(b.id),now=iso();
  const result=await db.batch([
    stm(db,`UPDATE office_jobs SET status='cancelled',updated_at=?,detail=?,operation_id=?
      WHERE id=? AND owner_id=? AND status='queued'`,now,'Скасовано власником до початку роботи.',uuid(),id,owner),
    stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs WHERE id=? AND owner_id=?',id,owner),
  ]);
  const job=result[1].results?.[0];
  if(!job)fault(404,'job_not_found','Доручення не знайдено.');
  if(!changed(result[0])&&job.status!=='cancelled')fault(409,'job_started','Скасувати можна лише доручення в черзі.');
  return response({ok:true,job});
}
async function bridgeList(db,b) {
  checkFields(b,['action']);
  const result=await db.batch([
    stm(db,'SELECT '+JOB_FIELDS+" FROM office_jobs WHERE status='queued' ORDER BY created_at,id LIMIT 100"),
    stm(db,'SELECT '+JOB_FIELDS+" FROM office_jobs WHERE status='running' ORDER BY updated_at DESC,id LIMIT 20"),
  ]);
  return response({ok:true,jobs:result[0].results||[],running:result[1].results||[],now:iso()});
}
async function claim(db,b) {
  checkFields(b,['action','id']);const id=idField(b.id),op=uuid(),now=iso(),detail='Доручення прийнято виконавцем; очікуємо звіту.';
  // A team job reserves the office; unrelated individual roles may run in parallel.
  // The write condition and worker assignment are in the same D1 transaction.
  const result=await db.batch([
    stm(db,`UPDATE office_jobs AS j SET status='running', updated_at=?,detail=?,operation_id=?
      WHERE id=? AND status='queued' AND NOT EXISTS (
       SELECT 1 FROM office_jobs r WHERE r.status='running' AND (r.role=j.role OR r.role='arnold' OR j.role='arnold'))`,now,detail,op,id),
    stm(db,`INSERT INTO office_workers(role,status,detail,updated_at,stage,job_id)
      SELECT role,'running',?,?,CASE WHEN role='arnold' THEN 'meeting' ELSE 'work' END,id FROM office_jobs WHERE id=? AND operation_id=? AND status='running'
      ON CONFLICT(role) DO UPDATE SET status=excluded.status,detail=excluded.detail,updated_at=excluded.updated_at,stage=excluded.stage,job_id=excluded.job_id`,detail,now,id,op),
    stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs WHERE id=?',id),
  ]);
  const job=result[2].results?.[0];
  if(!job)fault(404,'job_not_found','Доручення не знайдено.');
  if(!changed(result[0]))fault(409,'claim_unavailable','Доручення вже прийняте, завершене або цей виконавець зайнятий.');
  await interruptRpForRealEvent(db,now,id,op);
  return response({ok:true,job});
}
async function report(db,b) {
  checkFields(b,['action','id','role','status','detail','requestId','stage','voiceExpected']);
  const id=idField(b.id),r=role(b.role),state=b.status;
  if(!REPORT_STATES.has(state))bad('Некоректний стан звіту.');
  const stage=b.stage===undefined?'work':b.stage;if(!STAGES.has(stage))bad('Некоректний етап роботи.');
  const detail=field(b.detail,'звіт',2000), external=b.requestId===undefined?null:key(b.requestId);
  const expected=workVoiceExpected(b),waitSupported=await workVoiceSchema(db);
  const op=uuid(),now=iso(),mid=uuid(),voiceWaitUntil=expected&&waitSupported?Date.parse(now)+WORK_VOICE_WAIT_MS:null;
  const waitColumn=waitSupported?',voice_wait_until':'',waitValue=waitSupported?',?':'',waitParam=waitSupported?[voiceWaitUntil]:[];
  const results=await db.batch([
    stm(db,`UPDATE office_jobs AS j SET updated_at=?,detail=?,operation_id=?
      WHERE id=? AND status='running' AND (role=? OR role='arnold')
      AND NOT EXISTS (SELECT 1 FROM office_workers w WHERE w.role=? AND w.job_id IS NOT NULL AND w.job_id<>j.id)
      AND NOT EXISTS (SELECT 1 FROM office_messages m WHERE m.job_id=j.id AND m.role=? AND m.external_id=?)`,
      now,detail,op,id,r,r,r,external),
    stm(db,`INSERT INTO office_workers(role,status,detail,updated_at,stage,job_id)
      SELECT ?,?,?,?,?,id FROM office_jobs WHERE id=? AND operation_id=? AND status='running'
      ON CONFLICT(role) DO UPDATE SET status=excluded.status,detail=excluded.detail,updated_at=excluded.updated_at,stage=excluded.stage,job_id=excluded.job_id`,
      r,state,detail,now,stage,id,op),
    stm(db,`INSERT INTO office_messages(id,job_id,role,text,at,external_id,stage,report_status${waitColumn})
      SELECT ?,id,?,?,?,?,?,?${waitValue} FROM office_jobs WHERE id=? AND operation_id=? AND status='running'`,
      mid,r,detail,now,external,stage,state,...waitParam,id,op),
    stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs WHERE id=?',id),
    stm(db,`SELECT id,text,stage,report_status${waitSupported?',voice_wait_until AS voiceWaitUntil':''} FROM office_messages WHERE job_id=? AND role=? AND external_id=?`,id,r,external),
  ]);
  const job=results[3].results?.[0];
  if(!job)fault(404,'job_not_found','Доручення не знайдено.');
  if(!changed(results[0])) {
    if(job.status!=='running')notActive();
    if(job.role!==r&&job.role!=='arnold')fault(403,'role_not_assigned','Ця роль не призначена цьому дорученню.');
    const prior=results[4].results?.[0];
    if(external&&prior?.text===detail&&prior.stage===stage&&prior.report_status===state)return response({ok:true,job,replayed:true,messageId:prior.id,voiceWaitUntil:prior.voiceWaitUntil??null});
    fault(409,'report_conflict','Звіт не прийнято: зайнята роль або повторно використаний ключ.');
  }
  await interruptRpForRealEvent(db,now,id,op);
  return response({ok:true,job,messageId:mid,voiceWaitUntil});
}
async function finish(db,b) {
  checkFields(b,['action','id','status','detail','artifacts','voiceExpected']);
  const id=idField(b.id),state=b.status;
  if(!FINISH_STATES.has(state))bad('Некоректний підсумковий стан.');
  const detail=field(b.detail,'підсумок',3000),expected=workVoiceExpected(b);
  const raw=b.artifacts===undefined?[]:b.artifacts;
  if(!Array.isArray(raw)||raw.length>MAX_ARTIFACTS)bad('Не можна додати більше '+MAX_ARTIFACTS+' матеріалів за раз.');
  const list=raw.map(artifact);
  const existing=await getJob(db,id);
  if(!existing)fault(404,'job_not_found','Доручення не знайдено.');
  if(existing.status!=='running')notActive();
  if(list.some(x=>x.role!==existing.role&&existing.role!=='arnold'))fault(403,'role_not_assigned','Роль результату не належить дорученню.');
  const waitSupported=await workVoiceSchema(db);
  const op=uuid(),now=iso(),mid=uuid(),voiceWaitUntil=expected&&waitSupported?Date.parse(now)+WORK_VOICE_WAIT_MS:null;
  const waitColumn=waitSupported?',voice_wait_until':'',waitValue=waitSupported?',?':'',waitParam=waitSupported?[voiceWaitUntil]:[];
  const statements=[
    stm(db,`UPDATE office_jobs SET status=?,detail=?,updated_at=?,operation_id=? WHERE id=? AND status='running'`,state,detail,now,op,id),
    stm(db,`INSERT INTO office_messages(id,job_id,role,text,at,stage,report_status${waitColumn})
      SELECT ?,id,role,?,?,'review',status${waitValue} FROM office_jobs WHERE id=? AND operation_id=?`,mid,detail,now,...waitParam,id,op),
    stm(db,`UPDATE office_workers SET status='idle',detail=?,updated_at=?,stage=NULL,job_id=NULL
      WHERE job_id=? AND EXISTS (SELECT 1 FROM office_jobs WHERE id=? AND operation_id=?)`,'Нема активного доручення.',now,id,id,op),
  ];
  for(const a of list)statements.push(stm(db,`INSERT INTO office_artifacts(id,job_id,role,title,url,at)
    SELECT ?,id,?,?,?,? FROM office_jobs WHERE id=? AND operation_id=?
    ON CONFLICT(job_id,role,title,url) DO NOTHING`,uuid(),a.role,a.title,a.url,now,id,op));
  statements.push(stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs WHERE id=?',id));
  const result=await db.batch(statements);
  if(!changed(result[0]))notActive();
  await interruptRpForRealEvent(db,now,id,op);
  return response({ok:true,job:result.at(-1).results?.[0],messageId:mid,voiceWaitUntil});
}
// Only the private authenticated service may bridge a direct owner chat task.
async function startChat(db,b) {
  checkFields(b,['action','requestId','role','title','description','project']);
  const owner='service:verified-owner-chat', requestId=key(b.requestId), title=field(b.title,'назва',160),
    description=field(b.description,'опис',5000,{optional:true}), project=field(b.project,'проєкт',100,{optional:true}),
    assigned=role(b.role);
  const id=uuid(), op=uuid(), now=iso(), detail='Доручення з чату прийнято Арнольдом.';
  const result=await db.batch([
    stm(db,`INSERT INTO office_jobs(id,owner_id,request_id,role,title,description,project,status,created_at,updated_at,detail,operation_id)
      SELECT ?,?,?,?,?,?,?,'running',?,?,?,? WHERE NOT EXISTS (
      SELECT 1 FROM office_jobs r WHERE r.status='running' AND (r.role=? OR r.role='arnold' OR ?='arnold'))
      ON CONFLICT(owner_id,request_id) DO NOTHING`,id,owner,requestId,assigned,title,description,project,now,now,detail,op,assigned,assigned),
    stm(db,`INSERT INTO office_workers(role,status,detail,updated_at,stage,job_id)
      SELECT role,'running',?,?,'meeting',id FROM office_jobs WHERE id=? AND operation_id=? AND status='running'
      ON CONFLICT(role) DO UPDATE SET status=excluded.status,detail=excluded.detail,updated_at=excluded.updated_at,stage=excluded.stage,job_id=excluded.job_id`,detail,now,id,op),
    stm(db,'SELECT '+JOB_FIELDS+' FROM office_jobs WHERE owner_id=? AND request_id=?',owner,requestId),
  ]);
  const job=result[2].results?.[0];
  if(!job)fault(409,'office_busy','У штабі вже є активне доручення.');
  if(job.role!==assigned||job.title!==title||job.description!==description||job.project!==project)
    fault(409,'request_id_conflict','Цей ключ уже належить іншому дорученню.');
  if(changed(result[0]))await interruptRpForRealEvent(db,now,id,op);
  return response({ok:true,job},changed(result[0])?201:200);
}
const bridge=async(db,b,bucket)=>{
  switch(b.action){
    case 'list':return bridgeList(db,b);
    case 'voice_protocol':checkFields(b,['action']);return response({ok:true,workVoiceProtocol:await workVoiceSchema(db)?1:0,workVoiceWaitMs:WORK_VOICE_WAIT_MS});
    case 'voice_queue':checkFields(b,['action','limit','kind']);return response(await voiceQueue(db,bucket,b.limit===undefined?120:b.limit,b.kind===undefined?'all':b.kind));
    case 'voice_finalize':checkFields(b,['action']);return response(await voiceFinalize(db,bucket));
    case 'rp_status':checkFields(b,['action']);return response(await rpStatus(db));
    case 'rp_seed':{checkFields(b,['action','scenes','priority']);try{return response(await seedScenes(db,b.scenes,b.priority===undefined?0:b.priority));}catch(e){if(e?.message==='priority')bad('Пріоритет RP має бути цілим числом від 0 до 10.');if(['scene','line','participants','batch','arc'].includes(e?.message))bad('Некоректна RP-сцена або неповна сюжетна серія.');if(e?.message==='arc_conflict')fault(409,'arc_conflict','Ця сюжетна серія вже має інший зміст.');if(e?.message==='arc_schema')fault(503,'arc_schema_unavailable','Сюжетні серії тимчасово недоступні.');throw e;}}
    case 'start_chat':return startChat(db,b);
    case 'claim':return claim(db,b);
    case 'report':return report(db,b);
    case 'monitor_report':return monitorReport(db,b);
    case 'monitor_clear':return monitorReport(db,b,true);
    case 'finish':return finish(db,b);
    default:bad('Невідома службова операція.');
  }
};
export async function api(request,env) {
  const pathname=new URL(request.url).pathname;
  if(!pathname.startsWith('/api/'))return null;
  try{
    const upload=pathname==='/api/voice/upload',clip=!upload&&pathname.startsWith('/api/voice/');
    if(!upload&&!clip&&!['/api/office','/api/jobs','/api/jobs/cancel','/api/bridge','/api/rp/tick'].includes(pathname))
      fault(404,'not_found','Такої операції немає.');
    const methods=clip?['GET','HEAD']:pathname==='/api/office'?['GET']:['POST'];
    if(!methods.includes(request.method))return response({ok:false,code:'method_not_allowed',error:'Цей HTTP-метод не підтримується.'},405,{Allow:methods.join(', ')});
    let owner=null;
    if(pathname==='/api/jobs'||pathname==='/api/jobs/cancel'||pathname==='/api/rp/tick'||clip)owner=requireOwner(request);
    if(pathname==='/api/bridge'||upload)requireService(request);
    if(pathname==='/api/office'&&!ownerId(request)&&browserContext(request))fault(401,'identity_required','Увійди до приватного штабу.');
    const db=env?.DB,bucket=env?.BUCKET;
    if(!db?.prepare||!db?.batch)fault(503,'database_unavailable','Сховище штабу тимчасово недоступне.');
    if(upload)return await voiceUpload(request,db,bucket);
    if(clip){let id;try{id=decodeURIComponent(pathname.slice('/api/voice/'.length));}catch{bad('Некоректний ключ озвучки.');}return await voiceGet(request,db,bucket,id);}
    if(pathname==='/api/office')return await office(db,!!bucket);
    const b=await bodyJson(request);
    if(pathname==='/api/rp/tick'){checkFields(b,[]);return response(await tickRp(db,Date.now(),!!bucket,bucket));}
    if(pathname==='/api/jobs')return await enqueue(db,owner,b);
    if(pathname==='/api/jobs/cancel')return await cancel(db,owner,b);
    return await bridge(db,b,bucket);
  }catch(e){
    if(e instanceof ApiFault||e instanceof VoiceFault)return response({ok:false,code:e.code,error:e.message},e.status);
    // Do not leak statements, identifiers, connection details, or raw database errors.
    return response({ok:false,code:'office_unavailable',error:'Операцію не виконано через проблему зі сховищем. Спробуй пізніше.'},503);
  }
}
