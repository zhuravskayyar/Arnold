// Ordered fictional serials. Ordinary scenes work before/after this migration.
const rpSeriesSchemaCache=new WeakSet();
export async function rpHasSeries(db){
 if(rpSeriesSchemaCache.has(db))return true;
 try{
  await db.prepare('SELECT arc_key,episode_index,episode_count FROM rp_scenes LIMIT 0').bind().all();
  rpSeriesSchemaCache.add(db);return true;
 }catch(error){
  if(/no such column:\s*(?:\w+\.)?(?:arc_key|episode_index|episode_count)\b/i.test([error?.message,error?.cause?.message].join(' ')))return false;
  throw error;
 }
}
// 's' is the pending candidate, bind 'now' once. Count ALL earlier ended
// episodes, not just the preceding index: missing/invalid data never jumps.
// A real report may end an episode early; the author's next opening turn is
// a recap, so the next episode stays intelligible without replaying lines.
export const RP_SERIES_ELIGIBLE=`(s.arc_key IS NULL OR (
 SELECT COUNT(*) FROM rp_scenes p WHERE p.arc_key=s.arc_key AND p.episode_count=s.episode_count
 AND p.episode_index<s.episode_index AND p.starts_at IS NOT NULL AND p.ends_at<=?
)=s.episode_index-1)`;
export function rpSeriesMeta(scene,lines){
 const has=['arcKey','episodeIndex','episodeCount','recap'].some(k=>Object.hasOwn(scene,k));
 if(!has)return null;
 const {arcKey,episodeIndex,episodeCount,recap}=scene;
 if(typeof arcKey!=='string'||!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(arcKey)||
    !Number.isInteger(episodeIndex)||!Number.isInteger(episodeCount)||episodeCount<2||episodeCount>12||episodeIndex<1||episodeIndex>episodeCount||
    (episodeIndex>1&&(typeof recap!=='string'||recap.trim()!==lines[0].text)))throw Error('arc');
 return {arcKey,episodeIndex,episodeCount};
}
