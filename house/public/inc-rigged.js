import * as T from './arnold-three.js';
import {STAIR} from './inc-locomotion.js';
// Only the approved Arnold HQ export contract: uncompressed GLB2, one or
// several ordinary triangle primitives, joints, inverse bind matrices, atlas.
// This deliberately does not support arbitrary remote user-supplied GLBs.
const names={arnold:'Nestor',leia:'Lin',bit:'Samir',noks:'Oskar',taras:'Daniel',mira:'Maya',sova:'Ivo'};
const heights={arnold:1.73,leia:1.74,bit:1.72,noks:1.84,taras:1.77,mira:1.65,sova:1.67};
const states='idle walk run talk sit work type sleep drink carry swim wave laugh listen argue think point celebrate stretch wash read eat kneel reach phone startled sad shrug inspect yawn sweep shower look greet repair door lean gesture cook knock console check tools'.split(' ');
export const PERSON_STATES=Object.freeze(states);
const supported=new Set(states), TAU=Math.PI*2, PI=Math.PI, sin=Math.sin,cos=Math.cos,clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const components={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const shapes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
export function parseGLB(input){const a=input instanceof ArrayBuffer?input:input.buffer.slice(input.byteOffset,input.byteOffset+input.byteLength),d=new DataView(a);if(d.byteLength<20||d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==d.byteLength)throw Error('GLB header');let at=12,doc,bin;while(at+8<=a.byteLength){const n=d.getUint32(at,true),kind=d.getUint32(at+4,true);at+=8;if(at+n>a.byteLength)throw Error('GLB chunk');if(kind===0x4e4f534a)doc=JSON.parse(new TextDecoder().decode(new Uint8Array(a,at,n)));if(kind===0x004e4942)bin=new Uint8Array(a,at,n);at+=n}if(!doc||!bin)throw Error('GLB chunks');return {doc,bin}}
function accessor(doc,bin,idx){const a=doc.accessors[idx],v=doc.bufferViews[a.bufferView],C=components[a.componentType],n=shapes[a.type];if(!C||!n||a.sparse)throw Error('unsupported accessor');const offset=(v.byteOffset||0)+(a.byteOffset||0),stride=v.byteStride||n*C.BYTES_PER_ELEMENT;if(offset<0||offset+(a.count-1)*stride+n*C.BYTES_PER_ELEMENT>bin.byteLength)throw Error('accessor range');const r=new C(a.count*n);if(stride===n*C.BYTES_PER_ELEMENT&&(bin.byteOffset+offset)%C.BYTES_PER_ELEMENT===0){r.set(new C(bin.buffer,bin.byteOffset+offset,a.count*n));}else{const data=new DataView(bin.buffer,bin.byteOffset+offset,bin.byteLength-offset),get={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'}[a.componentType];for(let i=0;i<a.count;i++)for(let j=0;j<n;j++)r[i*n+j]=data[get](i*stride+j*C.BYTES_PER_ELEMENT,true)}if(a.extras?.hqScale){const f=new Float32Array(r.length);for(let i=0;i<r.length;i++)f[i]=r[i]*a.extras.hqScale[i%n]+a.extras.hqOffset[i%n];return new T.BufferAttribute(f,n)}return new T.BufferAttribute(r,n,!!a.normalized)}
export async function decodeBrowserImage(bytes,mime){const blob=new Blob([bytes],{type:mime||'image/png'});if(typeof createImageBitmap==='function'){try{const mobile=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches;return await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none',imageOrientation:'none',...(mobile?{resizeWidth:1024,resizeHeight:1024,resizeQuality:'high'}:{})})}catch{}}return await new Promise((ok,fail)=>{const u=URL.createObjectURL(blob),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);ok(im)};im.onerror=()=>{URL.revokeObjectURL(u);fail(Error('atlas decode'))};im.src=u})}
export async function instantiateGLB(buffer,roleId,decode=decodeBrowserImage){const {doc,bin}=parseGLB(buffer);if(!Array.isArray(doc.skins)||doc.skins.length!==1)throw Error('character skin contract');const skin=doc.skins[0],jointSet=new Set(skin.joints),nodes=doc.nodes.map((n,i)=>{const o=jointSet.has(i)?new T.Bone():new T.Group();o.name=n.name||'node-'+i;if(n.matrix)new T.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale);else{if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale)}return o});for(let i=0;i<nodes.length;i++)for(const child of doc.nodes[i].children||[])nodes[i].add(nodes[child]);const model=new T.Group();model.name=names[roleId]||roleId;for(const i of doc.scenes[doc.scene||0].nodes)model.add(nodes[i]);const inv=accessor(doc,bin,skin.inverseBindMatrices).array,bones=skin.joints.map(i=>nodes[i]);if(bones.length!==28)throw Error('28-bone contract');const inverses=bones.map((_,i)=>new T.Matrix4().fromArray(inv,i*16));const skeleton=new T.Skeleton(bones,inverses);const mats=[];for(const m of doc.materials||[]){const p=m.pbrMetallicRoughness||{},texIdx=p.baseColorTexture?.index;let map=null;if(texIdx!=null){const im=doc.images[doc.textures[texIdx].source],v=doc.bufferViews[im.bufferView],bytes=bin.slice(v.byteOffset||0,(v.byteOffset||0)+v.byteLength),img=await decode(bytes,im.mimeType);if(img?.data){map=new T.DataTexture(img.data,img.width,img.height,T.RGBAFormat)}else if(img)map=new T.Texture(img);if(map){map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter;map.minFilter=T.NearestMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;map.anisotropy=1;}}const col=p.baseColorFactor||[1,1,1,1];mats.push(new T.MeshStandardMaterial({color:new T.Color(col[0],col[1],col[2]),map,roughness:.92,metalness:0,side:m.doubleSided?T.DoubleSide:T.FrontSide,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.10}));}
const meshes=[];for(let i=0;i<nodes.length;i++){const n=doc.nodes[i];if(n.mesh==null)continue;for(const p of doc.meshes[n.mesh].primitives){if(p.mode!=null&&p.mode!==4)throw Error('mesh mode');const g=new T.BufferGeometry();const attr={POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv',JOINTS_0:'skinIndex',WEIGHTS_0:'skinWeight'};for(const [k,v] of Object.entries(attr))if(p.attributes[k]!=null)g.setAttribute(v,accessor(doc,bin,p.attributes[k]));if(p.indices!=null)g.setIndex(accessor(doc,bin,p.indices));for(const a of ['position','skinIndex','skinWeight'])if(!g.getAttribute(a))throw Error('missing '+a);if(!g.getAttribute('normal'))g.computeVertexNormals();g.computeBoundingBox();const mesh=new T.SkinnedMesh(g,mats[p.material]||mats[0]);mesh.name=n.name||'body';mesh.frustumCulled=false;nodes[i].add(mesh);meshes.push(mesh);}}
model.updateMatrixWorld(true);for(const mesh of meshes){mesh.bind(skeleton,new T.Matrix4());mesh.normalizeSkinWeights();}model.rotation.y=PI;const group=new T.Group();group.name=names[roleId]||roleId;group.add(model);group.userData.approvedRig=true;group.userData.height=heights[roleId]||1.74;return createController(roleId,group,model,bones,meshes)}
const up=new T.Vector3(0,1,0),qA=new T.Quaternion(),qB=new T.Quaternion(),qC=new T.Quaternion(),qD=new T.Quaternion(),qW=new T.Quaternion(),vA=new T.Vector3(),vB=new T.Vector3(),eA=new T.Euler();

// Anatomical two-link IK is solved in world space, using the actual GLB rest
// lengths and calibrated palm skin surface. The solver never scales a bone.
const finite3=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const V=(a)=>new T.Vector3().fromArray(a);
const unit=(v,fallback=new T.Vector3(0,0,1))=>v.lengthSq()>1e-10?v.normalize():fallback.clone();
const plane=(v,n)=>v.clone().addScaledVector(n,-v.dot(n));
const WQ=b=>b.getWorldQuaternion(new T.Quaternion());
const WP=b=>b.getWorldPosition(new T.Vector3());
const frameQ=(primary,secondary)=>{
 const y=unit(primary.clone()),x=unit(plane(secondary,y),Math.abs(y.y)<.8?unit(new T.Vector3(0,1,0).cross(y)):unit(new T.Vector3(0,0,1).cross(y)));
 return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,x.clone().cross(y).normalize()));
};
const angleRad=(a,b)=>Math.acos(clamp(a.dot(b),-1,1));
const toward=(a,b,limit)=>{
 const angle=angleRad(a,b);if(angle<=limit)return b.clone();
 if(angle<1e-7)return a.clone();return a.clone().applyQuaternion(new T.Quaternion().identity().slerp(new T.Quaternion().setFromUnitVectors(a,b),limit/angle)).normalize();
};
const signedRoll=(a,b,axis)=>Math.atan2(axis.dot(a.clone().cross(b)),clamp(a.dot(b),-1,1));
const axisQ=(axis,r)=>new T.Quaternion().setFromAxisAngle(axis,r);
function limbGeometry(upper,lower,end,front,down,elbow=true){
 const axisA=unit(lower.position.clone()),axisB=unit(end.position.clone());
 const u=unit(WP(lower).sub(WP(upper))),v=unit(WP(end).sub(WP(lower)));
 const hingeA=unit(u.clone().cross(elbow?front:front.clone().negate()),unit(u.clone().cross(down)));
 const hingeB=unit(v.clone().cross(elbow?front:front.clone().negate()),hingeA);
 return {upper,lower,end,axisA,axisB,localA:frameQ(axisA,hingeA.applyQuaternion(WQ(upper).invert())).invert(),
 localB:frameQ(axisB,hingeB.applyQuaternion(WQ(lower).invert())).invert(),endBind:end.quaternion.clone()};
}
function solveLimb(S,W,l1,l2,pole,prevPole,minFlex,maxFlex,coneFront=null){
 let D=W.clone().sub(S),requested=D.length();let dir=unit(D);
 // Targets drastically behind a shoulder are outside this prop interaction's
 // anatomical envelope. Clamp rather than make the torso or arm pass through.
 let cone=false;
 if(coneFront&&dir.dot(coneFront)<-.53){
  const sideways=unit(plane(dir,coneFront),Math.abs(coneFront.y)<.8?new T.Vector3(0,1,0):new T.Vector3(1,0,0));
  dir=coneFront.clone().multiplyScalar(-.53).addScaledVector(sideways,Math.sqrt(1-.53*.53)).normalize();cone=true;
 }
 const hi=Math.sqrt(Math.max(0,l1*l1+l2*l2+2*l1*l2*cos(minFlex))),
       lo=Math.sqrt(Math.max(1e-8,l1*l1+l2*l2+2*l1*l2*cos(maxFlex))),d=clamp(requested,lo,hi);
 let P=plane(pole,dir);
 if(P.lengthSq()<1e-9&&prevPole)P=plane(prevPole,dir);
 if(P.lengthSq()<1e-9)P=plane(Math.abs(dir.y)<.8?new T.Vector3(0,1,0):new T.Vector3(0,0,1),dir);
 P.normalize();
 // Preserve the established elbow hemisphere near the unavoidable pole
 // singularity, without allowing an inverted elbow for a normal target.
 if(prevPole){const old=plane(prevPole,dir);if(old.lengthSq()>1e-8){old.normalize();if(old.dot(P)>.12)P.lerp(old,.18).normalize();}}
 const a=(l1*l1-l2*l2+d*d)/(2*Math.max(d,1e-6)),h=Math.sqrt(Math.max(0,l1*l1-a*a));
 const E=S.clone().addScaledVector(dir,a).addScaledVector(P,h),R=S.clone().addScaledVector(dir,d),U=unit(E.clone().sub(S)),L=unit(R.clone().sub(E));
 const bend=unit(U.clone().cross(L),unit(P.clone().cross(dir)));
 return {E,R,U,L,bend,pole:P,clamped:cone||Math.abs(requested-d)>.0005,elbow:angleRad(U,L)};
}
function limbFrames(g,sol){return {
 upper:frameQ(sol.U,sol.bend).multiply(g.localA),
 lower:frameQ(sol.L,sol.bend).multiply(g.localB)
};}
function handFrames(g,sol,normal,maxWrist){
 const q=limbFrames(g,sol);
 // First find a tangent to the object surface. When a tangent would require
 // hyperextension, restrict wrist flexion and retain the best feasible normal.
 let tangent=plane(sol.L,normal);
 if(g.lastHandAxis&&tangent.lengthSq()<.045&&tangent.dot(plane(g.lastHandAxis,normal))<0)tangent.negate();
 if(tangent.lengthSq()<1e-7)tangent=plane(g.lastHandAxis||g.bodyUp,normal);
 if(tangent.lengthSq()<1e-7)tangent=plane(g.bodyUp,normal);
 if(tangent.lengthSq()<1e-7)tangent=plane(g.bodyFront,normal);
 const H=toward(sol.L,unit(tangent,sol.L),maxWrist);
 const want=unit(plane(normal,H),normal);
 const natural=q.lower.clone().multiply(g.endBind);
 const from=g.long.clone().applyQuaternion(natural);
 let hand=new T.Quaternion().setFromUnitVectors(from,H).multiply(natural);
 const curr=unit(plane(g.palmNormal.clone().applyQuaternion(hand),H),want);
 let twist=signedRoll(curr,want,H);
 // Most roll is distributed along the forearm, then a smaller residual
 // through the wrist. The shoulder stays aligned to the actual bend plane.
 const foreRoll=clamp(twist,-1.23,1.23);
 q.lower.premultiply(axisQ(sol.L,foreRoll));
 const natural2=q.lower.clone().multiply(g.endBind),from2=g.long.clone().applyQuaternion(natural2);
 hand=new T.Quaternion().setFromUnitVectors(from2,H).multiply(natural2);
 const rolled=unit(plane(g.palmNormal.clone().applyQuaternion(hand),H),want);
 twist=clamp(signedRoll(rolled,want,H),-.55,.55);hand.premultiply(axisQ(H,twist));
 return {...q,hand,axis:H,wrist:angleRad(sol.L,H),normalError:angleRad(g.palmNormal.clone().applyQuaternion(hand),normal)};
}
function localTargets(limb,frames){
 return [WQ(limb.upper.parent).invert().multiply(frames.upper),
         frames.upper.clone().invert().multiply(frames.lower),
         frames.lower.clone().invert().multiply(frames.hand||frames.end)];
}
function applyTargets(limb,targets,blend){
 limb.upper.quaternion.slerp(targets[0],blend);limb.lower.quaternion.slerp(targets[1],blend);limb.end.quaternion.slerp(targets[2],blend);limb.upper.updateWorldMatrix(true,true);
}
function makePalm(limb,tag,bone,meshes){
 const hand=limb.end,knuckle=hand.worldToLocal(WP(bone.get('finger1.'+tag))).add(hand.worldToLocal(WP(bone.get('finger2.'+tag)))).multiplyScalar(.5);
 const long=unit(knuckle.clone()),normal=unit(plane(new T.Vector3(0,-1,0).applyQuaternion(WQ(hand).invert()),long));
 const center=knuckle.clone().multiplyScalar(.56),nWorld=normal.clone().applyQuaternion(WQ(hand)),cWorld=hand.localToWorld(center.clone());
 const rc=new T.Raycaster(cWorld.clone().addScaledVector(nWorld,.085),nWorld.clone().negate(),.001,.17);
 let hit=null;for(const m of meshes){m.skeleton.update();const rows=rc.intersectObject(m,false);if(rows[0]&&(!hit||rows[0].distance<hit.distance))hit=rows[0];}
 // The fall-back is conservative, but normal approved rigs have an actual
 // ray hit on the individually modeled palm surface.
 const point=hit?hand.worldToLocal(hit.point.clone()):center.addScaledVector(normal,.018);
 return {long,palmNormal:normal,palmPoint:point,surfaceCalibrated:!!hit};
}

function makeSole(limb,bones,meshes){
 const foot=limb.end,joint=bones.indexOf(foot),verts=[],skin=[];let low=Infinity;const p=new T.Vector3();
 for(const m of meshes){const g=m.geometry,pos=g.getAttribute('position'),si=g.getAttribute('skinIndex'),sw=g.getAttribute('skinWeight');
  for(let i=0;i<pos.count;i++){let w=0;for(let j=0;j<4;j++)if(si.array[i*4+j]===joint)w+=sw.array[i*4+j];if(w<.60)continue;
   p.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);if(pos.getY(i)<.10)skin.push({p:p.clone(),m,i});if(w<.70)continue;verts.push(p.clone());low=Math.min(low,p.y);}}
 const samples=verts.filter(v=>v.y<low+.011),center=samples.length?samples.reduce((a,b)=>a.add(b),new T.Vector3()).multiplyScalar(1/samples.length):WP(foot).add(new T.Vector3(0,-.08,.06));
 const normal=new T.Vector3(0,-1,0),rc=new T.Raycaster(center.clone().addScaledVector(normal,.075),normal.clone().negate(),.001,.15);
 let hit=null;for(const m of meshes){m.skeleton.update();const rows=rc.intersectObject(m,false);if(rows[0]&&(!hit||rows[0].distance<hit.distance))hit=rows[0];}
 const C=hit?hit.point.clone():center,footprint=verts.filter(v=>v.y<low+.04);
 const toe=Math.max(0,...footprint.map(v=>v.z-C.z)),heel=Math.max(0,...footprint.map(v=>C.z-v.z)),
  width=Math.max(0,...footprint.map(v=>Math.abs(v.x-C.x)));
 // Retain the actual contact cloud, not a generic box. Keep the lowest
 // surface at each finely tessellated x/z cell; extremes remain explicit.
 const bins=new Map(),restWorld=WQ(foot),inv=restWorld.clone().invert();
 for(const a of skin){const d=a.p.clone().sub(C);const key=Math.floor(d.x/.009)+':'+Math.floor(d.z/.009),old=bins.get(key);
  if(!old||d.y<old.d.y)bins.set(key,{...a,d});}
 const soleCloud=[...bins.values()];
 const edgeOffsets=soleCloud.map(v=>v.d.clone().applyQuaternion(inv));
 return {solePoint:foot.worldToLocal(C),surfaceCalibrated:!!hit,restWorld,toe,heel,width,edgeOffsets,soleCloud};
}
function createController(id,group,model,bones,meshes){const bone=new Map(bones.map(b=>[b.name,b])),bind=new Map(bones.map(b=>[b.name,b.quaternion.clone()]));for(const n of ['root','pelvis','spine','chest','neck','head','upperarm.L','forearm.L','hand.L','thigh.L','shin.L','foot.L','upperarm.R','forearm.R','hand.R','thigh.R','shin.R','foot.R'])if(!bone.has(n))throw Error('missing bone '+n);const root=bone.get('root'),pelvis=bone.get('pelvis'),rootBase=root.position.clone(),hipBase=pelvis.position.clone();group.updateMatrixWorld(true);const restRoot=root.getWorldQuaternion(new T.Quaternion()).invert(),footRest=new Map(['L','R'].map(tag=>[tag,restRoot.clone().multiply(bone.get('foot.'+tag).getWorldQuaternion(new T.Quaternion()))]));const clearance={arnold:.46,leia:.40,bit:.30,noks:.32,taras:.36,mira:.32,sova:.33}[id]||.32;const H=group.userData.height,groundVerts=meshes.map(m=>{const p=m.geometry.attributes.position,a=[];for(let i=0;i<p.count;i++)if(p.getY(i)<.10)a.push(i);return {m,a:a.filter((_,i)=>i%Math.max(1,Math.floor(a.length/42))===0).slice(0,55)}}),groundV=new T.Vector3(),groundO=new T.Vector3(),seed=Object.keys(names).indexOf(id)*1.375;const walkScale={arnold:.86,leia:1.01,bit:1.12,noks:.92,taras:1.08,mira:1.04,sova:.78}[id]||1;let last=null;
// Facial deformation lives on the actual mesh, not screen-space stickers.
// The approved atlas preserves the face; small spatial morphs gently move
// lips/brows and compress the eye region. This is expressive, not audio lip sync.
const faceCal={arnold:[.900,.845,.035],leia:[.890,.840,.026],bit:[.884,.832,.032],noks:[.913,.858,.027],taras:[.870,.807,.029],mira:[.868,.807,.028],sova:[.884,.834,.033]}[id]||[.9,.85,.09];
for(const m of meshes){const g=m.geometry,pos=g.getAttribute('position'),si=g.getAttribute('skinIndex'),sw=g.getAttribute('skinWeight'),headIndex=bones.indexOf(bone.get('head'));const eye=new Float32Array(pos.count*3),mouth=new Float32Array(pos.count*3),brow=new Float32Array(pos.count*3);let touched=0;for(let i=0;i<pos.count;i++){let w=0;for(let k=0;k<4;k++)if(si.array[i*4+k]===headIndex)w+=sw.array[i*4+k];if(w<.65)continue;const x=pos.getX(i),y=pos.getY(i)/H,z=pos.getZ(i),front=clamp((-z/H-.024)/.055,0,1);if(front<=0)continue;const cx=clamp(1-Math.abs(x)/(H*.055),0,1),eyeY=faceCal[0],lipY=faceCal[1],eY=y-eyeY,lY=y-lipY,ew=Math.exp(-((eY/.012)**2)-(((Math.abs(x)/H-faceCal[2])/.014)**2))*front,mw=Math.exp(-((lY/.014)**2)-((x/(H*.027))**2))*front,bw=Math.exp(-(((y-eyeY-.023)/.015)**2)-(((Math.abs(x)/H-faceCal[2])/.017)**2))*front;eye[i*3+1]=-eY*H*(['bit','noks','sova'].includes(id)?.34:.72)*ew;mouth[i*3+1]=lY*H*.60*mw;mouth[i*3+2]=-H*.002*mw;brow[i*3+1]=H*.006*bw;touched+=+(ew+mw+bw>.08)}if(touched>5){g.morphAttributes.position=[new T.BufferAttribute(eye,3),new T.BufferAttribute(mouth,3),new T.BufferAttribute(brow,3)];g.morphTargetsRelative=true;m.updateMorphTargets();}}

const armIK=new Map(),contactsNow={};
const frontRest=new T.Vector3(0,0,1),downRest=new T.Vector3(0,-1,0);
for(const [tag,key] of [['L','left'],['R','right']]){
 const limb=limbGeometry(bone.get('upperarm.'+tag),bone.get('forearm.'+tag),bone.get('hand.'+tag),frontRest,downRest);
 Object.assign(limb,makePalm(limb,tag,bone,meshes),{tag,key,weight:0,lastPole:null,lastTargets:null,lastHandAxis:null,lastGoal:null,lastNormal:null,status:null});
 armIK.set(tag,limb);
}

const feetIK=new Map();let gaitYOffset=0,lastBodyShift=0;
for(const [tag,key] of [['L','left'],['R','right']]){
 const limb=limbGeometry(bone.get('thigh.'+tag),bone.get('shin.'+tag),bone.get('foot.'+tag),frontRest,downRest,false);
 Object.assign(limb,makeSole(limb,bones,meshes),{tag,key,weight:0,lastTargets:null,lastPole:null,status:null,swingOffset:new T.Vector3(),seatWeight:0,lastActual:null});
 feetIK.set(tag,limb);
}
function getFootPose(tag){
 const a=feetIK.get(tag==='left'?'L':tag==='right'?'R':tag);if(!a)return null;
 return {position:a.end.localToWorld(a.solePoint.clone()).toArray(),surfaceCalibrated:a.surfaceCalibrated};
}
function getSoleProfile(){return Object.fromEntries([...feetIK.values()].map(a=>[a.key,{toe:a.toe,heel:a.heel,halfWidth:a.width,surfaceCalibrated:a.surfaceCalibrated}]));}
function getGaitStatus(){return Object.fromEntries([...feetIK.values()].filter(a=>a.status).map(a=>[a.key,{...a.status,requested:[...a.status.requested],actual:[...a.status.actual]}]));}
function hasGait(gait,state){return !!(gait?.active&&['idle','walk','run','carry'].includes(state)&&([...feetIK.values()].some(a=>finite3(gait?.[a.key]?.position))));}
// A swept toe can reach the higher tread before the calibrated centre. The
// physical stairs are the exact risers in the locomotion contract. Anticipate
// a rising edge across a continuous approach envelope, so the shoe lifts
// instead of crossing the vertical face and then snapping up.
function stairFloorFor(x,z,margin){
 if(Math.abs(x-STAIR.x)>STAIR.width*.5+.003||z<STAIR.z0-margin)return null;
 if(z>=STAIR.z1)return STAIR.y1;
 const k=Math.floor((z-STAIR.z0)/STAIR.tread),base=STAIR.y0+clamp(k+1,0,STAIR.count)*STAIR.rise;
 if(k>=STAIR.count-1||margin<=0)return base;
 const next=STAIR.z0+(k+1)*STAIR.tread,u=clamp((z-next+margin)/margin,0,1);
 return base+STAIR.rise*u*u*(3-2*u);
}
function swingFloorGap(sole,offsets,margin){
 let gap=Infinity;
 for(const d of offsets){const h=stairFloorFor(sole.x+d.x,sole.z+d.z,margin);if(h!==null)gap=Math.min(gap,sole.y+d.y-h);}
 return gap;
}
function solveFootContacts(gait,dt,state){
 const enabled=hasGait(gait,state),bodyQ=WQ(group),front=new T.Vector3(0,0,1).applyQuaternion(bodyQ),right=new T.Vector3(1,0,0).applyQuaternion(bodyQ);
 group.updateMatrixWorld(true);const goals=new Map();let minShift=-Infinity,maxShift=Infinity,swingMin=-Infinity,swingMax=Infinity;
 if(enabled)for(const a of feetIK.values()){
  const raw=gait[a.key];if(!finite3(raw?.position))continue;
  const requested=V(raw.position),goal=requested.clone(),yaw=Number.isFinite(raw.yaw)?raw.yaw:Math.atan2(front.x,front.z),YQ=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),yaw),orientation=YQ.clone().multiply(a.restWorld),off=a.solePoint.clone().applyQuaternion(orientation),airborne=!!(gait.stairs&&!raw.planted),offsets=airborne?a.edgeOffsets.map(v=>v.clone().applyQuaternion(orientation)):[];
  // Preserve previous small correction while it decays, preventing a one-frame
  // return to the nominal trajectory when the riser is cleared.
  if(!airborne)a.swingOffset.set(0,0,0);
  else{
   const phase=((gait.phase??0)%PI+PI)%PI/PI;
   goal.addScaledVector(a.swingOffset,Math.exp(-15*dt)*(phase>.78?clamp((1-phase)/.22,0,1):1));
   const gap=swingFloorGap(goal,offsets,.064);
   if(gap<.012)goal.y+=.012-gap;
  }
  const hip=WP(a.upper),l1=WP(a.lower).distanceTo(hip),l2=WP(a.end).distanceTo(WP(a.lower)),ankle=goal.clone().sub(off);
  const D=hip.clone().sub(ankle),horizontal=Math.hypot(D.x,D.z),maxD=Math.sqrt(Math.max(0,l1*l1+l2*l2+2*l1*l2*cos(.04)));
  if((raw.planted||airborne)&&horizontal<maxD){
   const minD=Math.sqrt(Math.max(0,l1*l1+l2*l2+2*l1*l2*cos(2.52)));
   const lo=Math.sqrt(Math.max(0,minD*minD-horizontal*horizontal)),hi=Math.sqrt(Math.max(0,maxD*maxD-horizontal*horizontal));
   if(raw.planted){minShift=Math.max(minShift,lo-D.y);maxShift=Math.min(maxShift,hi-D.y);}
   else{swingMin=Math.max(swingMin,lo-D.y);swingMax=Math.min(swingMax,hi-D.y);}
  }
  goals.set(a.tag,{requested,goal,ankle,orientation,off,airborne,offsets,l1,l2,raw});
 }
 // Plant contacts remain absolute. Accept a swing's feasible pelvis-height
 // interval only when both real limbs can reach it without losing support.
 const lo=Math.max(gait?.stairs?-.24:-.18,minShift),hi=Math.min(.15,maxShift);
 let desired=lo<=hi?clamp(0,lo,hi):clamp(maxShift,gait?.stairs?-.24:-.18,.15);
 if(enabled&&lo<=hi&&Math.max(lo,swingMin)<=Math.min(hi,swingMax))desired=clamp(0,Math.max(lo,swingMin),Math.min(hi,swingMax));
 // The swing may request a higher hip but cannot jolt the supporting body.
 // Only the planted leg imposes a hard feasible height; motion otherwise
 // approaches its desired offset continuously.
 const shift=lastBodyShift+clamp(desired-lastBodyShift,-dt*1.1,dt*1.1);
 const targetDrop=enabled?(lo<=hi?clamp(shift,lo,hi):desired):0;
 lastBodyShift=targetDrop;gaitYOffset=targetDrop;model.position.y+=gaitYOffset;group.updateMatrixWorld(true);
 for(const a of feetIK.values()){
  const g=goals.get(a.tag),w=g?clamp(Number(g.raw.weight??1),0,1):0;
  a.weight+=(w-a.weight)*(1-Math.exp(-(w>a.weight?22:14)*dt));if(Math.abs(a.weight-w)<.0025)a.weight=w;
  if(!g||w<=0){a.swingOffset.set(0,0,0);a.lastActual=null;if(a.weight>0&&a.lastTargets)applyTargets(a,a.lastTargets,a.weight);a.status=null;if(a.weight===0){a.lastTargets=null;a.lastPole=null;}continue;}
  const hip=WP(a.upper),other=WP(bone.get('thigh.'+(a.tag==='L'?'R':'L'))),side=unit(hip.clone().sub(other));
  const solve=sole=>{const ankle=sole.clone().sub(g.off);if(g.airborne)ankle.y=Math.min(ankle.y,hip.y-.13);const dir=unit(ankle.clone().sub(hip)),pole=unit(dir.clone().cross(right),front).addScaledVector(side,.025);return solveLimb(hip,ankle,g.l1,g.l2,pole,a.lastPole,.04,2.52);};
  let goal=g.goal.clone(),sol=solve(goal);
  if(g.airborne){
   // The requested endpoint can still be clamped by the knee/length shell.
   // Validate its *actual* solved sole, not only the requested centre. If the
   // shell pushes the toe uphill, search a feasible raised/downhill arc.
   const gapOf=(candidate)=>swingFloorGap(candidate.R.clone().add(g.off),g.offsets,.064),previous=a.lastActual,maxStep=Math.max(.016,dt*4.2);
   let gap=gapOf(sol),actual=sol.R.clone().add(g.off);
   if(gap<.009||previous&&actual.distanceTo(previous)>maxStep){
    let best=null,loss=Infinity,bestGap=gap,bestEffort={goal,sol};
    const consider=n=>{
     const test=solve(n),v=gapOf(test),p=test.R.clone().add(g.off),movement=previous?p.distanceTo(previous):0;
     if(v>bestGap){bestGap=v;bestEffort={goal:n,sol:test};}
     if(v<.008)return;
     // A continuous actual foot is the primary solution when the anatomical
     // minimum-length sphere lies between the authored target and the pelvis.
     // Reproject to the shell near the *previous physical position*, avoiding
     // a sudden jump to the opposite side of that sphere.
     const cost=p.distanceToSquared(g.requested)+.25*movement*movement+32*Math.max(0,movement-maxStep)**2+.001*(test.clamped?1:0);
     if(cost<loss){loss=cost;best={goal:n,sol:test};}
    };
    if(previous){
     const step=actual.clone().sub(previous).clampLength(0,maxStep);consider(previous.clone().add(step));consider(previous.clone());
     for(const dy of [-.04,-.02,0,.02,.04])for(const dz of [-.05,-.025,0,.025,.05])consider(previous.clone().add(new T.Vector3(0,dy,dz)));
    }
    consider(goal.clone());
    // Search only on collision or discontinuity, in both vertical directions.
    // A lower toe may retreat a few centimetres rather than bend past 144°.
    for(let dz=0;dz<=.241;dz+=.032)for(let dy=-.15;dy<=.301;dy+=.0375)consider(goal.clone().add(new T.Vector3(0,dy,-dz)));
    ({goal,sol}=best||bestEffort);
   }
   a.swingOffset.copy(goal).sub(g.requested);
  }
  const frames=limbFrames(a,sol);frames.end=g.orientation;a.lastPole=sol.pole.clone();
  const local=localTargets(a,frames);a.lastTargets=local.map(q=>q.clone());applyTargets(a,local,a.weight);
  const actual=getFootPose(a.tag);a.lastActual=V(actual.position);const U=unit(WP(a.lower).sub(WP(a.upper))),L=unit(WP(a.end).sub(WP(a.lower)));
  a.status={requested:g.requested.toArray(),actual:actual.position,error:V(actual.position).distanceTo(g.requested),reachable:!sol.clamped,
   correctedGoal:goal.toArray(),corrected:g.airborne&&goal.distanceTo(g.requested)>.0005,
   planted:!!g.raw.planted,blend:a.weight,kneeAngle:angleRad(U,L)*180/PI,surfaceCalibrated:a.surfaceCalibrated};
 }
}
// Seats retain their real hip support. The lower leg is solved on the floor
// without moving the seated pelvis or lengthening shin/thigh. That fixes
// previously suspended soles under a short chair/table combination.
function solveSeatedFeet(seated,dt){
 if(!seated){for(const a of feetIK.values())a.seatWeight=0;return;}
 group.updateMatrixWorld(true);
 const RQ=WQ(group),front=new T.Vector3(0,0,1).applyQuaternion(RQ),right=new T.Vector3(1,0,0).applyQuaternion(RQ),floor=WP(group).y;
 for(const a of feetIK.values()){
  a.seatWeight+=(1-a.seatWeight)*(1-Math.exp(-11*dt));if(a.seatWeight>.997)a.seatWeight=1;
  const hip=WP(a.upper),l1=WP(a.lower).distanceTo(hip),l2=WP(a.end).distanceTo(WP(a.lower)),orientation=RQ.clone().multiply(a.restWorld),off=a.solePoint.clone().applyQuaternion(orientation),
    sole=hip.clone().addScaledVector(front,l1*.95+.035).addScaledVector(right,(a.tag==='L'?-1:1)*.025);
  sole.y=floor+.015;
  const ankle=sole.clone().sub(off),y=hip.y-ankle.y,flat=ankle.clone().sub(hip);flat.y=0;
  const lo=Math.sqrt(Math.max(0,l1*l1+l2*l2+2*l1*l2*cos(2.52)-y*y)),hi=Math.sqrt(Math.max(0,l1*l1+l2*l2+2*l1*l2*cos(.04)-y*y));
  if(hi>lo){const d=clamp(flat.length(),lo+.002,Math.max(lo+.002,hi-.002));ankle.copy(hip).add(unit(flat,front).multiplyScalar(d));ankle.y=sole.y-off.y;}
  const dir=unit(ankle.clone().sub(hip)),pole=unit(dir.clone().cross(right),front).addScaledVector(right,(a.tag==='L'?-1:1)*.035),sol=solveLimb(hip,ankle,l1,l2,pole,null,.04,2.52),frames=limbFrames(a,sol);frames.end=orientation;
  applyTargets(a,localTargets(a,frames),a.seatWeight);
 }
}

function getPalmPose(tag){
 const a=armIK.get(tag==='left'?'L':tag==='right'?'R':tag);if(!a)return null;
 return {position:a.end.localToWorld(a.palmPoint.clone()).toArray(),normal:a.palmNormal.clone().applyQuaternion(WQ(a.end)).normalize().toArray(),surfaceCalibrated:a.surfaceCalibrated};
}

let contactLean=0;
function getReachProfile(){
 return Object.fromEntries([...armIK.values()].map(a=>{const S=WP(a.upper),E=WP(a.lower),R=WP(a.end),
  upper=S.distanceTo(E),forearm=E.distanceTo(R),palm=a.palmPoint.length();
  return [a.key,{shoulder:S.toArray(),upper,forearm,palm,maxReach:upper+forearm+palm*.8}];}));
}
function updateContactLean(contacts,dt,permitted,kneel=false){
 let desired=0;
 if(permitted){
  const front=new T.Vector3(0,0,1).applyQuaternion(WQ(group)),P=WP(pelvis);
  if(kneel&&[...armIK.values()].some(a=>finite3(contacts?.[a.key]))){
   // Kneeling at a low surface legitimately needs a larger forward bow.
   // Optimize shoulder reach by rotating the body about its hip root, not
   // scaling the arms. The lower-body support follows actual shoe/knee skin.
   const axis=new T.Vector3(1,0,0).applyQuaternion(WQ(group));
   let best=Infinity;
   for(let i=0;i<=26;i++){
    const angle=i*.029, q=new T.Quaternion().setFromAxisAngle(axis,angle-contactLean);
    let loss=angle*.006;
    for(const a of armIK.values()){
     if(!finite3(contacts?.[a.key]))continue;
     const S=WP(a.upper),E=WP(a.lower),R=WP(a.end),next=S.clone().sub(P).applyQuaternion(q).add(P);
     const goal=V(contacts[a.key]),capacity=S.distanceTo(E)+E.distanceTo(R)+a.palmPoint.length()*.50,delta=goal.sub(next),far=delta.dot(front);
     loss+=Math.max(0,delta.length()-capacity+.025)**2+Math.max(0,-far+.08)**2;
    }
    if(loss<best){best=loss;desired=angle;}
   }
  }else for(const a of armIK.values()){
   if(!finite3(contacts?.[a.key]))continue;
   const S=WP(a.upper),E=WP(a.lower),R=WP(a.end),trunk=Math.max(.24,S.y-P.y),
    base=S.clone().addScaledVector(front,-trunk*sin(contactLean)),D=V(contacts[a.key]).sub(base);
   const capacity=S.distanceTo(E)+E.distanceTo(R)+a.palmPoint.length()*.68;
   const far=D.dot(front),cross=Math.max(0,D.lengthSq()-far*far);
   if(far>0&&cross<capacity*capacity){
    const shift=far-Math.sqrt(Math.max(0,capacity*capacity-cross));
    desired=Math.max(desired,clamp(Math.asin(clamp((shift+.012)/trunk,0,1)),0,.29));
   }
  }
 }
 contactLean+=(desired-contactLean)*(1-Math.exp(-7*dt));
 return contactLean;
}
function solveArmContacts(contacts,dt,state){
 const permitted=!['walk','run','sleep','swim'].includes(state),bodyQ=WQ(group),front=new T.Vector3(0,0,1).applyQuaternion(bodyQ),bodyUp=new T.Vector3(0,1,0).applyQuaternion(bodyQ);
 group.updateMatrixWorld(true);
 for(const a of armIK.values()){
  const raw=contacts?.[a.key],has=permitted&&finite3(raw),requestedWeight=has?clamp(Number(contacts?.[a.key+'Weight']??contacts?.blend??1)||0,0,1):0;
  a.weight+=(requestedWeight-a.weight)*(1-Math.exp(-(requestedWeight>a.weight?13:17)*dt));
  if(Math.abs(a.weight-requestedWeight)<.003)a.weight=requestedWeight;
  if(!has||requestedWeight<=0){
   if(a.weight>0&&a.lastTargets)applyTargets(a,a.lastTargets,a.weight);
   a.status=null;if(a.weight===0){a.lastTargets=null;a.lastPole=null;a.lastHandAxis=null;a.lastGoal=null;a.lastNormal=null;}continue;
  }
  if(a.weight<=0)continue;
  const goal=V(raw),rawN=contacts?.[a.key+'Normal'],normal=finite3(rawN)&&V(rawN).lengthSq()>1e-8?V(rawN).normalize().negate():a.palmNormal.clone().applyQuaternion(WQ(a.end)).normalize();
  // Physical handles move continuously. A different target or a sharp
  // semantic action switch gets a new short entry blend instead of a snap.
  if(a.lastGoal&&goal.distanceTo(a.lastGoal)>Math.max(.135,dt*2.7)||a.lastNormal&&angleRad(a.lastNormal,normal)>1.05)a.weight=Math.min(a.weight,.32);
  a.lastGoal=goal.clone();a.lastNormal=normal.clone();

  const S=WP(a.upper),other=WP(bone.get('upperarm.'+(a.tag==='L'?'R':'L'))),out=unit(S.clone().sub(other));
  const l1=WP(a.lower).distanceTo(S),l2=WP(a.end).distanceTo(WP(a.lower));
  if(!(l1>.001&&l2>.001))continue;
  const pole=bodyUp.clone().multiplyScalar(-.95).addScaledVector(out,.58).addScaledVector(front,-.20);
  a.bodyUp=bodyUp;a.bodyFront=front;
  // Iterate the small off-axis palm-to-wrist vector. Final wrist solution
  // is computed using the final hand orientation, not a guessed hand center.
  let hand=WQ(a.end),sol,frames;
  const maxWrist=state==='door'||state==='reach'||state==='knock'?1.15:state==='drink'?1.02:.82;
  for(let i=0;i<5;i++){
   const wrist=goal.clone().sub(a.palmPoint.clone().applyQuaternion(hand));
   sol=solveLimb(S,wrist,l1,l2,pole,a.lastPole,.075,2.52,front);
   frames=handFrames(a,sol,normal,maxWrist);
   if(hand.angleTo(frames.hand)<.0008){hand=frames.hand;break;}hand=frames.hand;
  }
  const wrist=goal.clone().sub(a.palmPoint.clone().applyQuaternion(hand));
  sol=solveLimb(S,wrist,l1,l2,pole,a.lastPole,.075,2.52,front);
  // Rebuild real arm frame for the final wrist. Retain the converged hand
  // orientation; otherwise palm target would drift by the orientation change.
  frames=handFrames(a,sol,normal,maxWrist);frames.hand=hand;
  a.lastPole=sol.pole.clone();a.lastHandAxis=a.long.clone().applyQuaternion(hand);
  const local=localTargets(a,frames);
  a.lastTargets=local.map(q=>q.clone());applyTargets(a,local,a.weight);
  const actual=getPalmPose(a.tag),handDir=a.long.clone().applyQuaternion(WQ(a.end)),lowerDir=unit(WP(a.end).sub(WP(a.lower))),upperDir=unit(WP(a.lower).sub(WP(a.upper)));
  const normalActual=V(actual.normal),actualP=V(actual.position);
  a.status={requested:goal.toArray(),actual:actual.position,error:actualP.distanceTo(goal),reachable:!sol.clamped,
   blend:a.weight,palmNormal:actual.normal,normalError:angleRad(normalActual,normal)*180/PI,
   elbowAngle:angleRad(upperDir,lowerDir)*180/PI,wristAngle:angleRad(lowerDir,handDir)*180/PI,
   surfaceCalibrated:a.surfaceCalibrated};
 }
}
function getContactStatus(){return Object.fromEntries([...armIK.values()].filter(a=>a.status).map(a=>[a.key,{...a.status,requested:[...a.status.requested],actual:[...a.status.actual],palmNormal:[...a.status.palmNormal]}]));}
const setLocal=(name,x,y,z,f)=>{const b=bone.get(name);if(!b)return;eA.set(x,y,z,'XYZ');qA.setFromEuler(eA);qB.copy(bind.get(name)).multiply(qA);b.quaternion.slerp(qB,f);};
const aim=(name,x,y,z,f)=>{const b=bone.get(name);if(!b)return;b.parent?.updateWorldMatrix(true,false);b.parent?.getWorldQuaternion(qA);root.getWorldQuaternion(qW);qB.copy(qA).multiply(bind.get(name));vA.copy(up).applyQuaternion(qB).normalize();vB.set(x,y,z).normalize().applyQuaternion(qW);qC.setFromUnitVectors(vA,vB).multiply(qB);qD.copy(qA).invert().multiply(qC);b.quaternion.slerp(qD,f);b.updateWorldMatrix(false,true)};
const footAim=(tag,pitch,f)=>{const b=bone.get('foot.'+tag);b.parent.updateWorldMatrix(true,false);b.parent.getWorldQuaternion(qA);root.getWorldQuaternion(qW);eA.set(pitch,0,0,'XYZ');qB.setFromEuler(eA);qC.copy(qW).multiply(qB).multiply(footRest.get(tag));qD.copy(qA).invert().multiply(qC);b.quaternion.slerp(qD,f);b.updateWorldMatrix(false,true)};
function pose(raw='idle',t=0,dt=1/60,emotion=null){model.position.y-=gaitYOffset;gaitYOffset=0;const state=supported.has(typeof raw==='string'?raw:raw?.name)?typeof raw==='string'?raw:raw.name:'idle';dt=Number.isFinite(dt)?clamp(dt,0,.1):1/60;const f=last===null?1:1-Math.exp(-11*dt),ease=last!==state?f:f;last=state;t=Number.isFinite(t)?t:0;const walk=['walk','run','carry'].includes(state),run=state==='run',seat=state==='sit'||(!walk&&group.userData.seatHeight!=null)||(['work','type','read','eat','phone','check'].includes(state)&&group.userData.seatHeight===undefined),working=['work','type','repair','tools','check'].includes(state),speech=['talk','argue','gesture','greet','console','laugh'].includes(state)||emotion?.talking,bed=state==='sleep',swim=state==='swim',kneel=state==='kneel';const gait=emotion?.gait,gaitBlend=walk&&Number.isFinite(gait?.blend)?clamp(gait.blend,0,1):1,cycle=walk&&Number.isFinite(gait?.phase)?gait.phase:t*(run?10.4:7.1)*walkScale+seed,p=t*3+seed,breath=sin(t*2.15+seed),s=walk?sin(cycle)*gaitBlend:0;
 let bend=kneel?-.08:seat?-.09:working?-.12:state==='think'?-0.06:state==='lean'||state==='inspect'?-.23:state==='sad'?-.10:run?-.20:walk?-.06:-.014*breath;
 bend-=updateContactLean(emotion?.contacts,dt,!['walk','run','sleep','swim'].includes(state),kneel);
 setLocal('root',swim?-1.35:0,0,bed?1.54:0,ease);root.position.lerp(vA.copy(rootBase).setX(rootBase.x+(bed?H*.48:0)).setY(rootBase.y+(bed?(id==='arnold'?.51:id==='sova'?.44:.42):swim?.13:0)).setZ(rootBase.z+(swim?H*.38:0)),ease);
 setLocal('pelvis',0,walk?.08*s:0,walk?.025*s:0,ease);setLocal('spine',bend*.57,walk?-.10*s:speech?.045*sin(p):0,speech?.03*sin(p):0,ease);setLocal('chest',bend*.43,0,0,ease);setLocal('neck',working?-.12:state==='read'?-.16:state==='sad'?-.13:state==='listen'?.04:0,speech?.08*sin(p):.035*sin(t*.9+seed),state==='think'?-.10:.018*breath,ease);setLocal('head',working?-.08:state==='listen'?.09*sin(p):state==='look'?.07*breath:state==='laugh'?.10*sin(t*7):state==='yawn'?.14:0,state==='look'?.38*sin(p):speech?.07*sin(p*.7):0,id==='noks'&&state==='listen'?-.09:.024*sin(p),ease);
 let height=0;for(const [tag,k] of [['L',1],['R',-1]]){const phase=cycle+(k<0?PI:0),swing=walk?sin(phase)*gaitBlend:0,lift=walk?Math.max(0,-cos(phase))*gaitBlend:0;const thigh=bone.get('thigh.'+tag),shin=bone.get('shin.'+tag),foot=bone.get('foot.'+tag),l1=shin.position.length(),l2=foot.position.length(),seatY=(group.userData.seatHeight??.53)+H*.045;let ha=walk?(run?.58:.35)*swing*walkScale:seat?clamp(Math.acos(clamp((seatY-.09-l2)/l1,.0,1)),1.10,1.52):kneel?.68:swim?.18*sin(phase):bed?.15+k*.06:0;let ka=walk?ha-(run?.95:.63)*lift-.05:seat?-.025:kneel?-1.55:swim?ha-.26:bed?ha-.35:0;height=Math.max(height,l1*cos(ha)+l2*cos(ka));aim('thigh.'+tag,k*.055,-cos(ha),-sin(ha),ease);aim('shin.'+tag,k*.012,-cos(ka),-sin(ka),ease);
 if(walk){const inv=root.getWorldQuaternion(new T.Quaternion()).invert();const A=shin.getWorldPosition(new T.Vector3()).sub(thigh.getWorldPosition(new T.Vector3())).applyQuaternion(inv),B=foot.getWorldPosition(new T.Vector3()).sub(shin.getWorldPosition(new T.Vector3())).applyQuaternion(inv);const curHa=Math.atan2(-A.z,-A.y),curKa=Math.atan2(-B.z,-B.y);if(curKa>curHa-.015){const safe=curHa-.015;aim('shin.'+tag,k*.012,-cos(safe),-sin(safe),1);}}
 footAim(tag,walk?(run?.13:.07)*sin(phase):kneel?-.19:0,ease)}
 const normLeg=bone.get('shin.L').position.length()+bone.get('foot.L').position.length();const hipY=hipBase.y+(bed?0:swim?-.10:seat?clamp((group.userData.seatHeight??.53)+H*.045-hipBase.y,-.52,.08):kneel?-.43:walk?clamp(height-normLeg,-.075,.012)+.012*Math.abs(s):0);pelvis.position.lerp(vA.copy(hipBase).setX(hipBase.x+(walk?.012*s:0)).setY(hipY),ease);
 for(const [tag,k] of [['L',1],['R',-1]]){let a=.03,b=.16,out=.10,foreOut=.09,grip=.14;const active=k>0||id==='arnold'||id==='mira'||state==='argue';if(walk){a=-(run?.51:.33)*sin(cycle+(k<0?PI:0))*walkScale*gaitBlend;b=run?.54:.25;out=.12}if(state==='carry'){a=.68;b=1.1;out=.16;foreOut=.06;grip=.58}else if(working){a=(seat?.98:.60)+.04*sin(t*7+k);b=(seat?.58:.91)+.06*sin(t*8+k);out=.12;foreOut=.04;grip=.17+.14*sin(t*13+k)}else if(speech&&active){a=.35+.16*sin(p+k);b=.92+.38*cos(p+k);out=.20+.12*sin(p*.7);foreOut=.15;grip=.17+.15*sin(p+k)}else if(state==='wave'||state==='greet'){if(k>0){a=1.15;b=1.6;out=.52;foreOut=.42+.17*sin(t*7);grip=.04}}else if(state==='drink'||state==='eat'){if(k>0){a=.65;b=1.67+.12*sin(t*2);out=.15;foreOut=-.19;grip=.64}}else if(state==='think'){if(k>0){a=.43;b=2.06;out=.22;foreOut=-.24;grip=.31}else{a=.22;b=.8}}else if(['door','reach','knock','point'].includes(state)){if(k>0){a=1.18;b=state==='knock'?.44+.24*sin(t*12):.13;out=.09;foreOut=.07;grip=state==='knock'?.74:.18}}else if(state==='celebrate'||state==='stretch'){a=1.96;b=.52;out=.52;foreOut=.42;grip=.15}else if(state==='yawn'&&k>0){a=.65;b=1.78;out=.12;foreOut=-.18;grip=.4}else if(['wash','shower','cook','sweep'].includes(state)){a=.66+.17*sin(t*5+k);b=.78+.15*sin(t*6+k);out=.17;foreOut=.02;grip=.38}else if(state==='phone'&&k>0){a=.67;b=1.76;out=.35;foreOut=-.18;grip=.60}else if(state==='read'){a=.4;b=1.05;out=.18;foreOut=.04;grip=.22}else if(state==='shrug'||state==='startled'){a=.35;b=1.18;out=.56;foreOut=.41;grip=.05}else if(seat||kneel){a=.36;b=.58;out=.13;foreOut=.08;grip=.28}else if(bed){a=k>0?.46:.25;b=k>0?1.25:.78;out=.18;foreOut=-.11;grip=.35}else if(swim){a=1.30+.7*sin(cycle+(k<0?PI:0));b=.48;out=.54;foreOut=.34}else if(state==='listen'&&(id==='noks'||id==='leia')){a=.31;b=1.31;out=.16;foreOut=-.37;grip=.30}else if(state==='lean'||state==='inspect'){a=.48;b=.74;out=.14;grip=.4}
 // Upper and lower limbs have independent world-space target directions.
 // Bend stays in the forward plane; slerp preserves continuity at all speeds.
 a=clamp(a,-.75,2.4);b=clamp(b,.04,2.18);const freeSide=clearance*(1-.66*clamp(Math.abs(a)/1.1,0,1));out=Math.max(out,freeSide);if(Math.abs(a)<.35&&foreOut>=0)foreOut=Math.max(foreOut,clearance*.36);const fore=clamp(a+b,-.65,2.90);aim('upperarm.'+tag,k*out,-cos(a),-sin(a),ease);aim('forearm.'+tag,k*foreOut,-cos(fore),-sin(fore),ease);aim('hand.'+tag,k*foreOut*.8,-cos(fore+.06),-sin(fore+.06),ease);
 for(let j=0;j<4;j++)setLocal('finger'+j+'.'+tag,-.22*grip,0,k*.46*grip,ease);setLocal('thumb.'+tag,-.18*grip,0,k*.22*grip,ease);}
 // Subtle projected face movements; no claim of phoneme-perfect lip sync.
 const mood=typeof emotion==='string'?emotion:(emotion?.mood||'neutral'),blinkPhase=(t+seed)%(3.45+seed*.07),blink=blinkPhase<.15?sin(PI*blinkPhase/.15):0,jaw=speech?.18+.63*(sin(t*11+seed)**2):state==='yawn'?.72:0,brow=state==='startled'?.9:mood==='angry'?-.28:state==='think'?.37:.04*breath;for(const m of meshes)if(m.morphTargetInfluences?.length>=3){const vs=[bed?.84:blink,jaw,brow];vs.forEach((v,i)=>m.morphTargetInfluences[i]+=(v-m.morphTargetInfluences[i])*(1-Math.exp(-18*dt)));}
 // Use sampled actual shoe sole vertices for a small continuous contact correction.
 if(hasGait(gait,state)){model.position.y*=Math.exp(-9*dt);}else if(!bed&&!swim){group.updateMatrixWorld(true);group.getWorldPosition(groundO);let low=Infinity;for(const {m,a} of groundVerts)for(const i of a){m.getVertexPosition(i,groundV).applyMatrix4(m.matrixWorld);low=Math.min(low,groundV.y-groundO.y);}if(Number.isFinite(low))model.position.y+=clamp(.015-low,kneel?-.28:seat?0:-.035,kneel?.20:seat?.035:.10)*ease;}else model.position.y*=1-ease;
 solveFootContacts(gait,dt,state);solveSeatedFeet(seat&&!kneel&&!bed&&!swim,dt);solveArmContacts(emotion?.contacts,dt,state);group.userData.state=state;group.userData.mood=mood;}
pose('idle',0,1);return {group,pose,bones:bone,meshes,model,getPalmPose,getContactStatus,getFootPose,getGaitStatus,getReachProfile,getSoleProfile};}
export async function loadApprovedPeople({read,decode=decodeBrowserImage}={}){const load=read||((id)=>fetch(new URL('./inc-model-'+names[id]+'.ahq',import.meta.url),{cache:'no-cache'}).then(async r=>{if(!r.ok)throw Error('model '+id);return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()}));const entries=await Promise.allSettled(Object.keys(names).map(async id=>[id,await instantiateGLB(await load(id),id,decode)]));const map=new Map(),errors=[];for(let i=0;i<entries.length;i++){const r=entries[i];if(r.status==='fulfilled')map.set(...r.value);else errors.push({id:Object.keys(names)[i],error:String(r.reason)})}return {map,errors};}
