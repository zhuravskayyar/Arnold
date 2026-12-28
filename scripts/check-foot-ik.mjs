import fs from 'node:fs/promises';import {gunzipSync} from 'node:zlib';import * as T from '../web/arnold-three.js';import {instantiateGLB} from '../web/inc-rigged.js';import {createLocomotion,stairAt,STAIR} from '../web/inc-locomotion.js';
const people={arnold:'Nestor',leia:'Lin',bit:'Samir',noks:'Oskar',taras:'Daniel',mira:'Maya',sova:'Ivo'},data=[],errors=[];const pos=b=>b.getWorldPosition(new T.Vector3()),dt=1/30;
for(const [id,n] of Object.entries(people)){
 const a=await instantiateGLB(gunzipSync(await fs.readFile(new URL('../web/inc-model-'+n+'.ahq',import.meta.url))),id,async()=>null);
 for(const dir of ['flat','up','down']){
  const locom=createLocomotion({height:a.group.userData.height,roleId:id});const rows=[];let p=[dir==='flat'?2:10.5,dir==='down'?3.2:0,dir==='up'?.4:dir==='down'?5.72:2],yaw=dir==='down'?Math.PI:0;
  locom.reset?.(p,yaw);for(let f=0;f<305;f++){
   const walk=f>6&&f<266,delta=walk?(dir==='flat'?.040:dir==='up'?.018:-.018):0;
   p=[p[0],dir==='flat'?0:Math.min(3.2,Math.max(0,((p[2]+delta)-STAIR.z0)/(STAIR.z1-STAIR.z0)*3.2)),p[2]+delta];a.group.position.fromArray(p);a.group.rotation.y=yaw;a.group.userData.seatHeight=null;
   const gait=locom.update({position:p,yaw,dt,mode:walk?'walk':'idle',stairs:stairAt(p)});
   a.pose(walk?'walk':'idle',f*dt,dt,{gait});a.group.updateMatrixWorld(true);
   const statuses=a.getGaitStatus();for(const [k,v] of Object.entries(statuses))if(v.blend>.98){
    const tag=k==='left'?'L':'R',u=pos(a.bones.get('shin.'+tag)).sub(pos(a.bones.get('thigh.'+tag))),l=pos(a.bones.get('foot.'+tag)).sub(pos(a.bones.get('shin.'+tag)));const q=a.group.getWorldQuaternion(new T.Quaternion()).invert(),signed=u.applyQuaternion(q).cross(l.applyQuaternion(q)).x;
    rows.push({k,error:v.error,reachable:v.reachable,planted:v.planted,knee:v.kneeAngle,signed,calibrated:v.surfaceCalibrated});
   }
  }
  const plants=rows.filter(x=>x.planted),reach=plants.filter(x=>x.reachable),p95=values=>values.sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*.95))];
  const stat={id,dir,frames:rows.length,planted:plants.length,reachable:reach.length,maxReach:Math.max(0,...reach.map(x=>x.error)),p95AllPlanted:p95(plants.map(x=>x.error)),maxAll:Math.max(...plants.map(x=>x.error)),maxKnee:Math.max(...rows.map(x=>x.knee)),backward:rows.filter(x=>x.knee>3&&x.signed<-.001).length,calibrated:rows.every(x=>x.calibrated)};
  data.push(stat);if(reach.some(x=>x.error>.008)||stat.backward||stat.maxKnee>145.05||!stat.calibrated)errors.push(stat);
 }
}
console.log(JSON.stringify({data,errors},null,2));if(errors.length)process.exitCode=1;
