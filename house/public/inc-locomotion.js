// Arnold HQ locomotion — deterministic world-space planted soles, step phase
// from travelled distance, and non-intersecting lane/avoidance helpers.
// Pure module; it never mutates actors, scenery, jobs or the renderer.
const PI=Math.PI,TAU=2*PI,EPS=1e-8;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
const finite=v=>Array.isArray(v)&&v.length>=3&&v.slice(0,3).every(Number.isFinite);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const horiz=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const xyz=(x,z)=>[x,0,z],copy=p=>[...p];
const forward=yaw=>[Math.sin(yaw),0,Math.cos(yaw)];
const right=yaw=>[Math.cos(yaw),0,-Math.sin(yaw)];
const add=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]);
const cfg={
 arnold:{step:.252,stance:.079,sway:.84},leia:{step:.301,stance:.066,sway:1.04},
 bit:{step:.303,stance:.068,sway:1.06},noks:{step:.298,stance:.071,sway:.95},
 taras:{step:.287,stance:.068,sway:1.00},mira:{step:.297,stance:.063,sway:1.02},
 sova:{step:.231,stance:.085,sway:.72}
};
const gaitModes=new Set(['walk','run','carry']);
export const STAIR=Object.freeze({x:10.5,z0:.75,z1:5.5,y0:0,y1:3.2,count:16,width:1.57,tread:4.75/16,rise:.2});
export function stairAt(position,s=STAIR){
 return Math.abs(position[0]-s.x)<s.width/2+.24&&position[2]>s.z0-.32&&position[2]<s.z1+.27&&
 (position[1]>.005&&position[1]<s.y1-.005 || position[1]<=.005&&position[2]<s.z0+.25 || position[1]>=s.y1-.005&&position[2]>s.z1-.40);
}
export function stairSupport(x,z,baseY,stair,s=STAIR){
 if(stair&&Math.abs(x-s.x)<=s.width/2+.045){
  if(z<s.z0)return s.y0;if(z>=s.z1)return s.y1;
  return s.y0+clamp(Math.floor((z-s.z0)/s.tread)+1,1,s.count)*s.rise;
 }
 return baseY>=s.y1-.035?s.y1:baseY<=s.y0+.035?s.y0:baseY;
}
function makeFoot(p,yaw){return {position:copy(p),planted:true,yaw,weight:0};}
export function createLocomotion({height=1.74,roleId='',stance,stepLength,stair=STAIR,soleProfile}={}){
 const H=clamp(Number(height)||1.74,1.35,2.1),personal=cfg[roleId]||{step:.285,stance:.068,sway:1};
 const half=clamp(Number(stance)||H*personal.stance,.075,.19);
 const normalStep=clamp(Number(stepLength)||H*personal.step,.26,.7);
 const soleLead=.042*H;
 let previous=null,yaw0=0,phase=0,distance=0,speed=0,blend=0,step=normalStep,progress=0,active=false,swingSide='left',feet=null,swingStart=null,swingYaw=0,mode0='idle',settle=null,restCount=0;
 function floorAt(p,baseY,onStair,groundHeight){
  // Optional caller ground provider receives exact world x/z and support metadata.
  const value=typeof groundHeight==='function'?groundHeight(p[0],p[2],{baseY,stairs:onStair,stair}):undefined;
  return Number.isFinite(value)?value:stairSupport(p[0],p[2],baseY,onStair,stair);
 }
 function uphillExtent(side,yaw){
  const a=soleProfile?.[side]||{toe:.188,heel:.237,halfWidth:.075};const c=Math.cos(yaw),s=Math.abs(Math.sin(yaw));
  return Math.max(0,c)*(Number(a.toe)||.188)+Math.max(0,-c)*(Number(a.heel)||.237)+s*(Number(a.halfWidth)||.075);
 }
 function placeSole(side,q,baseY,yaw,onStair,fn){
  // The actual shoe projects beyond its measured calibration point. On a
  // stair, allow downhill overhang but never put toe/heel inside the next
  // *higher* riser. Center still rests on the current tread.
  if(onStair&&Math.abs(q[0]-stair.x)<stair.width*.5+.045&&q[2]<stair.z1){
   const j=Math.floor((q[2]-stair.z0)/stair.tread),extent=uphillExtent(side,yaw);
   const upper=j<0?stair.z0:stair.z0+(j+1)*stair.tread;
   if(j<stair.count-1&&q[2]+extent+.041>upper){
    const lower=j<0?-Infinity:stair.z0+j*stair.tread;
    q[2]=Math.max(lower+.002,upper-extent-.041);
   }
  }
  q[1]=floorAt(q,baseY,onStair,fn);return q;
 }
 function neutral(side,p,yaw,onStair,fn,lead=soleLead){
  const q=add(add(p,forward(yaw),lead),right(yaw),(side==='left'?-1:1)*half);
  // lead=0 is an intermediate unsnapped horizontal origin for swing/land.
  if(lead===0){q[1]=p[1];return q;}
  return placeSole(side,q,p[1],yaw,onStair,fn);
 }
 function init(pos,yaw,onStair,groundHeight){
  previous=copy(pos);yaw0=yaw;phase=0;distance=0;speed=blend=0;progress=0;active=false;step=normalStep;swingSide='left';settle=null;restCount=0;
  feet={left:makeFoot(neutral('left',pos,yaw,onStair,groundHeight),yaw),right:makeFoot(neutral('right',pos,yaw,onStair,groundHeight),yaw)};
 }
 function snapshot(pos,dir,stairs,moving,settling){
  return {phase,blend,speed,distance,stepLength:step,stanceHalf:half,stairs,moving,settling,active:moving||settling,
   direction:copy(dir),left:{...feet.left,position:copy(feet.left.position)},right:{...feet.right,position:copy(feet.right.position)}};
 }
 function startSwing(side){swingSide=side;swingStart=copy(feet[side].position);swingYaw=feet[side].yaw;feet[side].planted=false;}
 function land(pos,yaw,dir,onStair,groundHeight){
  const ahead=step*.42+soleLead,q=add(neutral(swingSide,pos,yaw,onStair,groundHeight,0),dir,ahead);
  placeSole(swingSide,q,pos[1],yaw,onStair,groundHeight);
  const f=feet[swingSide];f.position=q;f.yaw=yaw;f.planted=true;f.weight=1;
  startSwing(swingSide==='left'?'right':'left');progress=0;
 }
 function inverseSmooth(v){let a=0,b=1;for(let i=0;i<12;i++){const m=(a+b)*.5;if(smooth(m)<v)a=m;else b=m;}return (a+b)*.5;}
 function stairWindow(dz){return dz>=0?[.22,.92]:[.06,.78];}
 function stairEase(dz,t){const [a,b]=stairWindow(dz);return smooth((t-a)/(b-a));}
 function airEnvelope(t){return smooth((t-.16)/.18)*smooth((.97-t)/.19);}
 function stairHeightAlong(from,to,t,lift,airBuffer=0){
  const z0=from[2],z1=to[2],dz=z1-z0,at=u=>Math.min(Math.max(z0,z1),z0+dz*stairEase(dz,u)+airBuffer*airEnvelope(u));
  const e=smooth(t);
  let y=stair.y0,baseA=stair.y0,baseB=stair.y0;
  // The airborne sole's uphill-most edge may briefly go farther than its
  // touchdown. Evaluate each physical riser and pre-raise / delay lowering
  // around its exact swept-time crossing; there is no discontinuous max jump.
  for(let j=0;j<stair.count;j++){
   const h=stair.z0+j*stair.tread,was=z0>=h,is=z1>=h;
   baseA+=was?stair.rise:0;baseB+=is?stair.rise:0;
   let factor=was?1:0;
   if(h>Math.max(z0,z1)+airBuffer+.000001||h<Math.min(z0,z1)-.000001){
    y+=factor*stair.rise;continue;
   }
   let left=0,prev=was;
   for(let k=1;k<=32;k++){
    const right=k/32,next=at(right)>=h;
    if(next!==prev){
     let a=left,b=right;
     for(let q=0;q<9;q++){const m=(a+b)*.5;if((at(m)>=h)===prev)a=m;else b=m;}
     const tc=(a+b)*.5;
     if(next){const begin=Math.max(0,tc-.34);factor=Math.max(factor,smooth((t-begin)/Math.max(.00001,tc-begin)));}
     else{const end=Math.min(1,tc+.34);factor=Math.min(factor,1-smooth((t-tc)/Math.max(.00001,end-tc)));}
    }
    prev=next;left=right;
   }
   y+=factor*stair.rise;
  }
  y+=(from[1]-baseA)*(1-e)+(to[1]-baseB)*e;
  return y+lift*Math.sin(PI*t);
 }
 function swing(pos,yaw,dir,onStair,groundHeight,run){
  const f=feet[swingSide],t=clamp(progress/step,0,1);
  const target=add(neutral(swingSide,pos,yaw,onStair,groundHeight,0),dir,step*(1-t+.42)+soleLead);
  placeSole(swingSide,target,pos[1],yaw,onStair,groundHeight);
  const e=onStair?stairEase(target[2]-swingStart[2],t):smooth(t),q=mix(swingStart,target,e),lift=(onStair?.125:run?.105:.065)*personal.sway;
  if(onStair){
   const a=[...swingStart],b=[...target],extentA=uphillExtent(swingSide,swingYaw),extentB=uphillExtent(swingSide,yaw);
   a[2]+=extentA;b[2]+=extentB;
   q[1]=stairHeightAlong(a,b,t,lift+.026,.046);
   const air=Math.sin(PI*t),upperEdge=[q[0],q[1],Math.min(Math.max(a[2],b[2]),q[2]+extentA+(extentB-extentA)*e+.046*airEnvelope(t))];
   q[1]=Math.max(q[1],floorAt(upperEdge,pos[1],true,groundHeight)+.014*air);
  }else q[1]+=lift*Math.sin(PI*t);
  f.position=q;f.yaw=swingYaw+wrap(yaw-swingYaw)*e;f.weight=1;f.planted=false;
 }
 function stopStep(pos,yaw,onStair,groundHeight,dt,rotation){
  if(!settle){
   const prefer=active?swingSide:(horiz(feet.left.position,neutral('left',pos,yaw,onStair,groundHeight))>=horiz(feet.right.position,neutral('right',pos,yaw,onStair,groundHeight))?'left':'right');
   const goal=neutral(prefer,pos,yaw,onStair,groundHeight);
   if(active||horiz(feet[prefer].position,goal)>.045||Math.abs(wrap(feet[prefer].yaw-yaw))>.20){
    settle={side:prefer,from:copy(feet[prefer].position),fromYaw:feet[prefer].yaw,elapsed:0,duration:rotation?.22:.18};feet[prefer].planted=false;
   }else{active=false;restCount++;return false;}
  }
  const s=settle,f=feet[s.side];s.elapsed+=dt;const t=clamp(s.elapsed/s.duration,0,1);
  const q=neutral(s.side,pos,yaw,onStair,groundHeight),e=onStair?stairEase(q[2]-s.from[2],t):smooth(t);
  f.position=mix(s.from,q,e);
  if(onStair){const a=[...s.from],b=[...q],u=uphillExtent(s.side,s.fromYaw),v=uphillExtent(s.side,yaw);a[2]+=u;b[2]+=v;
   f.position[1]=Math.max(stairHeightAlong(a,b,t,.048),floorAt([f.position[0],f.position[1],f.position[2]+u+(v-u)*e],pos[1],true,groundHeight));
  }else f.position[1]+=.048*Math.sin(PI*t);f.yaw=s.fromYaw+wrap(yaw-s.fromYaw)*e;f.weight=1;
  if(t>=1){f.position=q;f.yaw=yaw;f.planted=true;settle=null;
   const other=s.side==='left'?'right':'left',g=neutral(other,pos,yaw,onStair,groundHeight);
   if(horiz(feet[other].position,g)>.045||Math.abs(wrap(feet[other].yaw-yaw))>.20){
    settle={side:other,from:copy(feet[other].position),fromYaw:feet[other].yaw,elapsed:0,duration:.19};feet[other].planted=false;
   }else{active=false;restCount++;return false;}
  }
  return true;
 }
 function reset(){previous=null;feet=null;settle=null;active=false;}
 function update({position,yaw=0,dt=1/60,mode='idle',groundHeight,stairs}={}){
  if(!finite(position))throw new TypeError('locomotion requires finite world position');
  dt=clamp(Number(dt)||0,.0001,.16);yaw=Number.isFinite(yaw)?yaw:0;const pos=copy(position);
  const onStair=typeof stairs==='boolean'?stairs:stairAt(pos,stair),isGait=gaitModes.has(mode),run=mode==='run';
  if(!previous||horiz(previous,pos)>1.05||Math.abs(previous[1]-pos[1])>.42){init(pos,yaw,onStair,groundHeight);mode0=mode;return snapshot(pos,forward(yaw),onStair,false,false);}
  const old=previous,q=[pos[0]-old[0],pos[1]-old[1],pos[2]-old[2]],planar=Math.hypot(q[0],q[2]),turn=Math.abs(wrap(yaw-yaw0));
  const dist=isGait?planar:0,velocity=dist/dt,dir=planar>EPS?[q[0]/planar,0,q[2]/planar]:forward(yaw);
  previous=pos;yaw0=yaw;
  speed+=(velocity-speed)*(1-Math.exp(-12*dt));
  // Do not mistake chair/bed docking or torso posture for locomotion. Idle is
  // special: there we finish the step instead of snapping both feet to stance.
  if(!isGait&&mode!=='idle'){
   active=false;settle=null;blend*=Math.exp(-14*dt);progress=0;
   for(const side of ['left','right']){const f=feet[side];f.position=neutral(side,pos,yaw,onStair,groundHeight);f.yaw=yaw;f.planted=true;f.weight=0;}
   mode0=mode;return snapshot(pos,dir,onStair,false,false);
  }
  let moving=isGait&&dist>.00025,settling=false;
  if(moving){
   const wanted=onStair?stair.tread:run?normalStep*1.36:normalStep;
   const oldStep=step;step=onStair?wanted:step+(wanted-step)*(1-Math.exp(-6*dt));
   if(oldStep>EPS&&Math.abs(step-oldStep)>.00001)progress=clamp(progress/oldStep,0,.999999)*step;
   if(!active||settle){
    const unplanted=settle?.side||(!feet.left.planted?'left':!feet.right.planted?'right':swingSide);
    active=true;settle=null;progress=0;restCount=0;startSwing(unplanted);
    feet[unplanted==='left'?'right':'left'].planted=true;
   }
   // Step event at the actual travelled distance, not time or a timer.
   // Preserve the phase across corners/changes in speed and never reset it.
   let rem=dist,from=copy(old),left=rem;
   while(rem>EPS){
    const chunk=Math.min(rem,Math.max(EPS,step-progress));
    progress+=chunk;distance+=chunk;phase+=PI*chunk/step;rem-=chunk;
    const u=left>EPS?1-rem/left:1,at=mix(old,pos,u);
    if(progress>=step-EPS)land(at,yaw,dir,onStair,groundHeight);
   }
   swing(pos,yaw,dir,onStair,groundHeight,run);
   blend+=(1-blend)*(1-Math.exp(-14*dt));
   feet.left.weight=feet.right.weight=blend;
  }else{
   const rotation=turn>.018||['left','right'].some(side=>Math.abs(wrap(feet[side].yaw-yaw))>.23);
   settling=stopStep(pos,yaw,onStair,groundHeight,dt,rotation);
   if(settling){blend+=(1-blend)*(1-Math.exp(-14*dt));feet.left.weight=feet.right.weight=blend;}
   else{
    active=false;blend*=Math.exp(-13*dt);if(blend<.002)blend=0;
    for(const side of ['left','right'])feet[side].weight=blend;
   }
  }
  mode0=mode;return snapshot(pos,dir,onStair,moving,settling);
 }
 return {update,reset};
}

// --- Collision helpers ---------------------------------------------------
// Choose a path-safe local step; check the swept body rather than endpoints.
// Other resident positions are live. A caller updates sequentially, so the
// second walker sees the first walker's accepted step in the same frame.
function compare(s,t){s=String(s);t=String(t);return s<t?-1:s>t?1:0;}
function flatDistance(a,b){return Math.hypot(a[0]-b[0],a[2]-b[2]);}
function sweptDistance(a,b,c){const vx=b[0]-a[0],vz=b[2]-a[2],l=vx*vx+vz*vz,u=l>EPS?clamp(((c[0]-a[0])*vx+(c[2]-a[2])*vz)/l,0,1):0;return Math.hypot(a[0]+u*vx-c[0],a[2]+u*vz-c[2]);}
export function resolveLocalStep({id,position,desired,others=[],clear=()=>true,radius=.285,narrow=false,margin=.025,dt=1/60}={}){
 if(!finite(position)||!finite(desired))throw new TypeError('local step requires finite world points');
 const p=copy(position),wanted=copy(desired),len=flatDistance(p,wanted),vertical=wanted[1]-p[1];
 const peers=[...others].filter(o=>o&&o.id!==id&&finite(o.position)&&Math.abs(o.position[1]-p[1])<.52).sort((a,b)=>compare(a.id,b.id));
 const valid=(q)=>{
  // Sample the clearance along the actual motion, not only the endpoint.
  const n=Math.max(2,Math.ceil(flatDistance(p,q)/.065));for(let i=1;i<=n;i++){const a=mix(p,q,i/n);if(!clear(a[0],a[2],a[1]>1.6?1:0,a))return false;}
  for(const other of peers){
   const r=radius+(Number(other.radius)||.285)+margin,c=other.position,before=flatDistance(p,c),after=flatDistance(q,c);
   if(before<r-.003){if(after<before-1e-5)return false;}
   else if(sweptDistance(p,q,c)<r-EPS)return false;
  }
  return true;
 };
 if(valid(wanted))return {position:wanted,allowed:true,blocked:false,progress:len,lateral:0};
 if(len<EPS)return {position:p,allowed:false,blocked:true,progress:0,lateral:0};
 const dx=(wanted[0]-p[0])/len,dz=(wanted[2]-p[2])/len;
 // Human right-hand passing convention. In a one-person bottleneck no lateral
 // displacement is allowed; queue reservation supplies the eventual release.
 const angles=narrow?[0]:[35,58,79,-35,-58,-79,0,105,-105];
 for(const fraction of [1,.75,.50,.25]){
  for(const a of angles){const ang=a*PI/180,xx=dx*Math.cos(ang)+dz*Math.sin(ang),zz=dz*Math.cos(ang)-dx*Math.sin(ang);
   const q=[p[0]+xx*len*fraction,p[1]+vertical*fraction,p[2]+zz*len*fraction];
   if(valid(q))return {position:q,allowed:true,blocked:false,progress:Math.max(0,len*fraction*Math.cos(ang)),lateral:len*fraction*Math.sin(ang)};
  }
 }
 return {position:p,allowed:false,blocked:true,progress:0,lateral:0};
}

// Per-behavior stateful solver. A resident owns one bypass side and world
// tangent until the obstacle is passed or a sustained failure justifies a
// new side. No randomness, backwards probing, or per-frame mirror flipping.
export function createLocalAvoidance({commitSeconds=.92,flipSeconds=1.05,repathSeconds=1.9}={}){
 const memory=new Map();
 const data=id=>{if(!memory.has(id))memory.set(id,{side:0,heading:null,blocker:null,time:0,age:0,clearTime:0,failed:0,blockedFor:0,lastFlip:-100,lastRepath:-100,lastDir:null,motionDir:null,lastSharpTurn:-100,history:[],stallUntil:0,lastStall:-100,mode:'direct',detourTarget:null});return memory.get(id);};
 function clearBypass(s){s.side=0;s.heading=null;s.blocker=null;s.age=0;s.clearTime=0;s.failed=0;s.lastDir=null;s.detourTarget=null;}
 function reset(id){
  if(id===undefined){memory.clear();return;}
  // A dynamic A* replan can arrive during an encounter. Preserve motion
  // heading/cooldown so resetting the bypass cannot circumvent hysteresis.
  const s=memory.get(id);if(s){clearBypass(s);s.blockedFor=0;s.mode='direct';s.history=[];s.stallUntil=0;}
 }
 function resolve({id,position,desired,others=[],clear=()=>true,radius=.285,narrow=false,margin=.025,dt=1/60,target}={}){
  if(!finite(position)||!finite(desired))throw new TypeError('local movement requires finite world points');
  dt=clamp(Number(dt)||0,.0001,.25);
  const s=data(id),p=copy(position),wanted=copy(desired),len=flatDistance(p,wanted),vertical=wanted[1]-p[1];
  s.time+=dt;s.age+=dt;
  const peers=[...others].filter(o=>o&&o.id!==id&&finite(o.position)&&Math.abs(o.position[1]-p[1])<.52).sort((a,b)=>compare(a.id,b.id));
  const peerRadius=o=>radius+(Number(o.radius)||.285)+margin;
  const valid=(q,extra=0)=>{
   const count=Math.max(2,Math.ceil(flatDistance(p,q)/.065));
   for(let i=1;i<=count;i++){const a=mix(p,q,i/count);if(!clear(a[0],a[2],a[1]>1.6?1:0,a))return false;}
   for(const o of peers){const r=peerRadius(o)+extra,c=o.position,before=flatDistance(p,c),after=flatDistance(q,c);
    if(before<r-.003){if(after<before-1e-5)return false;}
    else if(sweptDistance(p,q,c)<r-EPS)return false;
   }
   return true;
  };
  const heading=len>EPS?[(wanted[0]-p[0])/len,(wanted[2]-p[2])/len]:s.heading||[0,1];
  const vecTo=q=>Math.hypot(q[0]-p[0],q[2]-p[2])>EPS?[(q[0]-p[0])/Math.hypot(q[0]-p[0],q[2]-p[2]),(q[2]-p[2])/Math.hypot(q[0]-p[0],q[2]-p[2])]:heading;
  const sharpTurn=v=>s.motionDir&&v[0]*s.motionDir[0]+v[1]*s.motionDir[1]<Math.cos(102*PI/180);
  const blockedTurn=v=>!!(sharpTurn(v)&&s.time-s.lastSharpTurn<1.08);
  const finish=(q,mode,reason=null)=>{
   let delta=flatDistance(p,q),moved=delta>EPS||Math.abs(q[1]-p[1])>EPS;
   if(moved&&delta>.003){const v=vecTo(q);
    if(blockedTurn(v)){q=p;delta=0;moved=false;reason='turn-hysteresis';}
    else{if(sharpTurn(v))s.lastSharpTurn=s.time;s.motionDir=v;}
   }
   if(moved){s.blockedFor=0;s.failed=0;s.mode=mode;if(delta>EPS)s.lastDir=vecTo(q);}
   else{s.blockedFor+=dt;s.failed+=dt;s.mode='waiting';}
   const repath=!moved&&!narrow&&s.blockedFor>=repathSeconds&&s.time-s.lastRepath>=repathSeconds;
   if(repath)s.lastRepath=s.time;
   return {position:q,allowed:moved,blocked:!moved,progress:Math.max(0,(q[0]-p[0])*heading[0]+(q[2]-p[2])*heading[1]),lateral:(q[0]-p[0])*heading[1]-(q[2]-p[2])*heading[0],
    mode:s.mode,side:s.side,reason,repath,detourTarget:s.detourTarget?[...s.detourTarget]:null,blockedFor:s.blockedFor};
  };
  const wait=reason=>finish(p,'waiting',reason);
  // Detect accepted-motion loops, not only blocked samples. A resident may
  // repeatedly step around an occupied chair without actually going anywhere.
  s.history.push({time:s.time,p:copy(p)});
  while(s.history.length>1&&s.time-s.history[0].time>.85)s.history.shift();
  if(!narrow&&s.history.length>=4&&s.time-s.history[0].time>=.58&&s.time-s.lastStall>1.3&&peers.some(o=>flatDistance(o.position,p)<peerRadius(o)+.9)){
   let travel=0;for(let i=1;i<s.history.length;i++)travel+=flatDistance(s.history[i-1].p,s.history[i].p);
   const net=flatDistance(s.history[0].p,p);
   if(travel>.22&&net<.10&&(!finite(target)||flatDistance(p,target)>.16)){
    s.lastStall=s.time;s.stallUntil=s.time+.38;s.history=[];clearBypass(s);
    const r=wait('oscillation-repath');s.lastRepath=s.time;return {...r,repath:true};
   }
  }
  if(s.time<s.stallUntil)return wait('settling-after-block');
  const direct=valid(wanted)&&!blockedTurn(heading);
  if(narrow){
   // A narrow corridor is a queue, not a maze. Do not jitter at the boundary
   // of the other body: take the safe forward movement or wait calmly.
   clearBypass(s);
   if(direct)return finish(wanted,'direct');
   for(const fraction of [.75,.5]){
    const q=mix(p,wanted,fraction);if(flatDistance(p,q)>.015&&valid(q))return finish(q,'direct');
   }
   return wait('narrow-occupied');
  }
  if(len<EPS){if(direct&&Math.abs(vertical)>EPS)return finish(wanted,'direct');return wait('no-advance');}
  const lookLen=finite(target)?Math.min(.70,flatDistance(p,target)):Math.max(len,.63),ahead=[p[0]+heading[0]*lookLen,p[1],p[2]+heading[1]*lookLen];
  // Proactively recognize bodies ahead; static walls are checked only for
  // actual steps, since the current waypoint may legitimately end at a corner.
  const imminent=peers.filter(o=>{
   const dx=o.position[0]-p[0],dz=o.position[2]-p[2],along=dx*heading[0]+dz*heading[1];
   return along>-.025&&along<lookLen+peerRadius(o)&&sweptDistance(p,ahead,o.position)<peerRadius(o)+.095;
  }).sort((a,b)=>flatDistance(a.position,p)-flatDistance(b.position,p)||compare(a.id,b.id));
  let blocker=s.blocker!==null?peers.find(o=>o.id===s.blocker):null;
  if(s.side){
   const h=s.heading,front=blocker?((blocker.position[0]-p[0])*h[0]+(blocker.position[2]-p[2])*h[1]):-Infinity;
   // Direct may become clear for a single frame during a moving peer's step.
   // Commit until genuinely past the blocking body or sustained clear space.
   const free=direct&&!imminent.length&&(front<-.12||!blocker||flatDistance(blocker.position,p)>peerRadius(blocker)+.34);
   s.clearTime=free?s.clearTime+dt:0;
   if(s.clearTime>=.28&&s.age>=commitSeconds){clearBypass(s);blocker=null;}
  }
  if(!s.side&&direct&&!imminent.length)return finish(wanted,'direct');
  if(!s.side){
   s.heading=[...heading];s.age=0;s.clearTime=0;s.failed=0;
   blocker=imminent[0]||peers.filter(o=>flatDistance(o.position,p)<peerRadius(o)+.32).sort((a,b)=>flatDistance(a.position,p)-flatDistance(b.position,p)||compare(a.id,b.id))[0]||null;
   s.blocker=blocker?.id??null;
   // Right-hand passing by default. If already offset well to one side,
   // keep that side rather than crossing in front of the blocker.
   const R=[s.heading[1],-s.heading[0]],lateral=blocker?(p[0]-blocker.position[0])*R[0]+(p[2]-blocker.position[2])*R[1]:0;
   s.side=Math.abs(lateral)>.18?Math.sign(lateral):1;
  }
  const h=s.heading||heading,R=[h[1],-h[0]];
  if(!blocker)blocker=imminent[0]||null;
  function bypass(side){
   const r=blocker?peerRadius(blocker)+.17:.37,c=blocker?.position||p;
   // Aim beyond a tangent point alongside the disc, with a persistent world
   // side. This removes the old alternating short-angle probes.
   const q=[c[0]+R[0]*side*r+h[0]*.24,p[1]+vertical,c[2]+R[1]*side*r+h[1]*.24];
   const vt=vecTo(q);const vectors=[vt];
   for(const degrees of [35,52,68,82,89]){
    const a=degrees*PI/180,cc=Math.cos(a),ss=Math.sin(a)*side;
    vectors.push([h[0]*cc+R[0]*ss,h[1]*cc+R[1]*ss]);
    vectors.push([heading[0]*cc+heading[1]*ss,heading[1]*cc-heading[0]*ss]);
   }
   // The route may now bend back towards the waypoint on the same side.
   // Forward motion is legal; backward probes are prohibited. The previous
   // accepted direction is a tie-breaker, not an unconstrained blend.
   if(direct)vectors.push(heading);
   const options=[];
   for(let v of vectors){
    let L=Math.hypot(...v);if(L<EPS)continue;v=[v[0]/L,v[1]/L];
    const forwardDot=v[0]*heading[0]+v[1]*heading[1],sideDot=side*(v[0]*R[0]+v[1]*R[1]);
    if(forwardDot<-.015||blockedTurn(v))continue;
    if(sideDot<-.08&&blocker){
     const x=p[0]-blocker.position[0],z=p[2]-blocker.position[2],already=side*(x*R[0]+z*R[1]);
     // Returning to route before passing its blocker would reintroduce
     // oscillation. Once actually alongside/clear, returning is allowed.
     if(already<r*.82||x*h[0]+z*h[1]<.04)continue;
    }else if(sideDot<-.08&&!blocker)continue;
    for(const fraction of [1,.75,.50]){
     const step=[p[0]+v[0]*len*fraction,p[1]+vertical*fraction,p[2]+v[1]*len*fraction];
     if(!valid(step))continue;
     // Keep the side but reward genuine path progress and continuity.
     const gain=(flatDistance(p,q)-flatDistance(step,q))/len,
      tangent=s.lastDir?v[0]*s.lastDir[0]+v[1]*s.lastDir[1]:.5,
      score=1.30*gain+.45*forwardDot+.42*tangent+.23*sideDot+.10*fraction;
     options.push({step,score,side,q,v});break;
    }
   }
   options.sort((a,b)=>b.score-a.score);return options[0]||null;
  }
  let chosen=bypass(s.side);
  if(!chosen&&s.failed>=.58&&s.age>=commitSeconds&&s.time-s.lastFlip>=flipSeconds){
   // Sustained dead end; try the opposite side only after hysteresis.
   // Require a genuine clear move, not a tiny backwards/lateral oscillation.
   const alt=bypass(-s.side);
   if(alt){s.side=-s.side;s.lastFlip=s.time;s.age=0;s.failed=0;s.lastDir=null;chosen=alt;}
  }
  if(chosen){
   s.detourTarget=chosen.q;
   // Do not announce a detour simply because we are travelling straight
   // along an already parallel clear approach.
   return finish(chosen.step,'detour',blocker?'pass-'+String(blocker.id):'static-detour');
  }
  return wait(blocker?'peer-occupied':'static-obstacle');
 }
 function getStatus(id){const s=memory.get(id);return s?{mode:s.mode,side:s.side,blocker:s.blocker,blockedFor:s.blockedFor,detourTarget:s.detourTarget?[...s.detourTarget]:null}:null;}
 return {resolve,reset,getStatus};
}
export function localAvoidanceOffset({id,position,yaw=0,others=[],previous=[0,0],dt=1/60,clear=()=>true,narrow=false,radius=.285}={}){
 let x=0,z=0;const n=right(yaw);
 if(!narrow)for(const o of others){if(!o||o.id===id||!finite(o.position)||Math.abs(position[1]-o.position[1])>.25)continue;
  const dx=position[0]-o.position[0],dz=position[2]-o.position[2],d=Math.hypot(dx,dz),r=radius+(Number(o.radius)||.285)+.18;
  if(d>=r)continue;const dot=dx*n[0]+dz*n[2],side=Math.abs(dot)>.04?Math.sign(dot):1,shift=(r-d)*.53;x+=n[0]*side*shift;z+=n[2]*side*shift;
 }
 let l=Math.hypot(x,z);if(l>.30){x*=.30/l;z*=.30/l;}
 const f=1-Math.exp(-10*clamp(dt,0,.2)),q=[previous[0]+(x-previous[0])*f,previous[1]+(z-previous[1])*f];
 const floor=position[1]>1.6?1:0;
 if(narrow||!clear(position[0]+q[0],position[2]+q[1],floor,[position[0]+q[0],position[1],position[2]+q[1]]))return [0,0];
 return q;
}
// Stair traffic: assign one direction at a time, preserve FIFO fairness, and
// cap followers at a body-safe distance. Path planning remains the caller's.
export function createStairTraffic({stair=STAIR,spacing=.87,entryRadius=2.07}={}){
 let serial=0,owner=null;const waiting=new Map(),progress=p=>Math.hypot(stair.z1-stair.z0,stair.y1-stair.y0)*clamp((p[2]-stair.z0)/(stair.z1-stair.z0),0,1);
 const atMouth=(p,dir,r)=>Math.hypot(p[0]-stair.x,p[1]-(dir>0?stair.y0:stair.y1),p[2]-(dir>0?stair.z0:stair.z1))<r;
 function lane(p){return Math.abs(p[0]-stair.x)<stair.width*.5+.17&&p[2]>stair.z0-.10&&p[2]<stair.z1+.12&&p[1]>.008&&p[1]<stair.y1-.008;}
 function intent(a){const p=a.position,path=Array.isArray(a.path)?a.path:finite(a.next)?[a.next]:[];
  const diff=path.find(q=>finite(q)&&Math.abs(q[1]-p[1])>.06);
  const dir=diff?Math.sign(diff[1]-p[1]):0,occupies=lane(p);
  return {a,dir,occupies,path,near:dir!==0&&atMouth(p,dir,entryRadius),s:progress(p)};
 }
 const baysUp=[
  [7.85,0,3.65],[6.88,0,3.65],[5.91,0,3.65],[5.05,0,3.65],
  [5.20,0,1.65],[6.30,0,1.65],[7.45,0,1.65],
  [8.05,0,5.08],[7.02,0,5.14],[6.02,0,5.14],
  [13.15,0,1.10],[14.25,0,.70],[15.27,0,1.10],[13.15,0,4.28],[15.28,0,4.26],
  [8.35,0,2.50],[8.35,0,1.52],[13.23,0,3.46]
 ];
 // Rear half of the 2m upstairs corridor, leaving the front half and
 // staircase exit clear. Never stage in x9.0–12.0 around the actual landing.
 const baysDown=[
  [7.75,stair.y1,6.65],[6.70,stair.y1,6.65],[5.65,stair.y1,6.65],[4.60,stair.y1,6.65],[3.55,stair.y1,6.65],
  [12.42,stair.y1,6.65],[13.47,stair.y1,6.65],[14.52,stair.y1,6.65],[15.37,stair.y1,6.65],
  [2.50,stair.y1,6.65],[1.45,stair.y1,6.65],[.55,stair.y1,6.65]
 ];
 function chooseBay(q,all,clear){
  const n=q.a,id=n.id,base=q.dir>0?baysUp:baysDown,r=Number(n.radius)||.30,used=[...waiting].filter(([key,v])=>key!==id&&v.target).map(([key,v])=>v.target);
  const good=p=>clear(p[0],p[2],p[1]>1.6?1:0,p)&&used.every(o=>Math.abs(p[1]-o[1])>.2||flatDistance(p,o)>.84);
  const free=p=>all.every(o=>o.a.id===id||Math.abs(o.a.position[1]-p[1])>.22||flatDistance(o.a.position,p)>r+(Number(o.a.radius)||.30)+.14);
  let candidates=base.filter(good),best=candidates.filter(free);
  if(!best.length)best=candidates;
  if(!best.length){
   // Deterministic search beyond the mouth; can still find a berth if the
   // house's furniture layout changes. Do not select any stair tread.
   for(let z=q.dir>0?1.35:6.62;z<=(q.dir>0?5.20:6.9);z+=.91)
    for(let x=q.dir>0?4.75:.55;x<15.50;x+=.87){
     const p=[x,q.dir>0?0:stair.y1,z];
     if(atMouth(p,q.dir,2.06)||!good(p)||!free(p))continue;
     best.push(p);
    }
  }
  best.sort((a,b)=>flatDistance(a,n.position)-flatDistance(b,n.position)||a[0]-b[0]||a[2]-b[2]);
  return best.length?[...best[0]]:null;
 }
 function decide(actors=[],{clear=()=>true}={}){
  const all=actors.filter(a=>a&&finite(a.position)).map(intent),by=new Map(all.map(q=>[q.a.id,q])),inside=all.filter(x=>x.occupies);
  // A queued resident retains their arrival order while deliberately moving
  // away from the mouth into a waiting bay.
  for(const [id,v] of waiting){const q=by.get(id);if(!q||q.occupies||!q.dir||q.dir!==v.dir)waiting.delete(id);}
  for(const q of all.filter(q=>!q.occupies&&q.near&&q.dir!==0).sort((a,b)=>compare(a.a.id,b.a.id))){
   if(owner?.id!==q.a.id&&!waiting.has(q.a.id))waiting.set(q.a.id,{seq:++serial,dir:q.dir,target:null});
  }
  if(owner){
   const q=by.get(owner.id);
   if(q?.occupies)owner.entered=true;
   // Hold the lane across frames, from staging approach until physical exit.
   // Keep the gate reserved briefly until the previous walker has cleared the
   // destination mouth. A command disappearing outside the lane releases it.
   if(!q||!q.occupies&&(owner.entered?(!atMouth(q.a.position,-owner.dir,.76)||!q.path.length):!q.dir||q.dir!==owner.dir))owner=null;
  }
  if(!owner&&inside.length){
   // Defensive recovery if resuming a saved scene on the staircase.
   const q=inside.find(x=>x.dir!==0)||inside[0];owner={id:q.a.id,dir:q.dir||1,entered:true};
  }
  if(!owner&&waiting.size){
   const [id,v]=[...waiting].sort((a,b)=>a[1].seq-b[1].seq)[0];owner={id,dir:v.dir,entered:false};waiting.delete(id);
  }
  const out=new Map(all.map(q=>[q.a.id,{allowed:true,maxAdvance:Infinity,reason:null,direction:q.dir,inside:q.occupies,waitingTarget:null,staging:false}]));
  // All non-owners who intend to cross relinquish the mouth. The behavior
  // follows a separately planned floor path to waitingTarget, then resumes the
  // original route when the lease is promoted. Never freeze actors in the
  // only corridor through which the current owner must enter/exit.
  for(const [id,v] of [...waiting].sort((a,b)=>a[1].seq-b[1].seq)){
   const q=by.get(id);if(!q||!q.dir)continue;
   if(!v.target||!clear(v.target[0],v.target[2],v.target[1]>1.6?1:0,v.target))v.target=chooseBay(q,all,clear);
   const target=v.target?[...v.target]:null,staging=!!target&&flatDistance(q.a.position,target)>.085;
   out.set(id,{allowed:false,maxAdvance:0,reason:owner?.dir===q.dir?'stairs-queue':'stairs-direction',direction:q.dir,inside:false,waitingTarget:target,staging,queueIndex:v.seq});
  }
  for(const q of inside){
   const dir=q.dir||owner?.dir||1;
   // Only potentially relevant when recovering a malformed old save which
   // already contains several residents on the lane. Do not teleport them.
   const ahead=inside.filter(o=>o.a.id!==q.a.id&&(dir>0?o.s>q.s:o.s<q.s));
   const room=ahead.length?Math.min(...ahead.map(a=>Math.abs(a.s-q.s)-spacing)):Infinity;
   const maxAdvance=Math.max(0,room);
   out.set(q.a.id,{allowed:maxAdvance>EPS,maxAdvance,reason:maxAdvance<=EPS?'stairs-spacing':null,direction:dir,inside:true,waitingTarget:null,staging:false});
  }
  return out;
 }
 function reset(){serial=0;owner=null;waiting.clear();}
 return {decide,reset};
}

// --- Generic door queues -----------------------------------------------
// A narrow doorway is a reserved physical corridor, not an animation flag.
// A denied resident moves to a same-side staging bay instead of standing
// in the opening. The caller follows a separate waitingPath, retaining the
// original task route for promotion. Door pivot/animation stays in behavior.
export function createDoorTraffic({doors=[],entryRadius=2.2}={}){
 let seq=0;const definitions=[],queues=new Map();
 for(const d of doors){
  if(!(d?.width<1.6))continue;const c=d.c||d.center,n=d.n||d.normal;if(!Array.isArray(c)||!Array.isArray(n)||n.length<2)continue;
  const len=Math.hypot(n[0],n[1]);if(len<.01)continue;
  const N=[n[0]/len,n[1]/len],def={id:d.id,c:[...c],n:N,tan:d.tan||[-N[1],N[0]],floor:Number.isFinite(d.floor)?d.floor:0,width:d.width};
  definitions.push(def);queues.set(def.id,{door:def,owner:null,wait:new Map()});
 }
 function project(d,p){const x=p[0]-d.c[0],z=p[2]-d.c[1];return {n:x*d.n[0]+z*d.n[1],l:x*d.tan[0]+z*d.tan[1]};}
 function pathHit(d,p,path,max=Infinity){
  let traveled=0,a=p;
  for(const b of path){
   if(!finite(b)){continue;}const l=Math.hypot(...a.map((v,i)=>v-b[i]));if(l<1e-6){a=b;continue;}
   if(Math.abs(a[1]-d.floor)<.08&&Math.abs(b[1]-d.floor)<.08){
    const from=project(d,a),to=project(d,b),change=to.n-from.n;
    if(Math.abs(change)>EPS&&from.n*to.n<=0){
     const u=clamp(-from.n/change,0,1),lat=from.l+(to.l-from.l)*u;
     if(Math.abs(lat)<=d.width/2+.11&&traveled+l*u<=max){
      const side=Math.sign(from.n)||-Math.sign(change)||1;
      return {distance:traveled+l*u,side,point:[d.c[0]+d.tan[0]*lat,d.floor,d.c[1]+d.tan[1]*lat]};
     }
    }
   }
   traveled+=l;if(traveled>max)break;a=b;
  }
  return null;
 }
 function sideBay(q,w,actor,all,clear){
  const d=q.door,side=w.side,used=[...q.wait.entries()].filter(([id,v])=>id!==actor.id&&v.target).map(([,v])=>v.target);
  const ownRadius=Number(actor.radius)||.30,base=[];
  if(d.id==='g-entrance'&&side<0){
   // The actual outdoor walkway is x=-4.74..6.12, z=-1.81..-.32.
   // Preserve the inner walking lane at z≈-.80 by staging at its far edge.
   for(let x=4.43;x>-4.40;x-=.89)base.push([x,0,-1.68]);
  }else if(d.id==='g-entrance'&&side>0){
   // Main hall beside entrance, do not park at x≈5.7,z<1.2.
   for(const z of [1.50,2.50,3.55,4.50])for(const x of [4.85,7.15,8.05])base.push([x,0,z]);
  }
  // Authored opening plane, same side, at least .8m out of the swept leaf.
  for(const normal of [1.12,1.56,2.03,2.55,3.08])
   for(const lateral of [-1.10,1.10,-1.88,1.88,-2.62,2.62,-.52,.52]){
    base.push([d.c[0]+d.n[0]*side*normal+d.tan[0]*lateral,d.floor,d.c[1]+d.n[1]*side*normal+d.tan[1]*lateral]);
   }
  const suitable=p=>{const proj=project(d,p);
   return proj.n*side>.72&&clear(p[0],p[2],d.floor>1.6?1:0,p)&&used.every(v=>flatDistance(v,p)>.85);
  };
  const free=p=>all.every(v=>v.id===actor.id||Math.abs(v.position[1]-p[1])>.22||flatDistance(v.position,p)>ownRadius+(Number(v.radius)||.30)+.09);
  let usable=base.filter(suitable),open=usable.filter(free);if(!open.length)open=usable;
  if(!open.length)return null;
  // Entrance must use the far edge and not the door-centre turn. Other doors
  // select nearest free bay. Stable positions are retained until admission.
  const entrance=d.id==='g-entrance'&&side<0,preferred=entrance?open.filter(p=>Math.abs(p[2]+1.68)<.02&&p[0]<4.55):[];
  if(preferred.length)open=preferred;
  open.sort((a,b)=>flatDistance(a,actor.position)-flatDistance(b,actor.position)||a[0]-b[0]||a[2]-b[2]);return [...open[0]];
 }
 function decide(actors=[],{clear=()=>true}={}){
  const all=actors.filter(a=>a&&finite(a.position)).map(a=>({...a,path:Array.isArray(a.path)?a.path:finite(a.next)?[a.next]:[]}));
  const by=new Map(all.map(a=>[a.id,a])),out=new Map(all.map(a=>[a.id,{allowed:true,waitingTarget:null,staging:false,doorId:null,owned:false,reason:null}]));
  // Only the first upcoming narrow doorway is a candidate for new admission.
  const near=[];
  for(const actor of all){
   let best=null;
   for(const d of definitions){const hit=pathHit(d,actor.position,actor.path,d.id==='g-entrance'?Math.max(entryRadius,3.6):entryRadius);
    if(hit&&(!best||hit.distance<best.distance))best={actor,d,...hit};}
   if(best)near.push(best);
  }
  const busyActor=new Set();
  for(const q of queues.values()){
   const d=q.door,o=q.owner,a=o&&by.get(o.id);
   if(o){
    if(!a)q.owner=null;
    else{const p=project(d,a.position),floor=Math.abs(a.position[1]-d.floor)<.25,actualSide=Math.sign(p.n);
     if(floor&&actualSide&&actualSide!==o.side)o.crossed=true;
     if(!floor||o.crossed&&(Math.abs(p.n)>.83||Math.abs(p.l)>d.width/2+.50)||!o.crossed&&!pathHit(d,a.position,a.path)&&Math.abs(p.n)>.34||!a.path.length&&Math.abs(p.n)>.24)q.owner=null;
    }
   }
   if(q.owner)busyActor.add(q.owner.id);
   for(const [id,w] of q.wait){const a=by.get(id);if(!a||!a.path.length||!pathHit(d,a.position,a.path))q.wait.delete(id);else busyActor.add(id);}
  }
  // Earliest actual approach wins when several commands arrive the same frame.
  // After that each queue retains FIFO, including while its residents stage.
  near.sort((a,b)=>a.distance-b.distance||compare(a.actor.id,b.actor.id));
  for(const c of near){const q=queues.get(c.d.id),id=c.actor.id;
   if(!busyActor.has(id)){q.wait.set(id,{seq:++seq,side:c.side,target:null});busyActor.add(id);}}
  for(const q of queues.values()){
   if(!q.owner&&q.wait.size){const [id,w]=[...q.wait].sort((a,b)=>a[1].seq-b[1].seq)[0];q.owner={id,side:w.side,crossed:false};q.wait.delete(id);}
   if(q.owner){const v=out.get(q.owner.id);if(v)out.set(q.owner.id,{...v,allowed:true,doorId:q.door.id,owned:true,entrySide:q.owner.side});}
   for(const [id,w] of [...q.wait].sort((a,b)=>a[1].seq-b[1].seq)){
    const a=by.get(id),d=q.door;if(!a)continue;
    if(!w.target||!clear(w.target[0],w.target[2],d.floor>1.6?1:0,w.target))w.target=sideBay(q,w,a,all,clear);
    const target=w.target?[...w.target]:null,staging=!!target&&flatDistance(a.position,target)>.085;
    out.set(id,{allowed:false,waitingTarget:target,staging,doorId:d.id,owned:false,reason:'door-queue',entrySide:w.side});
   }
  }
  return out;
 }
 function reset(){seq=0;for(const q of queues.values()){q.owner=null;q.wait.clear();}}
 return {decide,reset};
}
export function atPhysicalDoor(door,point,margin=0){
 const c=door.c||door.center,n=door.n||door.normal,tan=door.tan||[-n[1],n[0]],x=point[0]-c[0],z=point[2]-c[1];
 return Math.abs(x*n[0]+z*n[1])<.255+margin&&Math.abs(x*tan[0]+z*tan[1])<door.width/2+.045&&Math.abs(point[1]-(door.floor||0))<.20;
}
