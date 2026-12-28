/**
 * Independent integration QA — actual exported character meshes, authored
 * objects and their *world-space* palm anchors, not simulated bone stubs.
 *
 * node scripts/check-contact-integration.mjs
 * node scripts/check-contact-integration.mjs --all --strict
 * node scripts/check-contact-integration.mjs --quick --json
 *
 * Default: each declared contact prop at least once, plus ground/upper/yard
 * exemplars with all seven actors, then simultaneous stair/door traffic.
 * --all: all actors × all contact props. --strict: non-zero on observed
 * failures; --json: structured results, no prose.
 *
 * Offline, read-only; does not mutate real HQ work/jobs or publish changes.
 */
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from '../web/arnold-three.js';
import * as Ground from '../web/inc-ground.js';
import * as Upper from '../web/inc-upper.js';
import * as Yard from '../web/inc-yard.js';
import {instantiateGLB} from '../web/inc-rigged.js';
import {createBehavior} from '../web/inc-behavior.js';
const flags=new Set(process.argv.slice(2)),all=flags.has('--all'),quick=flags.has('--quick'),strict=flags.has('--strict'),json=flags.has('--json');
const roleFilter=process.argv.find(x=>x.startsWith('--role='))?.split('=')[1];
const objectFilter=process.argv.find(x=>x.startsWith('--objects='))?.split('=')[1]?.split(',');
const ROLES={arnold:'Nestor',leia:'Lin',bit:'Samir',noks:'Oskar',taras:'Daniel',mira:'Maya',sova:'Ivo'},ids=Object.keys(ROLES);
const HANDS=['left','right'],TAGS={left:'L',right:'R'},DT=.10;
const v=new T.Vector3(),v2=new T.Vector3(),q=new T.Quaternion(),m=new T.Matrix3();
const a3=x=>x?.isVector3?x.toArray():Array.isArray(x)?x.slice(0,3):x&&[x.x,x.y,x.z].every(Number.isFinite)?[x.x,x.y,x.z]:null;
const valid=x=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const round=n=>Number.isFinite(n)?Number(n.toFixed(4)):null;
const pctl=(a,p)=>{if(!a.length)return null;const b=[...a].sort((a,b)=>a-b);return b[Math.min(b.length-1,Math.floor((b.length-1)*p))]};
function makeScene(){
 const root=new T.Group(),items=new Map(),add=zone=>it=>{
  if(items.has(it.id))throw Error('duplicate object '+it.id);
  if(!it.object?.isObject3D||!valid(it.point))throw Error('invalid interactive '+it.id);
  items.set(it.id,{...it,zone});
 };
 const ground=Ground.buildGround(root,add('ground')),upper=Upper.buildUpper(root,add('upper')),yard=Yard.buildYard(root,add('yard'));
 root.updateMatrixWorld(true);
 return {root,items,ground,upper,yard,contacts:[...items.values()].filter(it=>it.object.userData.hqContacts&&Object.keys(it.object.userData.hqContacts).length)};
}
function worldAnchor(it,entry,hand){
 const anchor=entry?.[hand];if(!anchor)return null;
 const space=anchor.isObject3D?anchor:it.object;let p;
 space.updateWorldMatrix(true,false);
 if(anchor.isObject3D)p=anchor.getWorldPosition(new T.Vector3());
 else if(valid(anchor))p=new T.Vector3(...anchor).applyMatrix4(it.object.matrixWorld);
 else return {error:'invalid anchor'};
 const localNormal=entry[hand+'Normal'];let normal=null;
 if(localNormal!==undefined){
  if(!valid(localNormal)||Math.hypot(...localNormal)<.1)return {error:'invalid normal'};
  // A marker attached to a moving hinge/leaf has moving normal space too.
  normal=new T.Vector3(...localNormal).applyNormalMatrix(new T.Matrix3().getNormalMatrix(space.matrixWorld)).normalize().toArray();
 }
 return {point:p.toArray(),normal,space:space.name||space.uuid};
}
function anchorEntries(it){
 const result=[],sets=[['default',it.object.userData.hqContacts||{}],...Object.entries(it.object.userData.hqSeatContacts||{})];
 for(const [seatId,contacts] of sets)for(const [pose,x] of Object.entries(contacts))
  for(const hand of HANDS){const w=worldAnchor(it,x,hand);if(w)result.push({pose,seatId,hand,...w});}
 return result;
}
function auditAnchors(scene){
 const result=[];let total=0;for(const it of scene.contacts){
  const anchors=anchorEntries(it),box=new T.Box3().setFromObject(it.object,true);total+=anchors.length;
  for(const a of anchors){
   if(a.error||!valid(a.point)){result.push({object:it.id,pose:a.pose,hand:a.hand,issue:a.error||'invalid world point'});continue;}
   const b=box.isEmpty()?Infinity:box.distanceToPoint(new T.Vector3(...a.point));
   if(b>.095)result.push({object:it.id,pose:a.pose,hand:a.hand,issue:'anchor outside authored fixture geometry',outsideM:round(b),point:a.point.map(round)});
   if(Math.abs(Math.hypot(...(a.normal||[1,0,0]))-1)>.001)result.push({object:it.id,pose:a.pose,hand:a.hand,issue:'non-unit world normal'});
  }
 }
 return {fixtures:scene.contacts.length,total,issues:result};
}
async function loadActor(id,root){
 const file=new URL('../web/inc-model-'+ROLES[id]+'.ahq',import.meta.url),buf=gunzipSync(fs.readFileSync(file));
 const actor=await instantiateGLB(buf,id,async()=>null);root.add(actor.group);
 if(!actor.meshes?.length||actor.bones?.size!==28)throw Error('actual rig contract '+id);
 // Geometry evidence independent of the controller's contactStatus: inspect
 // only vertices weighted to each actual palm and each actual shoe sole.
 const sample={L:[],R:[],soleL:[],soleR:[]};
 for(const mesh of actor.meshes){
  const ps=mesh.geometry.attributes.position,skin=mesh.geometry.attributes.skinIndex,weight=mesh.geometry.attributes.skinWeight;
  if(!ps||!skin||!weight)throw Error(id+' missing skin attributes');
  for(const tag of ['L','R']){
   const hi=mesh.skeleton.bones.findIndex(b=>b.name==='hand.'+tag),fi=mesh.skeleton.bones.findIndex(b=>b.name==='foot.'+tag);
   if(hi<0||fi<0)throw Error('missing hand/foot bones '+id);
   let hands=[],soles=[];
   for(let i=0;i<ps.count;i++){
    let hw=0,fw=0;for(let j=0;j<4;j++){const ix=skin.array[i*4+j],w=weight.getComponent(i,j);if(ix===hi)hw+=w;if(ix===fi)fw+=w;}
    if(hw>=.65)hands.push(i);
    if(fw>=.6&&ps.getY(i)<.10)soles.push(i);
   }
   function evenly(a,limit){if(a.length<=limit)return a;return Array.from({length:limit},(_,j)=>a[Math.floor(j*a.length/limit)]);}
   sample[tag].push({mesh,indices:evenly(hands,100)});
   sample['sole'+tag].push({mesh,indices:evenly(soles,55)});
  }
 }
 if(!['L','R','soleL','soleR'].every(k=>sample[k].some(x=>x.indices.length)))throw Error(id+' actual palm/sole sample missing');
 actor.__sample=sample;return actor;
}
function posedVertex(mesh,index,out){return mesh.getVertexPosition(index,out).applyMatrix4(mesh.matrixWorld);}
function worldUpdate(actor){actor.group.updateMatrixWorld(true);for(const mesh of actor.meshes)mesh.skeleton.update();}
function nearestActualPalm(actor,hand,target){
 let best=Infinity;const p=new T.Vector3(...target),q=new T.Vector3();
 for(const x of actor.__sample[TAGS[hand]])for(const i of x.indices)best=Math.min(best,posedVertex(x.mesh,i,q).distanceTo(p));
 return best;
}
function actualPalmPose(actor,hand){
 const value=actor.getPalmPose?.(TAGS[hand]);
 return {position:a3(value?.position??value?.point??value?.p??value?.center??value),normal:a3(value?.normal??value?.palmNormal)};
}
function contactStatus(actor,hand){
 const st=actor.getContactStatus?.();
 return st?.[hand]??st?.[TAGS[hand]]??null;
}
function tick(scene,sim,time,dt=DT){
 // Same deterministic prop motion loop order as HQ runtime. Door handle
 // Object3D anchors move with their actual hinge, drawer or sliding leaf.
 Ground.updateGround?.(scene.ground,time,dt);
 Upper.updateUpper?.(scene.upper,time,dt);
 Yard.updateYard?.(scene.yard,time,dt);
 sim.update(dt,time);
 scene.root.updateMatrixWorld(true);
}
function receiveAction(scene,events,a){
 events.push(a);
 // Mirror the browser runtime: a real yard prop follows the actual action
 // clock (mug, drawer, grill etc.). Testing only its rest anchor would miss
 // movement-specific hand tracking errors.
 if(a.phase==='arrive'&&scene.items.get(a.objectId)?.kind!=='door')Yard.playYardAction?.(scene.yard,a.objectId);
}
function reportIssue(a,issue,more={}){a.push({issue,...more});}
function findClosestExpected(it,hand,requested,pose,oneHand=false){
 // The runtime may use the nearer anatomical hand for a single physical
 // door/handle, without moving the authored grip. Both hands must still
 // correspond on two-handed fixtures (keyboard, steering, wash etc.).
 const either=oneHand&&['door','reach'].includes(pose),expected=anchorEntries(it).filter(a=>(a.hand===hand||either)&&!a.error&&valid(a.point));
 const ranked=expected.map(x=>({...x,distance:distance(x.point,requested)})).sort((a,b)=>a.distance-b.distance);
 return ranked[0]||null;
}
async function testContacts(scene){
 const tests=[],issues=[],actors={};
 const exemplar=['g-terminal-1','g-sink','g-owner-door','g-fridge','up-oskar-desk','up-sink','garage-bench','yard-grill','yard-pool','yard-tea']
 .filter(id=>scene.contacts.some(x=>x.id===id));
 // Also cover at least one actual contact fixture per zone even if a fixture
 // ID changed. No fake anchor or invented model in these tests.
 for(const zone of ['ground','upper','yard'])if(!exemplar.some(id=>scene.items.get(id)?.zone===zone)){
  const it=scene.contacts.find(o=>o.zone===zone);if(it)exemplar.push(it.id);
 }
 const planned=new Map(ids.map(id=>[id,new Set(all?scene.contacts.map(x=>x.id):exemplar)]));
 if(!all&&!quick)scene.contacts.forEach((it,i)=>planned.get(ids[i%ids.length]).add(it.id));
 if(quick){
  const list=['g-terminal-1','g-sink','up-oskar-desk','up-sink','garage-bench','yard-tea'].filter(id=>scene.items.has(id));
  for(const id of ids)planned.set(id,new Set(list.length?list:exemplar.slice(0,3)));
 }
 for(const id of ids){
  if(roleFilter&&roleFilter!==id)continue;
  if(objectFilter)planned.set(id,new Set(objectFilter));
  const actor=await loadActor(id,scene.root),people=new Map([[id,actor]]);
  actors[id]={contactApi:typeof actor.getContactStatus==='function',palmApi:typeof actor.getPalmPose==='function'};
  const rawPose=actor.pose.bind(actor);let recording=null,t=0;
  actor.pose=(state,clock,dt,emotion)=>{
   rawPose(state,clock,dt,emotion);
   if(!recording||!emotion?.contacts)return;
   const C=emotion.contacts;let relevant=false;worldUpdate(actor);
   for(const hand of HANDS){
    const target=a3(C[hand]);if(!valid(target))continue;
    const expected=findClosestExpected(recording.it,hand,target,state,Boolean(C.left)!==Boolean(C.right));
    // When travelling to a fixture, the brain may also legitimately push
    // an unrelated doorway handle. Keep only the tested object's contact.
    if(!expected||expected.distance>.65&&recording.phase!=='arrive')continue;
    relevant=true;
    const cs=contactStatus(actor,hand),actual=actualPalmPose(actor,hand),position=actual.position||a3(cs?.actual);
    const blend=Number(cs?.blend??C.blend??1),weight=Number(C[hand+'Weight']??1);
    // Early contact ramps and deliberate release frames are not failures.
    const rawPhase=recording.it.object.userData.hqContactPhase,phaseSpec=rawPhase?.[state]||rawPhase?.door||rawPhase,elapsed=recording.arrivedAt==null?null:t-recording.arrivedAt;
    const release=Number(phaseSpec?.releaseEnd??phaseSpec?.release),transient=Number.isFinite(release)&&elapsed!==null;
    // Grasp-open-release interactions are intentionally brief. An already
    // released hand must not be scored against the fully-open moving leaf.
    const withinWindow=!transient||elapsed>=Math.min(.2,phaseSpec.delay??phaseSpec.holdUntil??.2)-.015&&elapsed<=release+.065;
    const active=withinWindow&&blend>=(transient?.50:.72)&&weight>=(transient?.50:.72);
    const expectedNormal=a3(C[hand+'Normal'])||expected.normal,actualNormal=actual.normal||a3(cs?.palmNormal);
    let angle=null;
    if(valid(expectedNormal)&&valid(actualNormal)){
     const cosine=-(expectedNormal[0]*actualNormal[0]+expectedNormal[1]*actualNormal[1]+expectedNormal[2]*actualNormal[2])/(Math.hypot(...expectedNormal)*Math.hypot(...actualNormal)||1);
     angle=Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI;
    }
    const error=valid(position)?distance(position,target):null,meshDistance=nearestActualPalm(actor,hand,target);
    if(active){
     const tag=TAGS[hand],S=actor.bones.get('upperarm.'+tag)?.getWorldPosition(new T.Vector3()).toArray(),E=actor.bones.get('forearm.'+tag)?.getWorldPosition(new T.Vector3()).toArray(),W=actor.bones.get('hand.'+tag)?.getWorldPosition(new T.Vector3()).toArray();
     const wearer=actor.group.getWorldPosition(new T.Vector3()).toArray();
     recording.samples[hand].push({elapsed,seatHeight:actor.group.userData.seatHeight??null,wearer,shoulder:S,elbow:E,wrist:W,armLengths:[distance(S,E),distance(E,W)],targetDistance:distance(S,target),wristDistance:distance(S,W),error,meshDistance,anchorDelta:expected.distance,normalError:angle,reachable:cs?.reachable,declaredError:cs?.error,requested:target,actual:position,state});}
   }
   if(relevant)recording.frames++;
  };
  let events=[];
  const sim=createBehavior({people,interactions:scene.items,onAction:x=>{receiveAction(scene,events,x);if(recording&&x.phase==='arrive'&&x.objectId===recording.it.id)recording.arrivedAt=t;},onBubble:()=>{},wallClock:()=>Date.UTC(2026,0,1)+t*1000});
  for(const objectId of planned.get(id)){
   const it=scene.items.get(objectId);if(!it)continue;
   events=[];recording={it,phase:'depart',samples:{left:[],right:[]},frames:0};
   const accepted=sim.command(id,objectId);let arrival=null,maxFrames=950,settled=0;
   if(accepted)for(let f=0;f<maxFrames;f++){
    t+=DT;tick(scene,sim,t);const st=sim.getStatus()[id];recording.phase=st?.phase||'idle';
    if(st?.objectId===objectId&&st?.phase==='arrive'){
     if(arrival===null)arrival=t;
     settled+=DT;if(settled>=3.8)break;
    }else if(arrival!==null)break;
   }
   const finalStatus=sim.getStatus()[id],test={role:id,object:objectId,accepted,arrived:arrival!==null,contactFrames:recording.frames,hands:{},approach:it.point.map(round),finalStatus:{phase:finalStatus?.phase,pose:finalStatus?.pose,position:finalStatus?.position?.map(round),worldPosition:finalStatus?.worldPosition?.map(round),waitingTraffic:finalStatus?.waitingTraffic,doorId:finalStatus?.doorId,doorPhase:finalStatus?.doorPhase},anchors:anchorEntries(it).map(x=>({pose:x.pose,hand:x.hand,point:x.point?.map(round),normal:x.normal?.map(round)}))};
   for(const hand of HANDS){
    const ss=recording.samples[hand],err=ss.map(x=>x.error).filter(Number.isFinite),dist=ss.map(x=>x.meshDistance).filter(Number.isFinite),delta=ss.map(x=>x.anchorDelta).filter(Number.isFinite),angles=ss.map(x=>x.normalError).filter(Number.isFinite);
    if(ss.length)test.hands[hand]={samples:ss.length,pose:ss.at(-1).state,p50ErrorM:round(pctl(err,.5)),p95ErrorM:round(pctl(err,.95)),p95MeshGapM:round(pctl(dist,.95)),p95AnchorDeltaM:round(pctl(delta,.95)),p95NormalErrorDeg:round(pctl(angles,.95)),unreachable:ss.filter(s=>s.reachable===false).length,last:{requested:ss.at(-1).requested.map(round),actual:ss.at(-1).actual?.map(round)||null,actor:ss.at(-1).wearer.map(round),shoulder:ss.at(-1).shoulder.map(round),elbow:ss.at(-1).elbow.map(round),wrist:ss.at(-1).wrist.map(round),seatHeight:ss.at(-1).seatHeight,armLengths:ss.at(-1).armLengths.map(round),shoulderTargetM:round(ss.at(-1).targetDistance),shoulderWristM:round(ss.at(-1).wristDistance)}};
   }
   const more={role:id,object:objectId};
   // Sitting and sleeping intentionally use seat/back/mattress geometry, not
   // a perpetual forced palm on an incidental armrest/blanket marker. Audit
   // them against the real rig posture instead of a false missing-hand error.
   if(arrival!==null&&(it.kind==='seat'||it.kind==='bed'||objectId==='g-stairs')){
    worldUpdate(actor);const hip=actor.bones.get('pelvis').getWorldPosition(new T.Vector3()),head=actor.bones.get('head').getWorldPosition(new T.Vector3()),seatHeight=Number(actor.group.userData.seatHeight),expected=Number(it.object.userData.hqSeatHeight??it.object.userData.seatHeight??seatHeight);
    test.posture={kind:it.kind,pose:finalStatus?.pose,hip:hip.toArray().map(round),head:head.toArray().map(round),seatHeight:Number.isFinite(seatHeight)?round(seatHeight):null,expectedSeatHeight:Number.isFinite(expected)?round(expected):null,soleLeft:actualSole(actor,'L')?.map(round),soleRight:actualSole(actor,'R')?.map(round)};
    if(it.kind==='seat'&&finalStatus?.pose==='sit'&&seatHeight>0){const base=actor.group.getWorldPosition(new T.Vector3()).y;const gap=hip.y-base-seatHeight;test.posture.hipOffsetAboveSeatM=round(gap);if(gap<-.10||gap>.24)reportIssue(issues,'seated pelvis misses authored seat support',{...more,offsetM:round(gap)});}
    else if(it.kind==='bed'&&finalStatus?.pose==='sleep'){const vertical=Math.abs(hip.y-head.y);test.posture.headHipVerticalM=round(vertical);if(vertical>.30)reportIssue(issues,'sleep pose remains upright',{...more,verticalM:round(vertical)});}
   }
   tests.push(test);
   if(!accepted||arrival===null)reportIssue(issues,accepted?'route never arrived':'command rejected',{...more,finalStatus:test.finalStatus,approach:test.approach});
   else if((!recording.frames||!Object.keys(test.hands).length)&&!test.posture)reportIssue(issues,'no settled contact dispatched by behavior',more);
   for(const [hand,h] of Object.entries(test.hands)){
    const ctx={...more,hand,pose:h.pose};
    if(h.unreachable>h.samples*.25)reportIssue(issues,'controller says unreachable',{...ctx,frames:h.unreachable});
    if(h.p95AnchorDeltaM>.04)reportIssue(issues,'target differs from authored world anchor',{...ctx,p95M:h.p95AnchorDeltaM});
    if(h.p95ErrorM===null||h.p95ErrorM>.12)reportIssue(issues,'palm centre misses target',{...ctx,p95M:h.p95ErrorM});
    if(h.p95MeshGapM>.10)reportIssue(issues,'actual weighted palm mesh misses fixture',{...ctx,p95M:h.p95MeshGapM});
    if(h.p95NormalErrorDeg!==null&&h.p95NormalErrorDeg>58)reportIssue(issues,'palm faces away from contact',{...ctx,p95Deg:h.p95NormalErrorDeg});
   }
   recording=null;
  }
  sim.dispose();scene.root.remove(actor.group);
 }
 return {actors,tests,issues,commandTests:tests.length,arrived:tests.filter(t=>t.arrived).length,contactTests:tests.filter(t=>t.contactFrames>0).length};
}
function surfaces(scene){
 const stair=scene.items.get('g-stairs')?.object;if(!stair)throw Error('actual stairs object missing');
 const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0),samples=[];
 // Actual authored mesh intersections, not a presumed stair slope.
 for(let i=0;i<16;i++){
  const z=.75+(i+.5)*4.75/16;ray.set(new T.Vector3(10.5,4.35,z),down);
  const hits=ray.intersectObject(stair,true).filter(h=>h.point.y>=0&&h.point.y<=3.25);
  samples.push({z,y:hits[0]?.point.y??null});
 }
 const opening=[];for(const z of [1.15,2.1,3.2,4.3,5.25]){
  ray.set(new T.Vector3(10.5,3.29,z),down);
  const hits=ray.intersectObject(scene.upper,true).filter(x=>x.point.y>=3.12&&x.point.y<3.29);
  opening.push({z,blocked:hits.length>0,hitY:hits[0]?.point.y??null});
 }
 return {stair,samples,opening};
}
function stairSurfaceAt(s,x,z){
 if(Math.abs(x-10.5)>.74||z<.74||z>5.54)return null;
 const i=Math.max(0,Math.min(15,Math.floor((z-.75)/(4.75/16))));
 return s.samples[i]?.y??null;
}
function soleVertices(actor,tag){
 const points=[],p=new T.Vector3();for(const x of actor.__sample['sole'+tag])for(const i of x.indices)points.push(posedVertex(x.mesh,i,p).clone());
 return points;
}
function actualSole(actor,tag){
 const points=soleVertices(actor,tag);
 points.sort((a,b)=>a.y-b.y);const min=points[0]?.y;
 if(!Number.isFinite(min))return null;
 const q=points.slice(0,6).reduce((a,b)=>a.add(b),new T.Vector3()).multiplyScalar(1/Math.min(6,points.length));
 return [q.x,min,q.z];
}
function inheritedVisible(o){for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;}
function visibilityAudit(scene,s){
 const source=fs.readFileSync(new URL('../web/inc-runtime.js',import.meta.url),'utf8');
 // Runtime should keep the common house/stair group *actually* visible for
 // ground/upper/all. This checks the authored node and flags old parent
 // hiding logic. Actual browser camera framing is additionally manual QA.
 const setFloor=source.slice(source.indexOf('function setFloor('),source.indexOf('function updateItem('));
 const upperAll=/(downstairs\.visible\s*=\s*true)/.test(setFloor)||/stair/i.test(setFloor)&&/visible/.test(setFloor);
 const treads=s.samples.filter(x=>x.y!==null).length;
 return {treads,openShaft:s.opening.every(x=>!x.blocked),stairMeshVisible:inheritedVisible(s.stair),runtimePreservesGroundForUpper:upperAll,opening:s.opening,manualCameraReview:'GPU floor-view framing is not exercised by Node'};
}
async function testPassages(scene){
 const S=surfaces(scene),issues=[],tests=[],actors=new Map(),events=[];let t=0;
 for(const id of ids)actors.set(id,await loadActor(id,scene.root));
 let sim=createBehavior({people:actors,interactions:scene.items,onAction:x=>receiveAction(scene,events,x),onBubble:()=>{},wallClock:()=>Date.UTC(2026,0,1)+t*1000});
 const metric=()=>({arrived:false,arriveAt:null,footErrors:[],penetration:[],targetErrors:[],samples:0,worstPenetration:null});
 const metrics=Object.fromEntries(ids.map(id=>[id,{up:metric(),down:metric()}]));
 let scenarioStart=0;
 function restart(starts){
  sim.dispose();const resume={at:Date.UTC(2026,0,1)+t*1000,agents:Object.fromEntries(ids.map((id,i)=>[id,{p:starts[i],facing:0,cycle:0}]))};
  sim=createBehavior({people:actors,interactions:scene.items,resume,onAction:x=>receiveAction(scene,events,x),onBubble:()=>{},wallClock:()=>Date.UTC(2026,0,1)+t*1000});
  scenarioStart=t;
 }
 let overlaps=0,maxOverlap=0,doorCollisions=0,doorPairs=0,totalStairFrames=0;const blockedStates={};
 const visible=visibilityAudit(scene,S);
 if(S.samples.filter(x=>x.y!==null).length!==16)reportIssue(issues,'stair tread mesh intersections missing',{samples:S.samples});
 if(S.opening.some(x=>x.blocked))reportIssue(issues,'upper slab blocks stair opening',{opening:S.opening});
 if(!visible.runtimePreservesGroundForUpper)reportIssue(issues,'upper view hides staircase parent');
 function step(){
  t+=DT;tick(scene,sim,t);return sim.getStatus();
 }
 function record(status,direction){
  const mid=[];
  for(const id of ids){
   const st=status[id],actor=actors.get(id),rec=metrics[id][direction];
   if(st?.objectId==='g-stairs'&&st.phase==='arrive'&&!rec.arrived){rec.arrived=true;rec.arriveAt=t-scenarioStart;}
   const p=actor.group.position.toArray();
   if(p[1]>.05&&p[1]<3.15&&Math.abs(p[0]-10.5)<1.02&&p[2]>.5&&p[2]<5.7){
    rec.samples++;mid.push({id,p});
    if(rec.samples%2===0){worldUpdate(actor);const planted=[],penetrations=[];
     const gait=actor.getGaitStatus?.()||{};
     for(const tag of ['L','R']){
      const state=gait[tag==='L'?'left':'right'];const foot=actor.getFootPose?.(tag)?.position||actualSole(actor,tag);
      if(foot){const y=stairSurfaceAt(S,foot[0],foot[2]);if(y!==null&&state?.planted&&state.blend>=.72){planted.push(Math.abs(foot[1]-y));if(Number.isFinite(state.error))rec.targetErrors.push(state.error);}}
      // Check real shoe vertices against the tread under each point; a sole
      // centre can land correctly while a projecting toe intersects riser.
      for(const q of soleVertices(actor,tag)){const h=stairSurfaceAt(S,q.x,q.z);if(h===null)continue;const error=q.y-h;penetrations.push(error);
       if(!rec.worstPenetration||error<rec.worstPenetration.error)rec.worstPenetration={error:round(error),time:round(t-scenarioStart),actor:p.map(round),foot:tag,vertex:q.toArray().map(round),supportY:round(h),planted:state?.planted??null,target:state?.requested?.map(round)||null,actual:state?.actual?.map(round)||null};}
     }
     if(planted.length)rec.footErrors.push(...planted);
     if(penetrations.length)rec.penetration.push(Math.min(...penetrations));
    }
   }
  }
  if(mid.length)totalStairFrames++;
  let concurrent=0;for(let i=0;i<mid.length;i++)for(let j=i+1;j<mid.length;j++){
   const a=mid[i],b=mid[j],dxz=Math.hypot(a.p[0]-b.p[0],a.p[2]-b.p[2]),dy=Math.abs(a.p[1]-b.p[1]);
   if(dxz<.35&&dy<.55){concurrent++;overlaps++;}
  }maxOverlap=Math.max(maxOverlap,concurrent);
  const doors=new Map();for(const id of ids){const st=status[id];
   if(st?.doorPhase==='passing'&&st.doorId){const it=scene.items.get(st.doorId),u=it?.object.userData,count=(doors.get(st.doorId)||0)+1;doors.set(st.doorId,count);
    if(u?.isDoorOpen?.()===false)doorCollisions++;
    if(count>1&&u?.doorClearance?.width<1.6)doorPairs++;
   }
  }
 }
 for(const direction of ['up','down']){
  // Independent down scenario: previous failures must not accidentally
  // command still-downstairs residents to go *up* in a descent test.
  if(direction==='down')restart([[2,3.2,6],[4.5,3.2,6],[6,3.2,6],[8,3.2,6.1],[12,3.2,6],[13.2,3.2,6.3],[14.5,3.2,6.3]]);
  for(const id of ids)if(!sim.command(id,'g-stairs'))reportIssue(issues,'stair command rejected',{role:id,direction});
  // Start all seven at once to expose reservation/traffic failures rather
  // than the easy isolated path. Stop only after all seven observed arrival.
  for(let f=0;f<1400;f++){
   const st=step();record(st,direction);
   if(ids.every(id=>metrics[id][direction].arrived))break;
  }
  for(const id of ids){
   if(!metrics[id][direction].arrived){const state=sim.getStatus()[id];blockedStates[direction+':'+id]={position:state.position?.map(round),world:state.worldPosition?.map(round),pose:state.pose,phase:state.phase,objectId:state.objectId,waitingTraffic:state.waitingTraffic,doorId:state.doorId,doorPhase:state.doorPhase};reportIssue(issues,'resident never reached stair landing',{role:id,direction,...blockedStates[direction+':'+id]});}
  }
 }
 // Independent common entrance traffic, with unique destination claims.
 // Sending all seven to a single station would exercise ownership, not doors.
 const doorway='g-entrance',arrivals=new Set(),doorTraversals=new Set(),frontDoorTraversals=new Set(),doorTraverseTimes={},doorTargets=['g-terminal-1','g-terminal-2','g-terminal-3','g-terminal-4','g-terminal-5','g-terminal-6','g-owner-door'];
 const crossings=Object.fromEntries(ids.map(id=>[id,[]])),wallCrossings=[],doorRoutes={};
 // Test the actual outer wall planes, not merely the brain's doorPhase.
 // An allowed alternate driveway route must cross BOTH physical open
 // garage entrance and garage→house doorway, in that order. Never accept
 // an arbitrary path that reaches a target after clipping the shell.
 const boundaries=[
  {axis:2,plane:0,lo:0,hi:16,door:'g-entrance',inward:1},
  {axis:2,plane:.045,lo:-4.8,hi:0,door:'garage-gate',inward:1},
  {axis:0,plane:0,lo:0,hi:6.9,door:'g-garage-door',inward:1},
  {axis:0,plane:0,lo:6.9,hi:12,door:null,inward:1},
  {axis:0,plane:16,lo:0,hi:12,door:null,inward:-1},
  {axis:2,plane:12,lo:0,hi:16,door:'g-terrace',inward:-1},
  {axis:2,plane:6.9,lo:-4.8,hi:0,door:null,inward:-1},
  {axis:0,plane:-4.8,lo:0,hi:6.9,door:null,inward:1}
 ];
 function inspectCrossing(id,p,q){
  if(!p||Math.abs(p[1])>.16||Math.abs(q[1])>.16)return;
  for(const w of boundaries){const a=p[w.axis]-w.plane,b=q[w.axis]-w.plane,d=b-a;
   if(Math.abs(d)<1e-7||a*b>0||Math.abs(a)<1e-7)continue;
   const u=-a/d;if(u<0||u>1)continue;
   const at=p.map((n,i)=>n+(q[i]-n)*u),horizontal=at[w.axis===0?2:0];if(horizontal<w.lo-.005||horizontal>w.hi+.005)continue;
   const obj=w.door?scene.items.get(w.door)?.object:null,c=obj?.userData?.doorClearance;
   const tangent=c?horizontal-c.center[w.axis===0?1:0]:Infinity;
   const physicalOpening=!!c&&Math.abs(tangent)<=c.width/2+.005,open=physicalOpening&&obj.userData.isDoorOpen?.()===true;
   const e={time:round(t-scenarioStart),door:physicalOpening?w.door:null,point:at.map(round),from:p.map(round),to:q.map(round),direction:Math.sign(d)===w.inward?'in':'out',open};
   if(!physicalOpening){wallCrossings.push({role:id,...e,planeAxis:w.axis,plane:w.plane});continue;}
   crossings[id].push(e);if(!open)doorCollisions++;
  }
 }
 if(scene.items.has(doorway)&&doorTargets.every(id=>scene.items.has(id))){
  restart([[0,0,-1.15],[1.0,0,-1.15],[2.0,0,-1.15],[3.0,0,-1.15],[4,0,-1.15],[5,0,-1.15],[-1.0,0,-1.15]]);
  const prev=Object.fromEntries(ids.map(id=>[id,sim.getStatus()[id].worldPosition]));
  for(const [i,id] of ids.entries())if(!sim.command(id,doorTargets[i]))reportIssue(issues,'door destination command rejected',{role:id,target:doorTargets[i]});
  for(let f=0;f<1200;f++){
   const st=step();
   const door=scene.items.get(doorway).object.userData,clearance=door.doorClearance,inside=[];
   for(const [i,id] of ids.entries()){
    const now=st[id]?.worldPosition||st[id]?.position;if(!arrivals.has(id))inspectCrossing(id,prev[id],now);prev[id]=now;
    if(st[id]?.doorPhase==='passing'&&st[id]?.doorId===doorway){
     frontDoorTraversals.add(id);if(door.isDoorOpen?.()===false)doorCollisions++;
     const [x,y,z]=st[id].worldPosition||st[id].position,dx=x-clearance.center[0],dz=z-clearance.center[1],nn=Math.hypot(...clearance.normal),nx=clearance.normal[0]/nn,nz=clearance.normal[1]/nn;
     if(Math.abs(dx*nx+dz*nz)<.38&&Math.abs(-dx*nz+dz*nx)<clearance.width*.5)inside.push(id);
    }
    if(st[id]?.phase==='arrive'&&st[id]?.objectId===doorTargets[i])arrivals.add(id);
   }
   if(clearance.width<1.6&&inside.length>1)doorPairs+=inside.length*(inside.length-1)/2;
   if(arrivals.size===ids.length)break;
  }
  for(const id of ids){const route=crossings[id],front=route.find(e=>e.door===doorway&&e.direction==='in'&&e.open),gate=route.findIndex(e=>e.door==='garage-gate'&&e.direction==='in'&&e.open),garage=gate>=0?route.slice(gate+1).find(e=>e.door==='g-garage-door'&&e.direction==='in'&&e.open):null;
   if(front){doorTraversals.add(id);doorTraverseTimes[id]=front.time;doorRoutes[id]='front-door';}
   else if(garage){doorTraversals.add(id);doorTraverseTimes[id]=garage.time;doorRoutes[id]='open-garage-gate + open-house-door';}
  }
  for(const id of ids)if(!arrivals.has(id)){const a=sim.getStatus()[id];blockedStates['door:'+id]={position:a.position?.map(round),world:a.worldPosition?.map(round),pose:a.pose,phase:a.phase,objectId:a.objectId,waitingTraffic:a.waitingTraffic,doorId:a.doorId,doorPhase:a.doorPhase};}
 }
 for(const id of ids)for(const direction of ['up','down']){
  const a=metrics[id][direction],p95=pctl(a.footErrors,.95),deep=a.penetration.length?Math.min(...a.penetration):null;
  tests.push({role:id,direction,arrived:a.arrived,arriveAtSeconds:round(a.arriveAt),midStairSamples:a.samples,footSamples:a.footErrors.length,p95PlantedFootErrorM:round(p95),p95GaitTargetErrorM:round(pctl(a.targetErrors,.95)),deepestPenetrationM:round(deep),worstPenetration:a.worstPenetration});
  if(a.arrived&&!a.samples)reportIssue(issues,'no actual staircase transit sampled',{role:id,direction});
  if(p95!==null&&p95>.15)reportIssue(issues,'foot floats above/below stair tread',{role:id,direction,p95M:round(p95)});
  if(deep!==null&&deep<-.15)reportIssue(issues,'shoe penetrates staircase',{role:id,direction,depthM:round(deep),worst:a.worstPenetration});
 }
 if(overlaps)reportIssue(issues,'resident centres overlap on staircase',{pairFrames:overlaps,maxConcurrentPairs:maxOverlap});
 if(doorCollisions)reportIssue(issues,'resident passes closed doorway',{frames:doorCollisions});
 if(doorPairs)reportIssue(issues,'more than one resident crosses narrow door simultaneously',{pairFrames:doorPairs});
 if(wallCrossings.length)reportIssue(issues,'resident crosses exterior solid wall',{crossings:wallCrossings});
 if(arrivals.size<ids.length)reportIssue(issues,'not all residents reached doorway destination',{arrived:[...arrivals],target:doorway});
 sim.dispose();for(const actor of actors.values())scene.root.remove(actor.group);
 if(doorTraversals.size<ids.length)reportIssue(issues,'not all residents observed crossing an actual open entry route',{door:doorway,observed:[...doorTraversals]});
 return {visible,geometry:S.samples,tests,blockedStates,totalStairFrames,overlaps,doorCollisions,doorPairs,doorway,doorwayArrivals:[...arrivals],doorTraversals:[...doorTraversals],frontDoorTraversals:[...frontDoorTraversals],doorTraverseTimes,doorRoutes,crossings,wallCrossings,issues};
}
const scene=makeScene(),anchorAudit=auditAnchors(scene);
const report={models:Object.keys(ROLES).length,interactiveObjects:scene.items.size,anchorAudit};
if(!scene.contacts.length)report.incomplete='No hqContacts authored yet';
report.contacts=flags.has('--passages-only')?{actors:{},tests:[],issues:[],commandTests:0,arrived:0,contactTests:0}:await testContacts(scene);
report.passages=flags.has('--contacts-only')?{tests:[],issues:[],visible:null}:await testPassages(scene);
const faults=[...report.anchorAudit.issues,...report.contacts.issues,...report.passages.issues];report.summary={declaredAnchors:anchorAudit.total,commandTests:report.contacts.commandTests,arrived:report.contacts.arrived,contactTests:report.contacts.contactTests,passageTests:report.passages.tests.length,issueCount:faults.length};
if(json)console.log(JSON.stringify(report,null,2));
else{
 console.log('HQ contact integration (actual assets)');console.log(JSON.stringify(report.summary,null,2));
 console.log('Contact/controller API per resident',report.contacts.actors);
 console.log('Stair/passages',JSON.stringify({geometry:report.passages.geometry,visibility:report.passages.visible,overlaps:report.passages.overlaps,doorwayArrivals:report.passages.doorwayArrivals,tests:report.passages.tests},null,2));
 console.log('Observed blockers / warnings:');for(const issue of faults)console.log(JSON.stringify(issue));
}
if(strict&&faults.length)process.exitCode=1;
