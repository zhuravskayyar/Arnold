// Independent integration QA: actual house, locomotion, queue, collisions, and
// checkpoint, deliberately using synthetic server snapshots (never a live job).
import assert from 'node:assert/strict';
import * as T from '../web/arnold-three.js';
import {buildGround,updateGround} from '../web/inc-ground.js';
import {buildUpper} from '../web/inc-upper.js';
import {buildYard,updateYard} from '../web/inc-yard.js';
import {createBehavior} from '../web/inc-behavior.js';
const ids=['arnold','leia','bit','noks','taras','mira','sova'];
const stations=Object.fromEntries(ids.map((id,i)=>[id,i?'g-terminal-'+i:'g-worktable']));
const root=new T.Group(),items=new Map(),add=x=>items.set(x.id,x);
const ground=buildGround(root,add);buildUpper(root,add);const yard=buildYard(root,add);
root.updateMatrixWorld(true);
const start=Date.UTC(2026,1,1),spoken=[],visits=[];
let clock=0,local=0,sim,assertions=0;
function ck(x,message){assert.ok(x,message);assertions++}
function initialize(resume){
 const people=new Map(ids.map(id=>[id,{group:new T.Group()}]));
 sim=createBehavior({people,interactions:items,wallClock:()=>start+clock*1000,resume,onBubble:b=>spoken.push(b),onAction:a=>visits.push(a)});local=0;
}
function tick(seconds){for(let i=0;i<Math.round(seconds*20);i++){clock+=.05;local+=.05;updateGround(ground,local,.05);updateYard(yard,local,.05);sim.update(.05,local)}}
const id='conference-offline-replay';
const make=(roles,stage='work',extra={})=>({connected:true,
 jobs:[{id,role:'arnold',status:'running',title:'Локальна перевірка'},{id:'qa-decoy',role:'sova',status:'queued'}],
 workers:roles.map(role=>({role,status:'running',jobId:id,stage})),messages:[],artifacts:[],...extra});
const by=()=>sim.getStatus();
initialize();
sim.setState(make([],null,{jobs:[],workers:[]}));tick(1);
const three=['arnold','bit','noks'];let state=make(three,'meeting');sim.setState(state);tick(1);
for(const who of three){const n=by()[who];ck(n.status==='running'&&n.cause==='conference'&&n.stage==='meeting'&&n.objectId===stations[who],who+': meeting anchor')}
for(const who of ids.filter(v=>!three.includes(v)))ck(by()[who].status!=='running',who+': nonparticipants do not pretend to work');
ck(by().sova.status==='queued','queued work is not running');
ck(!sim.command('noks','g-coffee'),'no ambient click can move a working person off conference');
ck(spoken.length===0,'no invented status speech before server report');
const line={id:'line-a',role:'bit',jobId:id,stage:'work',text:'Перевіряю порядок реплік.',at:new Date(start+clock*1000).toISOString()};
state=make(three,'work',{messages:[line]});
for(let i=0;i<3;i++){sim.setState(state);tick(2)}
ck(spoken.filter(x=>x.text===line.text).length===1,'repeat polling never repeats a line');
ck(spoken.length===1&&spoken[0].kind==='work','actual messages only');
sim.setRpScene({id:'rp-for-test',topic:'гараж',lines:[{role:'bit'},{role:'noks'}],endsAt:start+clock*1000+12000});tick(1);
for(const who of three)ck(by()[who].objectId===stations[who]&&by()[who].cause==='conference'&&by()[who].stage==='work',who+': RP cannot pull out a working role');
const old=sim.checkpoint();sim.dispose();initialize(old);sim.setState(state);tick(6);
ck(spoken.length===1,'refresh with a checkpoint does not replay reports');
// The actual API sends newest first. Identical at values are quite common
// when two different agents commit reports in the same JavaScript tick.
const fixedAt=new Date(start+clock*1000).toISOString();
const question={...line,id:'z-question',role:'noks',text:'Хто перевіряє?',at:fixedAt};
const answer={...line,id:'a-answer',text:'Я перевіряю.',at:fixedAt};
state=make(ids,'work',{messages:[answer,question,line]});sim.setState(state);tick(85);
assert.deepEqual(spoken.map(b=>b.text),[line.text,question.text,answer.text],'equal-clock replies must be spoken after their question');assertions++;
const arrived=by();
for(const who of ids){const n=arrived[who];ck(n.phase==='arrive'&&n.objectId===stations[who]&&n.floor===0&&n.cause==='conference',who+': reached conference, got '+JSON.stringify([n.phase,n.objectId,n.position]));}
let minGap=Infinity;for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
 const a=arrived[ids[i]],b=arrived[ids[j]],p=a.worldPosition,q=b.worldPosition,gap=Math.hypot(p[0]-q[0],p[2]-q[2])-(a.radius+b.radius);minGap=Math.min(minGap,gap);
 ck(gap>=-.045,'seated actors overlap: '+a.name+', '+b.name);
}
const count=visits.length;
sim.setState(make(ids,'review'));tick(.5);sim.setState(make(ids,'work'));tick(.5);
for(const who of ids){const n=by()[who];ck(n.phase==='arrive'&&n.objectId===stations[who],who+': stage changes should not restart movement');}
ck(visits.slice(count).every(v=>v.phase!=='leave'),'review does not undock seated workers');
for(const status of ['done','failed','needs_attention']){
 const still=make(ids);still.workers.find(a=>a.role==='bit').status=status;sim.setState(still);tick(.1);
 const n=by().bit;ck(n.status===status&&n.stage==='waiting'&&n.phase==='arrive'&&n.objectId===stations.bit,'finished contribution remains in conference without faking active work: '+status);
}
sim.setState({connected:false,error:'test disconnect'});tick(.1);
for(const n of Object.values(by()))ck(n.status==='unknown'&&n.cause!=='conference','disconnected workers cannot be presented as working');
sim.setState(make([],null,{jobs:[{id,role:'arnold',status:'done'}],workers:[{role:'bit',status:'running',stage:'work',jobId:id}]}));tick(.1);
for(const n of Object.values(by()))ck(n.status!=='running','completed task with stale worker cannot be live');
console.log(JSON.stringify({ok:true,assertions,arrived:Object.keys(arrived).length,minSeatedBodyClearance:+minGap.toFixed(3),renderedReports:spoken.length}));
