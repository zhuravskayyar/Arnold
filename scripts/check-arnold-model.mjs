import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readArnoldGLB,T} from '../web/arnold-model.js';
const b=await readFile(new URL('../web/arnold-r02.glb',import.meta.url));
const r=readArnoldGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)),mix=new T.AnimationMixer(r.model);
assert.equal(r.skins.length,1);assert.equal(r.skins[0].bones.length,27);
assert.deepEqual(r.clips.map(c=>c.name),['HQ_Idle','HQ_Walk_InPlace','HQ_Greet']);
let count=0,maxMorph=0;
r.model.traverse(o=>{if(o.morphTargetInfluences)count++;});
assert.equal(count,23);
for(const c of r.clips){
 assert.equal(c.tracks.length,104);
 const a=mix.clipAction(c);a.reset().setLoop(T.LoopOnce,1).play();a.clampWhenFinished=true;
 for(const t of [0,c.duration*.22,c.duration*.54,c.duration*.83]){
  mix.setTime(t);r.model.updateMatrixWorld(true);r.skins.forEach(s=>s.update());
  let box=new T.Box3().setFromObject(r.model,true);
  r.model.traverse(o=>{if(o.morphTargetInfluences)maxMorph=Math.max(maxMorph,...o.morphTargetInfluences);});
  assert([...box.min,...box.max].every(Number.isFinite));
  assert(box.min.y>-.2&&box.max.y<4&&box.max.y>2.8);
 }
 a.stop();mix.stopAllAction();
}
assert(maxMorph>.5);
console.log('Arnold GLB: 27 joints, 23 morph meshes, 312 tracks, 12 evaluated poses, finite bounds and active morphs');
