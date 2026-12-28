/** Real house + real navigation, deterministic state snapshots. Offline only.
 * node scripts/check-conference-behavior.mjs */
import assert from 'node:assert/strict';
import * as T from '../web/arnold-three.js';
import {buildGround} from '../web/inc-ground.js';
import {buildUpper} from '../web/inc-upper.js';
import {buildYard} from '../web/inc-yard.js';
import {createBehavior} from '../web/inc-behavior.js';
const ids=['arnold','leia','bit','noks','taras','mira','sova'],stations=['g-worktable',...Array.from({length:6},(_,i)=>'g-terminal-'+(i+1))];
const room=new T.Group(),items=new Map(),add=o=>items.set(o.id,o);
buildGround(room,add);buildUpper(room,add);buildYard(room,add);
const people=new Map(ids.map(id=>[id,{group:new T.Group()}]));for(const p of people.values())room.add(p.group);room.updateMatrixWorld(true);
const bubbles=[],actions=[],now=Date.now();let time=0;
const upstairs=process.argv.includes('--mixed-floor'),starts=[[5.25,0,6.6],[4.5,3.2,6],[7.2,0,6.4],[8,3.2,6.1],[11.3,0,7.2],[13.2,3.2,6.3],[8.95,0,11.3]];
const resume=upstairs?{at:now,agents:Object.fromEntries(ids.map((id,i)=>[id,{p:starts[i],facing:0,cycle:0}]))}:null;
const sim=createBehavior({people,interactions:items,resume,wallClock:()=>now+time*1000,onBubble:b=>bubbles.push(b),onAction:a=>actions.push(a)});
const state=(roles,stage,job='conf-A')=>({connected:true,jobs:[{id:job,role:'bit',title:'Тест конференції',status:'running'}],workers:roles.map(role=>({role,status:'running',jobId:job,stage})),messages:[],artifacts:[]});
let minGap=Infinity;
function tick(seconds){for(let i=0;i<Math.round(seconds*20);i++){time+=.05;sim.update(.05,time);const all=Object.values(sim.getStatus());for(let j=0;j<all.length;j++)for(let k=j+1;k<all.length;k++){const a=all[j],b=all[k],pa=a.worldPosition,pb=b.worldPosition;if(Math.abs(pa[1]-pb[1])>.52)continue;const gap=Math.hypot(pa[0]-pb[0],pa[2]-pb[2])-a.radius-b.radius;minGap=Math.min(minGap,gap);}}}
sim.setState(state(['bit','noks'],'meeting'));assert.equal(sim.getStatus().leia.status,'idle');
assert.equal(sim.command('bit','g-coffee'),false);assert.equal(sim.command('leia','g-chair-1'),false);
sim.setState(state(ids,'meeting'));tick(upstairs?130:90);
const first=sim.getStatus();
for(const [i,id] of ids.entries()){
 const r=first[id];assert.equal(r.objectId,stations[i],id+' station');assert.equal(r.phase,'arrive',id+' never reached '+JSON.stringify(r));assert.equal(r.floor,0);assert.equal(r.cause,'conference');
 if(i)assert(people.get(id).group.userData.seatHeight>.3,id+' not seated');
}
for(const stage of ['work','review','meeting']){
 const count=actions.length;sim.setState(state(ids,stage));sim.setState(state(ids,stage));tick(2);
 for(const id of ids){const v=sim.getStatus()[id];assert.equal(v.stage,stage);assert.equal(v.phase,'arrive');assert.equal(v.objectId,first[id].objectId);assert(Math.hypot(...v.worldPosition.map((p,i)=>p-first[id].worldPosition[i]))<.01,id+' moved on phase change');}
 assert.equal(actions.length,count,'duplicate walk/arrival after stage change');
}
const wp=state(ids,'review');wp.workers.find(w=>w.role==='bit').status='done';
sim.setState(wp);tick(1);const waiting=sim.getStatus().bit;
assert.equal(waiting.status,'done');assert.equal(waiting.stage,'waiting');assert.equal(waiting.phase,'arrive');assert.equal(waiting.pose,'listen');assert.equal(waiting.objectId,stations[2]);
const line=(id,text,jobId='conf-A')=>({id,jobId,role:'noks',text,at:new Date(now+time*1000).toISOString()});
wp.messages=[line('a3','Третя.'),line('a2','Друга.'),line('a1','Перша.')];sim.setState(wp);tick(3.2);
assert.deepEqual(bubbles.map(b=>b.text),['Перша.','Друга.']);
const replacement=state(ids,'meeting','conf-B');replacement.messages=[line('b1','Новий стіл.','conf-B'),...wp.messages];sim.setState(replacement);tick(4);
assert.deepEqual(bubbles.map(b=>b.text),['Перша.','Друга.','Новий стіл.'],'stale queued line leaked');
sim.setState({connected:true,jobs:[{id:'conf-A',role:'bit',status:'done'}],workers:[],messages:[],artifacts:[]});tick(1.5);
assert(Object.values(sim.getStatus()).every(v=>v.status!=='running'&&v.cause!=='conference'));
sim.setState({connected:false});assert(Object.values(sim.getStatus()).every(v=>v.status==='unknown'&&v.cause!=='conference'));
assert(minGap>=-.012,'actor intersection '+minGap);
console.log('PASS conference: seven marked physical places, 6 docked seats, real participants only, no stage re-routing, completion & offline release; minimum body gap:',minGap.toFixed(3),'m');
sim.dispose();
