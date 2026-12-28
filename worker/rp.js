import {addVoiceMetadata,selectReadyRpScene} from './voice.js';
import {rpHasSeries,rpSeriesMeta,RP_SERIES_ELIGIBLE} from './rp-series.js';
import {RP_START_LEAD_MS,RP_REAL_WORK_RECENT,RP_CONTEXT_PRIORITY,rpWorkCutoff,readRpWorkGate} from './rp-gate.js';
// Server-authoritative original GPT-authored RP. Never create office reports.
const ROLES = new Set(['mira','taras','leia','noks','bit','sova','arnold']);
const st=(db,q,...p)=>db.prepare(q).bind(...p);
const RP_PRODUCER_GRACE_MS=15000;
export function compileScene(scene){
 if(!scene||typeof scene.topic!=='string'||scene.topic.trim().length<5||scene.topic.length>100||!Array.isArray(scene.lines)||scene.lines.length<5||scene.lines.length>9)throw Error('scene');
 let offset=0;const roles=new Set(),texts=new Set();
 const lines=scene.lines.map(line=>{
  if(!ROLES.has(line?.role)||typeof line.text!=='string'||line.text.trim().length<2||line.text.length>240||texts.has(line.text.trim()))throw Error('line');
  const text=line.text.trim();roles.add(line.role);texts.add(text);
  const duration=Math.max(4100,Math.min(13500,2000+Array.from(text).length*48));
  const result={role:line.role,text,offset,duration};offset+=duration+800;return result;
 });
 if(roles.size<2)throw Error('participants');
 return {topic:scene.topic.trim(),lines,roles:[...roles],duration:offset,series:rpSeriesMeta(scene,lines)};
}
export async function seedScenes(db,scenes,priority=0){
 if(!Number.isInteger(priority)||priority<0||priority>10)throw Error('priority');
 if(!Array.isArray(scenes)||!scenes.length||scenes.length>12)throw Error('batch');
 const compiled=scenes.map(compileScene),now=Date.now(),groups=new Map(),plain=[];
 for(const scene of compiled){
  if(!scene.series){plain.push(scene);continue;}
  const key=scene.series.arcKey;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(scene);
 }
 const seriesToWrite=[];
 if(groups.size){
  if(!await rpHasSeries(db))throw Error('arc_schema');
  // A complete contiguous group is introduced atomically, never a partial
  // sequence that leaves invisible missing predecessors. Replay compares
  // immutable authored text, not offsets changed by voice_finalize.
  for(const [key,group] of groups){
   group.sort((a,b)=>a.series.episodeIndex-b.series.episodeIndex);
   const count=group[0].series.episodeCount;
   if(group.length!==count||group.some((v,i)=>v.series.episodeIndex!==i+1||v.series.episodeCount!==count))throw Error('arc');
   const prior=(await st(db,'SELECT topic,payload,episode_index,episode_count FROM rp_scenes WHERE arc_key=? ORDER BY episode_index',key).all()).results||[];
   if(prior.length){
    const words=lines=>JSON.stringify(lines.map(l=>[l.role,l.text]));
    if(prior.length!==count||prior.some((p,i)=>p.episode_index!==i+1||p.episode_count!==count||p.topic!==group[i].topic||words(JSON.parse(p.payload))!==words(group[i].lines)))throw Error('arc_conflict');
    continue;
   }
   seriesToWrite.push(...group);
  }
 }
 const statements=[...plain,...seriesToWrite].map((v,i)=>v.series
  ?st(db,`INSERT INTO rp_scenes(id,topic,payload,roles,created_at,duration_ms,priority,arc_key,episode_index,episode_count) VALUES(?,?,?,?,?,?,?,?,?,?)`,crypto.randomUUID(),v.topic,JSON.stringify(v.lines),','+v.roles.join(',')+',',now+i,v.duration,priority,v.series.arcKey,v.series.episodeIndex,v.series.episodeCount)
  :st(db,`INSERT OR IGNORE INTO rp_scenes(id,topic,payload,roles,created_at,duration_ms,priority) VALUES(?,?,?,?,?,?,?)`,crypto.randomUUID(),v.topic,JSON.stringify(v.lines),','+v.roles.join(',')+',',now+i,v.duration,priority));
 const result=statements.length?await db.batch(statements):[];
 return {inserted:result.reduce((a,x)=>a+Number(x.meta?.changes||0),0),submitted:compiled.length,priority};
}
export async function rpStatus(db){
 const [counts,presence,recent,topics]=await db.batch([
  st(db,'SELECT count(*) AS total,sum(CASE WHEN starts_at IS NULL THEN 1 ELSE 0 END) AS queued,sum(CASE WHEN starts_at IS NULL AND priority>0 THEN 1 ELSE 0 END) AS priority_queued FROM rp_scenes'),
  st(db,'SELECT last_seen FROM rp_presence WHERE slot=1'),
  st(db,'SELECT topic,payload,starts_at,priority FROM rp_scenes ORDER BY created_at DESC LIMIT 20'),
  st(db,'SELECT topic FROM rp_scenes ORDER BY created_at DESC LIMIT 200')]);
 return {total:Number(counts.results[0]?.total||0),queued:Number(counts.results[0]?.queued||0),priorityQueued:Number(counts.results[0]?.priority_queued||0),lastSeen:Number(presence.results[0]?.last_seen||0),topics:topics.results.map(x=>x.topic),recent:recent.results.map(x=>({topic:x.topic,lines:JSON.parse(x.payload).map(l=>({role:l.role,text:l.text})),started:!!x.starts_at,priority:Number(x.priority||0)}))};
}
export async function tickRp(db,now=Date.now(),voiceEnabled=true,bucket=null){
 // Serialized D1 batch, one active scene globally. Recent actual work
 // events reserve the stage, but a long-running quiet job does not.
 // Voice readiness is read-only and optional. The atomic transaction below
 // rechecks the reservation conditions; simultaneous visitors cannot own
 // two scenes or steal a scheduled one.
 const cutoff=rpWorkCutoff(now),seriesEnabled=await rpHasSeries(db),seriesWhere=seriesEnabled?' AND '+RP_SERIES_ELIGIBLE:'',seriesArgs=seriesEnabled?[now]:[];
 const voiced=voiceEnabled&&bucket?await selectReadyRpScene(db,bucket,now,seriesEnabled):null;
 // A natural scene ending grants the producer one fixed, short refill window.
 // Its deadline is derived from the previous immutable scene end (not each
 // poll), so refreshes / multiple tabs cannot prolong silence indefinitely.
 let voiceWaitingUntil=null;
 if(voiceEnabled&&bucket&&!voiced){
  const wait=(await st(db,`SELECT MAX(ends_at)+? AS deadline FROM rp_scenes
   WHERE starts_at IS NOT NULL AND ends_at=starts_at+duration_ms
   AND ends_at<=? AND ends_at>?
   AND EXISTS(SELECT 1 FROM rp_scenes WHERE starts_at IS NULL)
   AND NOT EXISTS(SELECT 1 FROM rp_scenes a WHERE a.starts_at IS NOT NULL AND a.ends_at>?)
   AND NOT ${RP_REAL_WORK_RECENT}`,RP_PRODUCER_GRACE_MS,now,now-RP_PRODUCER_GRACE_MS,now,cutoff,cutoff).all()).results[0]?.deadline;
  if(Number.isFinite(wait)&&wait>now)voiceWaitingUntil=wait;
 }
 await db.batch([
  st(db,'INSERT INTO rp_presence(slot,last_seen) VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET last_seen=excluded.last_seen',now),
  st(db,`UPDATE rp_scenes SET ends_at=? WHERE starts_at IS NOT NULL AND ends_at>? AND ${RP_REAL_WORK_RECENT}`,now,now,cutoff,cutoff),
  st(db,`UPDATE rp_scenes SET starts_at=?,ends_at=?+duration_ms 
   WHERE id=(SELECT s.id FROM rp_scenes s WHERE s.starts_at IS NULL${seriesWhere} ORDER BY CASE WHEN s.id=? THEN 0 ELSE 1 END,${RP_CONTEXT_PRIORITY},s.priority DESC,s.created_at,s.id LIMIT 1)
   AND NOT EXISTS(SELECT 1 FROM rp_scenes WHERE starts_at IS NOT NULL AND ends_at>?)
   AND NOT ${RP_REAL_WORK_RECENT}
   AND ? IS NULL`,now+RP_START_LEAD_MS,now+RP_START_LEAD_MS,...seriesArgs,voiced,now,cutoff,cutoff,voiceWaitingUntil)
 ]);
 const seriesSelect=seriesEnabled?',arc_key,episode_index,episode_count':'';
 const rows=(await st(db,'SELECT id,topic,payload,starts_at,ends_at,priority'+seriesSelect+' FROM rp_scenes WHERE starts_at IS NOT NULL ORDER BY starts_at DESC LIMIT 4').all()).results;
 const scenes=rows.reverse().map(x=>({id:x.id,topic:x.topic,lines:JSON.parse(x.payload),startsAt:x.starts_at,endsAt:x.ends_at,priority:Number(x.priority||0),...(x.arc_key?{arcKey:x.arc_key,episodeIndex:x.episode_index,episodeCount:x.episode_count}:{})}));
 // Batch all recent line lookups, preserving existing scene/line clocks.
 const flat=scenes.flatMap(x=>x.lines.map((l,i)=>({line:l,id:'gpt:'+x.id+':'+i,readyBefore:x.startsAt-RP_START_LEAD_MS})));
 const decorated=await addVoiceMetadata(db,flat.map(x=>x.line),(_,i)=>flat[i].id,{enabled:voiceEnabled,respectTiming:true,readyBefore:(_,i)=>flat[i].readyBefore});
 let cursor=0;for(const scene of scenes){
  scene.lines=decorated.slice(cursor,cursor+scene.lines.length);cursor+=scene.lines.length;
  const voicedCount=scene.lines.filter(l=>l.voiceId).length;
  // These are published references, not proof R2 will still serve each file.
  scene.voiceMode=voicedCount===scene.lines.length?'all-advertised':voicedCount?'partial':'text-only';
  scene.voiceVerifiedNow=voiced===scene.id;
 }
 // A competing tab may already have scheduled an available scene.
 const gate=await readRpWorkGate(db,now);
 if(scenes.some(s=>s.endsAt>now)||!gate.rpAllowed)voiceWaitingUntil=null;
 // This time sample is taken after all database work, not at request start.
 // Existing clients can keep reading now; newer clients can discard the
 // server's processing time and estimate clock offset from both samples.
 const serverSentAt=Math.max(now,Date.now());
 return {now:serverSentAt,serverReceivedAt:now,serverSentAt,scenes,voiceWaitingUntil,...gate};
}
