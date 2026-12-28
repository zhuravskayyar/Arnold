/** Simulate WebView visibility suspension without advancing animation time. */
import assert from 'node:assert/strict';
import * as T from '../web/arnold-three.js';
import {buildGround} from '../web/inc-ground.js';
import {buildUpper} from '../web/inc-upper.js';
import {buildYard} from '../web/inc-yard.js';
import {createBehavior} from '../web/inc-behavior.js';
const root=new T.Group(),items=new Map(),add=o=>items.set(o.id,o);
buildGround(root,add);buildUpper(root,add);buildYard(root,add);
const people=new Map(['bit','noks'].map(id=>[id,{group:new T.Group()}]));for(const p of people.values())root.add(p.group);root.updateMatrixWorld(true);
const start=Date.UTC(2026,0,1);let now=start,t=0;const bubbles=[];
const sim=createBehavior({people,interactions:items,wallClock:()=>now,onBubble:b=>bubbles.push(b.id)});
const roles=['bit','noks'],state=messages=>({connected:true,jobs:[{id:'active',role:'arnold',status:'running',title:'QA'}],workers:roles.map(role=>({role,status:'running',jobId:'active',stage:'work'})),messages,artifacts:[]});
function msg(id,at=now){return {id,jobId:'active',role:'noks',text:'Звіт '+id,at:new Date(at).toISOString()};}
function tick(s){for(let i=0;i<Math.round(s*20);i++){now+=50;t+=.05;sim.update(.05,t);}}
sim.setState(state([]));
sim.setState(state([msg('a2'),msg('a1')]));tick(.1);assert.deepEqual(bubbles,['a1']);
now+=60000; // animation clock hasn't changed: hidden, suspended tab
sim.reconcileFresh();assert.equal(sim.checkpoint().buffer.length,0);
sim.setState(state([msg('fresh'),msg('old-unseen',start+1000)]),{resume:true});tick(4);
assert.deepEqual(bubbles,['a1','fresh'],'old backlog leaked or active speech blocked new line');
sim.setState(state([msg('fresh'),msg('old-unseen',start+1000)]));tick(7);
assert.deepEqual(bubbles,['a1','fresh'],'ignored old report must be marked seen');
sim.setState(state([msg('live-old',now-60000)]));tick(4);
assert.deepEqual(bubbles,['a1','fresh','live-old'],'a continuous conversation must preserve actual reports regardless of wall age');
sim.dispose();console.log('PASS visibility resume: prune old queue and speech, skip old unseen, preserve normal live reports');
