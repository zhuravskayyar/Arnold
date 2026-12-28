// Optional fictional RP may fill a quiet moment without claiming real work.
// Real service reports, acceptance and completion always take precedence.
export const RP_START_LEAD_MS=10000;
export const RP_WORK_QUIET_MS=20000;
const validTime=column=>`(length(${column})=24 AND substr(${column},11,1)='T' AND substr(${column},24,1)='Z' AND julianday(${column}) IS NOT NULL)`;
const jobTimeValid=validTime('updated_at'),messageTimeValid=validTime('at');
export const rpWorkCutoff=now=>new Date(now-RP_WORK_QUIET_MS).toISOString();
// Two bound cutoff copies. Fail closed on old malformed running job stamps;
// historic malformed messages cannot suppress RP indefinitely.
export const RP_REAL_WORK_RECENT=`(
 EXISTS(SELECT 1 FROM office_jobs WHERE status='running' AND (NOT ${jobTimeValid} OR updated_at>?))
 OR EXISTS(SELECT 1 FROM office_messages WHERE at>? AND ${messageTimeValid})
 )`;
// Current-job dialogue is explicitly fictional, not a work report. Prefer a
// freshly seeded, marked topic during a quiet job, without deleting or
// starving the old queue when the current job ends. 's' is the pending scene.
export const RP_CONTEXT_PRIORITY=`CASE WHEN s.topic LIKE 'Робоче RP ·%' AND EXISTS(
 SELECT 1 FROM office_jobs j WHERE j.status='running'
 AND s.created_at>=CAST((julianday(j.created_at)-2440587.5)*86400000 AS INTEGER)-2
) THEN 0 ELSE 1 END`;
const rpGateSt=(db,q,...p)=>db.prepare(q).bind(...p);
export async function readRpWorkGate(db,now){
 const cutoff=rpWorkCutoff(now);
 const row=(await rpGateSt(db,`SELECT
  EXISTS(SELECT 1 FROM office_jobs WHERE status='running' AND NOT ${jobTimeValid}) AS uncertain,
  (SELECT MAX(updated_at) FROM office_jobs WHERE status='running' AND updated_at>? AND ${jobTimeValid}) AS last_job,
  (SELECT MAX(at) FROM office_messages WHERE at>? AND ${messageTimeValid}) AS last_message`,cutoff,cutoff).all()).results[0]||{};
 const latest=Math.max(Date.parse(row.last_job)||0,Date.parse(row.last_message)||0);
 const deadline=latest?latest+RP_WORK_QUIET_MS:null;
 return {rpAllowed:!row.uncertain&&!(deadline>now),workQuietUntil:row.uncertain?null:deadline>now?deadline:null};
}
// Once a genuine operation commits, cut the optional RP clock at the event
// timestamp. Running reports must not fail during a rolling RP migration.
// Operation-id and lead-clock guards protect newer scenes or stale callbacks;
// duplicate/rejected operations never invoke this helper. The tick transaction
// also blocks/reconciles RP while recent real work exists.
export async function interruptRpForRealEvent(db,at,id,op){
 const now=Date.parse(at);
 if(!Number.isFinite(now))return;
 try{
  await db.batch([rpGateSt(db,`UPDATE rp_scenes SET ends_at=? WHERE starts_at IS NOT NULL
   AND starts_at<=? AND ends_at>?
   AND EXISTS(SELECT 1 FROM office_jobs WHERE id=? AND operation_id=?)`,
   now,now+RP_START_LEAD_MS,now,id,op)]);
 }catch{} // RP is optional; the real mutation already succeeded.
}
