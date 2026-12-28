// Arnold HQ voice presentation. The dialogue ledger owns the only queue and
// authoritative wall-clock timeline; this module never synthesizes text, reads
// history or sends work/RP contents to another service. A voiceId is present
// only when a protected audio object is ready on the server.
export const VOICE_KEY='arnold-hq.incubator.voice.v1';
const MAX_DONE=1200,MAX_AGE=7*86400000,MAX_PRELOAD=3,MAX_CLIP_BYTES=256*1024,FRESH=.25;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const validId=s=>typeof s==='string'&&s.length<=220&&/^(?:gpt:[A-Za-z0-9._-]{1,180}:\d{1,6}|work:[A-Za-z0-9._-]{1,180})$/.test(s);
const parse=s=>{try{return JSON.parse(s||'null')}catch{return null}};
// A tiny silent PCM clip is used ONLY when a user explicitly enables sound
// outside an active line. It may prime the single media element on mobile;
// if a browser still blocks later playback, the UI must request another tap.
const SILENT='data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAAAA';
function goodDuration(v){return Number.isFinite(v)&&v>0&&v<=600000;}
function identity(a){const b=a?.b;return b&&typeof b.id==='string'&&b.id.length<=240&&Number.isFinite(a.start)&&Number.isFinite(a.end)&&a.end>a.start?`${b.kind==='work'?'work':'rp'}:${b.id}`:null;}
// All recorded voice playback remains same-origin. A resolver may provide a
// pre-generated same-origin media file, but cannot trigger arbitrary/external
// GETs, javascript, data, blob, credentials, or protocol downgrade.
export function safeVoiceURL(value,baseUrl=globalThis.location?.href){
 if(typeof value!=='string'||value.length>1200||!baseUrl)return null;
 try{const base=new URL(baseUrl),url=new URL(value,base);
  if(!['https:','http:'].includes(url.protocol)||url.origin!==base.origin||url.username||url.password||url.hash||url.search)return null;
  if(url.pathname.startsWith('/api/voice/')){if(!validId(decodeURIComponent(url.pathname.slice('/api/voice/'.length))))return null;}
  else if(!/^\/(?:voice|voices|assets|inc-voice)\/[A-Za-z0-9_./%+\-]+\.(?:mp3|wav|ogg|opus|m4a|aac|webm)$/i.test(url.pathname))return null;
  return url.href;
 }catch{return null;}
}
// A voiced fresh bubble follows actual decoder progress; when sound is
// deliberately disabled or unavailable, ordinary wall-clock typing remains.
// Clamp monotonically to avoid deleting text on buffering/resume.
export function voiceTextCount({length,typing,wall,start,previous=0,voice}){
 const total=Math.max(0,Number(length)||0),fallback=typing?Math.floor(total*Math.max(0,wall-start)/typing):total;
 let count=fallback;
 if(typing&&voice?.enabled&&!voice.muted&&voice.hasAudio&&voice.durationSeconds>0){
  if(voice.state==='playing'||voice.state==='loading'){
   // Bound initial waiting; a failed network must never indefinitely hide text.
   const fraction=clamp(voice.positionSeconds/voice.durationSeconds,0,1);
   if(voice.state==='playing'||voice.reason==='buffering'||wall-start<=.9)count=Math.floor(total*fraction);
  }else if(voice.state==='complete')count=total;
 }
 return clamp(Math.max(previous,count),0,total);
}
function defaultAudio(b){
 // Bind a clip to the exact visible source line, not merely a valid-looking
 // ID. A malformed RP payload must never request a private work clip.
 const expected=b?.kind==='work'?'work:'+b?.id:b?.kind==='rp'?b?.id:null;
 if(!validId(b?.voiceId)||b.voiceId!==expected||!goodDuration(b?.voiceDurationMs))return null;
 return {url:'/api/voice/'+encodeURIComponent(b.voiceId),durationMs:b.voiceDurationMs};
}
export function createVoicePlayback({storage=null,fallback=null,now=()=>Date.now(),baseUrl=globalThis.location?.href,audioFactory=()=>new Audio(),resolveAudio=defaultAudio,onChange=()=>{},fetchAudio=globalThis.fetch?.bind(globalThis),makeObjectURL=globalThis.URL?.createObjectURL?.bind(globalThis.URL),revokeObjectURL=globalThis.URL?.revokeObjectURL?.bind(globalThis.URL)}={}){
 let saved=null;for(const st of [storage,fallback])try{const p=parse(st?.getItem(VOICE_KEY));if(p?.v===1&&Number.isFinite(p.savedAt)&&now()-p.savedAt<=MAX_AGE&&p.savedAt<=now()+60000&&(!saved||p.savedAt>saved.savedAt))saved=p;}catch{}
 let enabled=saved?.enabled===true,muted=saved?.muted===true,volume=Number.isFinite(saved?.volume)?clamp(saved.volume,0,1):.82,hidden=false,disposed=false;
 const done=new Map((Array.isArray(saved?.done)?saved.done:[]).filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&Number.isFinite(x[1])&&now()-x[1]<=MAX_AGE&&x[1]<=now()+60000).slice(-MAX_DONE));
 let audio=null;try{audio=audioFactory();}catch{}if(!audio||typeof audio.play!=='function'||typeof audio.pause!=='function'||typeof audio.addEventListener!=='function')audio=null;
 if(audio){audio.preload='none';audio.autoplay=false;audio.loop=false;audio.volume=volume;audio.muted=muted;try{audio.playsInline=true;}catch{}}
 let active=null,source=null,mediaKey=null,generation=0,listeners=[],playPending=false,playInvoked=false,priming=false,seekDone=false,initialOffset=0,failedSource=null,blockedSource=null,status='off',reason=null,lastNotice='',physicalSource=null,pauseSince=null,recoveryCount=0;
 const cached=new Map();
 const wall=()=>now()/1000;
 function save(){const data=JSON.stringify({v:1,savedAt:now(),enabled,muted,volume,done:[...done].slice(-MAX_DONE)});for(const st of [storage,fallback])try{st?.setItem(VOICE_KEY,data)}catch{}}
 function remember(key){if(!key||done.has(key))return;done.set(key,now());while(done.size>MAX_DONE)done.delete(done.keys().next().value);save();}
 function snapshot(){const d=mediaDuration(),ct=Number(audio?.currentTime),pos=status==='complete'&&active?.media?d:source&&physicalSource&&Number.isFinite(ct)?Math.max(0,ct):source?initialOffset:0;return {enabled,muted,volume,hidden,state:status,reason,key:active?.key||null,hasAudio:!!active?.media,playing:status==='playing',needsGesture:status==='blocked',offset:active?Math.max(0,wall()-active.start):0,positionSeconds:Number.isFinite(pos)?pos:0,durationSeconds:Number.isFinite(d)?d:0,preloaded:[...cached.values()].filter(x=>x.objectUrl).length};}
 function notify(next,why=null){status=next;reason=why;const s=snapshot(),key=JSON.stringify([s.enabled,s.muted,s.volume,s.hidden,s.state,s.reason,s.key,s.hasAudio]);if(key!==lastNotice){lastNotice=key;try{onChange(s)}catch{}}}
 function listen(name,fn){audio.addEventListener(name,fn);listeners.push([name,fn]);}
 function stopMedia(clear=true){generation++;playPending=false;playInvoked=false;priming=false;seekDone=false;initialOffset=0;mediaKey=null;source=null;physicalSource=null;pauseSince=null;recoveryCount=0;for(const [name,fn] of listeners)try{audio?.removeEventListener(name,fn)}catch{}listeners=[];if(audio){try{audio.pause()}catch{}if(clear){try{audio.removeAttribute?.('src');if(!audio.removeAttribute)audio.src='';audio.load?.();}catch{}}audio.muted=muted;audio.volume=volume;}}
 function isCurrent(g){return !disposed&&g===generation&&active&&active.key===mediaKey&&source===active.media?.url;}
 function pauseStale(){
  // A browser may fulfill a previous play() after pause()/load() or a
  // synthetic media adapter may be delayed. Never let a superseded request
  // revive sound after mute/disable/hide; equally, do not stop a legitimate
  // newer current playback on the same reusable element.
  const currentAudio=!!source&&active?.key===mediaKey&&!eligibility()&&['loading','playing'].includes(status);
  if(!currentAudio&&!(priming&&enabled&&!muted&&!hidden&&!disposed))try{audio?.pause()}catch{}
 }
 function eligibility(){if(disposed||!enabled)return 'off';if(muted)return 'muted';if(hidden)return 'paused';if(!audio)return 'unsupported';if(!active)return 'idle';if(wall()>=active.end&&!shouldHold(active))return 'expired';if(wall()+.015<active.start)return 'idle';if(done.has(active.key))return 'complete';if(!active.media)return 'text-only';return null;}
 function elapsed(){return active?Math.max(0,wall()-active.start):0;}
 function endClip(g){if(!isCurrent(g))return;const key=active.key;remember(key);stopMedia();notify('complete');}
 function mediaDuration(){const actual=Number(audio?.duration),expected=active?.media?.durationMs/1000;return physicalSource&&Number.isFinite(actual)&&actual>0?actual:expected;}
 // The only seek is the intentional initial resume offset (reload, unmute or
 // explicit retry). Clock samples and late media events MUST NOT seek while
 // the decoder speaks, since that repeats/cuts syllables.
 function seekOnce(g){if(!isCurrent(g)||seekDone||playInvoked)return !!seekDone;
  const duration=mediaDuration();if(wall()>=active.end||initialOffset>=duration-.015){endClip(g);return false;}
  if(initialOffset<=.015){seekDone=true;return true;}
  try{audio.currentTime=initialOffset;seekDone=true;return true;}catch{return false;}
 }
 function fail(g,error){if(!isCurrent(g))return;playPending=false;playInvoked=false;const name=error?.name||'MediaError',key=active.media.url+'|'+active.key;
  try{audio.pause()}catch{}
  if(name==='NotAllowedError'||name==='SecurityError'){blockedSource=key;notify('blocked','autoplay');}
  else{failedSource=key;stopMedia();notify('text-only',name==='NotSupportedError'?'unsupported-audio':'audio-unavailable');}
 }
 function play(g){if(!isCurrent(g)||playPending||playInvoked||!seekDone||!physicalSource||eligibility())return;const key=active.media.url+'|'+active.key;
  if(blockedSource===key||failedSource===key)return;
  playPending=true;playInvoked=true;notify('loading');let promise;
  try{promise=audio.play();}catch(e){fail(g,e);return;}
  Promise.resolve(promise).then(()=>{if(!isCurrent(g)){pauseStale();return;}playPending=false;if(eligibility()){try{audio.pause()}catch{}return;}
   blockedSource=null;notify('playing');
  },e=>fail(g,e));
 }
 function bindSource(g,url){if(!isCurrent(g)||physicalSource)return;physicalSource=url;try{audio.src=url;}catch(e){fail(g,e);return;}
  if(seekOnce(g))play(g);
 }
 function loadLine(force=false,resume=false,freshOverride=false){const why=eligibility();if(why){if(why==='expired'){remember(active?.key);stopMedia();notify('complete');}else {if(source||priming)stopMedia();notify(why,why==='text-only'?'no-voice-metadata':null);}return false;}
  const key=active.media.url+'|'+active.key;if(force){blockedSource=null;failedSource=null;}else if(failedSource===key){notify('text-only','audio-unavailable');return false;}else if(blockedSource===key){notify('blocked','autoplay');return false;}
  if(mediaKey===active.key&&source===active.media.url){
   if(force&&!playInvoked){initialOffset=elapsed()>FRESH?elapsed():0;seekDone=false;if(physicalSource){if(seekOnce(generation))play(generation);}else bindSource(generation,source);}
   return true;
  }
  stopMedia();mediaKey=active.key;source=active.media.url;const g=generation;
  const age=elapsed();initialOffset=freshOverride?0:resume||active.resume!==false&&age>FRESH?age:0;audio.preload='auto';audio.muted=false;audio.volume=volume;
  // loadedmetadata/canplay may fire repeatedly, even after play() resolves.
  // They may finish an initially unsupported seek, never reposition audio.
  function ready(){if(!isCurrent(g)||playInvoked||blockedSource===key)return;if(seekOnce(g))play(g);}
  listen('loadedmetadata',ready);listen('canplay',ready);
  listen('ended',()=>endClip(g));listen('error',()=>fail(g,{name:audio.error?.code===4?'NotSupportedError':'MediaError'}));
  listen('waiting',()=>{if(isCurrent(g)&&playInvoked&&status==='playing')notify('loading','buffering');});
  listen('playing',()=>{if(isCurrent(g)&&playInvoked&&!eligibility()&&blockedSource!==key)notify('playing');});
  notify('loading');
  const item=cached.get(source);
  if(item?.objectUrl)bindSource(g,item.objectUrl);
  else if(item?.pending&&!force){let timer;Promise.race([item.pending,new Promise(r=>timer=setTimeout(r,550))]).then(()=>{clearTimeout(timer);if(!isCurrent(g)||physicalSource)return;if(!item.objectUrl)evict(source);bindSource(g,item.objectUrl||source);});}
  else bindSource(g,source);
  return true;
 }
 function mediaOf(b){if(!defaultAudio(b))return null;let x;try{x=resolveAudio(b);}catch{return null;}
  if(typeof x==='string')x={url:x,durationMs:b.voiceDurationMs};if(!x||!goodDuration(x.durationMs))return null;
  const url=safeVoiceURL(x.url,baseUrl);if(!url)return null;
  try{const p=new URL(url).pathname;if(p.startsWith('/api/voice/')&&decodeURIComponent(p.slice('/api/voice/'.length))!==b.voiceId)return null;}catch{return null;}
  return {url,durationMs:x.durationMs};
 }
 // Preload only validated upcoming dialogue IDs. Retain at most three
 // private clips in transient memory; never persist audio or request origin
 // redirects. Browser creates blob URLs internally (not supplied by a caller).
 function evict(url){const item=cached.get(url);if(!item)return;cached.delete(url);item.abort?.abort();if(item.objectUrl)try{revokeObjectURL?.(item.objectUrl)}catch{}}
 function clearCache(){for(const url of [...cached.keys()])evict(url);}
 function preload(lines=[]){if(disposed||!enabled||muted||hidden||!audio||!fetchAudio||!makeObjectURL||!Array.isArray(lines))return;
  const want=new Map();if(source&&cached.has(source))want.set(source,active?.media);
  for(const entry of lines){const b=entry?.b||entry,m=mediaOf(b);if(!m||want.has(m.url)||m.url===source||done.has(identity(entry))||want.size>=MAX_PRELOAD)continue;want.set(m.url,m);}
  for(const u of [...cached.keys()])if(!want.has(u))evict(u);
  for(const [url] of want){if(cached.has(url))continue;const abort=new AbortController(),item={abort,pending:null,objectUrl:null};cached.set(url,item);
   item.pending=(async()=>{const timer=setTimeout(()=>abort.abort(),3500);try{const r=await fetchAudio(url,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:abort.signal,headers:{Accept:'audio/*'}});
    if(!r.ok||r.status!==200||!/^audio\//i.test(r.headers.get('Content-Type')||''))return;
    const size=Number(r.headers.get('Content-Length')||0);if(size>MAX_CLIP_BYTES)return;
    const bytes=await r.arrayBuffer();if(abort.signal.aborted||bytes.byteLength===0||bytes.byteLength>MAX_CLIP_BYTES||cached.get(url)!==item)return;
    item.objectUrl=makeObjectURL(new Blob([bytes],{type:r.headers.get('Content-Type')}));
   }catch{}finally{clearTimeout(timer);item.pending=null;}})();
  }
 }
 function sync(next){if(disposed)return snapshot();const key=identity(next);let media=key?mediaOf(next.b):null;
  if(!key){if(active&&wall()>=active.start)remember(active.key);if(active||source)stopMedia();active=null;notify(!enabled?'off':muted?'muted':hidden?'paused':audio?'idle':'unsupported');return snapshot();}
  // A refresh of metadata/timing for the same line must preserve its clock
  // and media element; changes in network latency are not new speech.
  const previous=active;if(!media&&previous?.key===key&&previous.b.text===next.b.text)media=previous.media;const changed=previous?.key!==key||previous?.media?.url!==media?.url;
  if(changed){if(previous&&previous.key!==key&&wall()>=previous.start)remember(previous.key);stopMedia();failedSource=null;blockedSource=null;}
  const same=previous?.key===key;const scheduledEnd=next.scheduledEnd??(same?previous.scheduledEnd:next.end),end=next.scheduledEnd!=null?next.end:same?previous.end:next.end;
  active={key,b:next.b,start:same&&!next.reconcileClock?previous.start:next.start,end,scheduledEnd,resume:same&&!next.reconcileClock?previous.resume:next.resume,media};
  const why=eligibility();if(why){if(why==='expired'){remember(key);stopMedia();notify('complete');}else {if(source||priming&&why!=='text-only')stopMedia();notify(why,why==='text-only'?'no-voice-metadata':null);}return snapshot();}
  if(!source){const late=previous?.key===key&&!previous.media&&!!media;
   // Late TTS metadata has not spoken anything yet. Never begin a newly
   // available live recording in the middle of a word. Use the whole clip
   // only when it fits the remaining visual slot; otherwise retain text.
   if(late&&wall()+media.durationMs/1000+.12>active.end){remember(key);notify('text-only','late-voice-metadata');return snapshot();}
   loadLine(false,active.resume===true,late||active.resume===false);
  }
  else if(playInvoked&&status==='playing'){
   // Completion is driven by actual recording position, not wall time. A
   // delayed MP3 must not stop halfway through its last syllable.
   const ct=Number(audio.currentTime),d=mediaDuration();if(Number.isFinite(ct)&&Number.isFinite(d)&&ct>=d-.005)endClip(generation);
   else if(audio.paused===true&&physicalSource){
    // Media can be suspended independently of visibility/mute (OS audio focus,
    // a renderer interruption, Bluetooth devices). Resume the existing decoder
    // once, at its actual position; do not seek or repeat an already heard word.
    if(pauseSince===null)pauseSince=now();
    if(now()-pauseSince>=300){
     pauseSince=null;
     if(recoveryCount++===0){playInvoked=false;play(generation);}
     else{failedSource=active.media.url+'|'+active.key;stopMedia();notify('text-only','playback-interrupted');}
    }
   }else pauseSince=null;
  }
  return snapshot();
 }
 // A short, bounded grace keeps an already speaking clip whole if the
 // network or decoder slipped. The runtime keeps the same actor/bubble and
 // never mixes audio from two lines; real work may still preempt RP.
 function shouldHold(next){const key=identity(next),d=mediaDuration(),ct=Number(audio?.currentTime);return !!(key&&key===active?.key&&enabled&&!muted&&!hidden&&physicalSource&&playInvoked&&['playing','loading'].includes(status)&&wall()<(next.scheduledEnd??active.scheduledEnd??next.end)+1.5&&Number.isFinite(d)&&Number.isFinite(ct)&&ct<d-.005);}
 function prime(){if(!audio||disposed||hidden||muted||!enabled||active?.media)return;stopMedia();priming=true;const g=generation;audio.muted=true;audio.preload='auto';
  try{audio.src=SILENT;Promise.resolve(audio.play()).then(()=>{if(g===generation&&priming){stopMedia();notify('idle');}else pauseStale();},()=>{if(g===generation&&priming){stopMedia();notify('idle');}});}catch{if(g===generation){stopMedia();notify('idle');}}
 }
 // Invoke enable()/retry()/setEnabled(true) directly in a user click handler.
 function enable(){if(disposed)return snapshot();enabled=true;save();if(!active?.media){notify(muted?'muted':hidden?'paused':audio?'idle':'unsupported');prime();}else loadLine(true,active.resume!==false&&elapsed()>FRESH);return snapshot();}
 function setEnabled(v){if(v)return enable();enabled=false;stopMedia();clearCache();save();notify('off');return snapshot();}
 function setMuted(v){muted=!!v;save();if(muted){stopMedia();clearCache();notify(enabled?'muted':'off');}else{if(audio)audio.muted=false;if(active)loadLine(false,true);else notify(enabled?'idle':'off');}return snapshot();}
 function setVolume(v){if(Number.isFinite(Number(v)))volume=clamp(Number(v),0,1);if(audio)audio.volume=volume;save();notify(status,reason);return snapshot();}
 function setHidden(v,{resumeActive=true}={}){const next=!!v;if(next===hidden)return snapshot();hidden=next;if(hidden){stopMedia();clearCache();notify(enabled?(muted?'muted':'paused'):'off');}else if(active)loadLine(false,resumeActive);else notify(enabled?(muted?'muted':audio?'idle':'unsupported'):'off');return snapshot();}
 function retry(){return enable();}
 function dispose(){if(disposed)return;disposed=true;save();stopMedia();clearCache();active=null;notify('off');}
 notify(!enabled?'off':muted?'muted':audio?'idle':'unsupported');
 return {sync,preload,shouldHold,enable,setEnabled,setMuted,setVolume,setHidden,retry,dispose,getStatus:snapshot};
}
