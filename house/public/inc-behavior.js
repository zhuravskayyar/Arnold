// NPC movement / authentic reports for Arnold HQ. Metres, +Z forward. No DOM,
// no network or edits to job data: a local prop command can never start/finish work.
import {Box3, Vector3, Group, BoxGeometry, Mesh, MeshStandardMaterial} from './arnold-three.js';
import {resolveContacts,contactCenter} from './inc-contacts.js';
import {createLocomotion,createStairTraffic,createDoorTraffic,atPhysicalDoor,createLocalAvoidance,stairAt} from './inc-locomotion.js';
const ROLES = ['arnold','leia','bit','noks','taras','mira','sova'];
const names = {arnold:'Нестор',leia:'Лінь',bit:'Самір',noks:'Оскар',taras:'Даніель',mira:'Мая',sova:'Іво'};
const Y=3.2, EPS=1e-5, STEP=.25, X0=-5, Z0=-2, NX=91, NZ=111, N=NX*NZ;
const foot=[10.5,0,.75], head=[10.5,Y,5.5];
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const xz=(x,z,a,b,c,e)=>x>a&&x<b&&z>c&&z<e;
const clean=v=>typeof v==='string'?v.trim():'';
const arr=v=>Array.isArray(v)?v:v instanceof Map?[...v.values()]:v&&typeof v==='object'?Object.values(v):[];
const timeVal=v=>Number.isFinite(Date.parse(v))?Date.parse(v):0;
const freshWork=(b,now)=>{const at=timeVal(b?.at||b?.createdAt)||Number(b?.queuedAt)||0;return at>0&&now-at<45000;};
function tag(m){return String(m.id??[m.at,m.role,m.jobId,m.text].join('|'));}
const TERMINAL_REPORTS=new Set(['done','failed','needs_attention']);
const reportText=m=>clean(m?.text||m?.detail).normalize('NFC');
function sameReport(b,m){
 return !!b&&!!m&&m.id!=null&&b.id!=null&&String(b.id)===String(m.id)&&
  b.jobId!=null&&m.jobId!=null&&String(b.jobId)===String(m.jobId)&&
  (b.roleId||b.role)===(m.roleId||m.role)&&reportText(b)===reportText(m);
}
function reportVoice(m){
 const voiceId=typeof m.voiceId==='string'&&m.voiceId?m.voiceId:null;
 return {voiceId,voiceDurationMs:Number.isFinite(m.voiceDurationMs)&&m.voiceDurationMs>0?m.voiceDurationMs:0,
  voiceState:['pending','ready','unavailable','none'].includes(m.voiceState)?m.voiceState:voiceId?'ready':'none',
  voiceWaitUntil:Number.isFinite(m.voiceWaitUntil)&&m.voiceWaitUntil>0?m.voiceWaitUntil:null};
}
function position(group,p){if(group?.position?.set)group.position.set(...p);else if(group?.position)Object.assign(group.position,{x:p[0],y:p[1],z:p[2]});}
function wrap(a){return Math.atan2(Math.sin(a),Math.cos(a));}
function face(actor,a,dt){if(!Number.isFinite(a)||!actor.model?.group?.rotation)return;
  const r=actor.model.group.rotation; r.y+=wrap(a-r.y)*(1-Math.exp(-11*dt));}
const fallbackMood={arnold:'happy',leia:'neutral',bit:'happy',noks:'skeptical',taras:'serious',mira:'happy',sova:'neutral'};
function pickPose(t,role){
 const id=t?.id||'',s=id+' '+(t?.action||'');
 if(typeof t?.object?.userData?.hqPosture==='string')return t.object.userData.hqPosture;
 if(id==='g-stairs')return 'idle';
 if(id==='yard-palapa')return 'read';
 if(id==='up-lin-sig')return 'repair';if(id==='up-samir-sig')return 'repair';if(id==='up-oskar-sig')return 'console';if(id==='up-daniel-sig')return 'read';if(id==='up-maya-sig')return 'tools';if(id==='up-ivo-sig')return 'console';
 if(t?.kind==='door')return 'door';
 if(t?.kind==='bed')return 'sleep';
 if(/up-(tub|shower)|g-shower/.test(id))return 'shower';
 if(/up-sink|g-wash|g-sink/.test(id))return 'wash';
 if(/up-wc|g-toilet/.test(id))return 'idle';
 if(/terminal|^up-.*-desk/.test(id))return role==='leia'||role==='mira'?'type':'work';
 if(/g-bookcase|g-lowtable|up-.*-store/.test(id))return 'read';
 if(/g-stove|g-island|yard-grill|приготувати/i.test(s))return 'cook';
 if(/чай|каву|кавомаш|випити|coffee|yard-tea/i.test(s))return 'drink';
 if(id==='g-dining')return 'eat';
 if(/g-coat|g-fridge|g-pantry|sidelamp/.test(id))return 'reach';
 if(/garage-anton/.test(id))return 'inspect';
 if(/garage-tools|garage-bench/.test(id))return 'tools';
 if(id==='yard-hose')return 'wash';
 if(/g-tv/.test(id))return 'console';
 if(/-sig$/.test(id))return ({leia:'phone',bit:'repair',noks:'inspect',taras:'read',mira:'look',sova:'think'})[role]||'inspect';
 if(t?.kind==='seat'||/yard-palapa|yard-pool|sofa|сісти|прилягти/i.test(s))return 'sit';
 if(id==='g-worktable')return 'read';if(id==='g-standup')return 'point';
 if(id==='g-folder')return 'read';
 if(t?.kind==='desk'||/антон|верстак/i.test(s))return 'check';
 return 'inspect';
}
function moodFor(n,v){
 if(!v)return 'neutral';
 if(v.pose==='sleep')return 'tired';
 if(['work','type','inspect','think','read','tools','check'].includes(v.pose))return n.id==='noks'?'skeptical':'serious';
 if(['eat','drink','sit','cook','shower'].includes(v.pose))return 'happy';
 return fallbackMood[n.id]||'neutral';
}
function speakingMotion(n,b){
 if(b.duel)return n.id==='noks'?{mood:'skeptical',gesture:'shrug'}:{mood:'happy',gesture:'argue'};
 if(b.kind==='rp'){
  const txt=String(b.text||''),question=/[?？]$/.test(txt),disagree=/^(ні|стоп|стривай|але|чекай|зачекай|секунд)/iu.test(txt),soft=/^(так[.!, ]|добре[.!, ]|домовил|дякую)/iu.test(txt),long=txt.length>70;
  if(n.id==='noks')return {mood:disagree||question?'skeptical':soft?'neutral':'serious',gesture:question?'look':disagree?'shrug':'talk'};
  if(n.id==='bit')return {mood:disagree?'serious':soft?'happy':'neutral',gesture:disagree?'argue':long?'gesture':'talk'};
  if(n.id==='arnold')return {mood:soft?'happy':disagree?'serious':'neutral',gesture:disagree?'point':long?'gesture':'talk'};
  if(n.id==='taras')return {mood:disagree?'serious':question?'skeptical':'neutral',gesture:question?'think':long?'gesture':'talk'};
  if(n.id==='mira')return {mood:disagree?'serious':soft?'happy':'neutral',gesture:disagree?'point':long?'gesture':'talk'};
  return {mood:question||disagree?'serious':'neutral',gesture:question?'look':long?'gesture':'talk'};
 }
 // An actual message remains the actual text. Presentation is not a verdict.
 if(b.stage==='review')return {mood:'serious',gesture:'point'};
 if(b.stage==='meeting')return {mood:'neutral',gesture:n.id==='arnold'?'point':'gesture'};
 if(n.id==='bit'||n.id==='taras')return {mood:'serious',gesture:'gesture'};
 return {mood:'neutral',gesture:'talk'};
}
// Static footprints for the architecture; doorways are widened only in the
// authored openings. In particular there is NO flat shortcut under the staircase.
function nearWall(value,at,along,lo,hi,open=[]){return Math.abs(value-at)<.215&&along>lo-.12&&along<hi+.12&&!open.some(([a,b])=>along>a&&along<b);}
function shell(x,z,f){
 if(f===1){
  if(x<.24||x>15.76||z<.24||z>11.76)return false;
  if(x>8-.13&&x<12+.13&&z<5.27)return false;
  if(xz(x,z,9.33,11.67,4.95,5.37))return false;
  if([4,8,12].some(q=>nearWall(x,q,z,0,4.8)||nearWall(x,q,z,7.2,12)))return false;
  if(nearWall(z,5,x,0,16,[[1.65,2.4],[5.65,6.4],[9.6,11.4],[13.65,14.4]])||nearWall(z,7,x,0,16,[[1.65,2.4],[5.65,6.4],[9.49,10.54],[13.65,14.4]]))return false;
  return true;
 }
 if(!(xz(x,z,.15,15.85,.13,11.86)||xz(x,z,-4.76,-.07,.15,6.85)||xz(x,z,-.50,16.9,12.12,24.5)||xz(x,z,16.32,17.35,14.25,22.4)||
      xz(x,z,-.34,.4,5.43,6.08)||xz(x,z,7.82,10.26,11.45,12.73)||xz(x,z,5.30,6.09,-1.34,.65)||xz(x,z,-4.74,-.30,-1.81,.40)||xz(x,z,-4.74,6.12,-1.81,-.32)))return false;
 if(nearWall(x,4,z,0,12,[[2.96,3.64],[5.78,6.39],[7.44,8.57],[9.72,10.72]])||
    nearWall(z,5,x,0,4)||nearWall(z,7,x,0,4)||
    nearWall(x,12,z,0,12,[[.79,2.93],[5.83,10.75]])||nearWall(z,5,x,12,16,[[12.93,13.85]]))return false;
 if(xz(x,z,9.47,11.52,.88,5.85))return false;
 if(xz(x,z,7.76,16.24,15.79,20.23))return false;
 return true;
}
function makeNav(items){
 const rects=[[],[]],centers=new Map();
 for(const it of items.values()){
  const m=it?.object;if(!m?.isObject3D)continue;
  m.updateWorldMatrix(true,true);
  const b=new Box3().setFromObject(m);if(b.isEmpty())continue;
  const c=b.getCenter(new Vector3());centers.set(it.id,[c.x,c.z]);
  const w=b.max.x-b.min.x,h=b.max.y-b.min.y,l=b.max.z-b.min.z;
  if(it.kind==='door'||/stairs|palapa$|yard-pool|terrace|entrance|path|up-hall|deck|lamp$/.test(it.id)||h<.29||w>5||l>5||!Number.isFinite(w+l))continue;
  // Seats and beds have an approach, then a short exceptional docking
  // transition. The navigation grid itself never walks across the furniture.
  const pad=.10;
  rects[it.floor===1?1:0].push([b.min.x-pad,b.max.x+pad,b.min.z-pad,b.max.z+pad]);
 }
 const world=(k,f)=>[X0+k%NX*STEP,f?Y:0,Z0+Math.floor(k/NX)*STEP];
 const index=(x,z)=>Math.round((z-Z0)/STEP)*NX+Math.round((x-X0)/STEP);
 const clear=(x,z,f)=>{if(!shell(x,z,f))return false;for(const r of rects[f])if(x>r[0]&&x<r[1]&&z>r[2]&&z<r[3])return false;return true;};
 const maps=[0,1].map(f=>{let a=new Uint8Array(N);for(let k=0;k<N;k++){const p=world(k,f);a[k]=clear(p[0],p[2],f)?1:0;}return a});
 // In fully open grid interiors there is no bounding-box work on each
 // visibility sample. At every boundary still evaluate the exact footprints.
 const interior=maps.map(grid=>{const out=new Uint8Array(N);
  for(let k=NX+1;k<N-NX-1;k++)if(grid[k]&&grid[k+1]&&grid[k-1]&&grid[k+NX]&&grid[k-NX]&&grid[k-NX-1]&&grid[k-NX+1]&&grid[k+NX-1]&&grid[k+NX+1])out[k]=1;
  return out;});
 const los=(a,b,f)=>{const count=Math.ceil(d(a,b)/.11);for(let i=0;i<=count;i++){const t=count?i/count:0,x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t;if(!interior[f][index(x,z)]&&!clear(x,z,f))return false;}return true;};
 function around(p,f,r=2){const ix=Math.round((p[0]-X0)/STEP),iz=Math.round((p[2]-Z0)/STEP),opts=[];
  for(let dz=-r;dz<=r;dz++)for(let dx=-r;dx<=r;dx++){const xx=ix+dx,zz=iz+dz,k=zz*NX+xx;
   if(xx<0||xx>=NX||zz<0||zz>=NZ||!maps[f][k])continue;opts.push([k,d(p,world(k,f))]);}
  return opts.sort((a,b)=>a[1]-b[1]).map(v=>v[0]);
 }
 // A* over the floor grid, diagonals may not squeeze between two occupied
 // cells. Binary heap keeps even longest pool↔server routes cheap on mobile.
 function solve(a,b,f,grid=maps[f]){
  const g=new Float32Array(N).fill(Infinity),prev=new Int32Array(N).fill(-1),closed=new Uint8Array(N),heap=[];
  const h=k=>Math.hypot(k%NX-b%NX,(k/NX|0)-(b/NX|0));
  const push=(id,score)=>{let i=heap.length;while(i){const j=(i-1)>>1;if(heap[j][1]<=score)break;heap[i]=heap[j];i=j;}heap[i]=[id,score];};
  const pop=()=>{const v=heap[0],l=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1][1]<heap[j][1])j++;if(heap[j][1]>=l[1])break;heap[i]=heap[j];i=j;}heap[i]=l;}return v[0];};
  g[a]=0;push(a,h(a));while(heap.length){let k=pop();if(k===b){const out=[];for(let i=b;i!==a;i=prev[i])out.push(world(i,f));out.push(world(a,f));return out.reverse();}
   if(closed[k])continue;closed[k]=1;
   for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dz)continue;const n=k+dx+dz*NX;if(!grid[n]||closed[n]||(dx&&dz&&(!grid[k+dx]||!grid[k+dz*NX])))continue;
    const cost=g[k]+(dx&&dz?Math.SQRT2:1);if(cost+1e-5>=g[n])continue;g[n]=cost;prev[n]=k;push(n,cost+h(n));}}
  return null;
 }
 function level(a,b,f){
  if(los(a,b,f))return [[...b]];
  const starts=around(a,f,5), ends=around(b,f,6);
  if(!starts.length||!ends.length)return null;
  const st=starts.find(k=>los(a,world(k,f),f))??starts[0];
  const end=ends.find(k=>los(world(k,f),b,f))??ends[0];
  const raw=solve(st,end,f);if(!raw)return null;
  if(los(raw.at(-1),b,f))raw.push([...b]); // do not step into a fixture for an invalid target point
  let smooth=[],i=0,source=a;
  while(i<raw.length){let j=i;while(j+1<raw.length&&los(source,raw[j+1],f))j++;let q=raw[j];if(d(source,q)>.015)smooth.push(q);source=q;i=j+1;}
  return smooth;
 }
 function route(a,b){
  const goal=b[1]>1.6?1:0,mid=a[1]>.005&&a[1]<Y-.005,cur=a[1]>1.6?1:0;
  if(!mid&&cur===goal)return level(a,b,cur);
  let points=[];if(mid){points.push(goal?head:foot);}else{
   const first=cur?head:foot,next=goal?head:foot,s=level(a,first,cur);
   if(!s)return null;
   points.push(...s,next);
  }
  const last=level(goal?head:foot,b,goal);if(!last)return null;return [...points,...last];
 }
 // Local obstacles are physical discs on the current floor. Only invoked
 // on a genuine blocked recovery, never every frame. Preserve the final
 // destination and the staircase reservation; do not invent alternate jobs.
 function routeAround(a,b,peers,radius=.30,alternate=false){
  const cur=a[1]>1.6?1:0,goal=b[1]>1.6?1:0;
  if(a[1]>.005&&a[1]<Y-.005)return null;
  let target=cur===goal?b:(cur?head:foot);
  const blockers=peers.filter(o=>Array.isArray(o.position)&&Math.abs(o.position[1]-a[1])<.52&&Math.hypot(o.position[0]-a[0],o.position[2]-a[2])<4.2).map(o=>({x:o.position[0],z:o.position[2],r:radius+(o.radius||.29)+.075}));
  if(!blockers.length)return null;
  const free=(x,z)=>clear(x,z,cur)&&blockers.every(o=>Math.hypot(x-o.x,z-o.z)>o.r);
  // A peer may occupy the destination; wait rather than marking arrival at
  // a different point. This also keeps side paths out of door queues.
  if(!free(target[0],target[2])){
   if(!alternate||cur!==goal)return null;
   // At a real reserved chair, the opposite side of the approach may be
   // used, provided it is still within docking range of the same chair.
   const near=around(target,cur,4).map(k=>world(k,cur)).filter(p=>d(p,target)<=.65&&free(p[0],p[2]));
   if(!near.length)return null;target=near[0];
  }
  const grid=maps[cur].slice();for(let i=0;i<grid.length;i++)if(grid[i]){
   const p=world(i,cur);if(blockers.some(o=>Math.hypot(p[0]-o.x,p[2]-o.z)<=o.r))grid[i]=0;
  }
  const visible=(u,v)=>{
   const count=Math.ceil(d(u,v)/.065);for(let i=1;i<=count;i++){const t=i/count,x=u[0]+(v[0]-u[0])*t,z=u[2]+(v[2]-u[2])*t;
    if(!free(x,z)){// existing overlap: only allow safe monotonic separation from that blocker
     if(!clear(x,z,cur)||blockers.some(o=>Math.hypot(x-o.x,z-o.z)<o.r&&Math.hypot(x-o.x,z-o.z)<Math.hypot(u[0]-o.x,u[2]-o.z)-.001))return false;
     if(i===count)return false;
    }
   }return true;
  };
  if(visible(a,target))return cur===goal?[[...target]]:[...route(a,b)||[]];
  const starts=around(a,cur,7).filter(k=>grid[k]&&visible(a,world(k,cur))),ends=around(target,cur,7).filter(k=>grid[k]&&visible(world(k,cur),target));
  if(!starts.length||!ends.length)return null;
  const raw=solve(starts[0],ends[0],cur,grid);if(!raw)return null;raw.push([...target]);
  const out=[];let source=a,i=0;while(i<raw.length){let j=i;while(j+1<raw.length&&visible(source,raw[j+1]))j++;const q=raw[j];if(d(source,q)>.015)out.push(q);source=q;i=j+1;}
  if(cur!==goal){const remainder=route(target,b);if(!remainder)return null;out.push(...remainder);}
  return out.length?out:null;
 }
 function safeDockExit(anchor,body,peers,radius){
  const f=anchor[1]>1.6?1:0,safe=p=>peers.every(o=>Math.abs(o.position[1]-p[1])>.52||Math.hypot(o.position[0]-p[0],o.position[2]-p[2])>radius+o.radius+.10);
  if(safe(anchor))return null;
  const dir=[anchor[0]-body[0],anchor[2]-body[2]];
  const options=around(anchor,f,4).map(k=>world(k,f)).filter(p=>d(p,anchor)<=.85&&d(p,body)<=1.4&&safe(p)&&los(anchor,p,f)&&((p[0]-body[0])*dir[0]+(p[2]-body[2])*dir[1])>-.015);
  return options.sort((a,b)=>d(a,anchor)-d(b,anchor))[0]||null;
 }
 function yieldPocket(a,other,peers,radius){
  const f=a[1]>1.6?1:0,dx=a[0]-other.position[0],dz=a[2]-other.position[2],L=Math.hypot(dx,dz)||1;
  const candidates=around(a,f,10).map(k=>world(k,f)).filter(p=>{
   const dist=d(p,a),away=((p[0]-a[0])*dx+(p[2]-a[2])*dz)/L;
   return dist>=.60&&dist<=2.35&&away>.23&&Math.hypot(p[0]-other.position[0],p[2]-other.position[2])>radius+other.radius+.55&&peers.every(o=>Math.abs(o.position[1]-p[1])>.52||Math.hypot(p[0]-o.position[0],p[2]-o.position[2])>radius+o.radius+.10);
  }).sort((p,q)=>d(p,a)-d(q,a));
  for(const p of candidates.slice(0,20)){const path=routeAround(a,p,peers,radius);if(path&&path.length)return {point:p,path};}
  return null;
 }
 return {route,routeAround,safeDockExit,yieldPocket,centers,clear,nearest(p){const f=p[1]>1.6?1:0;return clear(p[0],p[2],f)?[...p]:world(around(p,f,9)[0]??index(p[0],p[2]),f);}};
}
// Every resident has a different rhythm. These stops are set dressing and
// never mutate real job state, even in the middle of an offline session.
const habits={
 arnold:['g-standup','g-coffee','yard-palapa','g-bookcase','g-owner-bed','g-sofa','g-dining','yard-hose','g-coat'],
 leia:['up-lin-sig','g-coffee','up-lin-desk','yard-pool','up-sink','up-lin-bed','g-sofa','g-island','g-tv'],
 bit:['g-terminal-2','garage-tools','up-samir-sig','yard-tea','g-dining','up-samir-bed','garage-bench','up-shower','g-fridge'],
 noks:['g-terminal-3','garage-anton','g-coffee','up-oskar-sig','yard-palapa','up-oskar-bed','garage-tools','g-tv','g-stove'],
 taras:['g-terminal-4','g-fridge','yard-grill','up-daniel-sig','up-sink','up-daniel-bed','g-sofa','g-bookcase','g-sink'],
 mira:['g-sofa','yard-lounger-0','up-maya-sig','g-coffee','up-maya-bed','up-tub','yard-palapa','g-island','yard-grill'],
 sova:['garage-bench','up-ivo-sig','yard-lounger-1','g-dining','up-shower','up-ivo-bed','g-bookcase','g-lowtable','g-wash']
};
const chairs={leia:1,bit:2,noks:3,taras:4,mira:5,sova:6};
const spawns=[[5.25,0,6.6],[5.4,0,9.3],[7.2,0,6.4],[9.1,0,6.4],[11.3,0,7.2],[3.3,0,9.8],[8.95,0,11.3]];
export function createBehavior({people,interactions,onBubble=()=>{},onAction=()=>{},resume=null,wallClock=()=>Date.now()}={}){
 const models=people instanceof Map?people:new Map(Object.entries(people||{}));
 const items=interactions instanceof Map?interactions:new Map(Object.entries(interactions||{}));
 const nav=makeNav(items),traffic=createStairTraffic({spacing:.87}),localTraffic=createLocalAvoidance(),agents=new Map(),seen=new Set((Array.isArray(resume?.seen)?resume.seen:[]).filter(x=>typeof x==='string').slice(-1200)),artSeen=new Set((Array.isArray(resume?.artSeen)?resume.artSeen:[]).filter(x=>typeof x==='string').slice(-800)),buffer=[],claimed=new Map();
 const resumeAge=Math.max(0,(wallClock()-(Number(resume?.at)||wallClock()))/1000);let firstNetwork=true,sceneRestored=false;const knownRunning=new Set();
 const epoch=typeof resume?.epoch==='string'?resume.epoch:Math.random().toString(36).slice(2,9)+wallClock().toString(36);
 for(const x of Array.isArray(resume?.buffer)?resume.buffer.slice(-30):[]){if(x?.kind==='work'&&typeof x.text==='string'&&typeof x.roleId==='string'&&freshWork(x,wallClock()))buffer.push(x);}
 // Door pivots stay owned by the scenic builder. The brain reserves the
 // actual doorway while it is animated and while any resident is crossing.
 const doors=[];
 for(const it of items.values()){
  const u=it.object?.userData,q=u?.doorClearance;
  if(!q||!Array.isArray(q.center)||!Array.isArray(q.normal)||typeof u.openDoor!=='function'||typeof u.closeDoor!=='function')continue;
  const L=Math.hypot(...q.normal);if(!(L>.01)||!Number.isFinite(q.width))continue;
  const n=[q.normal[0]/L,q.normal[1]/L];
  doors.push({id:it.id,it,u,c:q.center,n,tan:[-n[1],n[0]],width:q.width,
   floor:it.floor===1?Y:0,duration:Math.max(.15,Math.min(2,q.duration||.35)),
   want:typeof u.open==='boolean'?u.open:true,readyAt:0,lastUse:0,openedBy:null,owner:null});
 }
 const doorTraffic=createDoorTraffic({doors});
 function projection(door,p){
  const x=p[0]-door.c[0],z=p[2]-door.c[1];
  return {normal:x*door.n[0]+z*door.n[1],lat:x*door.tan[0]+z*door.tan[1]};
 }
 function inDoor(door,p,margin=.0){
  if(Math.abs(p[1]-door.floor)>.2)return false;
  const q=projection(door,p);return Math.abs(q.normal)<.71+margin&&Math.abs(q.lat)<door.width/2+.24+margin;
 }
 function crosses(door,p,path,max=1.18){
  // Test actual swept path, not distance alone; a person walking parallel to a
  // wall should not keep swinging the door open and closed.
  let distance=0,a=p;
  for(const b of path){
   const len=d(a,b);if(len<.002){a=b;continue;}
   if(Math.abs(a[1]-door.floor)<.09&&Math.abs(b[1]-door.floor)<.09){
    const l=projection(door,a),r=projection(door,b),dn=r.normal-l.normal;
    if(Math.abs(dn)>.00001&&l.normal*r.normal<=0){
     const u=-l.normal/dn,lat=l.lat+(r.lat-l.lat)*u;
     if(u>=0&&u<=1&&Math.abs(lat)<door.width/2+.11&&distance+len*u<=max)return true;
    }
   }
   distance+=len;if(distance>max)break;a=b;
  }
  return false;
 }
 function requestDoor(door,n){
  door.lastUse=t;
  if(!door.want||door.u.open===false){
   if(!door.reachUntil){door.reachUntil=t+.26;door.openedBy=n?.id||null;door.openStarted=null;door.u.setGripSide?.(n?.p);}
   if(t<door.reachUntil)return false;
   door.u.openDoor();door.want=true;door.openStarted=t;door.readyAt=t+door.duration+.065;door.reachUntil=0;door.openedBy=n?.id||null;
  }
  return true;
 }
 function stillOwner(door){
  const n=agents.get(door.owner);
  return !!n&&(inDoor(door,n.p,.05)||(!n.arrived&&crosses(door,n.p,n.path,1.35)));
 }
 function guard(n){
  for(const door of doors){
   if(!crosses(door,n.p,n.path,.55))continue;
   const opening=requestDoor(door,n);
   if(!opening||t<door.readyAt||door.u.isDoorOpen?.()===false){
    n.doorWait=door;n.doorPhase='opening';
    n.facing=Math.atan2(door.c[0]-n.p[0],door.c[1]-n.p[2]);return false;
   }
   // The dedicated doorway traffic queue already reserves the physical lane.
   n.doorWait=door;n.doorPhase='passing';return true;
  }
  n.doorWait=null;n.doorPhase=null;return true;
 }
 function serviceDoors(){
  for(const door of doors){
   let busy=false;
   for(const n of agents.values()){
    const p=[n.p[0]+n.off[0]+n.passing[0],n.p[1]+n.off[1],n.p[2]+n.off[2]+n.passing[1]];
    if(inDoor(door,n.p,.30)||inDoor(door,p,.30)||(!n.arrived&&crosses(door,n.p,n.path,1.32))||n.target?.it.id===door.id&&n.arrived){busy=true;break;}
   }
   if(!stillOwner(door))door.owner=null;
   if(busy){door.lastUse=t;continue;}
   if(door.want&&t>=door.readyAt&&t-door.lastUse>=.48){
    door.u.closeDoor();door.want=false;door.openedBy=null;door.openStarted=null;door.reachUntil=0;door.readyAt=t+door.duration;
   }
  }
 }
 let t=0,lastSay=resume?0:-2,saidUntil=0,connected=false,hadData=!!resume?.hadData,stopped=false,rpNo=Math.max(0,Number(resume?.rpNo)||0),banterIx=Math.max(0,Number(resume?.banterIx)||0),nextBanter=resume?Math.max(5,(Number(resume.nextBanterDelay)||0)-resumeAge):2.7;
 function emit(n,change,phase){onAction({roleId:n.id,objectId:change.it.id,action:change.it.action,label:change.it.label,kind:change.kind,phase});}
 function hasPendingWork(){return connected&&buffer.some(b=>b.kind==='work');}
 function interruptRpSpeech(){
  for(let i=buffer.length-1;i>=0;i--)if(buffer[i].kind==='rp')buffer.splice(i,1);
  let interrupted=false;
  for(const n of agents.values())if(n.spoken?.kind==='rp'){
   n.spoken=null;n.speakingUntil=0;interrupted=true;
  }
  if(interrupted)saidUntil=Math.max(t,...[...agents.values()].map(n=>n.speakingUntil));
 }
 function tell(n,text,kind,id,jobId,extra={}){
  if(!clean(text))return;
  const chars=Array.from(text).length,wait=Math.min(22,Math.max(3,chars/18+1.5));
  const b={roleId:n.id,role:n.id,speaker:names[n.id],kind,label:kind==='work'?'Робота':'Побутове RP',text,id:kind==='rp'?epoch+':'+id:id,jobId:jobId||null,holdSeconds:wait,queuedAt:wallClock(),...extra};
  if(kind==='work'){
   // Preserve the actual server sequence, including long messages; only flavour is disposable.
   const k=buffer.findIndex(x=>x.kind!=='work');if(k<0)buffer.push(b);else buffer.splice(k,0,b);
   interruptRpSpeech();
  }else if(buffer.filter(q=>q.kind==='rp').length<2)buffer.push(b);
 }
 function speak(){
  if(!buffer.length||t<saidUntil)return;
  const b=buffer.shift(),n=agents.get(b.roleId);
  if(!n||(b.kind==='rp'&&n.live?.stage)||b.duel&&(!agents.has('bit')||!agents.has('noks')||d(agents.get('bit').p,agents.get('noks').p)>3.35)){return;}
  n.spoken=b; n.speakingUntil=t+b.holdSeconds; saidUntil=t+b.holdSeconds;lastSay=t;onBubble(b);
 }
 function modelStart(role,m,idx){
  let folio=null;
  if(m.group?.isObject3D){
   folio=new Group();folio.name='Папка реального результату';folio.visible=false;folio.position.set(.03,1.00,.31);folio.rotation.set(-.92,0,.065);m.group.add(folio);
   for(const [w,h,th,y,z,color] of [[.35,.245,.018,0,0,0x80562c],[.326,.22,.022,-.005,.014,0xffe6bc],[.352,.24,.012,-.003,.033,0xdd9c45],[.105,.043,.013,.126,.032,0xdd9c45],[.14,.043,.002,.048,.042,0xf3dbac]]){
    const part=new Mesh(new BoxGeometry(w,h,th),new MeshStandardMaterial({color,roughness:.89}));part.position.set(0,y,z);folio.add(part);}
  }
  const prev=resume?.agents?.[role],saved=Array.isArray(prev?.p)&&prev.p.length===3&&prev.p.every(Number.isFinite)?nav.nearest(prev.p):null;
  const n={id:role,i:idx,model:m,folio,radius:({arnold:.35,leia:.28,bit:.29,noks:.30,taras:.29,mira:.27,sova:.32}[role]||.29),gait:createLocomotion({height:m.group?.userData?.height||1.74,roleId:role,soleProfile:m.getSoleProfile?.()}),blockedFor:0,repathAt:0,undockRetargetAt:0,yieldState:null,yieldCooldown:0,lastMove:null,lastMoveAt:-10,waitingTraffic:false,waitingPath:null,waitingTarget:null,doorWait:null,doorPhase:null,mood:'neutral',arrivedAt:0,p:saved||nav.nearest(spawns[idx]),off:[0,0,0],passing:[0,0],target:null,path:[],pose:'idle',arrived:false,wait:1+idx*.94,turn:0,
   facing:Number.isFinite(prev?.facing)?prev.facing:idx*.5,cycle:Math.max(0,Number(prev?.cycle)||0),level:0,speakingUntil:0,spoken:null,live:null,lastKey:'',deliver:[],holding:null};
  position(m.group,n.p);if(m.group?.rotation)m.group.rotation.y=n.facing;agents.set(role,n);
 }
 for(const [i,id] of ROLES.entries())if(models.has(id))modelStart(id,models.get(id),i);
 function cancel(n){
  if(n.target){const c=n.target;if(n.arrived){emit(n,c,'leave');}if(claimed.get(c.it.id)===n.id)claimed.delete(c.it.id);}
  n.target=null;n.pendingUse=null;n.path=[];n.blockedFor=0;n.repathAt=0;n.undockRetargetAt=0;n.yieldState=null;n.yieldCooldown=0;n.lastMove=null;n.lastMoveAt=-10;localTraffic?.reset?.(n.id);n.waitingPath=null;n.waitingTarget=null;n.arrived=false;n.wait=t+.2;n.doorWait=null;n.doorPhase=null;
 }
 function propose(n,it,kind='rp',cause='habit',ttl=9,pt=null,pose=null){
  if(!it||!Array.isArray(it.point)||it.point.length<3||!it.point.every(Number.isFinite))return false;
  if(['command','habit'].includes(cause)&&it.kind!=='door'&&!/stairs/.test(it.id)&&claimed.has(it.id)&&claimed.get(it.id)!==n.id)return false;
  if(kind==='rp'&&[...agents.values()].some(a=>a.live?.stage&&atReservedPlace(it.id,a)))return false;
  let p=pt||it.point;
  if(!pt&&it.id==='g-dining'&&cause!=='scene'){
   const seat=items.get('g-dining-chair-'+(n.i%4));if(seat?.point)p=seat.point;
  }
  if(cause==='command'&&/stairs|landing-stair/.test(it.id)){
   const up=n.p[1]<1.6;
   // Do not reserve the actual stair tread as a destination. Each resident
   // walks through the landing to a distinct standing mark.
   const slots=up?[[4.8,Y,6.4],[5.8,Y,6.4],[6.8,Y,6.4],[7.8,Y,6.4],[12.5,Y,6.4],[13.5,Y,6.4],[14.5,Y,6.4]]:[[5,0,.5],[6,0,.5],[7,0,.5],[8,0,.5],[12.7,0,.5],[13.7,0,.5],[14.7,0,.5]];
   p=nav.nearest(slots[n.i]||slots[0]);
  }
  // The driveway is navigable, not just decoration. A command at either
  // exterior threshold leads across it and lets the door close after passage.
  if(cause==='command'&&it.id==='garage-gate')p=[-2.49,0,n.p[2]<0?.86:-1.1];
  if(cause==='command'&&it.id==='g-entrance')p=[5.705,0,n.p[2]<0?.8:-1.0];
  if(cause==='command'&&it.kind==='door'&&!/garage-gate|g-entrance/.test(it.id)){
   const door=doors.find(d=>d.it===it);
   if(door){door.u.setGripSide?.(n.p);const grip=contactCenter(resolveContacts(it,'door'));
    if(grip){const side=Math.sign(projection(door,p).normal)||Math.sign(projection(door,n.p).normal)||1,f=it.floor===1?1:0;
     for(const dist of [Math.max(.28,n.radius-.015),.34,.40,.48,.56,.64]){
      const q=[grip[0]+door.n[0]*side*dist,p[1],grip[2]+door.n[1]*side*dist];
      if(nav.clear(q[0],q[2],f)){p=q;break;}
     }
    }
   }
  }
  const targetPose=pose||pickPose(it,n.id);
  const hasSeat=/terminal|^up-.*-desk$|g-dining/.test(it.id);
  if(!pt&&!['door','seat','bed'].includes(it.kind)&&!hasSeat&&!['sleep','swim','sit'].includes(targetPose)){
   const center=contactCenter(resolveContacts(it,targetPose));
   if(center&&Math.abs(center[1]-p[1])<1.6){
    const len=Math.hypot(p[0]-center[0],p[2]-center[2]);
    if(len>.36){const f=p[1]>1.6?1:0;for(let dist=targetPose==='kneel'?.26:.36;dist<Math.min(.80,len);dist+=.04){const candidate=[center[0]+(p[0]-center[0])*dist/len,p[1],center[2]+(p[2]-center[2])*dist/len];
     if(nav.clear(candidate[0],candidate[2],f)){p=candidate;break;}}}
   }
  }
  const path=nav.route(n.p,p);if(!path)return false;
  cancel(n);n.target={it,kind,cause,ttl,pt:p,goal:path.at(-1)||p,pose:targetPose};n.path=path;n.arrived=false;n.pose='walk';n.wait=t;claimed.set(it.id,n.id);emit(n,n.target,'depart');
  return true;
 }
 function routine(n){
  const opt=habits[n.id]||[];for(let i=0;i<opt.length;i++){
   const j=n.cycle++%opt.length,item=items.get(opt[j]);
   if(!item||claimed.has(item.id)&&claimed.get(item.id)!==n.id)continue;
   if(propose(n,item,'rp','habit',item.kind==='bed'?20+(j+n.i)%7:8+(j*3+n.i)%13))return;
  }
  n.wait=t+4;
 }
 function meetingMarks(board){
  const marks=[],base=board.point,offsets=[
   [-.95,-.10],[0,-.10],[.95,-.10],[1.90,-.10],
   [-1.08,-.92],[-.12,-.92],[.84,-.92],[1.80,-.92],[2.76,-.92],
   [-.86,.68],[.14,.68],[1.13,.68],[2.12,.68],[3.1,.68],
   [2.85,-.10],[3.8,-.10],[-1.60,-1.55],[-.65,-1.55],[.30,-1.55],[1.25,-1.55],[2.2,-1.55],[3.15,-1.55]
  ];
  for(const [x,z] of offsets){
   const q=nav.nearest([base[0]+x,base[1],base[2]+z]);
   if(nav.clear(q[0],q[2],q[1]>1.6?1:0)&&marks.every(m=>d(m,q)>.82))marks.push(q);
   if(marks.length>=7)break;
  }
  return marks;
 }
 // The presenter stands at the end of the actual shared table; the six
 // residents use its six real keyboards and physical rolling chairs.
 function conferenceId(n){return n.id==='arnold'?'g-worktable':'g-terminal-'+chairs[n.id];}
 function atReservedPlace(id,n){
  const desk=conferenceId(n);
  return id===desk||(n.id!=='arnold'&&id==='g-chair-'+(chairs[n.id]-1));
 }
 function conferencePose(n){
  if(n.live.stage==='meeting'||n.live.stage==='waiting')return 'listen';
  if(n.live.stage==='review')return n.id==='arnold'?'think':'read';
  return n.id==='arnold'?'think':n.id==='leia'||n.id==='mira'?'type':'work';
 }
 function work(n){
  if(!n.live?.stage)return false;
  const it=items.get(conferenceId(n));if(!it)return false;
  for(const other of agents.values())if(other!==n&&other.target?.kind==='rp'&&atReservedPlace(other.target.it.id,n))cancel(other);
  return propose(n,it,'work','conference',Infinity,it.point,conferencePose(n));
 }
 function arrive(n){
  const v=n.target;if(!v)return;n.arrived=true;n.arrivedAt=t;n.wait=t+v.ttl;n.pose=v.pose;
  const center=nav.centers.get(v.it.id);if(center&&Math.hypot(center[0]-n.p[0],center[1]-n.p[2])>.03)n.facing=Math.atan2(center[0]-n.p[0],center[1]-n.p[2]);
  const fn=v.it.onUse||v.it.object?.userData?.onUse;
  const door=doors.find(d=>d.it===v.it);
  if(door){if(!door.want||door.u.open===false){door.u.setGripSide?.(n.p);requestDoor(door,n);n.doorWait=door;n.doorPhase='opening';}
   else{n.doorWait=door;n.doorPhase='passing';v.pose='idle';}}

  else if(typeof fn==='function'&&(v.cause==='command'||v.cause==='habit')){
   const delay=Number(v.it.object?.userData?.hqContactPhase?.delay)||0;
   if(delay>0)n.pendingUse={fn,object:v.it.object,at:t+delay,kind:v.kind};else fn.call(v.it.object||v.it,{roleId:n.id,kind:v.kind,at:t});
  }
  if(v.cause==='pickup'&&n.deliver.length){n.holding=n.deliver.shift();if(n.folio)n.folio.visible=true;}
  if(v.cause==='artifact'&&n.holding){v.it.object?.userData?.putArtifact?.();n.holding=null;if(n.folio)n.folio.visible=false;}
  emit(n,v,'arrive');
  // RP now originates only from the server scene timeline.
 }
 function startDelivery(n){
  if(!n.holding){const desk=items.get('g-terminal-'+chairs[n.id])||items.get('g-worktable')||items.get('g-standup');
   return !!desk&&propose(n,desk,'work','pickup',.85,null,'idle');}
  const it=items.get('g-folder')||items.get('g-worktable')||items.get('g-standup');
  return !!it&&propose(n,it,'work','artifact',2,null,'idle');
 }
 // Wall time and animation time diverge when WebView2 suspends the tab.
 // Only resumption/restore discards old queued lines; a continuous active
 // conversation must not lose legitimate speech while it waits its turn.
 function reconcileFresh(){
  if(stopped)return;
  const now=wallClock();
  for(let i=buffer.length-1;i>=0;i--)if(buffer[i].kind==='work'&&!freshWork(buffer[i],now))buffer.splice(i,1);
  let cleared=false;
  for(const n of agents.values())if(n.spoken?.kind==='work'&&!freshWork(n.spoken,now)){
   n.spoken=null;n.speakingUntil=0;cleared=true;
  }
  if(cleared)saidUntil=Math.max(t,...[...agents.values()].map(n=>n.speakingUntil));
 }
 function setState(s,{resume:resuming=false}={}){
  if(stopped||!s||typeof s!=='object')return;
  if(resuming)reconcileFresh();
  connected=s.connected!==false && (!('error'in s)||!s.error);
  if(!connected){for(const n of agents.values()){if(n.target?.kind==='work')cancel(n);n.live=null;n.lastKey='';
    if(n.spoken?.kind==='work'){n.spoken=null;n.speakingUntil=0;}}
   saidUntil=Math.max(t,...[...agents.values()].map(n=>n.speakingUntil));
   for(let i=buffer.length-1;i>=0;i--)if(buffer[i].kind==='work')buffer.splice(i,1);return;}
  const jobs=arr(s.jobs), byJob=new Map(jobs.map(x=>[String(x.id),x])),workers=arr(s.workers),msgs=arr(s.messages),art=arr(s.artifacts);
  // A normal work line must still belong to a running job. The only
  // exception is the exact authoritative closing report from its owner.
  // Reverse first: API sends DESC(at, rowid), including equal-time turns.
  const order=[...msgs].reverse().sort((a,b)=>timeVal(a.at||a.createdAt)-timeVal(b.at||b.createdAt));
  const realJobs=new Set(jobs.filter(j=>j.status==='running').map(j=>String(j.id)));
  for(const id of realJobs)knownRunning.add(id);
  while(knownRunning.size>600)knownRunning.delete(knownRunning.values().next().value);
  const terminalByJob=new Map();
  for(const m of order){
   const j=byJob.get(String(m.jobId));
   if(j&&TERMINAL_REPORTS.has(j.status)&&m.reportStatus===j.status&&m.stage==='review'&&
      (m.role||m.roleId)===(j.role||j.roleId)&&m.id!=null)terminalByJob.set(String(j.id),m);
  }
  const closing=b=>sameReport(b,terminalByJob.get(String(b?.jobId)));
  const stillEligible=b=>realJobs.has(String(b.jobId))||closing(b);
  for(let i=buffer.length-1;i>=0;i--)if(buffer[i].kind==='work'&&!stillEligible(buffer[i]))buffer.splice(i,1);
  let staleSpeaker=false;for(const n of agents.values())if(n.spoken?.kind==='work'&&!stillEligible(n.spoken)){
   n.spoken=null;n.speakingUntil=0;staleSpeaker=true;
  }
  if(staleSpeaker)saidUntil=Math.max(t,...[...agents.values()].map(n=>n.speakingUntil));
  for(const n of agents.values()){
   const w=workers.find(x=>(x.role||x.roleId)===n.id),assigned=w?.jobId?byJob.get(String(w.jobId)):null;
   const pending=jobs.find(j=>(j.role||j.roleId)===n.id&&j.status==='queued');
   const own=jobs.find(j=>(j.role||j.roleId)===n.id&&j.status==='running');
   const active=(assigned?.status==='running'&&w?.status==='running'?assigned:null)||(!assigned&&own)||null;
   const meeting=(s.meeting?.active===true||s.meeting?.status==='running')&&(!s.meeting.jobId||realJobs.has(String(s.meeting.jobId)))&&arr(s.meeting?.participants).some(a=>(typeof a==='string'?a:(a?.id||a?.role||a?.roleId))===n.id);
   const waiting=assigned?.status==='running'&&['done','needs_attention','failed'].includes(w?.status);
   let stage=active?(w?.stage==='review'?'review':w?.stage==='meeting'?'meeting':'work'):(waiting?'waiting':meeting?'meeting':null);
   if(meeting&&active)stage='meeting';
   n.live={stage,status:waiting?w.status:stage?'running':pending?'queued':'idle',jobId:active?.id||(waiting?assigned.id:null)||(meeting?s.meeting?.jobId:null)||pending?.id||null,title:active?.title||(waiting?assigned.title:null)||pending?.title||null};
   const k=stage?'conference|'+(n.live.jobId||'meeting'):'';
   if(stage&&k===n.lastKey&&n.target?.cause==='conference')n.target.pose=conferencePose(n);
   if(k!==n.lastKey){
    if(n.target?.kind==='work'||stage)cancel(n);n.lastKey=k;if(stage)work(n);
   }
  }
  // First load must not reenact history. Once initialized, real live lines
  // are delivered exactly once. Audio metadata may arrive afterwards.
  const first=new Set();if(!hadData){for(const n of agents.values()){if(n.live?.stage){const m=[...order].reverse().find(x=>(x.role||x.roleId)===n.id&&String(x.jobId)===String(n.live.jobId));if(m)first.add(tag(m));}}}
  const queued=new Map(buffer.filter(b=>b.kind==='work').map(b=>[String(b.id),b]));
  for(const m of order){
   const k=tag(m),b=queued.get(k),final=terminalByJob.get(String(m.jobId))===m;
   // Refresh only the *same* buffered report, without replay or substitution.
   if(sameReport(b,m))Object.assign(b,reportVoice(m),{final:final||b.final===true,reportStatus:m.reportStatus||null});
   if(seen.has(k))continue;seen.add(k);
   const n=agents.get(m.role||m.roleId),stamp=timeVal(m.at||m.createdAt),age=wallClock()-stamp,fresh=stamp>0&&age<45000;
   const live=realJobs.has(String(m.jobId))&&(hadData||first.has(k))&&(!(firstNetwork||resuming)||fresh);
   const freshFinal=final&&fresh&&age>=-5000&&(knownRunning.has(String(m.jobId))||firstNetwork);
   if(n&&(live||freshFinal))tell(n,clean(m.text||m.detail),'work',k,m.jobId,{stage:m.stage||null,at:m.at||m.createdAt||null,reportStatus:m.reportStatus||null,final:freshFinal,...reportVoice(m)});
  }
  if(!sceneRestored){const o=items.get('g-folder')?.object;for(const a of art.slice(0,5))if(o?.userData?.putArtifact&&o.userData.artifactCount<5)o.userData.putArtifact();sceneRestored=true;}
  for(const a of art){if(a?.id==null||artSeen.has(a.id))continue;artSeen.add(a.id);const n=agents.get(a.role||a.roleId);if(!firstNetwork&&hadData&&n)n.deliver.push(a);}
  firstNetwork=false;
  // All server snapshots contain ≤300 messages / ≤200 artifacts; keep only
  // rolling key history to avoid unbounded growth during week-long sessions.
  for(const [set,max] of [[seen,1200],[artSeen,800]])while(set.size>max)set.delete(set.values().next().value);
  hadData=true;
 }
 let sceneId=null,sceneSpeaker=null;
 function setRpScene(scene,speaker=null){
  sceneSpeaker=speaker;
  if(sceneId===(scene?.id||null))return;
  sceneId=scene?.id||null;
  for(const n of agents.values())if(n.target?.cause==='scene')cancel(n);
  if(!scene)return;
  const topic=String(scene.topic||'').toLowerCase();
  const spot=({garage:'garage-bench',kitchen:'g-dining',yard:'yard-palapa',ground:'g-standup'})[scene.location]||(/гараж|антон|серверн/.test(topic)?'garage-bench':/кухн|вечер|обід|кава/.test(topic)?'g-dining':/палап|басейн|подвір|сусід/.test(topic)?'yard-palapa':'g-standup');
  const board=items.get(spot)||items.get('g-standup')||items.get('g-dining');
  if(!board)return;
  const members=[...new Set(scene.lines.map(l=>l.role))];
  const marks=meetingMarks(board);
  for(let i=0;i<members.length;i++){
   const n=agents.get(members[i]);if(!n||n.live?.stage||n.deliver.length||n.holding||n.target?.cause==='command')continue;
   if(marks[i])propose(n,board,'rp','scene',Math.max(3,(scene.endsAt-wallClock())/1000+3),marks[i],'listen');
  }
 }
 function command(roleId,objectId){
  if(stopped)return false;const n=agents.get(roleId),it=items.get(objectId);if(!n||!it||n.live?.stage)return false;
  return propose(n,it,'rp','command',8);
 }
 function docking(n,v,dt){
  let dx=0,dy=0,dz=0;
  n.seatId=null;if(n.model.group?.userData)n.model.group.userData.seatHeight=null;
  if(n.arrived&&v&&!['meeting','review','scene'].includes(v.cause)){
   let item=v.it;
   const station=String(item.id).match(/^g-terminal-(\d)$/);
   if(station)item=items.get('g-chair-'+(Number(station[1])-1))||item;
   else if(v.pose==='type'||v.pose==='work'&&item.id.startsWith('up-')){
    item=items.get(item.id.replace(/-desk$/,'-chair'))||item;
   }else if(item.id==='g-dining')item=items.get('g-dining-chair-'+(n.i%4))||item;
   const md=item.object?.userData,seatPoint=md?.hqSeatPoint;
   const seat=Array.isArray(seatPoint)&&seatPoint.length===3&&seatPoint.every(Number.isFinite)?item.object.localToWorld(new Vector3(...seatPoint)).toArray():null;
   const c=seat?[seat[0],seat[2]]:nav.centers.get(item.id);
   if(c&&(item.kind==='bed'||item.kind==='seat'||station||seat)){
    if(item.kind==='bed'){
     // Rig lies along its local X axis. Orient the head toward the pillow
     // and lift onto the authored mattress, rather than lying on the floor.
     const upper=String(item.id).startsWith('up-'),front=item.point[2]<5;
     n.facing=upper?(front?Math.PI/2:-Math.PI/2):-Math.PI/2;
     dy=upper?.63:.65;dx=c[0]-n.p[0];dz=c[1]-n.p[2]+(n.facing>0?.12:-.12);
    }else{
     dx=c[0]-n.p[0];dz=c[1]-n.p[2];n.seatId=item.id;
     if(n.model.group?.userData)n.model.group.userData.seatHeight=Number(item.object?.userData?.hqSeatHeight??item.object?.userData?.seatHeight)||(/g-chair-/.test(item.id)?.5025:/up-.*chair/.test(item.id)?.555:/sofa|lounger/.test(item.id)?.43:/dining-chair/.test(item.id)?.56:.48);
     const desk=v.it.kind==='desk'?nav.centers.get(v.it.id):null;
     if(Number.isFinite(md?.hqSeatYaw)&&item.object?.getWorldDirection){const dir=item.object.getWorldDirection(new Vector3());n.facing=Math.atan2(dir.x,dir.z)+md.hqSeatYaw;}
     else if(desk&&Math.hypot(desk[0]-c[0],desk[1]-c[1])>.10)n.facing=Math.atan2(desk[0]-c[0],desk[1]-c[1]);
     else if(/lounger/.test(item.id))n.facing=Math.PI;
     else if(item.object?.getWorldDirection){const dir=item.object.getWorldDirection(new Vector3());if(dir.lengthSq()>.1)n.facing=Math.atan2(dir.x,dir.z);}
    }
    if(Math.hypot(dx,dz)>1.65)dx=dy=dz=0;
   }
  }
  const blend=1-Math.exp(-7*dt),nextOff=n.off.map((q,i)=>q+([dx,dy,dz][i]-q)*blend);
  const desired=[n.p[0]+nextOff[0],n.p[1]+nextOff[1],n.p[2]+nextOff[2]],curr=[n.p[0]+n.off[0],n.p[1]+n.off[1],n.p[2]+n.off[2]];
  let safe=true;for(const a of agents.values())if(a!==n){
   const p=[a.p[0]+a.off[0],a.p[1]+a.off[1],a.p[2]+a.off[2]],gap=n.radius+a.radius+.035;
   if(Math.abs(p[1]-desired[1])<.52&&Math.hypot(p[0]-desired[0],p[2]-desired[2])<gap&&Math.hypot(p[0]-desired[0],p[2]-desired[2])<Math.hypot(p[0]-curr[0],p[2]-curr[2])){safe=false;break;}
  }
  if(safe)n.off=nextOff;
  // Actual movement resolves body separation before docking.
  n.passing[0]=0;n.passing[1]=0;
  position(n.model.group,[n.p[0]+n.off[0]+n.passing[0],n.p[1]+n.off[1],n.p[2]+n.off[2]+n.passing[1]]);
 }
 function update(dt,now){
  if(stopped||!(dt>0)||!Number.isFinite(dt))return;
  // A background tab never teleports through the house on resume.
  dt=Math.min(.25,dt);t+=dt;
  const actors=[...agents.values()].map(n=>({id:n.id,position:n.p,path:n.path,radius:n.radius}));
  const permits=traffic.decide(actors,{clear:nav.clear}),doorPermits=doorTraffic.decide(actors,{clear:nav.clear});
  for(const n of agents.values()){
   if(n.arrived&&t>=n.wait)cancel(n);
   if(n.arrived&&n.doorWait&&n.doorPhase==='opening'&&(!n.doorWait.want||n.doorWait.u.open===false))requestDoor(n.doorWait,n);
   if(n.pendingUse&&t>=n.pendingUse.at){const u=n.pendingUse;n.pendingUse=null;u.fn.call(u.object,{roleId:n.id,kind:u.kind,at:t});}
   if(connected&&(n.deliver.length||n.holding)&&!['command','artifact','pickup'].includes(n.target?.cause)&&!n.live?.stage)startDelivery(n);
   if(!n.target&&t>=n.wait){if(n.live?.stage){if(!work(n))n.wait=t+2;}else routine(n);}
   let v=n.target;
   n.waitingTraffic=false;
   if(v&&!n.arrived&&Math.hypot(n.off[0],n.off[2],n.off[1])>.065){
    // Leave the seat/bed docking first. Moving the invisible nav anchor
    // while the actual body is still offset was the source of a rare overlap.
    n.waitingTraffic=true;
    if(t>=n.undockRetargetAt){
     n.undockRetargetAt=t+.65;
     const body=n.p.map((q,i)=>q+n.off[i]),peers=[...agents.values()].filter(a=>a!==n).map(a=>({position:a.p.map((q,i)=>q+a.off[i]),radius:a.radius}));
     const exit=nav.safeDockExit(n.p,body,peers,n.radius);
     if(exit){const path=nav.route(exit,v.goal||v.pt);if(path){
      // Rebase the invisible anchor without moving the rendered body.
      n.p=exit;n.off=body.map((q,i)=>q-exit[i]);n.path=path;localTraffic.reset?.(n.id);
     }}
    }
   }else if(v&&!n.arrived){
    const stairPermit=permits.get(n.id)||{allowed:true,maxAdvance:Infinity},doorPermit=doorPermits.get(n.id)||{allowed:true};
    const permit=!doorPermit.allowed?doorPermit:stairPermit;
    let stage=false,walkPath=n.path,yielding=false;
    if(n.yieldState&&permit.allowed){
     const y=n.yieldState,peer=agents.get(y.peerId),peerClear=!peer||Math.hypot(peer.p[0]+peer.off[0]-n.p[0],peer.p[2]+peer.off[2]-n.p[2])>n.radius+(peer?.radius||.29)+.75;
     if(!y.path.length){
      if(!y.holdUntil)y.holdUntil=t+1.15;
      if(t>=y.holdUntil&&(peerClear||t>=y.holdUntil+2.5)){n.yieldState=null;n.path=nav.route(n.p,v.goal||v.pt)||n.path;walkPath=n.path;localTraffic.reset?.(n.id);}
      else{yielding=true;walkPath=y.path;n.waitingTraffic=true;}
     }else{yielding=true;walkPath=y.path;}
    }
    if(!yielding&&!permit.allowed&&permit.waitingTarget&&!permit.inside){
     stage=true;const target=nav.nearest(permit.waitingTarget);
     if(!n.waitingTarget||d(n.waitingTarget,target)>.05||!n.waitingPath){
      n.waitingTarget=target;n.waitingPath=nav.route(n.p,target)||[];
     }
     walkPath=n.waitingPath;
    }else if(!yielding&&permit.allowed&&n.waitingPath){
     n.path=nav.route(n.p,v.goal||v.pt)||n.path;n.waitingPath=null;n.waitingTarget=null;walkPath=n.path;
    }
    const speed=([1.13,1.24,1.41,1.16,1.30,1.20,1.25][n.i]||1.2)*(v.kind==='work'?1.13:1);
    let miles=stage||yielding?dt*speed:Math.min(permit.maxAdvance??Infinity,dt*speed);
    if(stage||yielding){n.doorWait=null;n.doorPhase=null;}
    if(!permit.allowed&&!stage){n.waitingTraffic=true;miles=0;}
    if(permit.allowed&&!stage&&!yielding&&!guard(n))miles=0;
    while(walkPath.length&&miles>EPS){const p=walkPath[0],dst=d(n.p,p);
     if(dst<EPS){walkPath.shift();continue;}
     const l=Math.min(miles,dst),u=l/dst,desired=n.p.map((q,i)=>q+(p[i]-q)*u),onStair=(n.p[1]>.005&&n.p[1]<Y-.005)||(desired[1]>.005&&desired[1]<Y-.005)||Math.abs(desired[1]-n.p[1])>.001;
     const others=[...agents.values()].filter(a=>a!==n).map(a=>({id:a.id,position:[a.p[0]+a.off[0],a.p[1]+a.off[1],a.p[2]+a.off[2]],radius:a.radius,rank:a.i,waiting:a.waitingTraffic||a.blockedFor>.50,active:!!a.target&&!a.arrived}));
     const safe=localTraffic.resolve({id:n.id,position:n.p,desired,target:p,others,radius:n.radius,clear:(x,z,floor,pos)=>onStair&&stairAt(pos)||nav.clear(x,z,floor)||(n.doorPhase==='passing'&&n.doorWait&&Math.abs(projection(n.doorWait,pos).lat)<n.doorWait.width*.5-.045&&Math.abs(projection(n.doorWait,pos).normal)<.34),narrow:onStair||!!n.doorWait&&(atPhysicalDoor(n.doorWait,n.p,.05)||atPhysicalDoor(n.doorWait,desired,.05)),dt});
     const recoverBlocked=()=>{
      n.waitingTraffic=true;n.blockedFor+=dt;
      if((safe.repath||n.blockedFor>.85)&&t>=n.repathAt&&!onStair&&!n.doorWait){
       n.repathAt=t+1.15+n.i*.08;const target=yielding?n.yieldState?.point:stage?n.waitingTarget:(v.goal||v.pt);
       let next=target&&nav.routeAround(n.p,target,others,n.radius,!stage&&!yielding&&/terminal|^up-.*-desk$|g-dining|chair|sofa|lounger/.test(v.it.id));
       if(!next&&target&&!others.some(o=>Math.abs(o.position[1]-n.p[1])<.52&&Math.hypot(o.position[0]-n.p[0],o.position[2]-n.p[2])<n.radius+o.radius+.48))next=nav.route(n.p,target);
       if(next&&next.length&&(walkPath.length===0||d(next[0],walkPath[0])>.10||!others.some(o=>Math.abs(o.position[1]-n.p[1])<.52&&Math.hypot(o.position[0]-n.p[0],o.position[2]-n.p[2])<n.radius+o.radius+.38))){
        if(yielding)n.yieldState.path=next;else if(stage)n.waitingPath=next;else{n.path=next;v.goal=next.at(-1)||v.goal;}
        localTraffic.reset?.(n.id);n.blockedFor=0;
       }else if(!stage&&!yielding&&n.blockedFor>1.8&&t>=n.yieldCooldown){
        // Two moving residents can occupy opposite ends of a one-body
        // corridor. Only the greater stable rank yields, never both.
        const blockers=others.filter(o=>o.active&&o.waiting&&Math.abs(o.position[1]-n.p[1])<.52&&Math.hypot(o.position[0]-n.p[0],o.position[2]-n.p[2])<n.radius+o.radius+.38);
        const peer=blockers.sort((a,b)=>a.rank-b.rank)[0];
        if(peer&&n.i>peer.rank&&blockers.every(o=>o.rank<n.i)){
         n.yieldCooldown=t+5;const pocket=nav.yieldPocket(n.p,peer,others,n.radius);
         if(pocket){n.yieldState={...pocket,peerId:peer.id,holdUntil:0};localTraffic.reset?.(n.id);n.blockedFor=0;}
        }
       }
      }
     };
     if(!safe.allowed||d(n.p,safe.position)<.00001){recoverBlocked();break;}
     const dx=safe.position[0]-n.p[0],dz=safe.position[2]-n.p[2],length=Math.hypot(dx,dz),dir=length>.001?[dx/length,dz/length]:null;
     // A genuine reversal has a brief planted-foot turn; never alternate
     // antagonistic vectors while trapped between a wall and another actor.
     if(dir&&n.lastMove&&t-n.lastMoveAt<.30&&dir[0]*n.lastMove[0]+dir[1]*n.lastMove[1]<-.28){
      n.waitingTraffic=true;n.blockedFor+=dt;break;
     }
     // Collision against the actual rendered body (not the nav coordinate).
     // Swept radius uses the current docking offset, before it decays.
     const from=[n.p[0]+n.off[0],n.p[2]+n.off[2]],to=[safe.position[0]+n.off[0],safe.position[2]+n.off[2]],vx=to[0]-from[0],vz=to[1]-from[1],l2=vx*vx+vz*vz;
     const overlap=others.some(o=>{
      if(Math.abs(o.position[1]-(n.p[1]+n.off[1]))>.52)return false;
      const [x,,z]=o.position,radius=n.radius+o.radius+.025,dist0=Math.hypot(from[0]-x,from[1]-z),dist1=Math.hypot(to[0]-x,to[1]-z);
      if(dist0<radius-.003)return dist1<dist0-.0005;
      const u=l2>1e-8?Math.max(0,Math.min(1,((x-from[0])*vx+(z-from[1])*vz)/l2)):0;
      return Math.hypot(from[0]+u*vx-x,from[1]+u*vz-z)<radius-1e-5;
     });
     if(overlap){recoverBlocked();break;}
     // Local bypasses may slightly change the swept path relative to the
     // planned waypoints. Never let a detour sneak across a closed leaf.
     const crossing=doors.find(door=>{
      if(Math.abs(n.p[1]-door.floor)>.15||Math.abs(safe.position[1]-door.floor)>.15)return false;
      const a=projection(door,n.p),b=projection(door,safe.position),dn=b.normal-a.normal;
      if(Math.abs(dn)<1e-6||a.normal*b.normal>0)return false;
      const f=-a.normal/dn;return f>=0&&f<=1&&Math.abs(a.lat+(b.lat-a.lat)*f)<door.width/2+.065;
     });
     if(crossing&&(!crossing.want||crossing.u.isDoorOpen?.()===false||t<crossing.readyAt)){
      requestDoor(crossing,n);n.doorWait=crossing;n.doorPhase='opening';n.waitingTraffic=true;break;
     }
     const prev=n.p; n.p=safe.position;n.blockedFor=Math.max(0,n.blockedFor-dt*2);if(dir){n.lastMove=dir;n.lastMoveAt=t;}
     const heading=Math.atan2(n.p[0]-prev[0],n.p[2]-prev[2]);
     // Facing follows accepted movement, with a damped turn rather than a
     // frame-by-frame snap. An idle blocked resident maintains orientation.
     if(Math.hypot(n.p[0]-prev[0],n.p[2]-prev[2])>.002)n.facing+=wrap(heading-n.facing)*(1-Math.exp(-9*dt));
     miles-=d(prev,n.p);
     if(d(n.p,p)<.005){walkPath.shift();}
     else if(Math.abs(safe.lateral)>.0005){break;}
    }
    if((stage||yielding)&&!walkPath.length)n.waitingTraffic=true;
    if(!stage&&!yielding&&!n.path.length)arrive(n);
   }
   if(n.folio)n.folio.visible=Boolean(n.holding&&(v?.cause==='artifact'||v?.cause==='pickup'));
   const talking=n.spoken&&t<n.speakingUntil, speech=talking?speakingMotion(n,n.spoken):null;
   const actTime=n.arrived?t-n.arrivedAt:0;
   let pose=v?.pose||'idle',mood=moodFor(n,v);
   if(v&&!n.arrived){
    if(n.waitingTraffic&&!n.doorWait){pose='idle';mood='neutral';}
    else if(n.doorPhase==='opening'||n.doorPhase==='waiting'){pose=n.doorPhase==='opening'&&n.doorWait?.openedBy===n.id?'door':'listen';mood='neutral';}
    else if(v.cause==='artifact')pose='carry';
    else if(v.kind==='work'&&n.id==='bit'&&!n.doorWait&&n.path.length>0&&d(n.p,n.path[0])>1.8)pose='run';
    else pose='walk';
   }else if(v?.it.kind==='door')pose=t<n.doorWait?.readyAt?'door':actTime<1?'reach':'idle';
   else if(v?.cause==='scene'){
    const other=sceneSpeaker&&agents.get(sceneSpeaker);
    if(other&&other!==n&&d(other.p,n.p)>.2)n.facing=Math.atan2(other.p[0]-n.p[0],other.p[2]-n.p[2]);
    pose=talking?(speech?.gesture||'talk'):'listen';mood=talking?speech.mood:n.id==='noks'?'skeptical':'neutral';
   }else if(v?.cause==='conference'&&n.arrived){
    // Speaking releases the keyboard IK so gestures read. The chair's
    // seatHeight still anchors the pelvis during listening or gesturing.
    if(talking){pose=speech.gesture;mood=speech.mood;}
    else if(n.live?.stage==='review'&&actTime%12>9.6)pose='think';
   }else if(talking&&['idle','talk','listen','think','point','inspect','look','gesture','check','read'].includes(pose)){
    pose=speech.gesture;mood=speech.mood;
   }else if(v?.kind==='work'&&v.cause!=='pickup'&&v.cause!=='artifact'&&n.arrived){
    if((n.id==='leia'||n.id==='mira')&&v.pose==='type'&&actTime%18>15.5){pose='think';mood='serious';}
    if(v.cause==='meeting'&&actTime%13>11&&!talking)pose='think';
    if(v.cause==='review'&&actTime%11>8)pose='point';
   }else if(!v&&!talking&&t%27>25.4){pose=n.id==='noks'?'yawn':n.id==='mira'?'stretch':'look';mood=pose==='yawn'?'tired':'neutral';}
   // Talking is a visual reaction to the exact visible line. When working
   // at a desk or washing hands, retain the pose and animate the mouth.
   n.pose=pose;n.mood=mood;docking(n,v,dt);
   let contacts=null;
   if(n.doorWait&&n.doorPhase==='opening'&&n.doorWait.openedBy===n.id){
    const door=n.doorWait,phase=door.u.hqContactPhase?.door||door.u.hqContactPhase;
    const age=door.openStarted==null?0:t-door.openStarted;
    const release=Number(phase?.releaseEnd),start=Number(phase?.releaseStart)||Math.max(0,release-.16);
    const strength=Number.isFinite(release)?Math.min(1,Math.max(0,(release-age)/Math.max(.06,release-start))):1;
    if(strength>.01)contacts=resolveContacts(door.it,'door',strength);
   }
   else if(v&&n.arrived&&(v.cause!=='conference'||(n.live?.stage==='work'&&!talking&&['type','work'].includes(pose)))&&v.it.kind!=='door'&&!['scene','meeting','review','pickup','artifact'].includes(v.cause)&&!(v.cause==='command'&&/garage-gate|g-entrance/.test(v.it.id))){
    const raw=v.it.object?.userData?.hqContactPhase,phase=raw?.[pose]||raw?.door||raw;
    const release=Number(phase?.releaseEnd??phase?.release),start=Number(phase?.releaseStart)||Math.max(0,release-.15);
    const blend=Math.min(1,Math.max(0,actTime/.20),Math.max(0,(n.wait-t)/.25),Number.isFinite(release)?Math.max(0,(release-actTime)/Math.max(.06,release-start)):1);
    contacts=blend>.01?resolveContacts(v.it,pose,blend,n.seatId):null;
   }
   const center=contactCenter(contacts);
   if(n.arrived&&['type','work','tools','repair','wash','reach','check','door'].includes(pose)&&!contacts&&!['scene','meeting','review'].includes(v?.cause)){pose='inspect';n.pose=pose;}
   if(center&&n.model.group.userData.seatHeight==null){
    const [x,y,z]=n.model.group.position.toArray();
    if(Math.hypot(center[0]-x,center[2]-z)>.14)n.facing=Math.atan2(center[0]-x,center[2]-z);
   }
   face(n,n.facing,dt);n.model.group.updateMatrixWorld?.(true);
   if(contacts&&['door','reach'].includes(pose)&&Boolean(contacts.left)!==Boolean(contacts.right)){
    const k=contacts.left?'left':'right',target=contacts[k],other=k==='left'?'right':'left';
    const a=n.model.bones?.get?.('upperarm.'+(k==='left'?'L':'R')),b=n.model.bones?.get?.('upperarm.'+(other==='left'?'L':'R'));
    if(a&&b&&b.getWorldPosition(new Vector3()).distanceTo(new Vector3(...target))+.10<a.getWorldPosition(new Vector3()).distanceTo(new Vector3(...target))){
     contacts[other]=contacts[k];delete contacts[k];if(contacts[k+'Normal']){contacts[other+'Normal']=contacts[k+'Normal'];delete contacts[k+'Normal'];}
    }
   }
   const gait=n.gait.update({position:n.model.group.position.toArray(),yaw:n.model.group.rotation.y,dt,mode:pose,stairs:stairAt(n.p)});n.model.pose?.(pose,t+n.i*.36,dt,{mood,talking:!!talking,contacts,gait});

  }
  serviceDoors();
  speak();
 }
 function getStatus(){return Object.fromEntries([...agents.values()].map(n=>[n.id,{id:n.id,roleId:n.id,name:names[n.id],pose:n.pose,state:n.pose,
  phase:n.target?(n.arrived?'arrive':'depart'):'idle',kind:n.target?.kind||'rp',cause:n.target?.cause||null,objectId:n.target?.it.id||null,
  label:n.target?.it.label||null,action:n.target?.it.action||null,position:[...n.p],worldPosition:n.model.group.position.toArray(),radius:n.radius,waitingTraffic:n.waitingTraffic,waypoint:n.path[0]?[...n.path[0]]:null,blockedFor:n.blockedFor,yielding:!!n.yieldState,floor:n.p[1]>1.6?1:0,status:connected?(n.live?.status||'idle'):'unknown',
  emotion:n.mood,doorId:n.doorWait?.id||null,doorPhase:n.doorPhase,stage:n.live?.stage||null,jobId:n.live?.jobId||null,title:n.live?.title||null}]));}
 function checkpoint(){return {at:wallClock(),epoch,seen:[...seen].slice(-1200),artSeen:[...artSeen].slice(-800),hadData,rpNo,banterIx,nextBanterDelay:Math.max(0,nextBanter-t),buffer:buffer.slice(-30),agents:Object.fromEntries([...agents].map(([id,n])=>[id,{p:[...n.p],facing:n.facing,cycle:n.cycle}]))};}
 function deferSpeech(b){
  const n=agents.get(b?.roleId||b?.role);
  if(!n||b?.kind!=='work'||n.spoken?.kind!=='work'||!sameReport(n.spoken,b))return false;
  n.spoken=null;n.speakingUntil=0;
  saidUntil=Math.max(t,...[...agents.values()].map(a=>a.speakingUntil));return true;
 }
 function restoreSpeech(b,seconds){const n=agents.get(b?.roleId);if(!n||!(seconds>0))return false;if(b.kind==='rp'&&(hasPendingWork()||[...agents.values()].some(a=>a.spoken?.kind==='work'&&a.speakingUntil>t)))return false;n.spoken=b;n.speakingUntil=t+seconds;saidUntil=Math.max(saidUntil,t+seconds);lastSay=t;return true;}
 function dispose(){stopped=true;for(const n of agents.values())if(n.folio){n.folio.parent?.remove(n.folio);for(const part of n.folio.children){part.material.dispose();part.geometry.dispose();}}agents.clear();claimed.clear();seen.clear();artSeen.clear();buffer.length=0;}
 return {update,setState,reconcileFresh,hasPendingWork,interruptRpSpeech,setRpScene,command,getStatus,checkpoint,restoreSpeech,deferSpeech,dispose};
}
