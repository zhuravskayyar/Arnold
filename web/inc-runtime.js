import * as T from './arnold-three.js';
import * as interior from './inc-ground.js';
import * as loft from './inc-upper.js';
const {buildGround}=interior,{buildUpper}=loft;
import * as exterior from './inc-yard.js';
import { loadApprovedPeople } from './inc-rigged.js';
import { applyPixelMaterials,makePixelAtmosphere } from './inc-pixel-style.js';
import { createBehavior } from './inc-behavior.js';
import { conferenceView } from './inc-conference.js';
import { createDialogueLedger } from './inc-dialogue-state.js';
import { createVoicePlayback, voiceTextCount } from './inc-voice.js';

const $=s=>document.getElementById(s),inc=$('inc'),stage=$('stage'),canvas=$('canvas'),panel=$('panel'),bubble=$('bubble'),person=$('person'),item=$('item'),go=$('go'),log=$('log');
const cast={arnold:['Нестор','власник інкубатора'],leia:['Лінь','прототипи'],bit:['Самір','бекенд'],noks:['Оскар','інфраструктура'],taras:['Даніель','алгоритми'],mira:['Мая','дизайн'],sova:['Іво','контроль якості']};
const floors={all:['00','Весь будинок','Два поверхи, сім мешканців і двір.',[7,1.4,10],30],ground:['01','Перший поверх','Спільна зала, кухня й гараж.',[6.1,.8,5.7],18],upper:['02','Другий поверх','Шість особистих кімнат і спільна ванна.',[8,3.8,5.8],16],yard:['03','Двір','Тераса, басейн і палапа.',[8,.5,17.4],17]};
const names={queued:'У черзі',running:'У роботі',done:'Завершено',failed:'Не виконано',cancelled:'Скасовано',needs_attention:'Потребує уваги'};
let floor='ground',tab='',netState=null,stale=true,lastRead=0,unread=0,motionReduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const rect=()=>stage.getBoundingClientRect(), clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function node(tag,txt){let e=document.createElement(tag);if(txt!=null)e.textContent=txt;return e}
function option(v,t){const o=node('option',t);o.value=v;return o}
const roomKind={door:'Двері',desk:'Робоче місце',work:'Робоче місце',bed:'Спальня',bath:'Ванна',seat:'Сидіння',kitchen:'Кухня',other:'Предмет',food:'Кухня',server:'Серверна',water:'Вода',yard:'Двір',pool:'Басейн'};
const people=new Map(),interactions=new Map(),pickables=[],drawable=[],roleByNode=new WeakMap(),propByNode=new WeakMap();
const scene=new T.Scene();scene.background=new T.Color('#d9e3ce');const root=new T.Group();scene.add(root);
function receive(zone){return p=>{if(!p?.id||!p.object?.isObject3D)return;if(interactions.has(p.id))throw Error('Повтор предмета: '+p.id);
 const x={...p,zone};interactions.set(p.id,x);propByNode.set(p.object,x);pickables.push(p.object);};}
const downstairs=buildGround(root,receive('ground')),upstairs=buildUpper(root,receive('upper')),yard=exterior.buildYard(root,receive('yard'));
const texturedSurfaces=applyPixelMaterials(root);inc.dataset.pixelMaterials=texturedSurfaces;
$('load').textContent='Завантажую 7 об’ємних моделей…';
const loadedModels=await loadApprovedPeople();inc.dataset.modelsLoaded=loadedModels.map.size;inc.dataset.modelErrors=loadedModels.errors.length;
for(const [id,[name,job]] of Object.entries(cast)){let actor=loadedModels.map.get(id);if(!actor){const placeholder=new T.Group();placeholder.name=name;placeholder.userData.modelMissing=true;actor={group:placeholder,pose(state){placeholder.userData.state=state;}}}people.set(id,actor);root.add(actor.group);roleByNode.set(actor.group,id);if(!actor.group.userData.modelMissing)pickables.push(actor.group);person.append(option(id,name+' · '+job));}
if(loadedModels.errors.length)console.warn('[Incubator] Моделі недоступні:',loadedModels.errors);
inc.dataset.props=interactions.size;inc.dataset.residents=people.size;
let roofOpen=true;root.traverse(o=>{if(o.userData.wall||o.userData.roof)drawable.push(o);});
// Grounded contact silhouettes: an almost invisible soft ellipse under props,
// with one instanced draw per floor. Resident shadows travel beneath the feet.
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
for(const [id,actor] of people){const shadow=new T.Mesh(shadeGeom,shadeMat);shadow.scale.set(.7,1,.48);shadow.visible=false;shadow.name='Контактна тінь: '+id;root.add(shadow);movingShadows.set(id,shadow);}
const gem=new T.Mesh(new T.OctahedronGeometry(1),new T.MeshStandardMaterial({color:'#96df56',flatShading:true,roughness:.6,metalness:.1,emissive:'#33591c',emissiveIntensity:.3}));
gem.scale.set(.13,.25,.13);gem.visible=false;gem.name='Обраний мешканець';root.add(gem);
let lastPresence=-1;
function updatePresence(t,dt){let status=null;
 if(t-lastPresence>.25){status=behavior.getStatus?.();lastPresence=t;const actor=status?.[person.value],name=cast[person.value]?.[0]||'Мешканець';$('focus-label').textContent=name;
 const w=netState?.workers?.find(w=>w.role===person.value&&w.status==='running');const line=actor?.cause==='conference'&&actor.stage==='waiting'?(actor.status==='done'?'Конференція · очікує на перевірку':'Конференція · очікує на рішення команди'):actor?.kind==='work'&&actor.status==='running'?'Робота · '+(w?.detail||actor.title||actor.action||'завдання'):actor?.action?'Побутове RP · '+(actor.phase==='depart'?'Прямує: ':'')+actor.action:'Удома';
 $('focus-state').textContent=line;$('focus-person').title=name+' — '+line;for(const [id,b] of crewCards)b.dataset.work=String(status?.[id]?.kind==='work'&&status?.[id]?.status==='running');}
 for(const [id,actor] of people){const q=actor.group.position,shadow=movingShadows.get(id);
 shadow.visible=actor.group.visible&&q.y>-.2&&actor.group.userData.state!=='swim';shadow.position.set(q.x,q.y+.057,q.z);shadow.scale.z=actor.group.userData.state==='sleep'?.9:.48;}
 const p=people.get(person.value);gem.visible=!!(p?.group.visible);if(p){const q=p.group.position;const low=/sit|sleep|bath/.test(String(p.group.userData.state));gem.position.set(q.x,q.y+(low?1.52:2.22)+Math.sin(t*2.7)*.04,q.z);gem.rotation.y+=dt*.84;}
}

// A warm high sun, cool ambient fill and depth-based micro-contact shading. No
// high-resolution shadow atlas is allocated on mobile; static contact patches
// and real per-pixel geometry depth give joints and grounded furniture weight.
const {hemi,key:sun,fill:bounce}=makePixelAtmosphere(scene);
let renderer=null,use3d=false,width=1,height=1,aspect=1,frustum=18,yaw=-.72,pitch=.84,zoom=1,px=0,pz=0,target=new T.Vector3(),perspective=false;
const mobile=matchMedia('(pointer:coarse)').matches;
const ortho=new T.OrthographicCamera(-12,12,10,-10,.1,220),persp=new T.PerspectiveCamera(33,1,.1,240);
const pixelSize=1;let cam=persp,post=null,stillAngle=0;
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
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;postScene.add(quad);post={rt,quad,mat};inc.dataset.post=depth?'pixel-depth':'pixel-color';
}
function renderResolution(){if(!renderer)return;const dpr=Math.min(window.devicePixelRatio||1,mobile?1:1.55);
 // Pixel steps are measured in CSS pixels, consistently at high-DPR and on phones.
 renderer.setPixelRatio(post?dpr:Math.min(dpr,1/pixelSize));renderer.setSize(width,height,false);
 if(post){const scale=Math.min(dpr,1/pixelSize),w=Math.max(1,Math.floor(width*scale)),h=Math.max(1,Math.floor(height*scale));if(w!==post.rt.width||h!==post.rt.height)post.rt.setSize(w,h);post.mat.uniforms.pixel.value.set(1/w,1/h);inc.dataset.renderPixels=w+'×'+h;}
 else {inc.dataset.renderPixels=Math.floor(width*Math.min(dpr,1/pixelSize))+'×'+Math.floor(height*Math.min(dpr,1/pixelSize));}
 inc.dataset.pixelSize=pixelSize;
}

function drawScene(){if(post){post.mat.uniforms.clipRange.value.set(cam.near,cam.far);post.mat.uniforms.perspectiveProjection.value=cam.isPerspectiveCamera===true;renderer.setRenderTarget(post.rt);renderer.render(scene,cam);renderer.setRenderTarget(null);const info={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};renderer.render(postScene,postCam);return info;}
 renderer.render(scene,cam);return renderer.info.render;}
function camera(){aspect=width/height;const f=floors[floor];const vertical=frustum*Math.max(1,1.36/aspect)/zoom;
 cam=perspective?persp:ortho;ortho.left=-vertical*aspect/2;ortho.right=-ortho.left;ortho.top=vertical/2;ortho.bottom=-ortho.top;persp.aspect=aspect;
 target.set(f[3][0]+px,f[3][1],f[3][2]+pz);const dist=perspective?vertical/(2*Math.tan(persp.fov*Math.PI/360)):57;
 cam.position.set(target.x+Math.sin(yaw)*Math.cos(pitch)*dist,target.y+Math.sin(pitch)*dist,target.z+Math.cos(yaw)*Math.cos(pitch)*dist);
 cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld();applyShell();inc.style.setProperty('--still-zoom',String(zoom));inc.dataset.zoom=zoom.toFixed(2);inc.dataset.yaw=(yaw*180/Math.PI).toFixed(1);
}
function measure(){const a=rect();width=Math.max(a.width,1);height=Math.max(a.height,1);renderResolution();camera();}
new ResizeObserver(measure).observe(stage);
const pics={all:'yard',ground:'ground',upper:'upper',yard:'yard'};
function showStill(index=stillAngle){
 const id=pics[floor],img=$('still-img'),caption=(floor==='all'?'Будинок із двору':floors[id][1]);
 img.dataset.key=id;img.dataset.angle=String(index);img.dataset.caption=caption;img.src='./inc-render-'+id+(index?'-'+index:'')+'.webp';img.alt='Рендер: '+caption+' ('+(index+1)+'/4)';
 $('still-note').textContent='Рендер із 4 ракурсів · '+(index+1)+'/4 · без WebGL';inc.dataset.stillAngle=index;
}
$('still-img').addEventListener('error',()=>{const img=$('still-img');
 if(img.dataset.angle!=='0'){img.dataset.angle='0';img.src='./inc-render-'+img.dataset.key+'.webp';$('still-note').textContent='Рендер цього поверху · без WebGL';}
 else if(img.dataset.key!=='ground'){img.dataset.key='ground';img.src='./inc-render-ground.webp';img.alt='Рендер першого поверху';$('still-note').textContent='Рендер першого поверху · без WebGL';}
 else{$('still-note').textContent='Без WebGL · оглядай будинок через «Взаємодії»';img.hidden=true;}
});
$('still-img').addEventListener('load',()=>{$('still-img').hidden=false;});
function fallback(reason){use3d=false;inc.dataset.view='fallback';inc.dataset.post='static';inc.dataset.pixelSize=1;canvas.hidden=true;$('still').hidden=false;$('proj').disabled=true;$('rotleft').disabled=false;$('rotright').disabled=false;showStill();if(reason)console.info('[Incubator] 3D недоступне, відкрито каталог і рендер моделі з чотирьох ракурсів.');}
function createRenderer(){try{const ctx=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'})||canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'high-performance'});if(!ctx)throw Error('context');
 disposePost();renderer?.dispose();renderer=new T.WebGLRenderer({canvas,context:ctx,antialias:false});
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
 // When a GPU/driver cannot compile the post pass, the scene still renders
 // at reduced resolution via a nearest-neighbor canvas, not a fake preview.
 let postError=false;renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{postError=true;console.warn('[Incubator] GPU shader unavailable; selecting direct rendering.',gl.getProgramInfoLog(program));};
 try{makePost();renderer.compile(postScene,postCam);renderer.setRenderTarget(post.rt);renderer.clear(true,true,true);renderer.setRenderTarget(null);renderer.render(postScene,postCam);if(postError)throw Error('post');}catch(e){disposePost();inc.dataset.post='pixel-direct';}
 use3d=true;inc.dataset.view='3d';canvas.hidden=false;$('still').hidden=true;$('proj').disabled=false;$('rotleft').disabled=false;$('rotright').disabled=false;if(typeof roofButton!=='undefined')roofButton.disabled=false;renderResolution();$('proj').setAttribute('aria-pressed',String(perspective));
 }catch(e){fallback(true);}}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback(true);});canvas.addEventListener('webglcontextrestored',()=>{createRenderer();measure();});
function canList(p){if(floor==='all')return true;if(floor==='ground')return p.zone==='ground'||(p.zone==='yard'&&p.point?.[0]<0&&p.point?.[2]<10);if(floor==='yard')return p.zone==='yard';return p.zone==='upper'}
// Keep the far exterior faces as visible architecture. At the tangent to
// a facade, a small Schmitt band avoids flickering from tiny orbit changes.
// Tagged geometry inherits the rule from its group; interior partitions keep
// their low authored silhouette and the roof remains removed in cutaway.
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
 inc.dataset.cutSides=[...sides].sort().join(';');inc.dataset.cutaway=String(roofOpen);
 if(typeof roofButton!=='undefined')roofButton.setAttribute('aria-pressed',String(roofOpen));
}
function setFloor(v,redraw=true){if(!floors[v])return;floor=v;const f=floors[v];inc.dataset.floor=v;document.querySelectorAll('[data-f]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===v)));
 $('fig').textContent=f[0];$('floor-title').textContent=f[1];$('floor-desc').textContent=f[2];
 roofOpen=v==='ground'||v==='upper';downstairs.visible=true;upstairs.visible=v!=='ground';yard.visible=true;
 frustum=f[4];zoom=1;px=0;pz=0;stillAngle=0;pitch=v==='all'?.68:.88;yaw=v==='yard'?.64:-.76;camera();if(!use3d)showStill();
 const prev=item.value;item.replaceChildren();let filtered=Array.from(interactions.values()).filter(canList);filtered.sort((a,b)=>a.label.localeCompare(b.label,'uk'));for(const p of filtered)item.append(option(p.id,p.label));
 if([...item.options].some(o=>o.value===prev))item.value=prev;updateItem();if(redraw)updateActors();
}
function updateItem(){let p=interactions.get(item.value);$('kind').textContent=p?roomKind[p.kind]||'У будинку':'Немає предметів';$('action-label').textContent=p?.action||'Вибери інший поверх';go.disabled=!p;$('feedback').textContent='';}
function openTab(v){if(v===tab&&!panel.hidden){closeTab();return}tab=v;panel.hidden=false;inc.classList.add('panel-open');let titles={objects:['ДІЇ МЕШКАНЦІВ','Взаємодії'],talk:['ПОВНИЙ ЖУРНАЛ','Діалоги'],work:['ПРИВАТНИЙ ШТАБ','Конференція']};$('pkicker').textContent=titles[v][0];$('ptitle').textContent=titles[v][1];for(const k of Object.keys(titles))$(k+'-pane').hidden=k!==v;document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.tab===v)));
 if(v==='talk'){dialogue.markRead();unread=0;markUnread();persistSoon();log.scrollTop=log.scrollHeight;}if(v==='work')renderWork();}
function closeTab(){panel.hidden=true;inc.classList.remove('panel-open');tab='';document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-expanded','false'));}
function ensureTab(v){if(tab!==v||panel.hidden)openTab(v)}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>openTab(b.dataset.tab)));
document.querySelectorAll('[data-f]').forEach(b=>b.addEventListener('click',()=>setFloor(b.dataset.f)));
const crewbar=$('crewbar'),crewCards=new Map();
function selectedCard(){for(const [id,b] of crewCards)b.setAttribute('aria-pressed',String(id===person.value));}
for(const [id,[name,job]] of Object.entries(cast)){const b=node('button');b.type='button';b.dataset.role=id;b.title=name+' · '+job;b.setAttribute('aria-label',name+', '+job);const img=node('img');img.src='./inc-portrait-'+id+'.webp';img.alt='';img.onerror=()=>{img.hidden=true};b.append(img,node('span',name),node('i'));b.onclick=()=>{person.value=id;selectedCard();if(use3d)$('focus-person').click();else ensureTab('objects')};crewbar.append(b);crewCards.set(id,b);}
selectedCard();$('close').onclick=closeTab;$('net').onclick=()=>ensureTab('work');item.onchange=updateItem;person.onchange=()=>{$('feedback').textContent='';selectedCard();};
const roofButton=node('button','▱');roofButton.type='button';roofButton.id='cut';roofButton.title='Показати / сховати верх стін';roofButton.setAttribute('aria-label',roofButton.title);roofButton.setAttribute('aria-pressed','true');roofButton.onclick=()=>{roofOpen=!roofOpen;applyShell();roofButton.setAttribute('aria-pressed',String(roofOpen));};document.querySelector('.camtools').append(roofButton);
$('focus-person').onclick=()=>{if(!use3d)return;const actor=people.get(person.value);if(!actor||actor.group.userData.modelMissing)return;const q=actor.group.position;const v=q.y>1.6?'upper':q.z>12.1||q.x>16||q.x< -5||q.z<0?'yard':'ground';setFloor(v);const center=floors[v][3];px=clamp(q.x-center[0],-19,19);pz=clamp(q.z-center[2],-20,20);zoom=width<640?3.6:3.3;pitch=.56;camera();};
function zoomTo(f){zoom=clamp(zoom*f,.52,3.8);camera();}
function rotate(d){yaw+=d*Math.PI/2;if(!use3d){stillAngle=(stillAngle+d+4)%4;showStill();}camera();}
$('rotleft').onclick=()=>rotate(-1);$('rotright').onclick=()=>rotate(1);
$('zoomin').onclick=()=>zoomTo(1.24);$('zoomout').onclick=()=>zoomTo(1/1.24);$('reset').onclick=()=>setFloor(floor);$('proj').onclick=()=>{perspective=!perspective;$('proj').setAttribute('aria-pressed',String(perspective));camera();};
const caster=new T.Raycaster(),uv=new T.Vector2();
function shown(o){for(let n=o;n;n=n.parent)if(!n.visible)return false;return true}
function pick(x,y){if(!use3d)return;const r=rect();uv.set((x-r.left)/width*2-1,-(y-r.top)/height*2+1);caster.setFromCamera(uv,cam);const hits=caster.intersectObjects(pickables.filter(shown),true);
 for(const hit of hits){if(!shown(hit.object))continue;for(let n=hit.object;n;n=n.parent){if(roleByNode.has(n)){person.value=roleByNode.get(n);selectedCard();ensureTab('objects');$('feedback').textContent=cast[person.value][0]+': вибери предмет.';return;}
 const p=propByNode.get(n);if(p&&canList(p)){item.value=p.id;updateItem();ensureTab('objects');return;}}}}
const fingers=new Map();let start=null,dragged=false,duo=null;
function touch2(){if(fingers.size!==2)return null;const a=[...fingers.values()];return {x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2,d:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)};}
function pan(dx,dy){const u=(frustum*Math.max(1,1.36/aspect)/zoom)/height;px=clamp(px+(-dx*Math.cos(yaw)-dy*Math.sin(yaw)/Math.max(.35,Math.sin(pitch)))*u,-19,19);pz=clamp(pz+(dx*Math.sin(yaw)-dy*Math.cos(yaw)/Math.max(.35,Math.sin(pitch)))*u,-20,20);}
canvas.addEventListener('pointerdown',e=>{if(!use3d)return;canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(fingers.size===1){dragged=false;start={x:e.clientX,y:e.clientY};}else{dragged=true;duo=touch2();}});
canvas.addEventListener('pointermove',e=>{const prev=fingers.get(e.pointerId);if(!prev)return;let dx=e.clientX-prev.x,dy=e.clientY-prev.y;fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(fingers.size===2){const next=touch2();if(duo&&next){if(duo.d>5)zoom=clamp(zoom*next.d/duo.d,.52,3.8);pan(next.x-duo.x,next.y-duo.y);}duo=next;camera();return;}
 if(!start||fingers.size!==1)return;if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)dragged=true;if(!dragged)return;
 if(e.shiftKey||e.buttons===2||e.buttons===4)pan(dx,dy);else{yaw-=dx*.009;pitch=clamp(pitch+dy*.007,.23,1.43);}camera();});
function stopPointer(e,cancel=false){if(!fingers.has(e.pointerId))return;const wasTap=!cancel&&fingers.size===1&&!dragged;fingers.delete(e.pointerId);duo=touch2();if(!fingers.size)start=null;if(wasTap)pick(e.clientX,e.clientY);}
canvas.addEventListener('pointerup',e=>stopPointer(e));canvas.addEventListener('pointercancel',e=>stopPointer(e,true));canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('wheel',e=>{e.preventDefault();zoomTo(Math.exp(-clamp(e.deltaY,-150,150)*.0023));},{passive:false});
canvas.addEventListener('keydown',e=>{const keys=['+','=','-','ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','q','Q','e','E'];if(!keys.includes(e.key))return;e.preventDefault();if(e.key==='Home')return setFloor(floor);if(['q','Q'].includes(e.key))return rotate(-1);if(['e','E'].includes(e.key))return rotate(1);
 if(e.key==='+'||e.key==='=')return zoomTo(1.15);if(e.key==='-')return zoomTo(1/1.15);if(e.key==='ArrowLeft')yaw-=.13;if(e.key==='ArrowRight')yaw+=.13;if(e.key==='ArrowUp')pitch=clamp(pitch+.09,.23,1.43);if(e.key==='ArrowDown')pitch=clamp(pitch-.09,.23,1.43);camera();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeTab();if(use3d||e.target?.matches?.('input, textarea, select, [contenteditable]'))return;if(['q','Q','e','E'].includes(e.key)){e.preventDefault();rotate(['q','Q'].includes(e.key)?-1:1);}});
// The visible journal and speech bubble survive a reload; server events keep
// their own IDs and timestamps. Never replay a completed historical report.
const safeStorage=k=>{try{return window[k]}catch{return null}};
const dialogue=createDialogueLedger({storage:safeStorage('sessionStorage'),fallback:safeStorage('localStorage'),motionReduced});
dialogue.dropLegacyRp();
const voiceButton=$('voice-toggle'),voiceVolume=$('voice-volume'),voiceNote=$('voice-status');
let voiceStatusAt=0,rpVoiceWaitUntil=0,rpVoiceWaitTimer=0,workVoiceWaiting=false;
function setWorkVoiceWaiting(v){if(workVoiceWaiting!==!!v){workVoiceWaiting=!!v;renderVoiceState(voice.getStatus());}}
function voiceWaitActive(){return Date.now()<rpVoiceWaitUntil;}
function setRpVoiceWaiting(serverUntil,offset=0){
 const now=Date.now(),until=Number.isFinite(serverUntil)&&Number.isFinite(offset)?Math.min(now+15000,serverUntil-offset):0;
 rpVoiceWaitUntil=until>now?until:0;
 clearTimeout(rpVoiceWaitTimer);rpVoiceWaitTimer=0;
 if(rpVoiceWaitUntil)rpVoiceWaitTimer=setTimeout(()=>{rpVoiceWaitUntil=0;rpVoiceWaitTimer=0;renderVoiceState(voice.getStatus());},rpVoiceWaitUntil-now+5);
 renderVoiceState(voice.getStatus());
}
function renderVoiceState(st){
 if(!st)return;
 const enabled=!!st.enabled&&!st.muted,label=st.state||st.status||'',blocked=enabled&&(st.needsGesture||label==='blocked'||label==='needs-gesture'),silent=enabled&&['error','unsupported','text-only'].includes(label),waiting=enabled&&!blocked&&['idle','complete'].includes(label)&&(workVoiceWaiting||voiceWaitActive());
 voiceButton.dataset.audioState=blocked?'blocked':waiting?'waiting':silent?'text-only':enabled?'on':'off';
 voiceButton.textContent=enabled?(blocked?'🔇':silent||waiting?'🔈':'🔊'):'🔇';voiceButton.setAttribute('aria-pressed',String(enabled));
 const action=blocked?'Відновити озвучку':enabled?'Вимкнути озвучку':'Увімкнути озвучку';
 voiceButton.setAttribute('aria-label',action);
 if(voiceVolume&&document.activeElement!==voiceVolume&&Number.isFinite(st.volume))voiceVolume.value=String(Math.round(st.volume*100));
 const note=!enabled?'Озвучка вимкнена':blocked?'Браузер призупинив звук. Натисни кнопку, щоб відновити.':label==='playing'?'🔊 Відтворюється репліка':label==='loading'?'Завантажую звук…':label==='unsupported'?'Цей браузер не може відтворити звук.':silent?(st.reason==='no-voice-metadata'||st.reason==='late-voice-metadata'?'Запис цієї репліки ще не готовий. Далі озвучаться готові репліки.':'Не вдалося відтворити запис. Текст залишається.'):waiting?(workVoiceWaiting?'Готується озвучка справжнього звіту…':'Готується озвучка наступної сцени…'):label==='paused'?'Відновлюю актуальний стан штабу…':'Готові репліки озвучуються автоматично';
 voiceNote.textContent=note;voiceButton.title=note+' · '+action;
}
const voice=createVoicePlayback({storage:safeStorage('localStorage'),fallback:safeStorage('sessionStorage'),onChange:renderVoiceState});
renderVoiceState(voice.getStatus());
voiceButton.onclick=()=>{const v=voice.getStatus();if(v.enabled&&!v.muted&&!v.needsGesture&&!(v.state==='blocked'||v.status==='blocked'))voice.setEnabled(false);else{voice.setMuted(false);voice.enable();}renderVoiceState(voice.getStatus());};
voiceVolume.oninput=()=>voice.setVolume(Number(voiceVolume.value)/100);
voice.setHidden(true);

const reducedSegments=typeof Intl.Segmenter==='function'?new Intl.Segmenter('uk',{granularity:'grapheme'}):null;
const letters=t=>reducedSegments?[...reducedSegments.segment(t)].map(x=>x.segment):Array.from(t);
let currentUi=null,persistTimer=0,lastPersist=0,bootSynced=false;
function markUnread(){$('unread').hidden=unread===0;$('unread').textContent=String(Math.min(unread,99));}
function appendLog(b){log.querySelector('.empty')?.remove();const e=node('article');e.className='entry';e.dataset.kind=b.kind||'rp';e.append(node('strong',cast[b.roleId]?.[0]||b.speaker||'Штаб'),node('small',b.kind==='work'?'РЕАЛЬНЕ ПОВІДОМЛЕННЯ':b.timed?'GPT · RP'+(b.topic?' · '+b.topic:''):'ПОБУТОВЕ RP'),node('p',b.text));log.append(e);if(log.children.length>140)log.firstElementChild.remove();}
for(const b of dialogue.history)appendLog(b);unread=dialogue.unread;markUnread();
function persistNow(){clearTimeout(persistTimer);persistTimer=0;lastPersist=Date.now();dialogue.save(behavior.checkpoint?.(),{lastSync:lastRead||dialogue.lastSync});}
function persistSoon(){if(!persistTimer)persistTimer=setTimeout(persistNow,500);}
function transcript(b,silent=false){if(!b?.text)return false;const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<45;if(!dialogue.record(b,silent||tab==='talk'))return false;appendLog(b);unread=dialogue.unread;markUnread();if(tab==='talk'&&atEnd)log.scrollTop=log.scrollHeight;persistSoon();return true;}
function onBubble(b){if(!b?.text||b.kind==='rp')return;const liveJobs=netState?.jobs?.filter(j=>j.status==='running')||[];if(b.kind==='work'&&b.jobId&&b.final!==true&&liveJobs.length&&!liveJobs.some(j=>j.id===b.jobId))return;transcript(b);if(dialogue.enqueue(b)){dialogue.refreshWorkVoice?.(netState?.messages,netState?.now);behavior.deferSpeech?.(b);interruptInterlude();persistSoon();}}
let rpScenes=[],rpSkew=0,rpHasSync=false,rpBusy=false,rpLastUpdate=0,rpClockScene=null,rpServerAllows=null;
const rpInterrupted=new Set();
function hasPendingRealReport(){return dialogue.active?.b.kind==='work'||dialogue.pending.some(p=>p.b?.kind==='work')||!!behavior.hasPendingWork?.();}
function interruptInterlude(){
 const now=Date.now()+rpSkew;
 for(const scene of rpScenes)if(scene.endsAt>now)rpInterrupted.add(scene.id);
 while(rpInterrupted.size>32)rpInterrupted.delete(rpInterrupted.values().next().value);
 const wasRp=dialogue.active?.b.timed===true;dialogue.clearTimed();behavior.interruptRpSpeech?.();behavior.setRpScene?.(null);
 if(wasRp){voice.sync(null);currentUi=null;bubble.hidden=true;}if(rpVoiceWaitUntil)setRpVoiceWaiting(null);
}
function consumeRp(catchUp=false){
 if(!rpHasSync||rpServerAllows===false||rpBusy&&rpServerAllows!==true||hasPendingRealReport()){interruptInterlude();return;}
 const now=Date.now()+rpSkew;let current=null;const upcoming=rpScenes.find(s=>!rpInterrupted.has(s.id)&&s.endsAt>now&&s.startsAt-now<=15000),preload=[];
 for(const scene of rpScenes){
  if(rpInterrupted.has(scene.id))continue;
  for(let i=0;i<scene.lines.length;i++){
   const line=scene.lines[i],start=scene.startsAt+line.offset,end=Math.min(scene.endsAt,start+line.duration);
   if(start>=scene.endsAt)continue;
   const b={id:'gpt:'+scene.id+':'+i,kind:'rp',roleId:line.role,text:line.text,at:new Date(start).toISOString(),timed:true,topic:scene.topic,voiceId:line.voiceId||null,voiceDurationMs:line.voiceDurationMs||0};
   if(now<end&&start-now<=22000&&b.voiceId)preload.push({b,start:(start-rpSkew)/1000,end:(end-rpSkew)/1000});
   if(now<start)continue;
   transcript(b,now>=end);
   if(now<end)current={b,start:(start-rpSkew)/1000,end:(end-rpSkew)/1000};
  }
 }
 // Future clips are protected, fetched while the current resident speaks or
 // during the initial ten-second scene lead; use only the next three.
 voice.preload(preload.slice(0,3));
 const shown=dialogue.active;
 if(shown?.b.timed&&shown.b.id!==current?.b.id&&voice.shouldHold(shown)){shown.end=Math.max(shown.end,Date.now()/1000+.15);behavior.setRpScene?.(upcoming||null,shown.b.roleId);return;}
 behavior.setRpScene?.(upcoming||null,current?.b.roleId||null);
 if(current)dialogue.presentTimed(current.b,current.start,current.end,{reconcile:catchUp,resume:catchUp&&now/1000-rpSkew/1000-current.start>.25});else dialogue.clearTimed();
}
function updateBubble(){if(Date.now()-rpLastUpdate>=100){rpLastUpdate=Date.now();consumeRp();}const wall=Date.now()/1000,held=dialogue.active;if(held&&wall>=held.end-.05&&voice.shouldHold(held))held.end=Math.max(held.end,wall+.15);const voiceStatus=voice.getStatus();const active=dialogue.advance(t=>letters(t).length,{waitForVoice:voiceStatus.enabled&&!voiceStatus.muted&&voiceStatus.volume!==0&&voiceStatus.state!=='unsupported'});setWorkVoiceWaiting(!!dialogue.awaitingWorkVoice);
 if(!active){voice.sync(null);if(dialogue.awaitingWorkVoice)voice.preload(dialogue.pending.slice(0,3));if(currentUi){currentUi=null;persistSoon();}bubble.hidden=true;return;}
 const liveVoice=active.b.kind==='work'?(netState?.messages||[]).find(m=>m.id===active.b.id&&m.voiceId):null;
 if(liveVoice&&!active.b.voiceId&&!active.b.voiceWaitExpired){
  active.b.voiceId=liveVoice.voiceId;active.b.voiceDurationMs=liveVoice.voiceDurationMs;
  // A just-uploaded real report may finish its audio, but never extend
  // a pre-timed RP scene or replay a completed historical line.
  const length=Math.min(45,(Number(liveVoice.voiceDurationMs)||0)/1000+.5);
  if(length>0&&active.end<wall+length){active.end=wall+length;active.scheduledEnd=active.end;behavior.restoreSpeech?.(active.b,Math.max(0,active.end-wall));}
  persistSoon();
 }
 const voiced=voice.sync(active);
 if(active.b.kind==='work')voice.preload([active,...dialogue.pending].slice(0,3));
 if(currentUi?.active!==active){const b=active.b;currentUi={active,chars:letters(b.text),count:-1,anchor:new T.Vector3()};
  $('bname').textContent=(cast[b.roleId]?.[0]||b.speaker||'Штаб')+' · '+(b.kind==='work'?'Робота':b.timed?'Вигадана RP-сцена':'Побутове RP');$('btext').textContent='';bubble.dataset.kind=b.kind||'rp';bubble.dataset.role=b.roleId||'';bubble.hidden=false;behavior.restoreSpeech?.(b,Math.max(0,active.end-wall));persistSoon();}
 const {b,typing,start}=active,{chars,anchor}=currentUi;const count=voiceTextCount({length:chars.length,typing,wall,start,previous:Math.max(0,currentUi.count),voice:voiced});
 if(count!==currentUi.count){currentUi.count=count;$('btext').textContent=chars.slice(0,count).join('');bubble.scrollTop=bubble.scrollHeight;}
 const actor=people.get(b.roleId);let x=width*.32,y=height*.4,off=false;
 if(use3d&&actor){actor.group.getWorldPosition(anchor);anchor.y+=actor.group.userData.height||1.8;anchor.project(cam);off=!actor.group.visible||Math.abs(anchor.x)>1.05||Math.abs(anchor.y)>1.05;
 if(!off){x=(anchor.x*.5+.5)*width;y=(-anchor.y*.5+.5)*height;}}
 // When the speaker is on another floor, keep the line legible in a fixed caption, not at a false 3D anchor.
 if(off||!use3d){x=width<640?20:32;y=height*.61;}
 const w=bubble.offsetWidth,h=bubble.offsetHeight;const left=clamp(x-(off||!use3d?0:12),7,Math.max(7,width-w-12));const top=clamp(y-h-8,height<450?90:111,Math.max(height<450?90:111,height-h-(width<640?116:84)));
 bubble.style.left=Math.round(left)+'px';bubble.style.top=Math.round(top)+'px';}
const phaseName={depart:'прямує до',arrive:'виконує дію біля',leave:'завершено дію біля'};
function onAction(a){if(!a?.roleId)return;if(a.phase==='arrive'&&interactions.get(a.objectId)?.kind!=='door'&&typeof exterior.playYardAction==='function')exterior.playYardAction(yard,a.objectId);inc.dataset.lastAction=[a.roleId,a.objectId||'',a.phase||''].join(':');if(tab==='objects'&&a.roleId===person.value&&a.objectId===item.value){$('feedback').textContent=(cast[a.roleId]?.[0]||a.roleId)+' '+(phaseName[a.phase]||'біля')+' «'+(interactions.get(a.objectId)?.label||a.label||'предмета')+'».';}}
root.updateMatrixWorld(true);
const behavior=createBehavior({people,interactions,onBubble,onAction,resume:dialogue.behavior});
go.onclick=()=>{const p=interactions.get(item.value);if(!p)return;const ok=behavior.command(person.value,p.id);inc.dataset.command=ok?'accepted':'unavailable';$('feedback').textContent=ok?cast[person.value][0]+' → '+p.label+'. Дію призначено.':'Зараз ця дія недоступна. Спробуй інший предмет або мешканця.';};
let confPick='',confJob='',confHistoryKey='',confRosterKey='';
const confTime=new Intl.DateTimeFormat('uk',{hour:'2-digit',minute:'2-digit'});
const setText=(id,text)=>{const e=$(id);if(e.textContent!==text)e.textContent=text;};
function refreshConferenceIndicator(){const count=netState?.connected?(netState.jobs||[]).filter(j=>j.status==='running').length:0;inc.dataset.conference=count?'live':netState?.connected?'idle':'offline';const n=$('net');if(count){n.querySelector('span').textContent='Нарада наживо';n.setAttribute('aria-label','Відкрити конференцію: активних доручень '+count);}else n.setAttribute('aria-label',n.querySelector('span').textContent+' · Відкрити конференцію');}
function renderWork(){
 const state=netState||{jobs:[],workers:[],messages:[],connected:false},view=conferenceView(state,confPick),{job,source}=view;
 $('work-note').textContent=!netState?'Підключення до черги…':!state.connected?(state.error||'Немає зв’язку.')+(job?' Нижче останній отриманий стан.':''):job?'Фактичні повідомлення команди. Побутові діалоги сюди не потрапляють.':'У черзі поки немає доручень.';
 $('conf-card').hidden=!job;$('conf-history').hidden=!state.jobs.length;if(!job)return;
 setText('conf-title',job.title);setText('conf-mode',({live:'● Наживо',offline:'Без зв’язку',queued:'У черзі',archive:'Архів наради'})[source]);setText('conf-stage',view.phase);
 const rosterKey=JSON.stringify(view.roster);if(confRosterKey!==rosterKey){confRosterKey=rosterKey;$('conf-roster').replaceChildren(...view.roster.map(w=>{const t=node('span',cast[w.role][0]+(w.stage?' · '+w.stage.toLocaleLowerCase('uk'):''));t.dataset.active=String(w.active);t.setAttribute('role','listitem');t.title=cast[w.role][1]+(w.active?' · працює над цим дорученням':' · є запис про участь');return t;}));}
 const stream=$('conf-log'),changedJob=confJob!==job.id,follow=changedJob||stream.scrollHeight-stream.clientHeight-stream.scrollTop<35;confJob=job.id;
 if(changedJob)stream.replaceChildren();const lines=view.lines.slice(-150),wanted=new Set(lines.map(m=>m.id));for(const e of [...stream.children])if(!wanted.has(e.dataset.id))e.remove();
 const ids=new Map([...stream.children].map(e=>[e.dataset.id,e]));lines.forEach((m,index)=>{let e=ids.get(m.id);if(!e){e=node('li');e.dataset.id=m.id;const t=Date.parse(m.at),meta=[Number.isFinite(t)?confTime.format(t):'',m.stage].filter(Boolean).join(' · ');
 e.append(node('b',cast[m.role][0]),node('small',meta),node('p',m.text));}if(stream.children[index]!==e)stream.insertBefore(e,stream.children[index]||null);});
 if(follow)stream.scrollTop=stream.scrollHeight;setText('conf-count',lines.length?'Реплік: '+lines.length:'');$('conf-empty').hidden=lines.length>0;
 if(!lines.length)setText('conf-empty',source==='live'?'Чекаємо на перший робочий звіт.':source==='queued'?'Обговорення почнеться після прийняття доручення.':'Робочих повідомлень не отримано.');
 const historyKey=JSON.stringify([job.id,state.jobs.map(j=>[j.id,j.title,j.role,j.status])]);if(historyKey!==confHistoryKey){confHistoryKey=historyKey;const history=$('jobs');history.replaceChildren();
 for(const j of state.jobs){const e=node('button');e.type='button';e.className='entry conf-select';e.setAttribute('aria-current',String(j.id===job.id));e.append(node('strong',cast[j.role]?.[0]||'Штаб'),node('small',names[j.status]||'Стан не вказано'),node('p',j.title));e.onclick=()=>{confPick=j.id;$('conf-history').open=false;renderWork();$('conf-title').scrollIntoView?.({block:'nearest'});};history.append(e);}}
}
let retryTimer,request=null,wakeTimer=0,pageFrozen=false,pageDisposed=false,presentationReady=false;
function pageSuspended(){return pageDisposed||pageFrozen||document.hidden||window.innerHeight<64||rect().height<64;}
function suspendPresentation(){
 const hadWork=presentationReady||request;presentationReady=false;clearTimeout(wakeTimer);clearTimeout(retryTimer);
 const prev=request;request=null;prev?.abort();voice.setHidden(true);setWorkVoiceWaiting(false);currentUi=null;bubble.hidden=true;
 rpHasSync=false;rpClockScene=null;rpScenes=[];rpServerAllows=null;rpBusy=true;if(rpVoiceWaitUntil)setRpVoiceWaiting(null);
 last=0;lastDrawWall=0;fpsFrom=0;fpsFrames=0;behavior.reconcileFresh?.();if(hadWork){
 if(netState?.connected){netState={...netState,connected:false,error:'Відновлюю актуальний стан штабу…'};inc.dataset.net='pending';$('net').querySelector('span').textContent='Відновлення…';refreshConferenceIndicator();if(tab==='work')renderWork();}
 persistNow();}
}
function requestFreshPresentation(){
 if(pageSuspended()){suspendPresentation();return;}
 if(presentationReady||request)return;
 clearTimeout(wakeTimer);wakeTimer=setTimeout(()=>{if(!pageSuspended()&&!presentationReady&&!request)sync();},180);
}
function confirmFreshPresentation(){if(presentationReady)return;presentationReady=true;consumeRp(true);const confirmed=dialogue.active;voice.sync(confirmed?{...confirmed,reconcileClock:true}:null);voice.setHidden(false,{resumeActive:confirmed?.resume===true||!!confirmed&&Date.now()/1000-confirmed.start>.25});}
async function sync(){clearTimeout(retryTimer);if(pageSuspended()||request)return;const freshening=!presentationReady,c=new AbortController(),timeout=setTimeout(()=>c.abort(),8500);request=c;const current=()=>request===c&&!pageSuspended();
 try{const res=await fetch('/api/office',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:c.signal});if(!res.ok)throw Object.assign(Error('http'),{status:res.status});const s=await res.json();if(!current())return;
 if(!Array.isArray(s.jobs)||!s.jobs.every(j=>j&&typeof j.id==='string'&&typeof j.title==='string'&&Object.hasOwn(cast,j.role)&&Object.hasOwn(names,j.status))||!Array.isArray(s.workers)||s.messages!=null&&!Array.isArray(s.messages))throw Error('format');
 const previousOffice=netState,previousJobs=new Map((previousOffice?.jobs||[]).map(j=>[j.id,j.status])),previousReports=new Set((previousOffice?.messages||[]).map(m=>m.id));
 const realChange=!!previousOffice?.connected&&(s.jobs.some(j=>previousJobs.get(j.id)!==j.status&&['running','done','failed','needs_attention','cancelled'].includes(j.status))||(s.messages||[]).some(m=>m?.id&&!previousReports.has(m.id)&&Date.now()-Date.parse(m.at||'')<45000));
 if(realChange){rpServerAllows=false;interruptInterlude();}
 netState={...s,messages:s.messages||[],artifacts:Array.isArray(s.artifacts)?s.artifacts:[],connected:true,error:null};if(freshening)dialogue.reconcileWork(s.jobs.filter(j=>j.status==='running').map(j=>j.id),s.jobs.filter(j=>['done','failed','needs_attention'].includes(j.status)).map(j=>j.id));dialogue.refreshWorkVoice?.(netState.messages,s.now);behavior.setState(netState,{resume:freshening});const known=new Set(s.jobs.map(j=>j.id));
 // Keep authentic history available in the log even if the actor chose only the latest public report to speak.
 for(const m of [...netState.messages].reverse().filter(m=>m?.id&&known.has(m.jobId)&&Object.hasOwn(cast,m.role)&&typeof m.text==='string'&&m.text.trim()).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).slice(-140)){
  const historic=!bootSynced&&(!dialogue.restored||Date.parse(m.at||'')<=(dialogue.lastSync||dialogue.savedAt));transcript({roleId:m.role,kind:'work',text:m.text,id:m.id,at:m.at},historic);}
 rpBusy=netState.jobs.some(j=>j.status==='running');if((rpBusy&&rpServerAllows!==true||hasPendingRealReport())&&rpVoiceWaitUntil)setRpVoiceWaiting(null);inc.dataset.net='online';$('net').querySelector('span').textContent='Штаб онлайн';refreshConferenceIndicator();if(tab==='work')renderWork();if(freshening&&rpBusy&&(!dialogue.active?.b.timed||hasPendingRealReport()))confirmFreshPresentation();
 try{
  const rpSent=Date.now();const rpRes=await fetch('/api/rp/tick',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:'{}',signal:c.signal});
  if(rpRes.ok){const rp=await rpRes.json();if(!current())return;if(Array.isArray(rp.scenes)&&Number.isFinite(rp.now)){const rpReceived=Date.now(),estimate=Number.isFinite(rp.serverReceivedAt)&&Number.isFinite(rp.serverSentAt)?((rp.serverReceivedAt-rpSent)+(rp.serverSentAt-rpReceived))/2:rp.now-rpReceived;
    rpScenes=rp.scenes;const locked=rp.scenes.find(s=>s.id===rpClockScene&&s.endsAt>rpReceived+rpSkew);const scene=locked||rp.scenes.find(s=>s.endsAt>rpReceived+estimate&&s.startsAt-(rpReceived+estimate)<=15000);
    if(!rpClockScene||rpClockScene!==scene?.id){rpSkew=estimate;rpClockScene=scene?.id||null;}rpHasSync=true;rpServerAllows=typeof rp.rpAllowed==='boolean'?rp.rpAllowed:null;setRpVoiceWaiting(rpServerAllows===false||rpBusy&&rpServerAllows!==true||hasPendingRealReport()?null:rp.voiceWaitingUntil,estimate);if(presentationReady)consumeRp(freshening);}}
 }catch{}
 if(!current())return;if(freshening&&(rpHasSync||rpBusy&&(!dialogue.active?.b.timed||hasPendingRealReport())))confirmFreshPresentation();
 lastRead=Date.now();bootSynced=true;stale=false;persistSoon();
 }catch(e){if(!current())return;const error=e.status===401||e.status===403?'Потрібен доступ власника.':e.status===404?'На цій адресі немає робочої черги.':'Свіжих даних із черги немає.';rpBusy=true;rpServerAllows=false;if(rpVoiceWaitUntil)setRpVoiceWaiting(null);netState={...(netState||{jobs:[],workers:[],messages:[]}),connected:false,error};behavior.setState(netState);inc.dataset.net='offline';$('net').querySelector('span').textContent='Немає зв’язку';stale=true;}
 finally{clearTimeout(timeout);if(request===c){request=null;refreshConferenceIndicator();if(tab==='work')renderWork();if(!pageSuspended())retryTimer=setTimeout(sync,stale?9500:netState?.jobs?.some(j=>j.status==='running')?2000:4000);}}}
function updateActors(){for(const actor of people.values()){const q=actor.group.position;const outside=q.z>12.02||q.z<0||q.x<0||q.x>16;const stair=q.x>9.6&&q.x<11.4&&q.z>.5&&q.z<5.7&&q.y<3.19;actor.group.visible=floor!=='ground'||q.y<.10||stair;}}
let frame=0,last=0,lastDrawWall=0,frames=0;const dtTarget=1/(mobile?30:60);let elapsed=0,fpsFrom=0,fpsFrames=0;
function draw(ms){frame=requestAnimationFrame(draw);if(pageSuspended()){if(presentationReady||request)suspendPresentation();return;}
 const wallNow=Date.now();if(presentationReady&&lastDrawWall&&wallNow-lastDrawWall>10000){suspendPresentation();requestFreshPresentation();}lastDrawWall=wallNow;let t=ms*.001;if(!last)last=t-dtTarget;let dt=t-last;if(dt<dtTarget-.001)return;
 last=t;const step=Math.min(dt,.1);elapsed+=step;interior.updateGround?.(downstairs,elapsed,step);loft.updateUpper?.(upstairs,elapsed,step);exterior.updateYard?.(yard,elapsed,step);
 if(presentationReady){behavior.update(step,elapsed);updateActors();updatePresence(elapsed,step);}
 if(use3d){const info=drawScene();if(!fpsFrom)fpsFrom=t;fpsFrames++;if(t-fpsFrom>=1){inc.dataset.fps=Math.round(fpsFrames/(t-fpsFrom));fpsFrom=t;fpsFrames=0;}if(frames++%45===0){inc.dataset.calls=info.calls;inc.dataset.triangles=info.triangles;}}
 if(presentationReady){updateBubble();if(Date.now()-lastPersist>5000)persistSoon();}}
if(loadedModels.errors.length===0)createRenderer();else fallback(true);setFloor('ground');measure();roofButton.disabled=!use3d;$('load').hidden=true;inc.dataset.ready='true';sync();frame=requestAnimationFrame(draw);
document.addEventListener('visibilitychange',()=>{if(pageSuspended())suspendPresentation();else requestFreshPresentation();});
document.addEventListener('freeze',()=>{pageFrozen=true;suspendPresentation();});
document.addEventListener('resume',()=>{pageFrozen=false;requestFreshPresentation();});
window.addEventListener('resize',()=>{if(pageSuspended())suspendPresentation();else requestFreshPresentation();});
window.addEventListener('pageshow',()=>{pageFrozen=false;requestFreshPresentation();});
window.addEventListener('pagehide',e=>{pageFrozen=true;suspendPresentation();persistNow();if(e.persisted||pageDisposed)return;pageDisposed=true;cancelAnimationFrame(frame);clearTimeout(rpVoiceWaitTimer);voice.dispose();behavior.dispose?.();disposePost();renderer?.dispose();shadeMat.dispose();shadeTexture.dispose();shadeGeom.dispose();gem.geometry.dispose();gem.material.dispose();});
