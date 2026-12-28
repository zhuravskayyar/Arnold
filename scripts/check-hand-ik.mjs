import fs from 'node:fs/promises';import {gunzipSync} from 'node:zlib';import * as T from '../web/arnold-three.js';import {instantiateGLB} from '../web/inc-rigged.js';
const roles={arnold:'Nestor',leia:'Lin',bit:'Samir',noks:'Oskar',taras:'Daniel',mira:'Maya',sova:'Ivo'},states=['type','work','door','wash','reach','drink'];
const rows=[],errors=[];const axis=(v,q)=>new T.Vector3(...v).applyQuaternion(q),pos=b=>b.getWorldPosition(new T.Vector3());
for(const [id,n] of Object.entries(roles)){
 const actor=await instantiateGLB(gunzipSync(await fs.readFile(new URL('../web/inc-model-'+n+'.ahq',import.meta.url))),id,async()=>null);
 const parent=new T.Group();parent.position.set(1.7,.45,-2.5);parent.rotation.y=.27;parent.add(actor.group);actor.group.position.set(3.2,3.2,2.4);actor.group.rotation.y=.82;
 for(let f=0;f<60;f++){actor.pose('idle',f/60,1/60);parent.updateMatrixWorld(true);}
 const baseLengths={};for(const tag of ['L','R'])baseLengths[tag]=[pos(actor.bones.get('upperarm.'+tag)).distanceTo(pos(actor.bones.get('forearm.'+tag))),pos(actor.bones.get('forearm.'+tag)).distanceTo(pos(actor.bones.get('hand.'+tag)))];
 for(const state of states){
  actor.group.userData.seatHeight=state==='type'||state==='work'?.48:null;
  for(let f=0;f<50;f++){actor.pose(state,f/60,1/60);parent.updateMatrixWorld(true);}
  const q=actor.group.getWorldQuaternion(new T.Quaternion()),F=axis([0,0,1],q),Y=axis([0,1,0],q);const contacts={};
  for(const [tag,k] of [['L','left'],['R','right']]){
   const shoulder=pos(actor.bones.get('upperarm.'+tag)),other=pos(actor.bones.get('upperarm.'+(tag==='L'?'R':'L'))),O=shoulder.clone().sub(other).normalize(),L=baseLengths[tag].reduce((a,b)=>a+b,0);
   let target=shoulder.clone().addScaledVector(F,.64*L).addScaledVector(Y,-.22*L).addScaledVector(O,.035);
   let normal=Y.clone();
   if(state==='door'){target=shoulder.clone().addScaledVector(F,.68*L).addScaledVector(Y,-.17*L).addScaledVector(O,.045);normal=F.clone().negate();}
   if(state==='wash')target=shoulder.clone().addScaledVector(F,.57*L).addScaledVector(Y,-.45*L).addScaledVector(O,-.03);
   if(state==='reach')target=shoulder.clone().addScaledVector(F,.78*L).addScaledVector(Y,.03*L).addScaledVector(O,.02);
   if(state==='drink'){target=shoulder.clone().addScaledVector(F,.39*L).addScaledVector(Y,.17*L).addScaledVector(O,-.11*L);normal=O.clone();}
   if((state==='door'||state==='reach'||state==='drink')&&tag==='R')continue;contacts[k]=target.toArray();contacts[k+'Normal']=normal.toArray();
  }
  let maxLen=0;for(let f=0;f<105;f++){actor.pose(state,f/60,1/60,{contacts});parent.updateMatrixWorld(true);for(const tag of ['L','R']){const S=pos(actor.bones.get('upperarm.'+tag)),El=pos(actor.bones.get('forearm.'+tag)),W=pos(actor.bones.get('hand.'+tag));maxLen=Math.max(maxLen,Math.abs(S.distanceTo(El)-baseLengths[tag][0]),Math.abs(El.distanceTo(W)-baseLengths[tag][1]));}}
  const stat=actor.getContactStatus(),surface={};for(const [key,r] of Object.entries(stat)){
   const P=new T.Vector3(...r.actual),N=new T.Vector3(...r.palmNormal),ray=new T.Raycaster(P.clone().addScaledVector(N,.018),N.clone().negate(),.001,.037);let hit=[];for(const m of actor.meshes){m.skeleton.update();hit.push(...ray.intersectObject(m,false));}surface[key]=hit.length?Math.min(...hit.map(h=>h.point.distanceTo(P))):null;
   if(!r.surfaceCalibrated)errors.push(id+' '+state+' uncalibrated');
   if(r.reachable&&r.error>.009)errors.push(id+' '+state+' '+key+' palm miss '+r.error);
   if(r.elbowAngle>145.05||r.wristAngle>75.05)errors.push(id+' '+state+' excessive joint angle '+r.elbowAngle+'/'+r.wristAngle);
   if(!Number.isFinite(r.error))errors.push(id+' '+state+' NaN');
  }
  if(maxLen>1e-5)errors.push(id+' '+state+' changed limb length');
  rows.push({id,state,stat,surface,maxLen});
 }
 const S=pos(actor.bones.get('upperarm.L')),contacts={left:S.clone().add(new T.Vector3(7,3,7)).toArray(),leftNormal:[0,1,0]};
 for(let f=0;f<80;f++)actor.pose('reach',f/60,1/60,{contacts});
 const far=actor.getContactStatus().left;if(!far||far.reachable||far.error<4||far.elbowAngle>145||!Number.isFinite(far.error))errors.push(id+' failed unreachable clamp');
 for(let f=0;f<80;f++)actor.pose('idle',f/60,1/60,{});
 if(Object.keys(actor.getContactStatus()).length)errors.push(id+' stale contact');
}
const flat=rows.flatMap(r=>Object.values(r.stat)),reach=flat.filter(s=>s.reachable),summary={poses:rows.length,contacts:flat.length,reachable:reach.length,calibrated:flat.filter(s=>s.surfaceCalibrated).length,maxReachableError:Math.max(...reach.map(s=>s.error)),maxWrist:Math.max(...flat.map(s=>s.wristAngle)),maxElbow:Math.max(...flat.map(s=>s.elbowAngle)),normalError:Math.max(...flat.map(s=>s.normalError)),maxLen:Math.max(...rows.map(s=>s.maxLen)),surfaceHits:rows.flatMap(r=>Object.values(r.surface)).filter(x=>x!=null).length,errors};
console.log(JSON.stringify({summary,rows},null,2));if(errors.length)process.exitCode=1;
