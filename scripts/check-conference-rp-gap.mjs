/** Real work preempts optional idle dialogue; conference places stay reserved. */
import assert from 'node:assert/strict';
import * as T from '../web/arnold-three.js';
import {buildGround} from '../web/inc-ground.js';
import {buildUpper} from '../web/inc-upper.js';
import {buildYard} from '../web/inc-yard.js';
import {createBehavior} from '../web/inc-behavior.js';
const root=new T.Group(),items=new Map(),add=o=>items.set(o.id,o);
buildGround(root,add);buildUpper(root,add);buildYard(root,add);
const people=new Map(['bit','noks'].map(id=>[id,{group:new T.Group()}]));for(const p of people.values())root.add(p.group);root.updateMatrixWorld(true);
let now=Date.now(),t=0;const bubbles=[];
const sim=createBehavior({people,interactions:items,wallClock:()=>now,onBubble:b=>bubbles.push(b.id)});
const roles=['bit','noks'],state=messages=>({connected:true,jobs:[{id:'active',role:'arnold',status:'running',title:'QA'}],workers:roles.map(role=>({role,status:'running',jobId:'active',stage:'work'})),messages,artifacts:[]});
function msg(id){return {id,jobId:'active',role:'noks',text:'Звіт '+id,at:new Date(now).toISOString()};}
function tick(s){for(let i=0;i<Math.round(s*20);i++){now+=50;t+=.05;sim.update(.05,t);}}
const rp={kind:'rp',roleId:'bit',id:'rp-quiet',text:'Кавова пауза'};
sim.setState(state([]));tick(50);
const before=sim.getStatus();
assert(!sim.hasPendingWork());
assert(sim.restoreSpeech(rp,25));
sim.setRpScene({id:'idle-rp',topic:'кава',lines:[{role:'bit'},{role:'noks'}],endsAt:now+25000},'bit');
tick(1);assert.equal(sim.getStatus().bit.objectId,before.bit.objectId);
sim.setState(state([msg('a1')]));assert(sim.hasPendingWork());
assert(!sim.restoreSpeech(rp,25),'a late RP render must not reclaim a pending work turn');
tick(.05);assert.deepEqual(bubbles,['a1'],'queued work did not preempt 25s RP hold');
assert(!sim.hasPendingWork());
assert(!sim.restoreSpeech(rp,25),'cannot interrupt genuinely speaking work');
sim.interruptRpSpeech();
sim.setState(state([msg('a2')]));tick(.05);assert.deepEqual(bubbles,['a1'],'interruptRpSpeech must preserve active real work');
tick(3.2);assert.deepEqual(bubbles,['a1','a2']);
sim.setState({connected:true,jobs:[{id:'active',status:'done'}],workers:[],messages:[]});assert(!sim.hasPendingWork());
sim.dispose();console.log('PASS RP gaps: pending work immediate, real speech uninterrupted, conference places stable');
