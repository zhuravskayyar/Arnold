import assert from 'node:assert/strict';
import * as T from './web/arnold-three.js';
import * as groundM from './web/inc-ground.js';import * as upperM from './web/inc-upper.js';import * as yardM from './web/inc-yard.js';
import {instantiateGLB,PERSON_STATES} from './web/inc-rigged.js';import fs from 'node:fs';import {gunzipSync} from 'node:zlib';import {createBehavior} from './web/inc-behavior.js';
const root=new T.Group(),items=new Map(),add=o=>{assert(!items.has(o.id));assert(o.point.every(Number.isFinite));items.set(o.id,o)};
const ground=groundM.buildGround(root,add),upper=upperM.buildUpper(root,add),yard=yardM.buildYard(root,add);assert.equal(items.size,97);
const doors=[...items.values()].filter(o=>o.object.userData.doorClearance);assert.equal(doors.length,13);
for(const d of doors){const u=d.object.userData;assert.equal(typeof u.openDoor,'function',d.id);assert.equal(typeof u.closeDoor,'function',d.id);assert(u.doorClearance.center.every(Number.isFinite));}
const ids=['arnold','leia','bit','noks','taras','mira','sova'],names=['Nestor','Lin','Samir','Oskar','Daniel','Maya','Ivo'],people=new Map(await Promise.all(ids.map(async(id,i)=>[id,await instantiateGLB(gunzipSync(fs.readFileSync(new URL('./web/inc-model-'+names[i]+'.ahq',import.meta.url))),id,()=>null)])));
for(const p of people.values())root.add(p.group);root.updateMatrixWorld(true);
assert(PERSON_STATES.length>=30);
let skin=0;for(const p of people.values()){p.group.traverse(o=>{if(o.isSkinnedMesh)skin++});}
for(const p of people.values())for(const state of PERSON_STATES){p.pose(state,.1,1/30,'neutral');p.group.updateMatrixWorld(true);p.group.traverse(o=>{assert(o.matrixWorld.elements.every(Number.isFinite),state);if(o.isSkinnedMesh){o.skeleton.update();const v=o.getVertexPosition(0,new T.Vector3());assert(v.toArray().every(Number.isFinite),state);}});}
assert(skin>=7);
let counter={open:0,close:0};
for(const it of doors){const u=it.object.userData;for(const [key,s] of [['openDoor','open'],['closeDoor','close']]){const fn=u[key];u[key]=function(...args){counter[s]++;return fn.apply(this,args)}}}
const actions=[],bubbles=[];const sim=createBehavior({people,interactions:items,onBubble:b=>bubbles.push(b),onAction:a=>actions.push(a)});
assert.equal(Object.keys(sim.getStatus()).length,7);
function step(t){sim.update(1/30,t);groundM.updateGround?.(ground,t,1/30);upperM.updateUpper?.(upper,t,1/30);yardM.updateYard?.(yard,t,1/30)}
for(let f=0;f<120;f++)step(f/30);
for(const [id,it] of items)assert(ids.some(p=>sim.command(p,id)),id+' unavailable');
assert(sim.command('noks','garage-anton'));
for(let f=0;f<2600;f++)step(4+f/30);
assert(actions.some(a=>a.roleId==='noks'&&a.objectId==='garage-anton'&&a.phase==='arrive'),'ANTON arrival');
let fake=('Test line '+('довгий текст '.repeat(100))).trim();const snap={connected:true,jobs:[{id:'qa-job',role:'noks',status:'running',title:'QA'}],workers:[{role:'noks',jobId:'qa-job',status:'running',stage:'work'}],messages:[{id:'qa-line',role:'noks',jobId:'qa-job',text:fake,at:new Date().toISOString()}],artifacts:[]};sim.setState(snap);sim.setState(snap);
for(let f=0;f<2200;f++)step(100+f/30);
assert(bubbles.some(b=>b.kind==='work'&&b.text===fake),'full real dialogue');assert.equal(bubbles.filter(b=>b.text===fake).length,1);sim.dispose();
assert(counter.open>0&&counter.close>0);
console.log('V13: 97 objects, 13 physical door interfaces, '+PERSON_STATES.length+' pose states, '+skin+' skinned meshes, '+counter.open+' opens, '+counter.close+' closes, 97 destinations, true dialogue dedup.');
