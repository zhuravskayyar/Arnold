import * as T from './arnold-three.js';
import {loadApprovedPeople} from './inc-rigged.js';
import {createBehavior} from './inc-behavior.js';
import {mountSitcom} from './sitcom-ui.js';
import {buildGround,updateGround} from './inc-ground.js';
import {buildUpper} from './inc-upper.js';
import {buildYard,updateYard} from './inc-yard.js';
import {applyPixelMaterials,makePixelAtmosphere} from './inc-pixel-style.js';

const $=id=>document.getElementById(id),canvas=$('canvas'),status=$('status'),roofButton=$('cut'),still=$('still');
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const scene=new T.Scene(),root=new T.Group();scene.add(root);
const interactions=new Map(),drawable=[];
const receive=zone=>p=>{if(p?.id&&p.object?.isObject3D)interactions.set(p.id,{...p,zone});};
const downstairs=buildGround(root,receive('ground')),upstairs=buildUpper(root,receive('upper')),yard=buildYard(root,receive('yard'));
applyPixelMaterials(root);makePixelAtmosphere(scene);
root.traverse(o=>{if(o.userData.wall||o.userData.roof)drawable.push(o);});
const floors={all:[[7,1.4,10],30,.68,-.76],ground:[[6.1,.8,5.7],18,.88,-.76],upper:[[8,3.8,5.8],16,.88,-.76],yard:[[8,.5,17.4],17,.88,.64]};
let renderer=null,post=null,width=1,height=1,aspect=1,floor='all',roofOpen=false,zoom=1,yaw=-.76,pitch=.68,frustum=30,scheduled=false,failed=false;
const people=new Map();let behavior=null,currentSpeaker=null,playingScene=null;
const target=new T.Vector3(),cam=new T.OrthographicCamera(-12,12,10,-10,.1,220),pixelSize=1,mobile=matchMedia('(pointer:coarse)').matches;
const shadowN=32,shadowBytes=new Uint8Array(shadowN*shadowN*4);
for(let y=0;y<shadowN;y++)for(let x=0;x<shadowN;x++){const i=(y*shadowN+x)*4,dx=2*(x+.5)/shadowN-1,dy=2*(y+.5)/shadowN-1;shadowBytes[i]=shadowBytes[i+1]=shadowBytes[i+2]=255;shadowBytes[i+3]=Math.round(255*Math.pow(Math.max(0,1-dx*dx-dy*dy),2.4));}
const shadeTexture=new T.DataTexture(shadowBytes,shadowN,shadowN,T.RGBAFormat);shadeTexture.needsUpdate=true;shadeTexture.minFilter=T.LinearFilter;shadeTexture.magFilter=T.LinearFilter;
const shadeMat=new T.MeshBasicMaterial({map:shadeTexture,color:'#30403c',opacity:.23,transparent:true,depthWrite:false});
const shadeGeom=new T.PlaneGeometry(1,1);shadeGeom.rotateX(-Math.PI/2);
const propShadow=new Map(),movingShadows=new Map();
root.updateMatrixWorld(true);
const box=new T.Box3(),cent=new T.Vector3(),size=new T.Vector3(),shadowPos=new T.Vector3(),spr=new T.Object3D();
for(const p of interactions.values()){
 if(p.kind==='door'||/stairs|ladder|pool|galley-floor/i.test(p.id))continue;
 box.setFromObject(p.object);if(box.isEmpty())continue;box.getCenter(cent);box.getSize(size);
 const base=p.floor===1?3.2:0;if(box.min.y>base+.22||size.y<.27||Math.min(size.x,size.z)<.12||Math.max(size.x,size.z)>5.5)continue;
 const target=p.zone==='ground'?downstairs:p.zone==='upper'?upstairs:yard;
 const local=target.worldToLocal(shadowPos.copy(cent).setY(base+.066));spr.position.copy(local);spr.scale.set(clamp(size.x+.28,.5,5.5),1,clamp(size.z+.28,.5,5.5));spr.updateMatrix();
 const mats=propShadow.get(target)||[];mats.push(spr.matrix.clone());propShadow.set(target,mats);
}
for(const [target,matrices] of propShadow){const im=new T.InstancedMesh(shadeGeom,shadeMat,matrices.length);im.name='М’які контактні тіні';for(let i=0;i<matrices.length;i++)im.setMatrixAt(i,matrices[i]);im.computeBoundingSphere();target.add(im);}
const postScene=new T.Scene(),postCam=new T.OrthographicCamera(-1,1,1,-1,0,1);
const postVertex=`varying vec2 vUV;
void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const postFragment=`uniform sampler2D beauty;
uniform sampler2D worldDepth;
uniform vec2 pixel;
uniform vec2 clipRange;
uniform bool perspectiveProjection;
varying vec2 vUV;
float gray(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float viewDepth(vec2 p){
 float d=texture2D(worldDepth,clamp(p,vec2(.0001),vec2(.9999))).r;
 float n=clipRange.x,f=clipRange.y;
 return perspectiveProjection?n*f/(f-d*(f-n)):mix(n,f,d);
}
vec3 getColor(vec2 p){return texture2D(beauty,clamp(p,vec2(.0001),vec2(.9999))).rgb;}
void main(){
 vec2 uv0=(floor(vUV/pixel)+vec2(.5))*pixel;
 vec2 ox=vec2(pixel.x,0.),oy=vec2(0.,pixel.y);
 vec3 c=getColor(uv0);
 vec3 l=getColor(uv0-ox),r=getColor(uv0+ox),u=getColor(uv0+oy),d=getColor(uv0-oy);
 float lumin=gray(c);
 float diff=max(max(abs(gray(l)-lumin),abs(gray(r)-lumin)),max(abs(gray(u)-lumin),abs(gray(d)-lumin)));
 float colorEdge=smoothstep(.15,.43,diff);
 // Do not outline the clear sky. Occlusion darkens surfaces near forward
 // geometry, and the second derivative rejects smooth depth slopes.
 float edge=colorEdge*.09;
 float ao=0.;
 #ifdef HAS_DEPTH
 float z=viewDepth(uv0),zl=viewDepth(uv0-ox),zr=viewDepth(uv0+ox),zu=viewDepth(uv0+oy),zd=viewDepth(uv0-oy);
 if(z<clipRange.y-.01){
  float farStep=max(max(zl-z,zr-z),max(zu-z,zd-z));
  float bend=max(abs(zl+zr-2.*z),abs(zu+zd-2.*z));
  edge=max(edge,smoothstep(.18,.8,farStep)*smoothstep(.07,.28,bend)*.25);
  float nearL=clamp(z-zl,0.,2.),nearR=clamp(z-zr,0.,2.),nearU=clamp(z-zu,0.,2.),nearD=clamp(z-zd,0.,2.);
  ao=(smoothstep(.07,.28,nearL)*(1.-smoothstep(.7,1.65,nearL))+smoothstep(.07,.28,nearR)*(1.-smoothstep(.7,1.65,nearR))+smoothstep(.07,.28,nearU)*(1.-smoothstep(.7,1.65,nearU))+smoothstep(.07,.28,nearD)*(1.-smoothstep(.7,1.65,nearD)))*.037;
 }
 else {edge=0.;}
 #endif
 // Gentle warm ink, never heavy black cartoon strokes.
 c*=vec3(1.-edge*.88-ao,1.-edge-ao,1.-edge*.91-ao);
 c=floor(c*47.+.5)/47.;
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`;
function disposePost(){if(!post)return;postScene.remove(post.quad);post.quad.geometry.dispose();post.quad.material.dispose();post.rt.dispose();post=null;}
function makePost(){
 const depth=renderer.capabilities.isWebGL2||renderer.extensions.has('WEBGL_depth_texture');
 const rt=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true,stencilBuffer:false,generateMipmaps:false,type:T.UnsignedByteType});rt.texture.colorSpace=T.LinearSRGBColorSpace;
 if(depth){rt.depthTexture=new T.DepthTexture(1,1);rt.depthTexture.type=T.UnsignedIntType;rt.depthTexture.minFilter=T.NearestFilter;rt.depthTexture.magFilter=T.NearestFilter;}
 const mat=new T.ShaderMaterial({vertexShader:postVertex,fragmentShader:postFragment,depthWrite:false,depthTest:false,toneMapped:false,defines:depth?{HAS_DEPTH:1}:{},uniforms:{beauty:{value:rt.texture},worldDepth:{value:rt.depthTexture||rt.texture},pixel:{value:new T.Vector2(1,1)},clipRange:{value:new T.Vector2(.1,240)},perspectiveProjection:{value:true}}});
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;postScene.add(quad);post={rt,quad,mat};document.body.dataset.post=depth?'pixel-depth':'pixel-color';
}
function renderResolution(){if(!renderer)return;const dpr=Math.min(window.devicePixelRatio||1,mobile?1:1.55);
 // Pixel steps are measured in CSS pixels, consistently at high-DPR and on phones.
 renderer.setPixelRatio(post?dpr:Math.min(dpr,1/pixelSize));renderer.setSize(width,height,false);
 if(post){const scale=Math.min(dpr,1/pixelSize),w=Math.max(1,Math.floor(width*scale)),h=Math.max(1,Math.floor(height*scale));if(w!==post.rt.width||h!==post.rt.height)post.rt.setSize(w,h);post.mat.uniforms.pixel.value.set(1/w,1/h);document.body.dataset.renderPixels=w+'×'+h;}
 else {document.body.dataset.renderPixels=Math.floor(width*Math.min(dpr,1/pixelSize))+'×'+Math.floor(height*Math.min(dpr,1/pixelSize));}
 document.body.dataset.pixelSize=pixelSize;
}

function drawScene(){if(post){post.mat.uniforms.clipRange.value.set(cam.near,cam.far);post.mat.uniforms.perspectiveProjection.value=cam.isPerspectiveCamera===true;renderer.setRenderTarget(post.rt);renderer.render(scene,cam);renderer.setRenderTarget(null);const info={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};renderer.render(postScene,postCam);return info;}
 renderer.render(scene,cam);return renderer.info.render;}
const wallMemory=new WeakMap();
function applyShell(){
 const dx=cam.position.x-8,dz=cam.position.z-6,len=Math.hypot(dx,dz)||1,sides=new Set();
 for(const o of drawable){
  let keep=false,roof=false,face=null;for(let p=o;p;p=p.parent){
   if(p.userData.keepInCutaway)keep=true;if(p.userData.roof)roof=true;
   const n=p.userData.cutNormal;if(!face&&Array.isArray(n)&&n.length>=2&&Number.isFinite(n[0])&&Number.isFinite(n[1]))face=p;
  }
  let show=keep||!roofOpen;
  if(roofOpen&&roof)show=false;
  else if(roofOpen&&!keep&&face){const [nx,nz]=face.userData.cutNormal,dot=(nx*dx+nz*dz)/(Math.hypot(nx,nz)*len||1);
   if(dot<-.034)show=true;else if(dot>.034)show=false;else show=wallMemory.has(face)?wallMemory.get(face):dot<=0;wallMemory.set(face,show);
  }
  o.visible=show;if(show&&face)sides.add(face.userData.cutNormal.join(','));
 }
 document.body.dataset.cutSides=[...sides].sort().join(';');document.body.dataset.cutaway=String(roofOpen);
 roofButton.setAttribute('aria-pressed',String(roofOpen));
}

function render(){
 scheduled=false;if(!renderer||failed)return;
 const f=floors[floor],vertical=frustum*Math.max(1,1.36/aspect)/zoom;
 cam.left=-vertical*aspect/2;cam.right=-cam.left;cam.top=vertical/2;cam.bottom=-cam.top;
 target.set(...f[0]);const dist=57;
 cam.position.set(target.x+Math.sin(yaw)*Math.cos(pitch)*dist,target.y+Math.sin(pitch)*dist,target.z+Math.cos(yaw)*Math.cos(pitch)*dist);
 cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld();applyShell();
 for(const [id,actor] of people){const q=actor.group.position;const visible=floor!=='ground'||q.y<.10||(q.x>9.6&&q.x<11.4&&q.z>.5&&q.z<5.7&&q.y<3.19);actor.group.visible=visible;const shadow=movingShadows.get(id);shadow.visible=visible;shadow.position.set(q.x,q.y+.057,q.z);}
 drawScene();status.hidden=true;document.body.dataset.ready='true';updateSpeakerPin();
}
function invalidate(){if(!scheduled&&!failed){scheduled=true;requestAnimationFrame(render);}}
function measure(){width=Math.max(1,canvas.clientWidth);height=Math.max(1,canvas.clientHeight);aspect=width/height;renderResolution();invalidate();}
function setFloor(v){if(!floors[v])return;floor=v;const f=floors[v];[frustum,pitch,yaw]=f.slice(1);zoom=1;roofOpen=v==='ground'||v==='upper';upstairs.visible=v!=='ground';roofButton.setAttribute('aria-pressed',String(roofOpen));document.body.dataset.floor=v;document.querySelectorAll('[data-floor]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.floor===v)));if(failed)showStill();else invalidate();}
function showStill(){still.src='./inc-render-'+(floor==='all'?'yard':floor)+'.webp';still.hidden=false;canvas.hidden=true;status.hidden=true;}
function fallback(){failed=true;document.getElementById('speaker-pin').hidden=true;document.body.dataset.mode='static';for(const b of document.querySelectorAll('.tools button'))b.disabled=true;document.querySelector('.hint').textContent='Статичний огляд · WebGL недоступний';setFloor('ground');showStill();}
try {
 renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
 try{makePost();renderer.compile(postScene,postCam);}catch(e){disposePost();}
 document.body.dataset.mode='3d';setFloor('ground');measure();
 new ResizeObserver(measure).observe(canvas);
}catch(e){console.warn('WebGL unavailable',e);fallback();}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback();});
document.querySelectorAll('[data-floor]').forEach(b=>b.addEventListener('click',()=>setFloor(b.dataset.floor)));
roofButton.addEventListener('click',()=>{roofOpen=!roofOpen;invalidate();});
$('reset').addEventListener('click',()=>setFloor(floor));
function changeZoom(f){zoom=clamp(zoom*f,.55,3.1);invalidate();}
$('plus').addEventListener('click',()=>changeZoom(1.2));$('minus').addEventListener('click',()=>changeZoom(1/1.2));
canvas.addEventListener('wheel',e=>{e.preventDefault();changeZoom(Math.exp(-e.deltaY*.0012));},{passive:false});
const pointers=new Map();
canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);});
canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId),others=[...pointers].filter(([id])=>id!==e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);if(others.length){const p=others[0][1],a=Math.hypot(old[0]-p[0],old[1]-p[1]),b=Math.hypot(e.clientX-p[0],e.clientY-p[1]);if(a>5)changeZoom(b/a);}else{yaw-=(e.clientX-old[0])*.007;pitch=clamp(pitch+(e.clientY-old[1])*.006,.15,1.5);invalidate();}});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>pointers.delete(e.pointerId));
canvas.addEventListener('keydown',e=>{const key=e.key;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(key))return;e.preventDefault();if(key==='ArrowLeft')yaw+=.15;if(key==='ArrowRight')yaw-=.15;if(key==='ArrowUp')pitch=clamp(pitch+.1,.15,1.5);if(key==='ArrowDown')pitch=clamp(pitch-.1,.15,1.5);if(key==='+')changeZoom(1.2);if(key==='-')changeZoom(1/1.2);invalidate();});

const pin=$('speaker-pin'),roleNames={arnold:'Нестор',leia:'Лінь Вей',bit:'Самір',noks:'Оскар',taras:'Даніель',mira:'Мая',sova:'Іво'};
function updateSpeakerPin(){const actor=people.get(currentSpeaker);if(!actor?.group.visible||failed){pin.hidden=true;return;}const q=actor.group.position.clone();q.y+=2.03;q.project(cam);pin.hidden=q.z>1||Math.abs(q.x)>1||Math.abs(q.y)>1;if(pin.hidden)return;pin.textContent=roleNames[currentSpeaker];pin.style.left=((q.x+1)*width/2)+'px';pin.style.top=((1-q.y)*height/2)+'px';}
async function loadCast(){
 if(failed){mountSitcom({ready:false,onScene:scene=>setFloor(scene.location==='yard'?'yard':'ground')});return;}
 try{
  const loaded=await loadApprovedPeople();
  for(const [id,actor] of loaded.map){people.set(id,actor);root.add(actor.group);const shadow=new T.Mesh(shadeGeom,shadeMat);shadow.scale.set(.7,1,.48);root.add(shadow);movingShadows.set(id,shadow);}
  if(people.size){behavior=createBehavior({people,interactions});}
  document.body.dataset.modelsLoaded=String(people.size);
  document.body.dataset.modelErrors=String(loaded.errors.length);
 }catch(e){console.warn('Characters unavailable',e);document.body.dataset.modelErrors='7';}
 mountSitcom({
  ready:people.size===7,
  onScene:scene=>{playingScene=scene;currentSpeaker=null;behavior?.setRpScene(scene,null);setFloor(scene.location==='yard'?'yard':'ground');},
  onLine:(line,seconds)=>{if(!playingScene)return;currentSpeaker=line.role;behavior?.interruptRpSpeech();behavior?.setRpScene(playingScene,line.role);behavior?.restoreSpeech({kind:'rp',roleId:line.role,text:line.text,id:playingScene.id+'-'+Date.now()},seconds);invalidate();},
  onPause:()=>{currentSpeaker=null;behavior?.interruptRpSpeech();behavior?.setRpScene(playingScene,null);pin.hidden=true;}
 });
 if(people.size<7)$('scene-status').textContent=people.size+' із 7 мешканців завантажено. Текст доступний.';
 if(behavior){let last=performance.now();const tick=now=>{if(!behavior)return;requestAnimationFrame(tick);if(document.hidden||failed){last=now;return;}const delta=now-last;if(delta<1000/30-1)return;const dt=Math.min(.10,delta/1000);last=now;try{behavior.update(dt,now/1000);updateGround(downstairs,now/1000,dt);updateYard(yard,now/1000,dt);invalidate();}catch(e){document.body.dataset.animationError='true';console.warn('Animation failed',e);behavior=null;} };requestAnimationFrame(tick);}
}
void loadCast();
