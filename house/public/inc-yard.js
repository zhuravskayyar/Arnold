import * as T from './arnold-three.js';

// Original modular scenery. Metres, Y-up. Local meshes of static fixture groups are baked
// together once; registered fixtures and cutaway architecture retain their own identities.
const TAU=Math.PI*2;
const motions=new WeakMap();
const palette={
  lawn:0x8fa66a,moss:0x81954f,foliage:0x688850,olive:0x536e45,pine:0x385d48,
  tip:0xa2af65,gravel:0xc2b7a0,soil:0x786952,road:0x858480,stone:0xcbbca3,
  cream:0xf0dfbb,white:0xf4eee1,plaster:0xe9d9b8,oak:0xa66c43,wood:0xc78d60,
  hardwood:0x865337,bark:0x6a483a,rush:0xbb8950,straw:0xe5bd79,strawShade:0x987040,
  red:0xb95843,terra:0xc87851,canvas:0xe6bf7f,mint:0x78a99c,dark:0x303e47,
  rubber:0x26373e,edge:0x5a6c76,steel:0x95a3a7,sky:0x5ea9bd,aqua:0x63b5b2,
  tile:0xa1d2c8,depth:0x36727b,chalk:0xffe6a3,chart:0x9bd599,amber:0xe7a454,coal:0x443c3a
};
function material(name,opts={}) {
  return new T.MeshStandardMaterial({color:typeof name==='number'?name:palette[name],roughness:.82,metalness:0,...opts});
}
function sub(parent,name,x=0,y=0,z=0) { const g=new T.Group(); g.name=name;g.position.set(x,y,z);parent.add(g);return g; }
const boxGeo=new T.BoxGeometry(1,1,1);
function mesh(p,geo,mat,x=0,y=0,z=0) {const o=new T.Mesh(geo,mat);o.position.set(x,y,z);p.add(o);return o;}
function block(p,m,x,y,z,w,h,d) {const o=mesh(p,boxGeo,m,x,y,z);o.scale.set(w,h,d);return o;}
function ring(p,m,x,y,z,r,thick,axis=0) {const o=mesh(p,new T.TorusGeometry(r,thick,5,20),m,x,y,z);o.rotation.x=axis;return o;}
function cyl(p,m,a,b,r1,r2=r1,n=9) {
 const av=new T.Vector3(...a), bv=new T.Vector3(...b),v=bv.clone().sub(av), q=mesh(p,new T.CylinderGeometry(r2,r1,v.length(),n,1),m);
 q.position.copy(av).lerp(bv,.5);q.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return q;
}
function rod(p,m,path,r=.032,soft=false){
 if(soft){const c=new T.CatmullRomCurve3(path.map(a=>new T.Vector3(...a)));return mesh(p,new T.TubeGeometry(c,Math.max(7,path.length*3),r,5,false),m);}
 for(let i=1;i<path.length;i++)cyl(p,m,path[i-1],path[i],r,r,6);
}
function face(p,m,points,indices) {const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(indices);g.computeVertexNormals();return mesh(p,g,m);}
const sphereLow=new T.SphereGeometry(1,8,6),sphereFine=new T.SphereGeometry(1,14,9);
function ell(p,m,x,y,z,a,b,c,detail=0) {const o=mesh(p,detail?sphereFine:sphereLow,m,x,y,z);o.scale.set(a,b,c);return o;}
function lush(p,m,x,y,z,a,b,c,color,phase=0,long=15,lat=10){
 // Rounded lobed botanical silhouettes with fully continuous curved faces. Each crown receives
 // coherent green gradients in vertex colors, not discrete coloured primitive balls.
 const g=new T.SphereGeometry(1,long,lat);const attr=g.attributes.position;const colors=[];
 for(let i=0;i<attr.count;i++){
  const u=attr.getX(i),v=attr.getY(i),w=attr.getZ(i),theta=Math.atan2(w,u);
  const lobes=.92+.10*Math.sin(theta*4+v*3+phase)+.055*Math.cos(theta*7-v*4+phase*1.3)+.042*Math.sin(u*19+w*11+phase)*Math.cos(v*10+w*6);
  attr.setXYZ(i,u*lobes,(v*.98+.045*Math.sin(u*7+w*4+phase))*lobes,w*lobes);
  const light= .73+.20*((v+1)*.5)+.07*Math.sin(u*5+w*6+phase),tint=.035*Math.cos(theta*4-v*5);
  colors.push(color.r*Math.max(.45,light+tint),color.g*Math.max(.45,light+tint*.4),color.b*Math.max(.45,light-tint));
 }
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
 const o=mesh(p,g,m,x,y,z);o.scale.set(a,b,c);return o;
}
function organicPatch(p,m,x,z,rX,rZ,y,phase=0,count=45) {
 const ps=[x,y,z];const ind=[];
 for(let i=0;i<count;i++){const a=i/count*TAU,r=1+.07*Math.sin(a*5+phase)+.035*Math.cos(a*9+phase*.6);ps.push(x+rX*r*Math.sin(a),y,z+rZ*r*Math.cos(a));ind.push(0, i+1, 1+(i+1)%count);}
 return face(p,m,ps,ind);
}
// Static draw-call merging, performed in the immediate fixture's local space.
// Kept separate per material and per fixture so raycasting/picking remains exact.
// Pool materials only when all lighting properties are identical. Static material
// colors transfer to the vertex attributes, preserving both original shades and
// foliage gradients in a single draw. Animated/emissive/transparent materials remain
// isolated so no LED, visible hinge, gate state or interaction gets flattened.
const shadingPools=new Map();
function materialForMerge(m){
 if(!m.isMeshStandardMaterial||m.transparent||m.opacity!==1||m.map||m.normalMap||m.roughnessMap||m.metalnessMap||m.alphaMap||m.vertexColors&&m.emissive.getHex()!==0||m.emissive.getHex()!==0)return m;
 const key=[m.roughness,m.metalness,m.side,m.flatShading,m.depthWrite,m.depthTest].join(':');
 if(!shadingPools.has(key))shadingPools.set(key,new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:m.roughness,metalness:m.metalness,side:m.side,flatShading:m.flatShading,depthWrite:m.depthWrite,depthTest:m.depthTest}));
 return shadingPools.get(key);
}
function bake(p) {
 const batches=new Map();
 for(const o of p.children.slice()){if(!o.isMesh||o.userData.dynamic||o.isInstancedMesh||Array.isArray(o.material))continue;
  o.updateMatrix();const g=o.geometry,ps=g.attributes.position,ns=g.attributes.normal,idx=g.index,uv=g.attributes.uv;
  if(!ps||!ns)continue;const target=materialForMerge(o.material);let b=batches.get(target);
  if(!b){b={pos:[],nor:[],uv:[],col:[],ind:[],objects:[]};batches.set(target,b);}
  const off=b.pos.length/3,normalMat=new T.Matrix3().getNormalMatrix(o.matrix),v=new T.Vector3(),c=g.attributes.color;
  const base=o.material.color,vc=o.material.vertexColors&&c;
  for(let i=0;i<ps.count;i++){
   v.fromBufferAttribute(ps,i).applyMatrix4(o.matrix);b.pos.push(v.x,v.y,v.z);v.fromBufferAttribute(ns,i).applyMatrix3(normalMat).normalize();b.nor.push(v.x,v.y,v.z);b.uv.push(uv?uv.getX(i):0,uv?uv.getY(i):0);
   if(target.vertexColors)b.col.push((base?.r??1)*(vc?c.getX(i):1),(base?.g??1)*(vc?c.getY(i):1),(base?.b??1)*(vc?c.getZ(i):1));
  }
  for(let i=0;i<(idx?idx.count:ps.count);i++)b.ind.push(off+(idx?idx.getX(i):i));b.objects.push(o);
 }
 for(const [m,b] of batches){if(b.objects.length<2)continue;
  for(const o of b.objects)p.remove(o);const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(b.nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));if(b.col.length)g.setAttribute('color',new T.Float32BufferAttribute(b.col,3));g.setIndex(b.ind);g.computeBoundingSphere();mesh(p,g,m);}
}
function tagCut(g,tag,side){g.userData[tag]=true;if(side)g.userData.cutSide=side; g.traverse(o=>{if(o.isMesh){o.userData[tag]=true;if(side)o.userData.cutSide=side;}});}
function water(g) {
 const w=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
 uniforms:{time:{value:0},swell:{value:-1}},vertexShader:`
 varying vec2 vP; varying vec3 vW;
 void main(){vP=position.xy;vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
 `,fragmentShader:`
 varying vec2 vP;varying vec3 vW;uniform float time;uniform float swell;
 void main(){vec2 p=vP;float t=time;
 float a=sin(dot(p,vec2(2.4,4.7))+t*1.1 + .55*sin(2.3*p.x-t*.6));
 float b=cos(dot(p,vec2(-3.1,2.1))-t*.85+ .35*sin(p.y*3.+t*.42));
 vec3 n=normalize(vec3(a*.13,1.,b*.12));vec3 dir=normalize(cameraPosition-vW);
 float fr=pow(1.-clamp(dot(n,dir),0.,1.),2.);
 float r1=abs(sin(p.y*9.+sin(p.x*3.1+t*.9)*1.25+p.x*3.7+t*.85));
 float r2=abs(sin(p.x*10.4+sin(p.y*6.2-t*.5)*1.1-p.y*1.7-t*.92));
 float rip=pow(1.-min(r1,r2),7.)*(.42+.58*smoothstep(-.4,.95,a+b));
 float border=smoothstep(.03,.085,min(4.-abs(p.x),2.-abs(p.y)));
 
 float l=pow(clamp(dot(n,normalize(vec3(-.25,.93,.12))),0.,1.),28.);
 vec3 col=mix(vec3(.034,.32,.38),vec3(.24,.69,.70),.38+fr*.52+.12*b);
 col+= vec3(.26,.39,.33)*rip*.74+vec3(.13,.14,.12)*l+vec3(.09,.24,.21)*(1.-border);
 if(swell>=0.){float r=distance(p,vec2(-2.92,1.63));float h=r-swell*1.12;float wave=exp(-19.*h*h)*(.5+.5*cos(31.*h));col+=vec3(.27,.40,.37)*wave*exp(-swell*.91);}
 gl_FragColor=vec4(col,.70+fr*.18);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 const plane=mesh(g,new T.PlaneGeometry(7.98,3.98),w,12,-.14,18);plane.rotation.x=-Math.PI/2;plane.renderOrder=2;plane.userData.dynamic=true;return w;
}
export function buildYard(root,register=()=>{}){
 const yard=sub(root,'Двір • West Wing'); const M={};
 for(const k of Object.keys(palette)) M[k]=material(k);
 M.steel.metalness=.45;M.steel.roughness=.38; M.edge.metalness=.35;M.tile.roughness=.33;
 M.lamp=material('chalk',{emissive:0xffb363,emissiveIntensity:.65});M.led=material('chart',{emissive:0x56c895,emissiveIntensity:1});
 M.bed=material(0x756348);M.bedEdge=material(0xad9d80);M.leaf=material(0xffffff,{vertexColors:true,roughness:.99});M.grass=material(0xffffff,{vertexColors:true,side:T.DoubleSide});
 M.bloomA=material(0xf6d4ad);M.bloomB=material(0xc791aa);M.bloomC=material(0xe4c469);M.sage=material(0x94a98d);
 M.concrete=material(0xc2bdb2);M.grout=material(0xbcb0a0);M.glass=material(0x4d7378,{metalness:.18,roughness:.25});M.taupe=material(0x947d61);
 let seed=420643;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const fx={};const fixtures=[];
 // Contact positions specify palm centre on a physical surface or a grip centre.
 // For an articulated prop, the anchor is parented to the actual moving submesh.
 const mark=(g,name,xyz)=>{const a=new T.Object3D();a.name='HQ contact '+name;a.position.set(...xyz);g.add(a);return a;};
 const anchors=(g,actions,left,right,leftNormal,rightNormal)=>{
  g.userData.hqContacts??={};
  for(const action of actions){g.userData.hqContacts[action]={...(left?{left}:{}),...(right?{right}:{}),...(leftNormal?{leftNormal}:{}),...(rightNormal?{rightNormal}:{})};}
 };
 const reg=(g,id,label,action,xyz,kind='other')=>{g.userData.fixture=id;fixtures.push(g);register({id,label,action,point:xyz,object:g,floor:0,kind});};
 const earth=sub(yard,'Ландшафт'); const slab=(x,z,w,d,m=M.lawn,top=-.065)=>block(earth,m,x,top-.12,z,w,.24,d);
 // Ground is split around the REAL basin. There is no lawn hidden behind the water.
 slab(7.5,-2.5,26,5);slab(-2.75,6,5.5,12);slab(18.25,6,4.5,12);
 slab(7.5,14,26,4);slab(1.25,18,13.5,4);slab(18.25,18,4.5,4);slab(7.5,22.75,26,5.5);
 // All exterior beds sit outside the safe authored walkway network. Their irregular
 // boundaries transition from turf into mulch rather than looking like a bare rectangular board.
 organicPatch(earth,M.bed,-3.65,19.7,1.52,5.45,-.058,1.8);
 organicPatch(earth,M.bed,12,24.2,7.40,.89,-.058,3.8);
 organicPatch(earth,M.bed,18.72,18.2,1.13,5.2,-.057,4.1);
 organicPatch(earth,M.bed,1.02,24.28,5.5,.87,-.058,2.1);
 organicPatch(earth,M.gravel,3,19,2.46,2.25,-.016,2.2);
 organicPatch(earth,M.stone,3,19,2.25,2.08,-.003,.25);
 // Exposed aggregate stepping pads and a broad terrace on the sunny side of the pool.
 for(let i=0;i<3;i++){const x=8.30+i*.16,z=18;block(earth,M.gravel,7.77-i*.20,-.010,z,.185,.07,4.37);}
 block(earth,M.grout,12,.006,20.80,8.48,.085,1.43);
 for(let i=0;i<9;i++)for(let j=0;j<2;j++){const x=8.24+i*.94,z=20.56+j*.66;block(earth,(i+j)%3===1?M.cream:M.stone,x,.055,z,.924,.027,.644);}
 const rocks=M.gravel;
 // Setted terrace on the rear threshold, fine sand joints, door-level reveal.
 block(earth,M.soil,8,-.028,13.24,15.95,.18,2.4);
 for(let row=0;row<4;row++){for(let j=0;j<20;j++){
 const width=.785; const x=.1+width*(j+.5);block(earth,[M.stone,M.gravel,M.stone][(j+row*2)%3],x,.05,12.34+row*.58,width-.018,.035,.555);}}
 const stepping=(x,z,w,d,a=0)=>{const g=new T.CylinderGeometry(.96,1.04,.09,13);const att=g.attributes.position;
 for(let v=0;v<att.count;v++){const xx=att.getX(v),yy=att.getY(v),zz=att.getZ(v),a0=Math.atan2(zz,xx),r=1+.06*Math.cos(a0*4+a)+.045*Math.sin(a0*7-a);att.setXYZ(v,xx*r,yy,zz*r)}g.computeVertexNormals();
 const stone=mesh(earth,g,M.stone,x,.009,z);stone.scale.set(w/2,1,d/2);stone.rotation.y=a;};
 for(let i=0;i<10;i++)stepping(2+i*1.48,15.05+Math.sin(i*.65)*.18,1.3,.88,i*.55);
 for(let i=0;i<5;i++)stepping(5.5+Math.sin(i*.5)*.24,16+i*1.33,.88,1.1,.24*i);
 for(let i=0;i<4;i++)stepping(17.05+.07*Math.sin(i),16.1+i*1.32,.93,1.17,.23*i);
 // Porch and long worn/concrete driveway viewed through the open front of the garage.
 block(earth,M.gravel,-2.55,-.034,-2.36,5,.16,4.8);
 for(const x of [-3.76,-1.34])block(earth,M.road,x,.051,-2.55,.68,.018,4.75);
 for(let i=0;i<4;i++)block(earth,M.soil,-2.55,.054,-.52-i*1.2,4.98,.01,.021);
 for(let i=0;i<6;i++)stepping(8.15,-.43-i*.73,1.65,.69,i*.17);
 for(let i=0;i<11;i++){const x=.15+i*1.48;block(earth,M.wood,x,.055,-.33,1.46,.11,.63);}
 const gravelPatch=(x,z,w,d)=>{for(let i=0;i<36;i++){const xx=x+(rand()-.5)*w,zz=z+(rand()-.5)*d;
 const s=ell(earth,[M.soil,M.gravel,M.moss][i%3],xx,.005,zz,.07+rand()*.10,.025,.06+rand()*.07);s.rotation.y=rand()*6;}};
 gravelPatch(11.9,22.45,12,1.4);gravelPatch(-3.6,14.2,2.7,2.8);
 bake(earth);
 // GARAGE. Shell is separate from all fixtures to support cutaway and object picking.
 const shell=sub(yard,'Гараж • зовнішня оболонка');
 block(shell,M.plaster,-5.04,1.33,3.5,.18,2.66,7.12);
 block(shell,M.plaster,-2.51,1.33,7.04,5.13,2.66,.18);
 block(shell,M.cream,-5.0,2.73,3.5,.26,.18,7.2);
 block(shell,M.cream,-2.5,2.73,7.02,5.2,.18,.27);
 for(let i=0;i<15;i++)block(shell,M.gravel,-4.93,1.31,.1+i*.485,.025,2.39,.023);
 bake(shell);tagCut(shell,'wall');
 // Shallow single-pitch extension, stained cedar courses sharing the family's main roof.
 const roof=sub(yard,'Гараж • пологий дах з кедрового ґонту');
 const slope=.11,lean=Math.atan(slope),roofY=x=>3.29+slope*x;
 const shingles=[0x766256,0x806c5e,0x6e6057,0x8b796b,0x76685d].map(c=>material(c));
 const pitchMat=material(0x493f3b),gutterMat=material(0x59493e),fasciaMat=material(0xb69570),eaveMat=material(0xc7af86);
 const sloped=(mat,x,y,z,w,h,d)=>{const o=block(roof,mat,x,y,z,w/Math.cos(lean),h,d);o.rotation.z=lean;return o;};
 // Closed end wedges against the house and above the west wall; left edge overhangs the posts.
 for(const z of [-.03,7.045])face(roof,M.plaster,[-5.04,2.81,z,.02,2.81,z,.02,roofY(.02)-.075,z,-5.04,roofY(-5.04)-.075,z],[0,2,1,0,3,2]).material.side=T.DoubleSide;
 sloped(pitchMat,-2.62,roofY(-2.62),3.49,5.48,.13,7.66);
 for(let row=0;row<12;row++){const x=.10-(row+.5)*(5.44/12);let cur=-.335;
 for(let j=0;cur<7.32;j++){const len=Math.min(7.325-cur,j===0&&row%2?.37:.76);sloped(shingles[(row*7+j*3+Math.floor(j/3))%5],x,roofY(x)+.080,cur+len/2,5.44/12-.014,.052,len-.014);cur+=len;}}
 for(const z of [-.35,7.34])sloped(eaveMat,-2.62,roofY(-2.62)-.019,z,5.53,.20,.14);
 block(roof,gutterMat,-5.39,roofY(-5.39)-.09,3.49,.14,.20,7.82);
 block(roof,fasciaMat,-5.23,roofY(-5.23)-.15,3.49,.32,.068,7.72);
 // Side gutter and downpipe stay with roof so garage cutaway remains uncluttered.
 rod(roof,M.edge,[[-5.46,roofY(-5.46)+.02,7.28],[-5.54,roofY(-5.46)-.09,7.12],[-5.05,2.46,7.08],[-5.05,.26,7.08],[-5.17,.16,7.14]],.04,true);
 bake(roof);tagCut(roof,'roof');

 const gar=sub(yard,'Гараж • бетон і відкритий заїзд');
 block(gar,M.edge,-2.5,-.025,3.5,5,.14,7);
 for(let i=0;i<5;i++)block(gar,M.steel,-4.7+i*1.09,.053,3.52,.012,.008,6.94);
 block(gar,M.steel,-2.48,.065,.22,4.96,.07,.29);
 for(const x of [-4.84,-.13]){block(gar,M.steel,x,1.28,.03,.095,2.55,.095);rod(gar,M.edge,[[x,2.55,.03],[x,2.65,.19],[x,2.65,1.65]],.043,true);}
 // Motorised horizontal-slatted garage shutter. The moving curtain follows two
 // vertical guide rails and coils round a real drum; closed leaves are never teleported.
 const gate=sub(yard,'Гаражні ворота • секційна ролета',-2.49,0,.045);
 const jambs=sub(gate,'Напрямні та мотор');
 for(const x of [-2.32,2.32]){block(jambs,M.edge,x,1.35,0,.08,2.54,.12);ring(jambs,M.steel,x,2.60,.07,.155,.029,0);}
 cyl(jambs,M.edge,[-2.41,2.628,.177],[2.41,2.628,.177],.22,.22,14);
 block(jambs,M.white,0,2.732,.212,4.86,.19,.53);block(jambs,M.dark,-2.16,2.66,.43,.20,.18,.17);
 block(jambs,M.steel,0,2.756,.51,4.73,.11,.08);
 // The motor pendant hangs from the header and is usable at the actual approach
 // point. It is not a switch mounted at the unreachable side of a 4.5 m opening.
 rod(jambs,M.rubber,[[.40,2.62,.29],[.41,2.18,.28],[.40,1.58,.27],[.38,1.29,.265]],.018,true);
 block(jambs,M.dark,.38,1.17,.264,.14,.245,.097);
 block(jambs,M.steel,.38,1.17,.311,.111,.214,.018);
 for(const [dy,col] of [[.055,M.mint],[-.045,M.red]]){
  cyl(jambs,col,[.38,1.17+dy,.321],[.38,1.17+dy,.346],.036,.033,13);
 }
 anchors(gate,['door','reach'],undefined,[.38,1.225,.353],undefined,[0,0,1]);
 bake(jambs);
 const slats=[];for(let i=0;i<13;i++){
 const leaf=sub(gate,'Секція '+(i+1));block(leaf,i%2?M.taupe:M.oak,0,0,0,4.55,.19,.062);block(leaf,M.hardwood,0,.073,-.038,4.55,.012,.014);
 if(i===1){for(const x of [-.38,.38]){block(leaf,M.edge,x,-.005,-.05,.26,.055,.022);block(leaf,M.steel,x,0,-.071,.20,.027,.026);}}
 bake(leaf);slats.push(leaf);
 }
 const gateState={value:1,target:1};
 function setGatePose(value){
  // y+ and z+ form the two sides of the rolled sectional shutter. The curtain
  // has an overhead coiling radius dependent on the winding distance.
  for(let i=0;i<13;i++){
   const h=.125+i*.189+value*2.47,slot=slats[i];
   if(h<=2.46){slot.position.set(0,h,0);slot.rotation.x=0;slot.visible=true;}
   else{const rest=h-2.46,r=.195+.015*rest,a=rest/r;slot.position.set(0,2.46+r*Math.sin(a),r*(1-Math.cos(a)));slot.rotation.x=a;slot.visible=true;}
  }
 }
 gate.userData.open=true;
 gate.userData.doorClearance={center:[-2.49,.045],normal:[0,1],width:4.55,duration:1.75};
 gate.userData.isDoorOpen=()=>gateState.value>=.99;
 gate.userData.openDoor=()=>{gateState.target=1;gate.userData.open=true;return true};
 gate.userData.closeDoor=()=>{gateState.target=0;gate.userData.open=false;return true};
 gate.userData.onUse=()=>gate.userData.open?gate.userData.closeDoor():gate.userData.openDoor();
 fx.gate=gate;fx.gateState=gateState;fx.gatePose=setGatePose;setGatePose(1);
 reg(gate,'garage-gate','Гаражні ворота','Відчинити / зачинити гараж',[-2.49,0,.76],'door');
 bake(gar);
 const rack=sub(yard,'ANTON • дві стійки, патч-панель, вентилятори',-3.68,0,6.35);
 fx.rackLEDs=Array.from({length:6},(_,i)=>material(i===4?0xf9bd68:0x8bc991,{emissive:i===4?0xffab49:0x58ec98,emissiveIntensity:.7+i*.22,roughness:.37}));
 for(const x of [0,1.13]){
 block(rack,M.rubber,x,1.23,0,1.02,2.22,.7);
 for(const s of [-1,1])block(rack,M.edge,x+s*.47,1.23,-.38,.05,2.22,.08);
 block(rack,M.edge,x,2.32,-.37,1.01,.07,.07);block(rack,M.edge,x,.15,-.37,1.01,.07,.07);
 for(let i=0;i<8;i++){const y=.37+i*.209;block(rack,i%3===0?M.edge:M.dark,x,y,-.365,.84,.153,.064);
 for(let k=0;k<8;k++)block(rack,M.rubber,x-.34+k*.064,y,-.401,.034,.064,.011);
 for(const k of [-.32,.32])block(rack,M.steel,x+k,y-.039,-.404,.091,.012,.014);
 for(let k=0;k<3;k++)block(rack,fx.rackLEDs[(i*3+k+(x?3:0))%6],x+.225+k*.05,y+.029,-.405,.027,.023,.013);}
 for(let f=0;f<3;f++){const xx=x-.27+f*.27;ring(rack,M.edge,xx,2.031,-.373,.101,.017);
 for(let l=0;l<3;l++){const sl=block(rack,M.steel,xx,2.031+(l-1)*.039,-.384,.105,.013,.012);sl.rotation.z=.14;}}
 for(let c=0;c<3;c++){const xx=x-.27+c*.23;rod(rack,c%2?M.amber:M.sky,[[xx,1.72,-.422],[xx-.025,1.57,-.46],[xx+.1,1.48,-.48],[xx+.18,1.54,-.414]],.013,true);}
 }
 // "ANTON" on an actual hanging nameplate: drawn as small extruded strokes, no font asset.
 block(rack,M.hardwood,.57,2.565,-.335,1.64,.35,.095);
 const glyph={A:[[[0,0],[.5,1],[1,0]],[[.23,.43],[.78,.43]]],N:[[[0,0],[0,1],[1,0],[1,1]]],T:[[[0,1],[1,1]],[[.5,1],[.5,0]]],O:[[[.25,0],[0,.25],[0,.78],[.25,1],[.76,1],[1,.77],[1,.24],[.75,0],[.25,0]]]};
 'ANTON'.split('').forEach((ch,i)=>{for(const path of glyph[ch])rod(rack,M.chalk,path.map(([u,v])=>[1.14-(-.04+i*.257+u*.16),2.464+v*.193,-.395]),.015);});
 // Small live status display in the middle bridge: rendered traffic bars, never a fake task log.
 block(rack,M.rubber,.565,1.33,-.43,.17,.84,.065);
 fx.screenBars=[];for(let i=0;i<4;i++){const o=block(rack,fx.rackLEDs[i],.565,1.08+i*.18,-.474,.084,.085,.014);o.userData.dynamic=true;fx.screenBars.push(o);}
 for(let i=0;i<5;i++){const xx=.15+i*.23;rod(rack,i%2?M.amber:M.sky,[[xx,2.36,-.10],[xx,2.51,.05],[xx+.12,2.53,.39],[xx+.22,2.48,.62]],.016,true);}
 // Retractable console in the central gap: screen, grouped physical keycaps,
 // trackball and cable strain-relief. Within reach from the registered aisle.
 block(rack,M.rubber,.565,1.02,-.58,.58,.055,.34);
 block(rack,M.steel,.565,1.052,-.65,.55,.027,.29);
 for(let row=0;row<4;row++)for(let col=0;col<10;col++){
  const x=.33+col*.044,z=-.716+row*.046;block(rack,(row===0&&col%4===0)?M.sky:M.dark,x,1.075,z,.038,.019,.037);
 }
 block(rack,M.dark,.535,1.077,-.754,.20,.025,.034);
 ell(rack,M.rubber,.815,1.096,-.649,.055,.037,.057,1);
 for(const x of [.30,.83]){rod(rack,M.edge,[[x,.99,-.75],[x,.90,-.55],[x,.90,-.35]],.020);}
 rod(rack,M.rubber,[[.84,1.06,-.57],[.88,.97,-.46],[.82,1.07,-.37]],.011,true);
 // Side panel sensor sockets and their labels are actual recessed geometry.
 for(let i=0;i<5;i++){const x=.13+i*.214;block(rack,M.edge,x,2.176,-.431,.14,.056,.018);for(let n=0;n<3;n++)block(rack,M.rubber,x-.035+n*.035,2.178,-.443,.020,.023,.009);}
 anchors(rack,['work','type','console','check','inspect'],[.46,1.096,-.67],[.70,1.096,-.67],[0,1,0],[0,1,0]);
 anchors(rack,['reach','repair'],[.46,1.078,-.70],[.815,1.125,-.649],[0,1,0],[0,1,0]);
 bake(rack);reg(rack,'garage-anton','АНТОН','Перевірити стан сервера',[-3.14,0,5.27],'appliance');
 const bench=sub(yard,'Лещата та інструментальна стійка',-4.39,0,3.05);
 block(bench,M.hardwood,0,.91,0,.9,.13,2.82);block(bench,M.wood,.015,.984,0,.95,.045,2.88);
 for(const xx of [-.31,.31])for(const zz of [-1.22,1.22])block(bench,M.edge,xx,.45,zz,.085,.88,.085);
 block(bench,M.oak,-.48,1.64,.06,.10,1.04,2.64);
 for(let r=0;r<3;r++)for(let n=0;n<12;n++)block(bench,M.hardwood,-.421,1.22+r*.33,-1.16+n*.207,.015,.022,.022);
 for(let h=0;h<4;h++){const zz=-.82+h*.43;rod(bench,M.steel,[[-.399,1.77,zz],[-.377,1.5,zz-.055]],.027);
 cyl(bench,M.terra,[-.377,1.3,zz-.10],[-.377,1.5,zz-.055],.047,.042);cyl(bench,M.edge,[-.394,1.78,zz-.11],[-.394,1.78,zz+.11],.038);}
 block(bench,M.mint,.12,1.09,-.94,.39,.2,.26);block(bench,M.steel,.12,1.23,-.87,.31,.12,.064);
 block(bench,M.edge,.09,1.22,-1.02,.31,.12,.07);rod(bench,M.edge,[[.13,1.12,-1.18],[.13,1.12,-1.31]],.02);
 block(bench,M.rubber,.22,1.007,.52,.45,.02,.66);
 for(let i=0;i<3;i++){block(bench,M.aqua,.21,1.026,.38+i*.12,.29,.012,.022);}
 const scope=sub(bench,'Тестер та паяльна станція',-.10,1.006,.93);
 block(scope,M.dark,0,.095,0,.31,.19,.31);block(scope,M.glass,.164,.102,0,.019,.115,.22);
 for(let i=0;i<4;i++)block(scope,fx.rackLEDs[i],.177,.074+i*.027,-.058+i*.026,.005,.012,.060);
 rod(scope,M.rubber,[[.09,.095,-.19],[.24,.05,-.27],[.35,.04,-.09],[.40,.035,.16]],.013,true);
 bake(scope);
 // In the centre of the ESD mat is a removable server fan and diagnostic board.
 // Thin blade pitch and vent holes make this read instantly at normal camera distance.
 // Service tray slides out 24 cm from the front edge; still leaves a clear aisle.
 block(bench,M.hardwood,.51,.976,.06,.33,.044,.74);
 block(bench,M.rubber,.50,1.008,.06,.32,.026,.71);
 block(bench,M.edge,.50,1.062,.085,.29,.085,.29);
 ring(bench,M.steel,.50,1.111,.085,.113,.012,Math.PI/2);
 ell(bench,M.dark,.50,1.122,.085,.050,.018,.050,1);
 for(let i=0;i<7;i++){
  const a=i*TAU/7,dx=Math.sin(a),dz=Math.cos(a);
  face(bench,M.dark,[.50+.035*dx,1.110,.085+.035*dz,.50+.116*dx-.032*dz,1.126,.085+.116*dz+.032*dx,.50+.093*dx+.033*dz,1.116,.085+.093*dz-.033*dx],[0,2,1]);
 }
 for(const x of [.38,.620])for(const z of [-.035,.205]){
  cyl(bench,M.steel,[x,1.108,z],[x,1.127,z],.016,.016,8);block(bench,M.dark,x,1.130,z,.019,.007,.004);
 }
 // Probe/screwdriver placed along the front of the bench with its physical tactile grip.
 // Upright magnetic holder and accessible vertical rubber handle.
 block(bench,M.edge,.61,1.045,-.21,.095,.064,.11);
 rod(bench,M.steel,[[.63,1.067,-.21],[.63,1.111,-.21]],.011);
 cyl(bench,M.terra,[.63,1.11,-.21],[.63,1.245,-.21],.029,.026,10);
 for(let i=0;i<6;i++)ring(bench,M.rubber,.63,1.125+i*.019,-.21,.030,.004,Math.PI/2);
 for(const z of [.29,.34,.39]){block(bench,M.mint,.27,1.037,z,.14,.022,.038);block(bench,M.steel,.30,1.053,z,.035,.013,.028);}
 anchors(bench,['work','repair','tools','check'],[.63,1.18,-.21],[.62,1.143,.205],[0,1,0],[0,1,0]);
 anchors(bench,['reach'],[.63,1.18,-.21],undefined,[0,1,0]);
 bake(bench);reg(bench,'garage-bench','Верстак','Відрегулювати вентилятор',[-3.38,0,3.15],'desk');
 const cart=sub(yard,'Візок із висувними шухлядами',-1.11,0,4.01);
 block(cart,M.red,0,.86,0,.79,.79,.57);block(cart,M.rubber,0,1.28,0,.85,.085,.63);
 fx.drawer=sub(cart,'Верхня шухляда',0,.35,0);for(let i=0;i<3;i++){const o=i===2?fx.drawer:cart;const rise=i===2?0:.24;block(o,M.terra,0,.42+rise+i*.18,-.286,.65,.15,.025);block(o,M.steel,0,.43+rise+i*.18,-.309,.27,.025,.04);}
 block(fx.drawer,M.rubber,0,.732,-.135,.62,.03,.375);for(const x of [-.30,.30])block(fx.drawer,M.red,x,.775,-.12,.02,.08,.35);
 for(let i=0;i<4;i++){const x=-.19+i*.116;rod(fx.drawer,M.steel,[[x,.751,-.09],[x+.026,.751,-.26]],.013);rod(fx.drawer,[M.amber,M.terra,M.mint,M.amber][i],[[x+.026,.752,-.26],[x+.051,.752,-.305]],.025);}
 block(cart,M.red,0,.992,-.286,.65,.088,.025);block(cart,M.edge,0,.992,-.305,.17,.023,.011);
 // Rounded drawer lip and metal pulls with palm anchors carried by the drawer.
 for(const x of [-.18,.18])rod(fx.drawer,M.steel,[[x-.075,.79,-.306],[x-.075,.79,-.365],[x+.075,.79,-.365],[x+.075,.79,-.306]],.016,true);
 const leftDrawer=mark(fx.drawer,'drawer grip left',[-.18,.79,-.369]);
 const rightDrawer=mark(fx.drawer,'drawer tool right',[.088,.766,-.286]);
 anchors(cart,['tools','work','repair'],leftDrawer,rightDrawer,[0,0,-1],[0,1,0]);
 anchors(cart,['reach'],undefined,mark(fx.drawer,'drawer pull right',[.18,.79,-.369]),undefined,[0,0,-1]);
 bake(fx.drawer);
 for(const x of [-.27,.27])for(const z of [-.19,.19]){
  ell(cart,M.rubber,x,.18,z,.09,.11,.065);cyl(cart,M.steel,[x,.25,z],[x,.48,z],.026,.03,10);
 }
 for(const z of [-.23,.23])rod(cart,M.edge,[[-.32,.42,z],[.32,.42,z]],.035);

 bake(cart);reg(cart,'garage-tools','Шухляда з інструментами','Узяти набір викруток',[-1.11,0,3.35],'other');
 const cab=sub(yard,'Прилеглі комунікації');rod(cab,M.rubber,[[-4.67,.1,6.61],[-4.8,.1,5.72],[-4.7,.1,4.48],[-4.62,.12,4.12]],.025,true);
 rod(cab,M.edge,[[-4.88,2.05,6.8],[-4.88,2.41,6.8],[-4.88,2.42,3.8],[-4.88,1.97,3.8]],.033);bake(cab);
 const pool=sub(yard,'Басейн • керамічна чаша');
 block(pool,M.depth,12,-1.18,18,8,.13,4);block(pool,M.aqua,12,-.57,16.015,8,1.14,.11);block(pool,M.aqua,12,-.57,19.985,8,1.14,.11);
 block(pool,M.tile,8.015,-.57,18,.11,1.14,4);block(pool,M.tile,15.985,-.57,18,.11,1.14,4);
 for(let row=0;row<3;row++)block(pool,M.tile,15.70-row*.28,-.20-row*.19,18.75,.32,.11,2.13);
 for(let i=0;i<17;i++)block(pool,M.tile,8.05+i*.49,-1.107,18,.025,.012,3.86);
 for(let j=0;j<9;j++)block(pool,M.tile,12,-1.104,16.06+j*.485,7.88,.013,.026);
 const mosaic=[material(0x4d909b),material(0x8abbbd),material(0xd0e6dd),material(0x5ca7a9)];
 for(let i=0;i<40;i++){const x=8.10+i*.2;for(let row=0;row<3;row++)for(const z of [16.073,19.927])block(pool,mosaic[(i*3+row*2)%4],x,-.11-row*.074,z,.193,.068,.015);}
 for(let i=0;i<20;i++){const z=16.10+i*.2;for(let row=0;row<3;row++)for(const x of [8.073,15.927])block(pool,mosaic[(i*2+row)%4],x,-.11-row*.074,z,.015,.068,.193);}
 for(const z of [16.32,19.66])for(let i=0;i<6;i++)block(pool,M.stone,15.66-i*.24,-.15-i*.106,z,.21,.028,.13);
 for(let i=0;i<16;i++)for(const z of [15.89,20.11])block(pool,i%5===1?M.cream:M.stone,8.25+i*.5,.07,z,.485,.16,.25);
 for(let i=0;i<8;i++)for(const x of [7.89,16.11])block(pool,i%5===1?M.cream:M.stone,x,.07,16.25+i*.5,.25,.16,.486);
 for(const x of [8.78,9.37])rod(pool,M.steel,[[x,.12,15.63],[x,.56,15.68],[x,.70,15.85],[x,.63,16.07],[x,.3,16.18],[x,-.90,16.18]],.044,true);
 for(let y=.02;y>-.95;y-=.24){
  rod(pool,M.steel,[[8.78,y,16.18],[9.37,y,16.18]],.033);
  block(pool,M.dark,9.075,y+.015,16.18,.44,.03,.095);
  for(let i=0;i<12;i++)block(pool,M.steel,8.87+i*.037,y+.034,16.18,.019,.007,.07);
 }
 // Anchored hardware, drain and skimmer geometry remain below/well-clear of
 // the route. Use an actual rail grip, not a waypoint over open water.
 for(const x of [8.78,9.37]){cyl(pool,M.steel,[x,.077,15.63],[x,.125,15.63],.087,.081,14);}
 for(let i=0;i<13;i++)block(pool,M.rubber,15.95,-.35-i*.021,17.92,.025,.012,.33);
 for(let i=0;i<10;i++)block(pool,M.tile,11.86+i*.030,-1.092,18.16,.015,.013,.25);
 // The designated dry-shore sitting spot is a real low slatted coping bench.
 // It sits outside the water polygon; the additional hand rails project back
 // onto the dry side so a seated resident does not reach into the pool.
 for(const x of [8.82,9.34])block(pool,M.edge,x,.075,15.265,.08,.14,.27);
 for(let i=0;i<5;i++)block(pool,M.wood,8.805+i*.137,.147,15.265,.129,.045,.36);
 for(const x of [8.78,9.37])rod(pool,M.steel,[[x,.56,15.68],[x,.63,15.56],[x,.665,15.47],[x,.665,15.58],[x,.70,15.85]],.037,true);
 const railA=[8.78,.665,15.535],railB=[9.37,.665,15.535];
 anchors(pool,['check','reach','wash','sit'],railA,railB,[0,0,-1],[0,0,-1]);
 pool.userData.hqSeatHeight=.170;pool.userData.hqSeatPoint=[9.08,.170,15.265];pool.userData.hqSeatYaw=0;
 bake(pool);reg(pool,'yard-pool','Басейн','Сісти біля драбини і перевірити воду',[9.08,0,15.40],'other');
 const waterMat=water(yard);
 const deckchairs=[];
 for(let i=0;i<2;i++){const seat=sub(yard,'Шезлонг • тік і смугаста парусина',12.23+i*2.02,0,21.43);
 for(const x of [-.36,.36]){rod(seat,M.hardwood,[[x,.07,-.76],[x,.4,-.54],[x,.42,.48],[x,1.02,.95]],.043);
 rod(seat,M.wood,[[x,.08,.72],[x,.45,.43],[x,.37,-.43],[x,.09,-.68]],.035);}
 for(let j=0;j<9;j++){const x=-.318+j*.08,m=j%3===0?M.mint:M.white;block(seat,m,x,.404,-.09,.079,.04,1.10);
 const back=block(seat,m,x,.712,.70,.079,.041,.86);back.rotation.x=-.93;}
 // Contoured solid teak armrests keep palms at a natural seated height.
 for(const x of [-.39,.39]){
  rod(seat,M.wood,[[x,.41,-.49],[x,.665,-.48],[x,.69,.14],[x,.71,.36],[x,.43,.45]],.033,true);
  block(seat,M.hardwood,x,.712,-.16,.115,.046,.64);
 }
 const book=sub(seat,'Відкриті нотатки',.407,.738,-.15);
 block(book,M.mint,0,.005,0,.142,.014,.235);
 for(const x of [-.034,.034]){block(book,M.cream,x,.020,0,.066,.015,.223);for(let j=0;j<7;j++)block(book,M.gravel,x,.029,-.084+j*.025,.052,.002,.006);}
 bake(book);
 anchors(seat,['reach','sit'],[.39,.745,-.16],[-.39,.745,-.16],[0,1,0],[0,1,0]);
 anchors(seat,['read','check'],[.407,.778,-.15],[-.39,.745,-.16],[0,1,0],[0,1,0]);
 seat.userData.hqSeatHeight=.424;seat.userData.hqSeatPoint=[0,.424,-.18];seat.userData.hqSeatYaw=Math.PI;
 if(i===0){const towel=sub(seat,'Складений рушник',.245,.466,-.37);for(let n=0;n<3;n++)ell(towel,n%2?M.white:M.mint,0,.015+n*.023,-.01*n,.105,.032,.24,1);bake(towel);}
 bake(seat);reg(seat,'yard-lounger-'+i,'Шезлонг '+(i+1),'Сісти й переглянути нотатки',[12.23+i*2.02,0,20.82],'seat');deckchairs.push(seat);}
 const coffee=sub(yard,'Столик біля шезлонгів',13.28,0,21.52);
 cyl(coffee,M.wood,[0,.98,0],[0,1.03,0],.35,.36,20);cyl(coffee,M.dark,[0,.05,0],[0,.98,0],.058,.061,12);
 for(const a of [0,TAU/3,TAU*2/3])rod(coffee,M.edge,[[0,.20,0],[.18*Math.cos(a),.065,.18*Math.sin(a)],[.24*Math.cos(a),.045,.24*Math.sin(a)]],.027,true);
 fx.mug=sub(coffee,'Філіжанка',.02,1.04,-.265);
 const cupProfile=[[0,0],[.051,0],[.061,.012],[.064,.04],[.070,.11],[.075,.193],[.071,.207],[.065,.205],[.062,.192],[.058,.10],[.052,.035],[.041,.023],[0,.023]].map(p=>new T.Vector2(...p));
 mesh(fx.mug,new T.LatheGeometry(cupProfile,24),M.mint);
 ring(fx.mug,M.white,0,.201,0,.069,.0043,Math.PI/2);
 rod(fx.mug,M.mint,[[.064,.054,0],[.119,.061,0],[.137,.101,0],[.130,.149,0],[.071,.166,0]],.013,true);
 cyl(fx.mug,material(0x9b6240,{roughness:.22}),[0,.168,0],[0,.173,0],.059,.060,20);
 // Ice cubes, tea reflected inside the hollow rim, and little ceramic saucer remain physical.
 for(let i=0;i<3;i++){const a=i*TAU/3+.26,o=block(fx.mug,M.cream,.027*Math.cos(a),.177,.027*Math.sin(a),.029,.025,.032);o.rotation.y=a;}
 cyl(coffee,M.white,[.02,1.029,-.265],[.02,1.037,-.265],.100,.103,20);
 const mugGrip=mark(fx.mug,'mug handle',[.125,.111,0]);
 anchors(coffee,['drink','eat','reach'],undefined,mugGrip,undefined,[1,0,0]);
 bake(fx.mug);
 bake(coffee);reg(coffee,'yard-tea','Чай із льодом','Випити чай біля басейну',[13.28,0,20.85],'other');
 // PALAPA: irregular, layered straw courses over a hipped roof; underneath is a lashed
 // timber structure. Roof alone is selectable, so the furniture remains visible in cutaway.
 const canopy=sub(yard,'Палапа • тесаний каркас',3,0,19);
 for(const x of [-1.76,1.76])for(const z of [-1.62,1.62]){
 cyl(canopy,M.oak,[x,.04,z],[x+.035,2.38,z+.015],.105,.075,9);
 for(let i=0;i<4;i++){const lash=ring(canopy,M.rush,x+.026,2.15+i*.045,z+.013,.105,.015,Math.PI/2);lash.rotation.z=.095;}
 for(const [dx,dz] of [[-Math.sign(x)*.55,0],[0,-Math.sign(z)*.54]])cyl(canopy,M.wood,[x,1.85,z],[x+dx,2.36,z+dz],.054,.058,7);
 }
 for(const x of [-1.76,1.76])cyl(canopy,M.hardwood,[x,2.36,-1.7],[x,2.36,1.7],.086,.082);
 for(const z of [-1.62,1.62])cyl(canopy,M.hardwood,[-1.85,2.36,z],[1.85,2.36,z],.086,.08);
 cyl(canopy,M.wood,[-1.05,3.54,0],[1.05,3.54,0],.065);
 for(let i=0;i<7;i++){const x=-1.85+i*.62;const rx=T.MathUtils.clamp(x,-1,1);
 for(const z of [-1.78,1.78])cyl(canopy,M.wood,[x,2.35,z],[rx,3.54,0],.048,.04);}
 // A small woven lantern hangs over the meeting table without intruding below head height.
 rod(canopy,M.rubber,[[0,3.54,0],[0,2.78,0]],.013,true);
 const lanternProfile=[[0,2.64],[.18,2.64],[.225,2.69],[.19,2.89],[.085,2.99],[0,2.99]].map(p=>new T.Vector2(...p));
 const lantern=mesh(canopy,new T.LatheGeometry(lanternProfile,18),M.canvas);lantern.material.side=T.DoubleSide;
 for(let a=0;a<18;a++){let q=a*TAU/18;rod(canopy,M.rush,[[.16*Math.sin(q),2.65,.16*Math.cos(q)],[.211*Math.sin(q+.13),2.73,.211*Math.cos(q+.13)],[.091*Math.sin(q+.3),2.97,.091*Math.cos(q+.3)]],.008,true);}
 ell(canopy,M.lamp,0,2.645,0,.078,.050,.078,1);
 bake(canopy);
 const shade=sub(yard,'Палапа • солом’яне вальмове покриття',3,0,19);
 const corners=[[-2.25,2.25,-2.05],[2.25,2.25,-2.05],[2.25,2.25,2.05],[-2.25,2.25,2.05]];
 const ridge=[[-.78,3.67,0],[.78,3.67,0]];
 // Angular corners are clipped into an imperfect octagon by varying the outer tips.
 const longEdges=[[corners[0],corners[1],ridge[0],ridge[1]],[corners[1],corners[2],ridge[1],ridge[1]],[corners[2],corners[3],ridge[1],ridge[0]],[corners[3],corners[0],ridge[0],ridge[0]]];
 const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 const strawM=[M.strawShade,M.rush,M.straw,M.canvas,M.straw,M.rush];
 for(const [A,B,C,D] of longEdges){const L=(u,v)=>mix(mix(A,B,u),mix(C,D,u),v);
 const base=face(shade,M.strawShade,[...A,...B,...D,...C],[0,2,1,0,3,2]);base.material.side=T.DoubleSide;
 for(let r=0;r<5;r++)for(let i=0;i<33;i++){
 const u=i/33+(rand()-.5)*.004, v=.018+r*.194, u1=u+.042+rand()*.010;
 let a=L(u,v+rand()*.032), b=L(u1,v+rand()*.032), c=L(u+.03,Math.min(.998,v+.24)),d=L(u+.008,Math.min(.998,v+.25));
 a[1]+=.024;b[1]+=.024;c[1]+=.019;d[1]+=.019;
 const mat=strawM[(Math.floor(rand()*strawM.length))];mat.side=T.DoubleSide;
 face(shade,mat,[...a,...b,...c,...d],[0,2,1,0,3,2]);
 if(r===0&&i%2===0){const f=L(u+.02,.045),e=L(u+.02,-.05-rand()*.07);cyl(shade,mat,e,f,.012,.018,4);}
 }}
 cyl(shade,M.rush,[-.87,3.66,0],[.87,3.66,0],.088,.08,9);bake(shade);tagCut(shade,'roof');
 // Café furniture: slats and slender bent-metal frames leave the model readable at zoom.
 const table=sub(yard,'Круглий стіл для зустрічей',3,0,19);
 cyl(table,M.hardwood,[0,.82,0],[0,.88,0],.86,.87,22);cyl(table,M.wood,[0,.875,0],[0,.918,0],.85,.85,22);
 for(let i=-3;i<=3;i++){const x=i*.21;const len=Math.sqrt(.845*.845-x*x)*2;block(table,M.oak,x,.919,0,.017,.007,len);}
 for(const s of [-1,1])for(const t of [-1,1])cyl(table,M.edge,[s*.70,.04,t*.45],[s*.38,.84,t*.24],.042,.05,7);
 for(let i=0;i<3;i++){const x=.37*Math.cos(i*TAU/3+.7),z=.37*Math.sin(i*TAU/3+.7);
 cyl(table,[M.white,M.mint,M.terra][i],[x,.922,z],[x,1.08,z],.065,.082,12);cyl(table,M.coal,[x,1.082,z],[x,1.084,z],.065);}
 // Open meeting notebook at near edge, with bowed pages and engraved binding.
 block(table,M.mint,0,.934,-.55,.47,.026,.26);
 for(const sign of [-1,1]){
  const cx=sign*.113;
  face(table,M.cream,[cx-.106,.949,-.664,cx+.106,.954,-.664,cx+.106,.956,-.435,cx-.106,.953,-.435],[0,2,1,0,3,2]);
  for(let n=0;n<7;n++)block(table,M.gravel,cx,.955,-.647+n*.027,.169,.003,.004);
 }
 rod(table,M.dark,[[.01,.958,-.675],[.01,.958,-.429]],.007,true);
 rod(table,M.red,[[.252,.958,-.66],[.255,.958,-.51]],.009);rod(table,M.steel,[[.255,.958,-.51],[.255,.958,-.49]],.004);
 anchors(table,['work','read','check','type','sit'],[-.112,.970,-.587],[.112,.970,-.587],[0,1,0],[0,1,0]);
 anchors(table,['reach'],undefined,[.253,.965,-.575],undefined,[0,1,0]);
 bake(table);reg(table,'yard-palapa','Зустріч під палапою','Влаштувати коротку нараду',[3,0,17.92],'desk');
 const chairP=([x,z,a],i)=>{const s=sub(yard,'Плетений садовий стілець',x,0,z);s.rotation.y=a;
 for(const xx of [-.25,.25])for(const zz of [-.24,.24])cyl(s,M.hardwood,[xx*1.14,.03,zz*1.19],[xx,.47,zz],.027,.036,7);
 for(let j=0;j<7;j++)block(s,j%2?M.rush:M.straw,-.24+j*.08,.465,0,.070,.047,.51);
 for(const xx of [-.26,.26])cyl(s,M.oak,[xx,.45,.21],[xx,1.02,.37],.037);
 for(let j=0;j<3;j++){const h=.69+j*.116,b=block(s,j%2?M.rush:M.straw,0,h,.24+(h-.45)*.26,.49,.09,.056);b.rotation.x=.25;}
 // Bent wicker arm structures have brushed timber grip caps and real weave.
 for(const x of [-.31,.31]){
  rod(s,M.oak,[[x,.48,-.17],[x,.66,-.16],[x,.70,.13],[x,.73,.27],[x,.93,.35]],.033,true);
  block(s,M.hardwood,x,.705,.015,.097,.04,.37);
 }
 for(let i=0;i<10;i++){const x=-.229+i*.05;rod(s,M.rush,[[x,.59,.229],[x,.79,.305],[x,.995,.368]],.014,true);}
 anchors(s,['reach','read','check','sit'],[.31,.742,.015],[-.31,.742,.015],[0,1,0],[0,1,0]);
 s.userData.hqSeatHeight=.489;s.userData.hqSeatPoint=[0,.489,0];s.userData.hqSeatYaw=Math.PI;
 bake(s);const v=new T.Vector3(0,0,-.46).applyAxisAngle(new T.Vector3(0,1,0),a);
 // approach from the outside so a seated avatar never intersects the table.
 reg(s,'palapa-seat-'+i,'Стілець за столом '+(i+1),'Сісти під палапою',[x-v.x,0,z-v.z],'seat');};
 [[1.82,19,-Math.PI/2],[4.18,19,Math.PI/2],[3,20.18,0]].forEach(chairP);
 const grill=sub(yard,'Дворове барбекю',5.9,0,19.5);
 const patio=sub(grill,'Жаростійкий майданчик');organicPatch(patio,M.grout,0,0,.80,.70,.021,1.5,26);organicPatch(patio,M.cream,0,0,.75,.66,.033,1.2,26);bake(patio);
 const sideShelf=sub(grill,'Робоча поличка BBQ',.68,0,.06);cyl(sideShelf,M.steel,[.12,.10,0],[.12,.80,0],.035);
 block(sideShelf,M.hardwood,0,.80,0,.40,.054,.57);for(let i=0;i<4;i++)block(sideShelf,M.wood,0,.832,-.20+i*.134,.39,.028,.125);
 ell(sideShelf,M.terra,0,.889,.14,.103,.057,.10);rod(sideShelf,M.steel,[[-.095,.865,-.17],[.06,.866,-.18],[.15,.866,-.22]],.014);
 bake(sideShelf);
 for(const a of [-.7,.7,Math.PI]){const xx=.36*Math.sin(a),zz=.34*Math.cos(a);
 cyl(grill,M.edge,[xx,.73,zz],[xx*1.25,.10,zz*1.28],.036,.025);}
 const bowl=mesh(grill,new T.SphereGeometry(.47,20,10,0,TAU,Math.PI/2,Math.PI/2),M.dark,0,.98,0);
 ring(grill,M.steel,0,.984,0,.473,.025,Math.PI/2);
 for(let i=-4;i<=4;i++){const x=i*.085,l=Math.sqrt(.44*.44-x*x);cyl(grill,M.steel,[x,.985,-l],[x,.985,l],.010);}
 for(let i=0;i<10;i++){const a=i*2.39,r=.06+(i%3)*.07;ell(grill,i%4?M.coal:M.amber,r*Math.cos(a),.89,r*Math.sin(a),.085,.06,.085);}
 fx.lid=sub(grill,'Шарнір кришки гриля',0,.984,.40);const lid=mesh(fx.lid,new T.SphereGeometry(.47,19,9,0,TAU,0,Math.PI/2),M.terra,0,.266,-.01);lid.rotation.x=1.02;
 rod(fx.lid,M.rubber,[[-.12,.476,.25],[-.12,.536,.31],[.12,.536,.31],[.12,.476,.25]],.026);
 // Grill's front remains reachable from the dry route. A real heatproof
 // front rail, skewered vegetables and spatula carry the cook contacts.
 rod(grill,M.edge,[[.00,.966,-.462],[.00,1.145,-.70],[.18,1.145,-.70],[.18,.966,-.45]],.021,true);
 rod(grill,M.hardwood,[[.025,1.145,-.70],[.155,1.145,-.70]],.031);
 rod(grill,M.steel,[[-.18,1.074,-.51],[-.125,1.028,-.32],[-.09,1.008,-.15]],.012,true);
 cyl(grill,M.hardwood,[-.18,1.084,-.54],[-.224,1.109,-.70],.029,.027,10);
 face(grill,M.steel,[-.12,1.009,-.15,.027,1.009,-.12,.045,1.009,.095,-.12,1.009,.090],[0,2,1,0,3,2]);
 for(let s=0;s<3;s++){
  const x=-.23+s*.21;
  rod(grill,M.wood,[[x,1.005,-.405],[x,1.005,.354]],.008,true);
  for(let n=0;n<4;n++){const z=-.21+n*.115;const v=ell(grill,n%3===0?M.red:n%3===1?M.olive:M.cream,x,1.038,z,.075,.039,.043);v.rotation.y=(n*.48+s*.24);}
 }
 anchors(grill,['cook','work','repair','reach'],[-.20,1.111,-.625],[.09,1.163,-.70],[0,1,0],[0,1,0]);
 bake(fx.lid);bake(grill);
 reg(grill,'yard-grill','Гриль','Перевернути овочі на решітці',[5.7,0,18.65],'appliance');
 const planted=sub(yard,'Сад • прогріті сонцем рослини');
 // Low wooden boundary fencing with irregular, sawn pointed pickets and screwheads.
 const fenceRun=(x1,z1,x2,z2)=>{const dx=x2-x1,dz=z2-z1,len=Math.hypot(dx,dz),ang=-Math.atan2(dz,dx),line=sub(yard,'Низький паркан',x1,0,z1);line.rotation.y=ang;
 for(const h of [.31,.79])block(line,M.hardwood,len/2,h,0,len,.085,.075);
 const n=Math.floor(len/.31);for(let i=0;i<=n;i++){const x=i*len/n,h=1+rand()*.11;
 block(line,i%4===0?M.wood:M.oak,x,h/2,.055,.23,h,.065);const peak=mesh(line,new T.ConeGeometry(.15,.16,4),i%4===0?M.wood:M.oak,x,h+.065,.055);peak.rotation.y=Math.PI/4;peak.scale.z=.31;}
 for(let i=0;i<=Math.ceil(len/2.5);i++){const x=Math.min(len,i*2.5);block(line,M.hardwood,x,.56,0,.13,1.18,.13);}
 bake(line);};
 fenceRun(-5.3,25.25,20,25.25);fenceRun(20,25.25,20,11.8);fenceRun(-5.3,25.25,-5.3,10.3);
 // Rounded living crowns. Intricate leaves alternate among flowing branch tips,
 // never the faceted geometric balls of the old diorama.
 const C=n=>new T.Color(palette[n]??n);
 function leafBlade(p,x,y,z,len,width,heading,tilt,color){
  const dx=Math.cos(heading),dz=Math.sin(heading),sx=-dz*width,sz=dx*width;
  const g=new T.BufferGeometry(),ps=[x,y,z,x+dx*len*.49+sx,y+tilt*.53,z+dz*len*.49+sz,x+dx*len,y+tilt,z+dz*len,x+dx*len*.49-sx,y+tilt*.53,z+dz*len*.49-sz,x+dx*len*.48,y+tilt*.53+.027,z+dz*len*.48];
  const colors=[];for(let v=0;v<5;v++){const f=[.66,.94,1,.80,.88][v];colors.push(color.r*f,color.g*f,color.b*f);}
  g.setAttribute('position',new T.Float32BufferAttribute(ps,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex([0,1,4,1,2,4,2,3,4,3,0,4]);g.computeVertexNormals();mesh(p,g,M.grass);
 }
 function tree(x,z,h,s,light,phase=0){
  const base=[x,.001,z],split=[x+s*.12,h*.43,z+s*.11],tip=[x+s*.25,h*.88,z-s*.18];rod(planted,M.bark,[base,[x-.09*s,h*.22,z],split,tip],.108*s,true);
  for(let i=0;i<3;i++){const a=i*TAU/3+.9;cyl(planted,M.bark,[x+Math.cos(a)*.56*s,.015,z+Math.sin(a)*.56*s],[x,.25*s,z],.022*s,.115*s,7);}
  lush(planted,M.leaf,x+s*.16,h,z-.14*s,1.28*s,.95*s,1.07*s,C(light?0x749c52:0x507c4c),phase);
  for(let n=0;n<7;n++){const a=n*2.399+rand()*.32,dist=(.62+rand()*.37)*s,hei=h*(.72+rand()*.19);
   const bx=x+Math.sin(a)*dist,bz=z+Math.cos(a)*dist;
   const mid=[x+Math.sin(a)*.5*s,h*(.56+.06*(n%3)),z+Math.cos(a)*.50*s];cyl(planted,M.bark,split,mid,.066*s,.042*s,8);cyl(planted,M.bark,mid,[bx,hei,bz],.052*s,.013*s,7);
   const green=C(light?[0x719b52,0x69914c,0x87a65b][n%3]:[0x4e804f,0x567b4b,0x739055][n%3]);
   lush(planted,M.leaf,bx,hei+.33*s,bz,.83*s,(.61+rand()*.26)*s,.75*s,green,phase+n*.91,14,9);
   for(let j=0;j<5;j++){const q=a+j*.87;leafBlade(planted,bx+Math.cos(q)*.61*s,hei+.33*s+Math.sin(j*.7)*.30*s,bz+Math.sin(q)*.61*s,.25*s,.092*s,q,(j%2-.25)*.21*s,green);}
  }
 }
 tree(-3.78,22.64,3.55,1.25,false,2);tree(18.47,23.80,4.05,1.33,true,5);
 tree(1,23.98,3.13,.97,true,8);
 // Garden shrubs sit in layered masses; blooms are flowers with individually shaped petal cups.
 const blossom=(x,y,z,s,color)=>{for(let j=0;j<5;j++){
 const a=j*TAU/5,dx=Math.cos(a)*s,dz=Math.sin(a)*s,px=-dz, pz=dx;
 // A cupped petal is a small curved surface, not a row of spherical petals.
 const pts=[[0,.006,0],[.04,.012,-.037],[.09,.025,-.042],[.122,.034,0],[.09,.025,.042],[.04,.012,.037],[.066,.003,0]];
 color.side=T.DoubleSide;const geom=pts.flatMap(([l,h,w])=>[x+l*dx+w*px,y+h*s,z+l*dz+w*pz]);
 face(planted,color,geom,[0,1,6,1,2,6,2,3,6,3,4,6,4,5,6,5,0,6]);}
 ell(planted,M.chalk,x,y+.027*s,z,.025*s,.020*s,.025*s);};
 function shrub(x,z,s,mode=0){
  const green=C(mode===1?0x80a967:mode===2?0x91aa89:mode===3?0x557c56:0x709a62);
  lush(planted,M.leaf,x,.43*s,z,.62*s,.46*s,.5*s,green,rand()*6,14,9);
  for(let i=0;i<5;i++){const a=i*TAU/5+rand()*.34;const rad=(.33+rand()*.11)*s;
   const xx=x+Math.cos(a)*rad,zz=z+Math.sin(a)*rad,yy=(.26+rand()*.16)*s;
   lush(planted,M.leaf,xx,yy,zz,.41*s,.35*s,.37*s,green,rand()*9,12,8);
   for(let j=0;j<3;j++){const q=a+j*.95;leafBlade(planted,xx+Math.cos(q)*.26*s,yy+.23*s,zz+Math.sin(q)*.26*s,.20*s,.067*s,q,.09*s,green);}
   if(mode!==3){const bx=xx+Math.cos(a)*.12*s,bz=zz+Math.sin(a)*.12*s,h=yy+.38*s;
    cyl(planted,M.olive,[xx,yy-.24*s,zz],[bx,h,bz],.009*s,.005*s,5);
    blossom(bx,h,bz,.84*s,mode===1?M.bloomA:mode===2?M.bloomC:M.bloomB);
   }
  }
 }
 [[-4.1,18,1.05,2],[-3.4,16.9,.75,1],[-2.6,23.6,1.08,0],[-.7,24.15,.85,1],[2.6,24.32,1.03,0],[4.4,24.13,.75,3],[6.05,24.23,.86,1],[7.2,23.8,1.04,3],[8.6,24.3,.77,0],[10.1,24.4,.85,2],[13.2,24.42,.97,0],[15.0,24.2,.83,1],[17.9,13.3,.79,0],[19,15.2,1.01,2],[18.9,18.7,1.12,3],[18.6,22,1.0,1],[1.25,-2.1,.79,1],[14.5,-1.7,.80,0]].forEach(p=>shrub(...p));
 // Blade geometry bends individually and alternates height/color. Tufts and gravel
 // are concentrated along the mulched borders, away from walks.
 for(let i=0;i<196;i++){const west=i%3===0,x=west?-4.1+rand()*1.25:1.6+rand()*17.4,z=west?13.6+rand()*9.55:23.1+rand()*1.20,s=.76+rand()*.55;const green=C(i%4===0?0xb0ba77:i%3===0?0x8fa46b:0x6a8f4e);
 for(let j=0;j<5;j++)leafBlade(planted,x,.007,z,.07*s+rand()*.15*s,.013+.012*rand(),rand()*TAU,.10*s+rand()*.23*s,green);}
 bake(planted);
 const hose=sub(yard,'Садовий кран',-.78,0,13.46);
 cyl(hose,M.steel,[0,.02,0],[0,1.16,0],.049);rod(hose,M.steel,[[0,1.12,0],[.20,1.12,0],[.40,1.12,0],[.45,1.01,0]],.04);
 cyl(hose,M.steel,[.31,1.12,0],[.31,1.219,0],.033,.033,10); const handle=ring(hose,M.red, .31,1.219,0,.098,.019,Math.PI/2);for(let i=0;i<3;i++){const a=i*TAU/3;rod(hose,M.red,[[ .31,1.219,0],[ .31+Math.cos(a)*.09,1.219,Math.sin(a)*.09]],.014);}
 for(let i=0;i<3;i++){const coil=ring(hose,M.pine,.15,.09+i*.048,.43,.33,.023,Math.PI/2);coil.scale.x=1.2;coil.rotation.z=i*.22;}
 fx.stream=sub(hose,'Струмінь');const streamMat=material('sky',{transparent:true,opacity:.72,roughness:.27});
 for(let i=0;i<5;i++){const drop=ell(fx.stream,streamMat,.447,1.01-i*.093,.008*(i%2),.016+.002*i,.032+.004*i,.017);drop.userData.offset=i;}fx.stream.visible=false;
 // Metal faucet collars, spigot threads and a ceramic knob are modeled separately.
 for(const y of [.29,1.12])cyl(hose,M.edge,[0,y-.027,0],[0,y+.027,0],.070,.066,12);
 cyl(hose,M.steel,[.425,1.037,0],[.45,.998,0],.053,.049,12);
 for(let i=0;i<3;i++)ring(hose,M.edge,.45,.994-i*.012,0,.041,.005,Math.PI/2);
 // Right palm can turn the valve, left keeps the fixed nozzle steady.
 anchors(hose,['wash','work','reach','check'],[.44,1.028,0],[.406,1.219,0],[1,0,0],[0,1,0]);
 bake(hose);reg(hose,'yard-hose','Садовий кран','Полити трави на терасі',[.05,0,13.50],'appliance');
 const lights=sub(yard,'Ретро-гірлянда між палапою й терасою');
 const line=[];for(let i=0;i<17;i++){const f=i/16;line.push([1.27+4.12*f,2.34+.42*f-.54*Math.sin(Math.PI*f),17.41-5.01*f]);}
 // Downward lanterns, low bollards and subtle amber pools create an evening
 // gathering spot without heavy shadow-casting point lights on mobile.
 for(const [x,z] of [[.28,15.6],[5.01,15.79],[6.98,17.92],[6.99,21.88],[10.55,22.05],[16.77,14.12],[17.0,22.07]]){
  cyl(lights,M.hardwood,[x,-.02,z],[x,.465,z],.067,.056,11);
  cyl(lights,M.lamp,[x,.42,z],[x,.554,z],.055,.052,11);
  cyl(lights,M.dark,[x,.555,z],[x,.600,z],.077,.040,11);
  for(const a of [0,TAU/3,TAU*2/3])cyl(lights,M.edge,[x+.056*Math.cos(a),.432,z+.056*Math.sin(a)],[x+.056*Math.cos(a),.564,z+.056*Math.sin(a)],.010,.010,6);
 }
 for(const [x,z] of [[-4.88,.16],[-.19,.16],[2.63,12.12],[13.8,12.12]]){
  block(lights,M.dark,x,2.25,z,.22,.33,.13);block(lights,M.lamp,x,2.23,z+.063,.16,.22,.019);block(lights,M.dark,x,2.43,z+.04,.26,.06,.22);
 }
 rod(lights,M.rubber,line,.012,true);for(let i=1;i<16;i+=2){const [x,y,z]=line[i];cyl(lights,M.dark,[x,y,z],[x,y-.08,z],.025);ell(lights,M.lamp,x,y-.131,z,.047,.069,.047,1);}bake(lights);
 yard.userData.yardAnimation={water:waterMat,light:M.led};motions.set(yard,{fx,active:new Map(),lastTime:0});yard.userData.featureCount=fixtures.length;yard.userData.poolBounds=[8,16,16,20];
 return yard;
}
// Called by the simulation when the resident reaches the fixture; no real-job mutation.
export function playYardAction(group,id){
 const st=motions.get(group);if(!st)return false;if(id==='garage-gate')return st.fx.gate.userData.onUse();const durations={'garage-anton':3,'garage-tools':3.7,'yard-pool':2.8,'yard-grill':3.55,'yard-hose':4.2,'yard-tea':3.25};
 if(!durations[id])return false;st.active.set(id,{start:null,duration:durations[id]});return true;
}
export function openDoor(group,id="garage-gate"){const st=motions.get(group);return id==="garage-gate"&&!!st?.fx.gate.userData.openDoor();}
export function closeDoor(group,id="garage-gate"){const st=motions.get(group);return id==="garage-gate"&&!!st?.fx.gate.userData.closeDoor();}
export function updateYard(group,time,dt){
 const a=group?.userData?.yardAnimation,st=motions.get(group);if(!a||!Number.isFinite(time)||!st)return;
 a.water.uniforms.time.value=time%10000;a.water.uniforms.swell.value=-1;a.light.emissiveIntensity=.68+.45*(.5+.5*Math.sin(time*5.7))+.22*(Math.sin(time*9.3)>.81?1:0);
 const fx=st.fx;const delta=Math.min(.1,Math.max(0,Number.isFinite(dt)?dt:time-st.lastTime));const aGate=fx.gateState;
 if(Math.abs(aGate.value-aGate.target)>.0001){const move=(aGate.target-aGate.value);aGate.value+=Math.sign(move)*Math.min(Math.abs(move),delta*.58);fx.gatePose(aGate.value);}
 for(let i=0;i<fx.rackLEDs.length;i++){const f=0.5+0.5*Math.sin(time*(3.3+i*1.23)+i*2.1);fx.rackLEDs[i].emissiveIntensity=.20+.8*f+.66*(Math.sin(time*(8.4+i*.7)+i*1.4)>.73?1:0);}
 for(let i=0;i<fx.screenBars.length;i++){const o=fx.screenBars[i];o.scale.y=.035+.071*(.5+.5*Math.sin(time*(2.5+i*.86)+i*.8));}
 fx.drawer.position.z=0;fx.lid.rotation.x=0;fx.stream.visible=false;fx.mug.position.y=1.04;fx.mug.rotation.z=0;
 for(const [id,p] of st.active){
 if(p.start===null||p.start>time)p.start=time;const elapsed=time-p.start;
 if(elapsed>=p.duration){st.active.delete(id);continue;}const e=elapsed/p.duration;
 // The movement has a hold between opening and closing instead of one sine wobble.
 const rising=Math.min(1,e/.24),falling=Math.min(1,(1-e)/.28),t=Math.min(rising,falling),f=t*t*(3-2*t);
 if(id==='garage-tools')fx.drawer.position.z=-.145*f;
 if(id==='garage-anton'){a.light.emissiveIntensity=1.3+1.05*(.5+.5*Math.cos(elapsed*13.9))*f;for(let i=0;i<fx.rackLEDs.length;i++)fx.rackLEDs[i].emissiveIntensity+=1.1*f*(.5+.5*Math.cos(elapsed*13.9+i*.73));}
 if(id==='yard-grill')fx.lid.rotation.x=.55*f;
 if(id==='yard-pool')a.water.uniforms.swell.value=elapsed;
 if(id==='yard-tea'){fx.mug.position.y=1.04+.18*f;fx.mug.rotation.z=.40*f*Math.sin(e*Math.PI);}
 if(id==='yard-hose'){fx.stream.visible=e>.08&&e<.93;for(const drop of fx.stream.children){const v=(drop.userData.offset/5+elapsed*1.35)%1;drop.position.set(.45+.07*v,1.01-.92*v*v,.018*Math.sin(v*6));}}
 }st.lastTime=time;
}
