import {rpHasSeries,RP_SERIES_ELIGIBLE} from './rp-series.js';
import {RP_REAL_WORK_RECENT,RP_CONTEXT_PRIORITY,rpWorkCutoff} from './rp-gate.js';
// Cached original speech only. This module never executes or calls a TTS model.
const VOICE_PREFIX='hq-voice/';
const VOICE_LIMIT=256*1024;
const VOICE_MAX_DURATION=240000;
const VOICE_MAX_CLIPS=1500,VOICE_MAX_BYTES=30*1024*1024;
const VOICE_ROLES=new Set(['mira','taras','leia','noks','bit','sova','arnold']);
const voiceSt=(db,q,...p)=>db.prepare(q).bind(...p);
export class VoiceFault extends Error{
 constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
const voiceFault=(status,code,message)=>{throw new VoiceFault(status,code,message)};
const voiceBad=(message)=>voiceFault(400,'invalid_voice',message);
function voiceBucket(bucket){
 if(!bucket?.put||!bucket?.get||!bucket?.head||!bucket?.list)voiceFault(503,'voice_storage_unavailable','Сховище озвучки тимчасово недоступне.');
 return bucket;
}
function voiceKey(id){
 if(typeof id!=='string'||id.length>112||!/^(?:gpt:[A-Za-z0-9._-]{1,96}:[0-8]|work:[A-Za-z0-9._-]{1,96})$/.test(id))voiceBad('Некоректний ключ озвучки.');
 return id;
}
const voiceObjKey=(id,hash)=>VOICE_PREFIX+id+'/'+hash+'.mp3';
const voiceValidMeta=v=>v&&Number.isInteger(v.duration_ms)&&v.duration_ms>=100&&v.duration_ms<=VOICE_MAX_DURATION&&
 Number.isInteger(v.size_bytes)&&v.size_bytes>0&&v.size_bytes<=VOICE_LIMIT&&
 typeof v.sha256==='string'&&/^[a-f0-9]{64}$/.test(v.sha256)&&v.object_key===voiceObjKey(v.id,v.sha256);
const voiceJson=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
}});
async function voiceSha(bytes){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function voiceSourceHash(role,text){return voiceSha(new TextEncoder().encode(JSON.stringify([role,text])));}
async function voiceSource(db,id){
 const parts=voiceKey(id).split(':');
 if(parts[0]==='work'){
  const row=(await voiceSt(db,'SELECT role,text FROM office_messages WHERE id=?',parts[1]).all()).results[0];
  return row&&VOICE_ROLES.has(row.role)&&typeof row.text==='string'?row:null;
 }
 const row=(await voiceSt(db,'SELECT payload FROM rp_scenes WHERE id=?',parts[1]).all()).results[0];
 if(!row)return null;
 const line=JSON.parse(row.payload)?.[Number(parts[2])];
 return line&&VOICE_ROLES.has(line.role)&&typeof line.text==='string'?line:null;
}
async function voiceMeta(db,id){
 return (await voiceSt(db,'SELECT id,object_key,duration_ms,size_bytes,sha256,source_sha256,created_at FROM voice_clips WHERE id=?',id).all()).results[0]||null;
}
function voiceMissingSchema(error){return /no such table:\s*(?:main\.)?voice_clips\b/i.test([error?.message,error?.cause?.message].join(' '))}
async function voiceMetadata(db,ids){
 const list=[...new Set(ids)];if(!list.length)return new Map();
 const chunks=[];for(let i=0;i<list.length;i+=75)chunks.push(list.slice(i,i+75));
 try{
  const result=await db.batch(chunks.map(a=>voiceSt(db,'SELECT id,object_key,duration_ms,size_bytes,sha256,source_sha256,created_at FROM voice_clips WHERE id IN ('+a.map(()=>'?').join(',')+')',...a)));
  return new Map(result.flatMap(r=>r.results||[]).filter(voiceValidMeta).map(r=>[r.id,r]));
 }catch(e){if(voiceMissingSchema(e))return new Map();throw e;}
}
// Only database-confirmed records, written after successful R2 upload, become
// presentable. /api/voice checks the actual object again immediately before use.
export async function addVoiceMetadata(db,items,idFor,{enabled=true,respectTiming=false,readyBefore=null}={}){
 if(!enabled||!items.length)return items;
 try{
  const map=await voiceMetadata(db,items.map(idFor));
  return await Promise.all(items.map(async (item,i)=>{
   const id=idFor(item,i),m=map.get(id),deadline=typeof readyBefore==='function'?readyBefore(item,i):readyBefore;
   // Do not introduce a newly uploaded clip into a conversation already on
   // the clock. A late attachment would force the player to seek mid-word.
   if(!m||(respectTiming&&m.duration_ms+250>Number(item.duration))||
      (Number.isFinite(deadline)&&(!Number.isFinite(m.created_at)||m.created_at>deadline))||
      m.source_sha256!==await voiceSourceHash(item.role,item.text))return item;
   return {...item,voiceId:id,voiceDurationMs:m.duration_ms,voiceReadyAt:m.created_at,voiceStartMs:0,voiceEndMs:m.duration_ms};
  }));
 }catch{return items;} // An optional voice cache cannot interrupt ordinary reports.
}
const VOICE_CANDIDATES=`WITH recent AS (
 SELECT id,role,text,at FROM office_messages WHERE at>=?
 ORDER BY at DESC,id DESC LIMIT 300
), candidates AS (
 SELECT 'work:'||id AS id,role,text,NULL AS planned_ms,'work' AS kind,
  0 AS kind_order,1 AS context_order,0 AS scene_priority,-CAST(strftime('%s',at) AS INTEGER) AS order_at,id AS scene_id,0 AS line_index
 FROM recent
 UNION ALL
 SELECT 'gpt:'||s.id||':'||j.key AS id,
  json_extract(j.value,'$.role') AS role,json_extract(j.value,'$.text') AS text,
  json_extract(j.value,'$.duration') AS planned_ms,'rp' AS kind,
  1 AS kind_order,${RP_CONTEXT_PRIORITY} AS context_order,s.priority AS scene_priority,s.created_at AS order_at,s.id AS scene_id,CAST(j.key AS INTEGER) AS line_index
 FROM rp_scenes s JOIN json_each(s.payload) j WHERE s.starts_at IS NULL
)`;
const voiceCandidateCols='c.id,c.role,c.text,c.planned_ms,c.kind,c.scene_priority,v.object_key,v.duration_ms,v.size_bytes,v.sha256,v.source_sha256';
function voicePlan(row){
 const ms=row.kind==='rp'&&Number.isFinite(row.planned_ms)?Number(row.planned_ms):Math.max(4100,Math.min(60000,2000+Array.from(row.text).length*48));
 return {id:row.id,role:row.role,text:row.text,kind:row.kind,durationMs:ms,plannedDurationMs:ms,...(row.kind==='rp'?{priority:Number(row.scene_priority)}:{})};
}
async function voiceObjectInventory(bucket){
 const objects=new Map();
 let cursor;
 do{
  const page=await bucket.list({prefix:VOICE_PREFIX,limit:1000,...(cursor?{cursor}:{})});
  for(const entry of page.objects||[])objects.set(entry.key,entry.size);
  if(!page.truncated)break;
  if(!page.cursor||page.cursor===cursor)throw Error('voice inventory incomplete');
  cursor=page.cursor;
 }while(true);
 return objects;
}
// Called only at the RP scheduler boundary. Prefer a completely playable
// pending conversation to a higher-priority one that would be mostly silent.
// Filtering metadata in SQL first avoids reading R2 on every browser tick.
// Actual object existence and source hashes are still checked before selection;
// corrupt/missing optional audio must never stall the authoritative RP clock.
export async function selectReadyRpScene(db,bucket,now,seriesEnabled=undefined){
 if(!bucket?.list)return null;
 try{
  const enabled=seriesEnabled===undefined?await rpHasSeries(db):seriesEnabled;
  const arcWhere=enabled?' AND '+RP_SERIES_ELIGIBLE:'',arcArgs=enabled?[now]:[];
  const q=`SELECT s.id,s.payload FROM rp_scenes s
   WHERE s.starts_at IS NULL${arcWhere}
   AND NOT EXISTS(SELECT 1 FROM rp_scenes a WHERE a.starts_at IS NOT NULL AND a.ends_at>?)
   AND NOT ${RP_REAL_WORK_RECENT}
   AND json_array_length(s.payload) BETWEEN 5 AND 9
   AND NOT EXISTS(
    SELECT 1 FROM json_each(s.payload) j
    LEFT JOIN voice_clips v ON v.id='gpt:'||s.id||':'||j.key
    WHERE v.id IS NULL OR v.duration_ms+250>json_extract(j.value,'$.duration') OR v.created_at>?
   )
   ORDER BY ${RP_CONTEXT_PRIORITY},s.priority DESC,s.created_at,s.id LIMIT 24 OFFSET ?`;
  let offset=0,inventory=null;
  for(;;){
   const cutoff=rpWorkCutoff(now);
   const rows=(await voiceSt(db,q,...arcArgs,now,cutoff,cutoff,now,offset).all()).results||[];
   if(!rows.length)return null;
   inventory??=await voiceObjectInventory(bucket);
   const candidates=rows.map(s=>({id:s.id,lines:JSON.parse(s.payload)}));
   const ids=candidates.flatMap(s=>s.lines.map((_,i)=>'gpt:'+s.id+':'+i));
   const metas=await voiceMetadata(db,ids);
   for(const s of candidates){
    let usable=true;
    for(let i=0;i<s.lines.length;i++){
     const l=s.lines[i],m=metas.get('gpt:'+s.id+':'+i);
     if(!m||m.duration_ms+250>Number(l.duration)||!Number.isFinite(m.created_at)||m.created_at>now||
       inventory.get(m.object_key)!==m.size_bytes||m.source_sha256!==await voiceSourceHash(l.role,l.text)){
      usable=false;break;
     }
    }
    if(usable)return s.id;
   }
   if(rows.length<24)return null;
   offset+=rows.length;
  }
 }catch{return null;}
}
export async function voiceQueue(db,bucket,limit=120,kind='all',now=Date.now()){
 voiceBucket(bucket);
 if(!Number.isInteger(limit)||limit<1||limit>120)voiceBad('Кількість реплік має бути від 1 до 120.');
 if(!['all','rp','work'].includes(kind))voiceBad('Невідомий тип реплік для озвучки.');
 const pick=kind==='all'?'':' AND c.kind=?';
 const recent=new Date(now-60*60000).toISOString(),params=kind==='all'?[recent]:[recent,kind];
 const base=VOICE_CANDIDATES+' SELECT '+voiceCandidateCols+' FROM candidates c LEFT JOIN voice_clips v ON c.id=v.id ';
 // Real work retains absolute precedence. RP matches tickRp: priority desc,
 // created_at/id deterministic FIFO, entire scene before the next scene's lines.
 const order=' ORDER BY c.kind_order,c.context_order,c.scene_priority DESC,c.order_at,c.scene_id,c.line_index,c.id';
 const items=[];let pageAt=0,inventory=null;
 // Keep chronological priority even when an already-voiced upcoming line
 // loses its R2 object. A lazily loaded listing is cheaper than N HEADs.
 while(items.length<limit){
  const rows=(await voiceSt(db,base+'WHERE 1=1'+pick+order+' LIMIT 120 OFFSET ?',...params,pageAt).all()).results;
  for(const row of rows){
   let missing=!voiceValidMeta(row);
   if(!missing){
    inventory??=await voiceObjectInventory(bucket);
    missing=inventory.get(row.object_key)!==row.size_bytes||row.source_sha256!==await voiceSourceHash(row.role,row.text);
   }
   if(missing){items.push(voicePlan(row));if(items.length===limit)break;}
  }
  if(rows.length<120)break;
  pageAt+=rows.length;
 }
 return {ok:true,items,count:items.length};
}
async function voiceBytes(req){
 const len=req.headers.get('Content-Length');
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>VOICE_LIMIT))
  voiceFault(413,'voice_too_large','Аудіофайл має бути не більшим за 256 КіБ.');
 const mime=req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
 if(mime!=='audio/mpeg')voiceFault(415,'mp3_required','Потрібний MP3-файл.');
 if(!req.body)voiceBad('Аудіофайл відсутній.');
 const reader=req.body.getReader(),parts=[];let total=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
   if(total>VOICE_LIMIT){reader.cancel().catch(()=>{});voiceFault(413,'voice_too_large','Аудіофайл має бути не більшим за 256 КіБ.');}parts.push(value);
  }
 }finally{reader.releaseLock()}
 if(!total||(len!==null&&total!==Number(len)))voiceBad('Некоректний розмір аудіофайлу.');
 const bytes=new Uint8Array(total);let at=0;for(const value of parts){bytes.set(value,at);at+=value.byteLength;}return bytes;
}
// Lightweight strict MPEG Layer III frame validation (CBR/VBR, v1/v2/v2.5;
// optional ID3 tags). Validate an actual duration, not arbitrary supplied bytes.
function voiceMp3Length(bytes){
 let at=0,frames=0,ms=0;
 // A LAME/FFmpeg Xing or Info frame carries seek metadata, not speech.
 // Exclude that single first frame so this clock matches the encoded MP3
 // duration reported by decoders/ffprobe (within one sample rounding).
 const len=bytes.length;
 const match=(i,a,b,c)=>bytes[i]===a&&bytes[i+1]===b&&bytes[i+2]===c;
 if(match(0,73,68,51)){
  if(len<10||bytes[3]<2||bytes[3]>4||[bytes[6],bytes[7],bytes[8],bytes[9]].some(x=>x>127))voiceBad('Некоректний заголовок MP3.');
  at=10+((bytes[6]<<21)|(bytes[7]<<14)|(bytes[8]<<7)|bytes[9]);
  if(bytes[3]===4&&(bytes[5]&16))at+=10;
 }
 const br1=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0];
 const br2=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160,0];
 const rates=[44100,48000,32000];
 while(at<len){
  if(len-at===128&&match(at,84,65,71)){at=len;break;}
  if(at+4>len||bytes[at]!==255||(bytes[at+1]&0xe0)!==0xe0)voiceBad('Аудіо не є коректним MP3.');
  const version=(bytes[at+1]>>3)&3,layer=(bytes[at+1]>>1)&3,freq=(bytes[at+2]>>2)&3,index=bytes[at+2]>>4;
  if(version===1||layer!==1||freq===3||index===0||index===15)voiceBad('Непідтримуваний формат MP3.');
  const rate=rates[freq]/(version===3?1:version===2?2:4),br=(version===3?br1:br2)[index];
  const frameSize=Math.floor((version===3?144000:72000)*br/rate)+((bytes[at+2]>>1)&1);
  if(frameSize<24||at+frameSize>len)voiceBad('Неповний кадр MP3.');
  const mono=(bytes[at+3]>>6)===3,crcBytes=(bytes[at+1]&1)===0?2:0,
   headerAt=at+4+crcBytes+(version===3?(mono?17:32):(mono?9:17));
  const tag=headerAt+4<=at+frameSize?String.fromCharCode(...bytes.slice(headerAt,headerAt+4)):'';
  const info=frames===0&&(tag==='Info'||tag==='Xing');
  if(!info)ms+=(version===3?1152:576)*1000/rate;
  frames++;at+=frameSize;
 }
 if(at!==len||frames<2||ms<80||ms>VOICE_MAX_DURATION+500)voiceBad('Некоректна тривалість MP3.');
 return ms;
}
export async function voiceUpload(req,db,bucket){
 voiceBucket(bucket);
 const id=voiceKey(req.headers.get('X-Voice-Key')),rawDuration=req.headers.get('X-Voice-Duration-MS');
 if(!rawDuration||!/^\d+$/.test(rawDuration))voiceBad('Потрібна тривалість у мілісекундах.');
 const suppliedDuration=Number(rawDuration);
 if(!Number.isInteger(suppliedDuration)||suppliedDuration<100||suppliedDuration>VOICE_MAX_DURATION)voiceBad('Некоректна тривалість озвучки.');
 const source=await voiceSource(db,id);
 if(!source)voiceFault(404,'voice_line_not_found','Такої репліки немає.');
 const bytes=await voiceBytes(req),duration=Math.round(voiceMp3Length(bytes));
 // Store measured encoded frame duration; the caller's ffprobe value is a
 // validation hint, not a clock. A percentage tolerance would accept many
 // hundreds of milliseconds of clipping in a longer report.
 if(Math.abs(duration-suppliedDuration)>120||duration<100||duration>VOICE_MAX_DURATION)
  voiceBad('Вказана тривалість не збігається з MP3.');
 const sha=await voiceSha(bytes),sourceSha=await voiceSourceHash(source.role,source.text),objectKey=voiceObjKey(id,sha);
 const prior=await voiceMeta(db,id);
 if(voiceValidMeta(prior)&&prior.source_sha256===sourceSha){
  const obj=await bucket.head(prior.object_key);
  if(obj?.size===prior.size_bytes){
   if(prior.sha256!==sha)voiceFault(409,'voice_exists','Озвучка цієї репліки вже збережена.');
   // Byte-identical retries keep the existing committed clip even when a
   // legacy uploader rounded the duration slightly differently.
   return voiceJson({ok:true,id,voiceId:id,durationMs:prior.duration_ms,sizeBytes:prior.size_bytes,replayed:true});
  }
 }
 // Immutable content-addressed R2 key prevents simultaneous writers from
 // mutating a clip already read by a visitor. The metadata is the commit.
 const obj=await bucket.head(objectKey);
 if(obj?.size!==bytes.byteLength){
  const inventory=await voiceObjectInventory(bucket),used=[...inventory.values()].reduce((sum,n)=>sum+Number(n||0),0);
  if(inventory.size+(inventory.has(objectKey)?0:1)>VOICE_MAX_CLIPS||used-Number(inventory.get(objectKey)||0)+bytes.byteLength>VOICE_MAX_BYTES)
   voiceFault(507,'voice_budget_exceeded','Озвучки досягли обмеження сховища. Уже збережені файли не видаляються автоматично.');
  await bucket.put(objectKey,bytes,{httpMetadata:{contentType:'audio/mpeg'},customMetadata:{voiceId:id,sha256:sha}});
 }
 if((await bucket.head(objectKey))?.size!==bytes.byteLength)
  voiceFault(503,'voice_storage_unavailable','Не вдалося перевірити збереження аудіо.');
 await db.batch([voiceSt(db,`INSERT INTO voice_clips(id,object_key,duration_ms,size_bytes,sha256,source_sha256,created_at)
  VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET object_key=excluded.object_key,duration_ms=excluded.duration_ms,
  size_bytes=excluded.size_bytes,sha256=excluded.sha256,source_sha256=excluded.source_sha256,created_at=excluded.created_at`,
  id,objectKey,duration,bytes.byteLength,sha,sourceSha,Date.now())]);
 return voiceJson({ok:true,id,voiceId:id,durationMs:duration,sizeBytes:bytes.byteLength,replayed:false},201);
}
function voiceRange(raw,size){
 if(raw===null)return null;
 const m=/^bytes=(\d*)-(\d*)$/i.exec(raw.trim());
 if(!m||(!m[1]&&!m[2]))return false;
 if(!m[1]){
  const n=Number(m[2]);if(!Number.isSafeInteger(n)||n<=0)return false;
  return {offset:Math.max(0,size-n),length:Math.min(size,n)};
 }
 const start=Number(m[1]),end=m[2]?Number(m[2]):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)return false;
 return {offset:start,length:Math.min(size-1,end)-start+1};
}
export async function voiceGet(req,db,bucket,id){
 voiceBucket(bucket);voiceKey(id);
 const m=await voiceMeta(db,id);
 if(!voiceValidMeta(m))voiceFault(404,'voice_not_found','Озвучка ще недоступна.');
 const source=await voiceSource(db,id);
 if(!source||m.source_sha256!==await voiceSourceHash(source.role,source.text))voiceFault(404,'voice_not_found','Озвучка ще недоступна.');
 const obj=await bucket.head(m.object_key);
 if(!obj||obj.size!==m.size_bytes)voiceFault(404,'voice_not_found','Озвучка ще недоступна.');
 const headers={'Content-Type':'audio/mpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin','Accept-Ranges':'bytes','ETag':'"'+m.sha256+'"'};
 const range=voiceRange(req.headers.get('Range'),m.size_bytes);
 if(range===false)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+m.size_bytes}});
 const status=range?206:200;
 headers['Content-Length']=String(range?range.length:m.size_bytes);
 if(range)headers['Content-Range']='bytes '+range.offset+'-'+(range.offset+range.length-1)+'/'+m.size_bytes;
 if(req.method==='HEAD')return new Response(null,{status,headers});
 const stream=await bucket.get(m.object_key,range?{range}:undefined);
 if(!stream?.body)voiceFault(404,'voice_not_found','Озвучка ще недоступна.');
 return new Response(stream.body,{status,headers});
}
export async function voiceFinalize(db,bucket){
 voiceBucket(bucket);
 const rows=(await voiceSt(db,'SELECT id,payload,duration_ms FROM rp_scenes WHERE starts_at IS NULL ORDER BY priority DESC,created_at,id').all()).results;
 if(!rows.length)return {ok:true,updated:0,scenes:[]};
 const scenes=rows.map(row=>({...row,lines:JSON.parse(row.payload)}));
 const ids=scenes.flatMap(s=>s.lines.map((l,i)=>'gpt:'+s.id+':'+i));
 const [meta,inventory]=await Promise.all([voiceMetadata(db,ids),voiceObjectInventory(bucket)]);
 const changes=[];
 for(const scene of scenes){
  let offset=0,changed=false;
  const lines=await Promise.all(scene.lines.map(async(l,i)=>{
   const m=meta.get('gpt:'+scene.id+':'+i);
   const usable=m&&inventory.get(m.object_key)===m.size_bytes&&m.source_sha256===await voiceSourceHash(l.role,l.text);
   return {...l,duration:usable?Math.max(l.duration,m.duration_ms+500):l.duration};
  }));
  for(let i=0;i<lines.length;i++){
   const l=lines[i],old=scene.lines[i];
   if(l.duration!==old.duration||old.offset!==offset)changed=true;
   l.offset=offset;offset+=l.duration+800;
  }
  if(changed||offset!==scene.duration_ms)
   changes.push({id:scene.id,payload:JSON.stringify(lines),was:scene.payload,durationMs:offset});
 }
 const updated=[];
 // Each batch only updates pending scenes; a simultaneous tick is safe.
 for(let i=0;i<changes.length;i+=75){
  const part=changes.slice(i,i+75),result=await db.batch(part.map(s=>voiceSt(db,
   'UPDATE rp_scenes SET payload=?,duration_ms=? WHERE id=? AND starts_at IS NULL AND payload=?',s.payload,s.durationMs,s.id,s.was)));
  part.forEach((s,j)=>{if(Number(result[j]?.meta?.changes||0))updated.push({id:s.id,durationMs:s.durationMs})});
 }
 return {ok:true,updated:updated.length,scenes:updated};
}
