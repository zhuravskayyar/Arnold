import assert from 'node:assert/strict';
import * as T from '../web/arnold-three.js';
import * as G from '../web/inc-ground.js';
import * as U from '../web/inc-upper.js';
import * as Y from '../web/inc-yard.js';
import {createBehavior} from '../web/inc-behavior.js';
import {createStairTraffic,createDoorTraffic,atPhysicalDoor,resolveLocalStep,STAIR,createLocomotion,stairSupport} from '../web/inc-locomotion.js';
const ids=['arnold','leia','bit','noks','taras','mira','sova'];
// Pure FIFO and bay checks independent of animation, scene or timing.
{
 const tr=createStairTraffic(),actors=[
  {id:'a',position:[10.5,0,.62],path:[[10.5,3.2,5.5]]},
  {id:'b',position:[10.5,3.2,6.03],path:[[10.5,0,.75]]},
  {id:'c',position:[9.3,0,.70],path:[[10.5,3.2,5.5]]},
  {id:'d',position:[11.7,3.2,6.01],path:[[10.5,0,.75]]}
 ];
 let out=tr.decide(actors);
 assert(out.get('a').allowed);
 for(const id of ['b','c','d'])assert(!out.get(id).allowed&&out.get(id).waitingTarget, id+' missing bay');
 const bays=['b','c','d'].map(id=>out.get(id).waitingTarget);
 for(let i=0;i<bays.length;i++)for(let j=i+1;j<bays.length;j++)assert(Math.hypot(...bays[i].map((v,k)=>v-bays[j][k]))>.82);
 actors.forEach(a=>{const p=out.get(a.id).waitingTarget;if(p)a.position=[...p]});
 out=tr.decide(actors);assert(out.get('a').allowed&&!out.get('b').allowed,'queue survived staging away');
 actors[0].position=[10.5,1.4,2.83];out=tr.decide(actors);assert(out.get('a').inside&&!out.get('b').allowed);
 actors[0].position=[10.5,3.2,5.58];actors[0].path=[[7.8,3.2,5.95]];
 out=tr.decide(actors);assert(!out.get('b').allowed,'must keep exit clear');
 actors[0].position=[9.4,3.2,6.12];out=tr.decide(actors);assert(out.get('b').allowed&&!out.get('c').allowed,'FIFO across direction');
 console.log('Pure stair gate: stable queue, unique bays, exit clearance and FIFO passed.');
}
// Actual two-floor scene; inexpensive rig stubs preserve behavior and hit
// radii while the separate hand/foot suites test the production skinned meshes.
function scene(resume=null){
 const root=new T.Group(),items=new Map(),add=x=>items.set(x.id,x);
 const ground=G.buildGround(root,add),upper=U.buildUpper(root,add),yard=Y.buildYard(root,add);
 const people=new Map(ids.map(id=>[id,{group:new T.Group(),pose(){}}]));for(const m of people.values())root.add(m.group);
 const events=[],sim=createBehavior({people,interactions:items,onAction:e=>events.push(e),resume});
 sim.setState({connected:true,jobs:[],workers:[],messages:[],artifacts:[]});
 let t=0;function step(dt=.1){sim.update(dt,t+=dt);G.updateGround?.(ground,t,dt);U.updateUpper?.(upper,t,dt);Y.updateYard?.(yard,t,dt);}
 return {sim,events,step,items};
}
function run(label,resume){
 const {sim,events,step}=scene(resume),initial=sim.getStatus(),arrive=new Set(),violations=[];
 let minGap=Infinity,maxLane=0,maxMove=0,frames=0,last=initial;
 for(const id of ids)assert(sim.command(id,'g-stairs'),label+' command '+id);
 for(let i=0;i<2200&&arrive.size<7;i++){
  step(.10);frames=i+1;for(const e of events)if(e.objectId==='g-stairs'&&e.phase==='arrive')arrive.add(e.roleId);
  const state=sim.getStatus(),a=Object.values(state),lane=a.filter(n=>n.position[1]>.01&&n.position[1]<3.19&&Math.abs(n.position[0]-STAIR.x)<.8&&n.position[2]>STAIR.z0-.1&&n.position[2]<STAIR.z1+.12);
  maxLane=Math.max(maxLane,lane.length);
  for(const n of a){if(last[n.id])maxMove=Math.max(maxMove,Math.hypot(...n.position.map((v,k)=>v-last[n.id].position[k])));}
  last=state;
  // Only test the virtual body centers during travel; a real sitter/pillow
  // has separate docking contact tests. Starting spawn/route is valid.
  for(let j=0;j<a.length;j++)for(let k=j+1;k<a.length;k++){
   const p=a[j],q=a[k],dy=Math.abs(p.position[1]-q.position[1]);
   if(dy>.52)continue;const dist=Math.hypot(p.position[0]-q.position[0],p.position[2]-q.position[2]);
   if(p.phase==='depart'&&q.phase==='depart'){minGap=Math.min(minGap,dist);const need=(p.radius||.29)+(q.radius||.29);
    if(dist<need-.018&&violations.length<8)violations.push([i,p.id,q.id,dist,need]);}
  }
 }
 const status=sim.getStatus();const data={label,arrived:[...arrive],frames,minGap,maxLane,maxMove,violations,status:Object.fromEntries(Object.entries(status).map(([id,s])=>[id,{p:s.position,phase:s.phase,waiting:s.waitingTraffic,object:s.objectId}]))};
 console.log(JSON.stringify(data));sim.dispose();
 assert.equal(arrive.size,7,label+' expected every actor to arrive');
 assert.equal(violations.length,0,label+' body overlap');assert(maxLane<=1,label+' two residents on staircase');assert(maxMove<.22,label+' discontinuous movement');
 return data;
}
const a=run('all-up',null);
const mixed={at:Date.now(),agents:{
 arnold:{p:[6.5,0,1.75]},leia:{p:[7.65,0,3.25]},bit:{p:[13.15,0,1.10]},
 noks:{p:[7.4,3.2,6.2]},taras:{p:[8.4,3.2,6.2]},mira:{p:[12.65,3.2,6.3]},sova:{p:[14.2,3.2,6.3]}
}};
const b=run('mixed-up-down',mixed);
console.log('Actual staircase scenarios: all residents completed both traffic cases.');

// Independent exterior queue regression from the reported entrance deadlock.
{
 const starts=[[0,0,-1.15],[1.0,0,-1.15],[2.0,0,-1.15],[3.0,0,-1.15],[4,0,-1.15],[5,0,-1.15],[-1.0,0,-1.15]],targets=['g-terminal-1','g-terminal-2','g-terminal-3','g-terminal-4','g-terminal-5','g-terminal-6','g-owner-door'];
 const r={at:Date.now(),agents:Object.fromEntries(ids.map((id,i)=>[id,{p:starts[i],facing:0}]))};
 const {sim,events,step,items}=scene(r),done=new Set(),crossed=new Set(),gateCrossed=new Set(),garageCrossed=new Set();let wallCrossings=0,traversals=0,collisions=0,maxConcurrent=0,frames=0,minGap=Infinity,minPair=null,minDoorGap=Infinity,minWorldGap=Infinity,minWorldClear=Infinity,minWorldPair=null,old=sim.getStatus();
 for(const [i,id] of ids.entries())assert(sim.command(id,targets[i]));
 for(let i=0;i<2000&&done.size<ids.length;i++){
  step(.10);frames=i+1;for(const e of events){if(e.phase==='arrive'&&e.objectId===targets[ids.indexOf(e.roleId)])done.add(e.roleId);}
  const state=sim.getStatus(),list=Object.values(state);let passing=0;
  for(const n of list){
   const a=old[n.id]?.position,b=n.position;
   if(a&&Math.abs(a[1]-b[1])<.001&&b[1]<.15&&a[2]*b[2]<=0&&Math.abs(a[2]-b[2])>.0001){
    const t=-a[2]/(b[2]-a[2]),x=a[0]+(b[0]-a[0])*t;
    if(Math.abs(x-5.705)<.725){crossed.add(n.id);traversals++;if(items.get('g-entrance').object.userData.isDoorOpen?.()===false)collisions++;}
    else if(x>=0&&x<=16&&a[2]<0&&b[2]>0)wallCrossings++;
   }
   for(const [id,set] of [['garage-gate',gateCrossed],['g-garage-door',garageCrossed]]){
    const it=items.get(id),door=it?.object?.userData?.doorClearance;
    if(!a||!door||Math.abs(a[1]-b[1])>.001||b[1]>.15)continue;
    const project=p=>({n:(p[0]-door.center[0])*door.normal[0]+(p[2]-door.center[1])*door.normal[1],l:-(p[0]-door.center[0])*door.normal[1]+(p[2]-door.center[1])*door.normal[0]});
    const v=project(a),w=project(b),delta=w.n-v.n;
    if(v.n*w.n<=0&&Math.abs(delta)>.0001){const u=-v.n/delta,lat=v.l+(w.l-v.l)*u;
     if(u>=0&&u<=1&&Math.abs(lat)<door.width/2+.065){set.add(n.id);if(it.object.userData.isDoorOpen?.()===false)collisions++;}}
   }
   if(atPhysicalDoor({c:[5.705,0],n:[0,1],width:1.23,floor:0},n.position))passing++;
  }
  maxConcurrent=Math.max(maxConcurrent,passing);
  for(let j=0;j<list.length;j++)for(let k=j+1;k<list.length;k++){const a=list[j],b=list[k];if(Math.abs(a.position[1]-b.position[1])<.25&&a.phase==='depart'&&b.phase==='depart'){
   const d=Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2]);if(d<minGap){minGap=d;minPair={frame:i,a,b};}
   const w=Math.hypot(a.worldPosition[0]-b.worldPosition[0],a.worldPosition[2]-b.worldPosition[2]),clearance=w-(a.radius+b.radius);minWorldGap=Math.min(minWorldGap,w);
   if(clearance<minWorldClear){minWorldClear=clearance;minWorldPair={frame:i,a,b};}
   if(a.position[2]<1.1&&b.position[2]<1.1&&a.position[0]<6.3&&b.position[0]<6.3)minDoorGap=Math.min(minDoorGap,d);
  }}
  old=state;
 }
 const status=sim.getStatus(),alternate=[...gateCrossed].filter(id=>garageCrossed.has(id));console.log(JSON.stringify({label:'door-entrance',arrived:[...done],crossed:[...crossed],alternate,wallCrossings,traversals,frames,minGap,minDoorGap,minWorldGap,minWorldClear,minWorldPair,maxConcurrent,collisions,status:Object.fromEntries(Object.entries(status).map(([id,n])=>[id,{p:n.position,phase:n.phase,waiting:n.waitingTraffic,doorId:n.doorId,doorPhase:n.doorPhase}]))}));
 sim.dispose();assert.equal(done.size,7,'entry queue arrival');assert.equal(new Set([...crossed,...alternate]).size,7,'each resident actually crossed the open entrance or both garage thresholds');assert.equal(wallCrossings,0,'no outside-to-inside wall crossing');assert.equal(collisions,0,'door must be open during actual crossing');assert(maxConcurrent<=1,'narrow door reservation');assert(minWorldClear>=.015,'exterior queue body-radius margin');
}
