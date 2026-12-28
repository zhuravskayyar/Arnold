import assert from 'node:assert/strict';
import * as T from '../web/arnold-three.js';
import {buildGround} from '../web/inc-ground.js';import {buildUpper} from '../web/inc-upper.js';import {buildYard,updateYard} from '../web/inc-yard.js';
import {createPerson} from '../web/inc-people.js';import {createBehavior} from '../web/inc-behavior.js';
const root=new T.Group(),items=new Map(),add=o=>{assert(!items.has(o.id));assert(o.point.every(Number.isFinite));items.set(o.id,o)};
const ground=buildGround(root,add),upper=buildUpper(root,add),yard=buildYard(root,add);assert.equal(items.size,96);
const ids=['arnold','leia','bit','noks','taras','mira','sova'],people=new Map(ids.map(id=>[id,createPerson(id)]));
for(const p of people.values())root.add(p.group);root.updateMatrixWorld(true);
const actions=[],bubbles=[];const sim=createBehavior({people,interactions:items,onBubble:b=>bubbles.push(b),onAction:a=>actions.push(a)});
assert.equal(Object.keys(sim.getStatus()).length,7);
for(let f=0;f<120;f++)sim.update(1/30,f/30);
for(const [id,it] of items){assert(ids.some(p=>sim.command(p,id)),id+' unavailable from all residents')}
assert(sim.command('noks','garage-anton'));
for(let f=0;f<2200;f++){let t=4+f/30;sim.update(1/30,t);updateYard(yard,t)}
assert(actions.some(a=>a.roleId==='noks'&&a.objectId==='garage-anton'&&a.phase==='arrive'),'ANTON arrival');
let fake=('Test line '+('довгий текст '.repeat(100))).trim();sim.setState({connected:true,jobs:[{id:'qa-job',role:'noks',status:'running',title:'QA'}],workers:[{role:'noks',jobId:'qa-job',status:'running',stage:'work'}],messages:[{id:'qa-line',role:'noks',jobId:'qa-job',text:fake,at:'2026-12-28T00:00:00Z'}],artifacts:[]});
for(let f=0;f<2200;f++)sim.update(1/30,80+f/30);
console.log('QA bubble sample',bubbles.filter(b=>b.kind==='work').map(x=>[x.roleId,x.text.length]));assert(bubbles.some(b=>b.kind==='work'&&b.text===fake),'full real dialogue');
assert.equal(bubbles.filter(b=>b.text===fake).length,1);sim.dispose();
assert(ground.isGroup&&upper.isGroup&&yard.isGroup);
assert(upper.children.some(o=>o.userData.roof===true));
console.log('Incubator: 96 unique finite objects, 7 actual 3D residents, all destinations reachable, ANTON arrival, full real report, physical two-floor modules.');
