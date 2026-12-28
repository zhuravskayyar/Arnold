// Private offline Arnold R02 model adapter. Only the GLB 2.0 features actually used by
// this Blender asset are accepted; unsupported shape data fails back to the existing sprite.
import * as T from './arnold-three.js';
export {T};
const SIZES={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
const TYPES={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
function check(value,msg){if(!value)throw Error('Arnold R02: '+msg);}
export function readArnoldGLB(buf){
  const dv=new DataView(buf),u=(n)=>dv.getUint32(n,true);
  check(u(0)===0x46546c67&&u(4)===2&&u(8)===buf.byteLength&&u(16)===0x4e4f534a,'GLB header');
  const jsLen=u(12), bin=28+jsLen,j=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,jsLen)));
  check(u(bin-4)===0x004e4942&&u(bin-8)+bin===buf.byteLength&&!j.extensionsRequired?.length,'GLB chunks');
  const cache=new Map();
  function view(index,offset,ctor,len){
    const v=j.bufferViews[index];
    check(v&&v.buffer===0&&!v.byteStride&&offset+len*ctor.BYTES_PER_ELEMENT<=v.byteLength,'view bounds/stride');
    return new ctor(buf,bin+(v.byteOffset||0)+offset,len);
  }
  function access(i){
    if(cache.has(i))return cache.get(i);
    const a=j.accessors[i],n=SIZES[a.type],C=TYPES[a.componentType];
    check(n&&C,'accessor type');
    const k=a.count*n;
    let arr=a.bufferView===undefined?new C(k):view(a.bufferView,a.byteOffset||0,C,k);
    if(a.sparse){
      const s=a.sparse,ic=TYPES[s.indices.componentType],ids=view(s.indices.bufferView,s.indices.byteOffset||0,ic,s.count);
      const vals=view(s.values.bufferView,s.values.byteOffset||0,C,s.count*n);
      if(a.bufferView!==undefined)arr=arr.slice(); // Never overwrite shared source views.
      for(let p=0;p<s.count;p++){check(ids[p]<a.count,'sparse index');arr.set(vals.subarray(p*n,(p+1)*n),ids[p]*n);}
    }
    cache.set(i,arr);return arr;
  }
  const attr=(i)=>new T.BufferAttribute(access(i),SIZES[j.accessors[i].type],!!j.accessors[i].normalized);
  const mats=j.materials.map(m=>{
    const col=m.pbrMetallicRoughness?.baseColorFactor||[1,1,1,1];
    // glTF base colours are linear; Three converts to sRGB at its output boundary.
    const mat=new T.MeshLambertMaterial({color:new T.Color().fromArray(col),emissive:new T.Color().fromArray(m.emissiveFactor||[0,0,0]),side:m.doubleSided?T.DoubleSide:T.FrontSide});
    mat.name=m.name||'';return mat;
  });
  const jointSet=new Set(j.skins.flatMap(s=>s.joints)),geoMemo=new Map();
  function geom(mi){
    if(geoMemo.has(mi))return geoMemo.get(mi);
    const m=j.meshes[mi],p=m.primitives[0],g=new T.BufferGeometry();
    check(m.primitives.length===1&&(p.mode===undefined||p.mode===4),'primitive');
    g.setAttribute('position',attr(p.attributes.POSITION));g.setAttribute('normal',attr(p.attributes.NORMAL));
    if(p.attributes.JOINTS_0!==undefined){g.setAttribute('skinIndex',attr(p.attributes.JOINTS_0));g.setAttribute('skinWeight',attr(p.attributes.WEIGHTS_0));}
    if(p.indices!==undefined)g.setIndex(attr(p.indices));
    if(p.targets?.length){
      g.morphTargetsRelative=true;
      for(const [a,b] of [['position','POSITION'],['normal','NORMAL']]){
        g.morphAttributes[a]=p.targets.map((target,k)=>{const v=attr(target[b]);v.name=m.extras?.targetNames?.[k]||String(k);return v;});
      }
    }
    geoMemo.set(mi,g);return g;
  }
  const nodes=j.nodes.map((n,i)=>{
    let o;
    if(n.mesh!==undefined){
      const m=j.meshes[n.mesh],g=geom(n.mesh),mat=mats[m.primitives[0].material];
      o=n.skin===undefined?new T.Mesh(g,mat):new T.SkinnedMesh(g,mat);
      if(o.morphTargetInfluences){const ws=n.weights||m.weights||[];ws.forEach((v,k)=>o.morphTargetInfluences[k]=v);}
      // The canvas is culled as a unit, not via a bind-pose sphere per animated hand.
      o.frustumCulled=false;
    }else o=jointSet.has(i)?new T.Bone():new T.Group();
    o.name=n.name||String(i);
    if(n.matrix)new T.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale);
    else {if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);}
    return o;
  });
  const model=new T.Group();
  j.nodes.forEach((n,i)=>n.children?.forEach(c=>nodes[i].add(nodes[c])));
  j.scenes[j.scene||0].nodes.forEach(i=>model.add(nodes[i]));model.updateMatrixWorld(true);
  const skins=j.skins.map(s=>{
    const mats=access(s.inverseBindMatrices),inv=s.joints.map((_,k)=>new T.Matrix4().fromArray(mats,k*16));
    return new T.Skeleton(s.joints.map(i=>nodes[i]),inv);
  });
  j.nodes.forEach((n,i)=>{if(n.skin!==undefined)nodes[i].bind(skins[n.skin],new T.Matrix4());});
  const paths={translation:['position',T.VectorKeyframeTrack],scale:['scale',T.VectorKeyframeTrack],
      rotation:['quaternion',T.QuaternionKeyframeTrack],weights:['morphTargetInfluences',T.NumberKeyframeTrack]};
  const clips=j.animations.map(a=>{
    const tracks=a.channels.map(ch=>{
      const s=a.samplers[ch.sampler],d=paths[ch.target.path],o=nodes[ch.target.node];
      check(d&&o&&['STEP','LINEAR',undefined].includes(s.interpolation),'animation channel');
      const [prop,Type]=d;return new Type(o.uuid+'.'+prop,access(s.input),access(s.output),s.interpolation==='STEP'?T.InterpolateDiscrete:T.InterpolateLinear);
    });
    return new T.AnimationClip(a.name,-1,tracks);
  });
  check(['HQ_Idle','HQ_Walk_InPlace','HQ_Greet'].every(name=>clips.some(c=>c.name===name)),'missing motion');
  return {model,clips,skins};
}
