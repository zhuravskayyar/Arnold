// Arnold HQ V12 — original expressive, continuously skinned life-sim residents.
// A single weighted sleeve/trouser surface crosses each joint. Bone angles are
// layered with independent facial/hand motion; no external assets or textures.
import * as T from './arnold-three.js';
const PI=Math.PI,TAU=2*PI,sin=Math.sin,cos=Math.cos,clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),lerp=(a,b,t)=>a+(b-a)*t,smooth=t=>t*t*(3-2*t);
const P={
 arnold:{name:'Нестор',scale:1.04,width:1.10,belly:1.27,face:1.065,jaw:1.14,chin:.94,fore:1.05,eye:1.00,skin:'#cf936d',cheek:'#bd765c',hair:'#503127',hi:'#896149',iris:'#6e4b34',coat:'#ac5836',edge:'#e7b487',shirt:'#e9d8b8',pants:'#3a4750',shoe:'#57382c',cut:'mentor',stride:1.04,pace:.91,gesture:1.28},
 leia:{name:'Лінь Вей',scale:1.01,width:.89,belly:.90,face:.965,jaw:.92,chin:.98,fore:1.07,eye:.93,skin:'#d6a17d',cheek:'#c28d73',hair:'#292936',hi:'#53515c',iris:'#35313e',coat:'#39698b',edge:'#91c3cd',shirt:'#eee6cc',pants:'#343e50',shoe:'#6d4e39',cut:'executive',stride:1.06,pace:1.00,gesture:.88},
 bit:{name:'Самір',scale:1.022,width:1.015,belly:1.01,face:1.01,jaw:1.02,chin:1.04,fore:.96,eye:1.09,skin:'#b77e56',cheek:'#a66e51',hair:'#392926',hi:'#72503e',iris:'#543b27',coat:'#73aa98',edge:'#d0dfb8',shirt:'#f6dfbe',pants:'#354552',shoe:'#bb8b55',cut:'casual',stride:1.15,pace:1.11,gesture:1.13},
 noks:{name:'Оскар «Нуль»',scale:1.075,width:1.00,belly:.96,face:.94,jaw:1.06,chin:1.10,fore:1.03,eye:1.01,skin:'#e3bba6',cheek:'#d4998c',hair:'#29262d',hi:'#54505d',iris:'#627960',coat:'#353943',edge:'#727580',shirt:'#292832',pants:'#292e3a',shoe:'#38333b',cut:'hood',stride:.92,pace:.87,gesture:.74},
 taras:{name:'Даніель',scale:1.005,width:.84,belly:.91,face:.97,jaw:.80,chin:1.06,fore:1.08,eye:1.18,skin:'#d7a17c',cheek:'#c7866a',hair:'#67402e',hi:'#a57248',iris:'#63837b',coat:'#bd985b',edge:'#e6ca8c',shirt:'#557f86',pants:'#434b5b',shoe:'#76563f',cut:'cardigan',stride:.87,pace:1.17,gesture:1.05},
 mira:{name:'Мая',scale:.99,width:.89,belly:.87,face:1.005,jaw:.82,chin:.90,fore:1.02,eye:1.19,skin:'#ae7759',cheek:'#b48169',hair:'#412b3a',hi:'#8e586d',iris:'#56443b',coat:'#865982',edge:'#e1ae73',shirt:'#edcb8e',pants:'#315460',shoe:'#c17558',cut:'creative',stride:.86,pace:1.05,gesture:1.26},
 sova:{name:'Іво',scale:1.01,width:1.06,belly:1.13,face:1.09,jaw:1.06,chin:.96,fore:.97,eye:.98,skin:'#c99d87',cheek:'#bb8877',hair:'#6c6561',hi:'#c6b5a5',iris:'#827449',coat:'#5f8689',edge:'#d9b789',shirt:'#e8d9bc',pants:'#665f59',shoe:'#504541',cut:'knit',stride:.79,pace:.86,gesture:.82}
};
const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.92,metalness:0});
const cCache=new Map(),templates=new Map(),ball=new T.SphereGeometry(1,12,8),tinyBall=new T.SphereGeometry(1,8,5);
const V=new T.Vector3(),Q=new T.Quaternion(),E=new T.Euler(),M=new T.Matrix4(),N=new T.Matrix3(),SZ=new T.Vector3(),TR=new T.Vector3();
const color=c=>{if(c?.isColor)return c;if(!cCache.has(c))cCache.set(c,new T.Color(c));return cCache.get(c)};
function group(par,name,x=0,y=0,z=0,isBone=false){const n=isBone?new T.Bone():new T.Group();n.name=name;n.position.set(x,y,z);par?.add(n);return n}
function geometry(ps,ix,normals=null,cs=null){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(ps,3));g.setIndex(ix);if(normals)g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));else g.computeVertexNormals();if(cs)g.setAttribute('color',new T.Float32BufferAttribute(cs,3));return g;}
function skinRows(rows,n=18,coords=null){
 const ps=[],ix=[],cs=[];
 for(let j=0;j<rows.length;j++)for(let i=0;i<n;i++){
  const [y,rx,rz,zc=0,xc=0,co='#fff']=rows[j],a=i/n*TAU;
  const xyz=coords?coords(rows[j],a,j):[xc+sin(a)*rx,y,zc+cos(a)*rz];ps.push(...xyz);const cc=color(co);cs.push(cc.r,cc.g,cc.b);
 }
 for(let j=1;j<rows.length;j++)for(let i=0;i<n;i++){const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;ix.push(a,b,a+n,b,b+n,a+n)}
 for(let i=1;i<n-1;i++){ix.push(0,i+1,i,(rows.length-1)*n,(rows.length-1)*n+i,(rows.length-1)*n+i+1)}
 return geometry(ps,ix,null,cs)
}
class Batch{
 constructor(){this.ps=[];this.ns=[];this.cs=[];this.is=[]}
 add(g,c,x=0,y=0,z=0,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0){
  Q.setFromEuler(E.set(rx,ry,rz));M.compose(TR.set(x,y,z),Q,SZ.set(sx,sy,sz));N.getNormalMatrix(M);
  const a=g.attributes.position,b=g.attributes.normal,k=this.ps.length/3,colour=c?color(c):null;
  for(let i=0;i<a.count;i++){V.fromBufferAttribute(a,i).applyMatrix4(M);this.ps.push(V.x,V.y,V.z);V.fromBufferAttribute(b,i).applyMatrix3(N).normalize();this.ns.push(V.x,V.y,V.z);if(colour)this.cs.push(colour.r,colour.g,colour.b);else {V.fromBufferAttribute(g.attributes.color,i);this.cs.push(V.x,V.y,V.z)}}
  const index=g.index;for(let i=0;i<(index?index.count:a.count);i++)this.is.push(k+(index?index.getX(i):i));return this
 }
 oval(c,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,small=false){return this.add(small?tinyBall:ball,c,x,y,z,sx,sy,sz,rx,ry,rz)}
 profile(c,rows,n=18){return this.add(skinRows(rows,n),c)}
 // A single curved tip-to-tip surface, not a row of spheres. The frame lies
 // perpendicular to the hair/cord path and has a tunable flattened aspect.
 tube(c,points,width=.006,depth=1,segments=8){
  const ps=[],ix=[],curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)));const count=Math.max(6,(points.length-1)*(typeof width==='function'?3:points.length>6?1:2));
  for(let j=0;j<=count;j++){const t=j/count,p=curve.getPoint(t),tg=curve.getTangent(t).normalize(),side=new T.Vector3(tg.y,-tg.x,0);if(side.lengthSq()<.001)side.set(1,0,0);side.normalize();const up=new T.Vector3().crossVectors(tg,side).normalize();const w=typeof width==='function'?width(t):width;
   for(let k=0;k<segments;k++){const a=k/segments*TAU;ps.push(p.x+w*(side.x*cos(a)+depth*up.x*sin(a)),p.y+w*(side.y*cos(a)+depth*up.y*sin(a)),p.z+w*(side.z*cos(a)+depth*up.z*sin(a)))}}
  for(let j=1;j<=count;j++)for(let i=0;i<segments;i++){const a=(j-1)*segments+i,b=(j-1)*segments+(i+1)%segments;ix.push(a,b,a+segments,b,b+segments,a+segments)}
  const g=geometry(ps,ix);return this.add(g,c)
 }
 face(c,pts){const a=[],ix=[];for(let i=1;i<pts.length-1;i++){const f=pts[0],g=pts[i],h=pts[i+1],front=(g[0]-f[0])*(h[1]-f[1])-(h[0]-f[0])*(g[1]-f[1]);a.push(...f,...g,...h);const k=i*3-3;ix.push(...(front>=0?[k,k+1,k+2]:[k,k+2,k+1]))}return this.add(geometry(a,ix),c)}
 finish(n,key){if(!this.ps.length)return;let g=key?templates.get(key):null;if(!g){g=geometry(this.ps,this.is,this.ns,this.cs);g.computeBoundingSphere();if(key)templates.set(key,g)}const mesh=new T.Mesh(g,material);mesh.name=n.name+'•mesh';n.add(mesh);return mesh}
}
function build(id,d){
 const root=group(null,d.name),hips=group(root,'pelvis',0,.776,0,true),spine=group(hips,'thorax',0,.073,0,true),head=group(spine,'head',0,.407,0,true);
 root.scale.setScalar(d.scale);
 const paint=(n,fn)=>{const key=id+':'+n.name;let g=templates.get(key);if(g){const a=new T.Mesh(g,material);a.name=n.name+'•mesh';n.add(a);return a}const b=new Batch();fn(b);return b.finish(n,key)};
 const arm=[],leg=[],w=d.width,half=.167*w,beltY=.073,leg1=.346,leg2=.339,sole=.091;
 const torsoRows=[[-.044,.149*w,.099*d.belly,.002],[-.016,.158*w,.105*d.belly,.003],[.034,.160*w,.11*d.belly,.005],[.096,.146*w,.106*d.belly,.003],[.165,(id==='mira'?.13:.158)*w,.096*d.belly,0],[.23,(id==='mira'?.173:.179)*w,.118*d.belly,.003],[.275,.18*w,.11,.001],[.315,.17*w,.092,-.002],[.352,.109*w,.074,-.005],[.369,.067,.061,-.006],[.382,.052,.054,-.005]];
 // Turn the collar/body surface into a tailored shape; clothing overlays are
 // projected onto the actual surface to avoid a polygonal box-like bib.
 const torsoAt=y=>{let i=torsoRows.findIndex(r=>r[0]>=y);if(i<1)i=i===0?1:torsoRows.length-1;const l=torsoRows[i-1],r=torsoRows[i];const t=clamp((y-l[0])/(r[0]-l[0]),0,1);return [lerp(l[1],r[1],t),lerp(l[2],r[2],t),lerp(l[3],r[3],t)]};
 const getTorso=(x,y)=>{const [rx,rz,zc]=torsoAt(y);return zc+Math.sqrt(clamp(1-(x/rx)**2,.007,1))*rz};
 paint(spine,b=>{
  b.profile(d.coat,torsoRows,24);
  b.profile(d.skin,[[.354,.051,.046,-.002],[.379,.053,.05,-.001],[.407,.055,.052,.001],[.435,.071,.061,.003]],20);
  const patch=(c,rows,off=.003)=>{const pp=[];for(let i=1;i<rows.length;i++){const a=rows[i-1],z=rows[i],steps=Math.max(1,Math.ceil(Math.abs(z[0]-a[0])/.020));for(let j=0;j<steps;j++)pp.push(a.map((x,k)=>lerp(x,z[k],j/steps)))}pp.push(rows.at(-1));for(let i=1;i<pp.length;i++)for(let j=0;j<4;j++){let pts=[];for(const [row,col] of [[i-1,j],[i-1,j+1],[i,j+1],[i,j]]){const [y,l,r]=pp[row],x=l+(r-l)*col/4;pts.push([x,y,getTorso(x,y)+off+.004])}b.face(c,pts)}};
  const seam=(c,arr,wd=.0025)=>{const pts=[];for(let i=1;i<arr.length;i++){const a=arr[i-1],z=arr[i],n=Math.max(2,Math.ceil(Math.hypot(z[0]-a[0],z[1]-a[1])/.022));for(let j=0;j<n;j++)pts.push([lerp(a[0],z[0],j/n),lerp(a[1],z[1],j/n)])}pts.push(arr.at(-1));b.tube(c,pts.map(([x,y])=>{x=clamp(x,-torsoAt(y)[0]*.85,torsoAt(y)[0]*.85);return [x,y,getTorso(x,y)+.004]}),wd,.7)};
  const button=(c,x,y)=>b.oval(c,x,y,getTorso(x,y)+.005,.006,.006,.003,0,0,0,true);
  if(['mentor','executive','creative','cardigan'].includes(d.cut)){
   const cut=d.cut==='executive'?.128:d.cut==='mentor'?.05:.015;
   patch(d.shirt,[[cut,-.009,.012],[.153,-.044,.047],[.25,-.067,.073],[.31,-.077,.074],[.35,-.054,.054],[.365,-.047,.048]],.003);
   for(const k of [-1,1]){
    patch(d.cut==='executive'?'#477b98':d.cut==='cardigan'?'#a5824e':d.edge,[[cut,k*.004,k*.014],[.16,k*.042,k*.051],[.24,k*.059,k*.091],[.263,k*.045,k*.096],[.299,k*.070,k*.126],[.329,k*.067,k*.107],[.356,k*.046,k*.062]],.006);
    seam(d.coat,[[k*.10,.29],[k*.127,.218],[k*.12,.147]],.0023);
    if(d.cut==='mentor'||d.cut==='executive')seam('#534d4a',[[k*.082,.116],[k*.135,.12]],.0045)
   }
   for(const y of [.04,.08,.118])button(d.cut==='mentor'?'#dbac67':d.edge,.01,y);
   if(d.cut==='mentor'){patch('#834739',[[.221,-.002,.002],[.253,-.009,.009],[.322,-.01,.009],[.355,-.014,.016]],.009);seam('#dbb483',[[.081,.249],[.118,.254]],.005)}
   if(d.cut==='executive'){button('#a7d8df',-.104,.258);seam(d.shirt,[[.069,.252],[.108,.257]],.0035)}
   if(d.cut==='cardigan'){seam('#35585d',[[-.053,.348],[-.05,.293],[0,.247],[.047,.294],[.053,.348]],.004);patch('#e5d7b4',[[.209,-.021,.02],[.24,-.021,.02]],.01);seam('#75929b',[[-.01,.224],[.011,.224]],.0024)}
   if(d.cut==='creative'){seam('#bb8e58',[[-.122,.317],[-.064,.235],[.024,.12],[.107,.018]],.009);b.oval('#bd8051',.115,.023,.082,.051,.045,.026,0,0,-.30);b.oval('#d1a063',.119,.043,.107,.041,.013,.008,0,0,-.30)}
  }else if(d.cut==='hood'){
   b.profile('#3b3d48',[[.279,.082,.053,-.075],[.314,.116,.067,-.072],[.357,.101,.063,-.057],[.38,.059,.047,-.044]],20);
   for(const k of [-1,1]){seam(d.edge,[[k*.049,.347],[k*.038,.279],[k*.052,.231]],.0036);seam('#4b4d57',[[k*.108,.087],[k*.088,.135],[k*.056,.158]],.0045)}
   patch('#41444f',[[.052,-.083,.083],[.105,-.095,.095],[.133,-.068,.068]],.004);
  }else if(d.cut==='casual'){
   seam('#9cc8b0',[[0,.337],[0,.254],[0,.161],[0,.044]],.003);
   for(const k of [-1,1])patch(d.shirt,[[.292,k*.04,k*.071],[.33,k*.003,k*.083],[.355,k*.036,k*.055]],.008);
   for(const y of [.10,.17,.24])button('#c4be9e',0,y);
   seam(d.edge,[[.076,.248],[.12,.249],[.12,.198],[.074,.197],[.074,.248]],.003);
  }else{
   patch(d.shirt,[[.305,-.032,.032],[.328,-.065,.065],[.355,-.058,.058],[.368,-.045,.045]],.004);
   for(const y of [.177,.19,.207])seam(d.edge,[[-.134,y],[-.075,y],[0,y],[.075,y],[.134,y]],.003);
  }
  // Fine fabric seams placed on the silhouette at a much smaller dimension
  // than the joint itself; no shoulder epaulets or ball armor.
  for(const k of [-1,1])seam(new T.Color(d.coat).multiplyScalar(.77),[[k*.123,.065],[k*.136,.13],[k*.145,.22]],.002);
 });
 paint(hips,b=>{
  b.profile(d.pants,[[-.094,.139*w,.101],[-.063,.153*w,.108],[-.013,.16*w,.108],[.047,.153*w,.11],[.065,.144*w,.103]],22);
  b.profile('#675140',[[.044,.151*w,.109],[.061,.152*w,.111],[.065,.147*w,.099]],22);
  b.oval(d.edge,.001,.056,.117,.020,.011,.004,0,0,0,true);
  for(const k of [-1,1])b.tube(new T.Color(d.pants).multiplyScalar(.72),[[k*.127*w,.044,.063],[k*.133*w,.002,.071],[k*.111*w,-.037,.086]],.0026,.7);
 });
 const f=d.face,headRows=[[-.013,.045*d.chin,.043,.010],[.004,(id==='arnold'||id==='sova'?.086:.065)*d.chin,.061,.023],[.025,(id==='leia'?.092:id==='noks'?.11:id==='arnold'||id==='sova'?.105:.088)*d.jaw,.079,.018],[.054,.119*d.jaw,.10,.009],[.096,(id==='sova'||id==='arnold'?.148:.137)*d.jaw,.117,.003],[.145,.151,.126,0],[.182,.153,.127,-.003],[.222,.148*d.fore,.126,-.007],[.26,.137*d.fore,.112,-.013],[.296,.113*d.fore,.092,-.017],[.32,.074*d.fore,.07,-.017],[.337,.009,.009,-.017]];
 const surface=(row,a)=>{const [y,rx,rz,zc=0]=row,front=cos(a),x=sin(a)*rx*f;const mid=clamp(front,0,1);const bridge=.019*Math.exp(-(((y-.163)/.047)**2))*Math.exp(-((x/.027)**2))*mid;
  const tip=(.026+(id==='arnold'?.009:id==='leia'?-.003:0))*Math.exp(-(((y-.133)/.018)**2))*Math.exp(-((x/.028)**2))*mid;
  const orbital=.009*Math.exp(-(((y-.197)/.028)**2))*(Math.exp(-(((Math.abs(x)-.060*f)/.031)**2)))*mid;
  const cheek=.005*Math.exp(-(((y-.121)/.025)**2))*Math.exp(-(((Math.abs(x)-.091*f)/.027)**2))*mid;
  return [x,y,zc+rz*front+bridge+tip-orbital+cheek]};
 function faceZ(x,y){let i=headRows.findIndex(r=>r[0]>=y);if(i<1)i=i===0?1:headRows.length-1;const l=headRows[i-1],r=headRows[i],t=clamp((y-l[0])/(r[0]-l[0]),0,1),row=[y,lerp(l[1],r[1],t),lerp(l[2],r[2],t),lerp(l[3],r[3],t)];return surface(row,Math.asin(clamp(x/(row[1]*f),-.99,.99)))[2]}
 paint(head,b=>{
  const rows=[];for(let j=1;j<headRows.length;j++){const a=headRows[j-1],bb=headRows[j];for(let q=0;q<3;q++){const t=q/3;rows.push(a.map((x,i)=>lerp(x,bb[i],t)))}}rows.push(headRows.at(-1));b.add(skinRows(rows,32,surface),d.skin);
  for(const k of [-1,1]){
   b.oval(d.skin,k*.147*f,.137,-.006,.026,.037,.023,0,0,k*.135);
   b.oval(d.cheek,k*.159*f,.137,.007,.010,.022,.008,0,0,k*.10,true);
   const cx=k*.015,yy=.12;b.oval(new T.Color(d.skin).multiplyScalar(.72),cx,yy,faceZ(cx,yy)+.001,.005,.003,.004,.15,k*.1,0,true);
   if(id==='mira'||id==='taras')for(let j=0;j<4;j++){const x=k*(.073+j*.01),y=.125+.004*sin(j*2.7);b.oval(d.cheek,x,y,faceZ(x,y)+.002,.0025,.0025,.0018,0,0,0,true)}
   if(id==='mira')b.tube('#e1b063',[[k*.157,.12,.005],[k*.163,.09,.006],[k*.153,.087,.007],[k*.155,.107,.008]],.004,.9)
  }
  // Continuous sculpted cap with differently shaped forehead line and
  // asymmetric sweep. Front bangs use tapering curved surfaces/soft ridges.
  const n=36,levels=11,ps=[],ix=[],colors=[];
  const base=color(d.hair),hi=color(d.hi);
  const long=id==='noks',bun=id==='mira',curly=id==='taras'||id==='bit';
  for(let j=0;j<=levels;j++){const h=j/levels;
   for(let i=0;i<n;i++){const a=i/n*TAU,front=cos(a),side=sin(a),line=lerp(long?.034:bun?.074:.105,.222+.034*front+(id==='leia'?.022*side:id==='arnold'?.019*side:bun?-.021*side:0),smooth(clamp((front+.10)/.82,0,1)));
    const theta=lerp(Math.acos(clamp((line-.172)/.183,-.93,.98)),.015,h);
    const ridge=1+.027*sin(a*(curly?11:7)+h*4)+.015*cos(a*3+ h*7);
    const x=sin(a)*sin(theta)*.163*f*ridge+.009*(h**1.25)*(id==='leia'?-1:1),y=.172+.181*cos(theta)+.013*sin(h*PI)+(curly?.012*sin(a*8+h*9)*sin(theta):0),z=-.013+cos(a)*sin(theta)*.143*ridge;
    ps.push(x,y,z);const c=base.clone().lerp(hi,.09+.12*Math.max(0,sin(a*6+h*4))+.09*h);colors.push(c.r,c.g,c.b);
   }}
  for(let j=1;j<=levels;j++)for(let i=0;i<n;i++){const a=(j-1)*n+i,bb=(j-1)*n+(i+1)%n;ix.push(a,bb,a+n,bb,bb+n,a+n)}b.add(geometry(ps,ix,null,colors),null);
  const tuft=(co,pts,wide,aspect=.75)=>b.tube(co,pts.map(([x,y,z])=>[x*f,(id==='leia'?.246+(y-.246)*.65:id==='sova'?.246+(y-.246)*.79:y),z]),t=>wide*(.30+.7*sin(PI*t))*(1-.98*t**5),aspect,10);
  if(curly){for(let i=0;i<(id==='bit'?10:15);i++){const a=i*TAU/(id==='bit'?10:15);const h=(id==='bit'?.268:.272)+.013*cos(a*3);tuft(i%4===0?d.hi:d.hair,[[.13*sin(a),h,.10*cos(a)],[.10*sin(a+.38),h+.06,.117*cos(a+.38)],[.061*sin(a+.70),h+.082,.086*cos(a+.70)],[.042*sin(a+.94),h+.06,.068*cos(a+.94)]],id==='bit'?.030:.021,.83)}
   tuft(d.hair,[[-.10,.275,.10],[-.059,.305,.126],[.025,.269,.132],[.061,.235,.12]],.038,.78);
  }else if(long){for(const k of [-1,1])for(let i=0;i<3;i++)tuft(i===1?'#38343e':d.hair,[[k*(.077+i*.019),.31,.014-i*.019],[k*(.112+i*.012),.231,.058-i*.026],[k*(.142+i*.006),.127,.027-i*.039],[k*(.124+i*.018),-.008,-.020-i*.024]],.037,.66)}
   else if(bun){b.oval(d.hair,.044,.32,-.082,.071,.086,.073);for(let i=0;i<3;i++)tuft(i===0?d.hi:d.hair,[[.095,.333,-.035],[.125,.30,.043],[.105,.247,.111],[.025-i*.026,.209-i*.007,.124]],.037,.73);
   tuft(d.hair,[[.110,.276,-.007],[.147,.20,.01],[.148,.109,.016],[.111,.061,.013]],.037,.75);
  }else{const s=id==='leia'?-1:1;for(let i=0;i<4;i++){const off=i*.022;tuft(i===1?d.hi:d.hair,[[s*(.093-i*.029),.293+off*.15,-.061],[s*(.062-i*.04),.350-off*.22,-.008],[s*(-.013-i*.026),.313-off*.42,.071+off*.35],[s*(-.078-i*.013),.251-off*.3,.119-off*.20]],.028+(id==='arnold'?.006:0),.78)}}
  // Beard is a continuous strip over the mandible; mouth remains free and
  // expressive. Oskar's stronger jaw and Nestor's curled moustache differ.
  if(id==='arnold'||id==='noks'){
   const ps=[],ix=[],rows=9,n=17;
   for(let r=0;r<=rows;r++){const t=r/rows;for(let i=0;i<=n;i++){const a=lerp(-1.27,1.27,i/n),edge=.082+.018*Math.abs(sin(a)),low=id==='arnold'?-.040:-.015,y=lerp(low+.025*Math.abs(sin(a)),edge,t),xx=sin(a)*(.088+.041*t)*f,
     z=faceZ(xx,Math.max(y,.008))+.013+.008*cos(a);ps.push(xx,y,z)}}
   for(let r=1;r<=rows;r++)for(let i=0;i<n;i++){const a=(r-1)*(n+1)+i,bb=a+1;ix.push(a,bb,a+n+1,bb,bb+n+1,a+n+1)}
   b.add(geometry(ps,ix),d.hair);for(const k of [-1,1])tuft(d.hair,[[k*.009,.091,.140],[k*.038,.098,.138],[k*.068,.080,.126]],id==='arnold'?.014:.009,.62);
  }
 });
 const faceRig={};const ey=[],brows=[];
 // Each eye has independent whites, iris/pupil gaze, eyelid silhouette, and
 // brow tilt. All are in eye socket coordinates, not glued spheres on cheeks.
 const eyeY=id==='arnold'?.185:id==='noks'?.19:id==='sova'?.183:id==='taras'?.203:.194;
 for(const k of [-1,1]){
  const cx=k*(id==='bit'?.063:id==='leia'?.056:id==='sova'?.063:.060)*f,ez=faceZ(cx,eyeY),y=eyeY,eyeb=group(head,k<0?'eye.L':'eye.R',cx,y,ez+.002);eyeb.rotation.y=k*.24;
  const shell=group(eyeb,'shell'+k);const eyH=id==='arnold'?.83:id==='taras'?1.07:id==='mira'?1.02:1;paint(shell,b=>{b.oval(new T.Color(d.skin).multiplyScalar(.73),0,0,.001,.043*d.eye,.024,.0125);b.oval('#fff2df',0,.001,.006,.038*d.eye,.019*d.eye*eyH,.012,0,0,k*(id==='taras'?-.04:.09));b.tube('#493d3b',[[-.036*d.eye,.006,.009],[-.019,.019,.015],[.012,.020,.016],[.036*d.eye,.009,.011]],.0034,.80)});
  const pupil=group(shell,'gaze'+k,0,.001,.016);paint(pupil,b=>{b.oval(d.iris,0,0,0,.015*d.eye,.017*d.eye,.005,0,0,0,true);b.oval('#252832',0,.001,.004,.0085*d.eye,.0105*d.eye,.003,0,0,0,true);b.oval('#fff8e9',-.005,.007,.0065,.0039,.0041,.0015,0,0,0,true)});
  const brow=group(head,'brow'+k,cx,y+.043,faceZ(cx,y+.043)+.006);brow.rotation.y=k*.18;
  paint(brow,b=>b.tube(d.hair,[[-.034,-.002,-.004],[-.012,.009,.004],[.010,.011,.004],[.034,.001,-.004]],t=>(id==='arnold'?.0072:.006)*(1-.33*Math.abs(t-.5)*2),.89));ey.push({k,shell,pupil});brows.push({k,brow})
 }
 if(id==='sova'||id==='noks')paint(group(head,'spectacles'),b=>{
  const round=id==='sova',wx=round?.044:.047,hy=round?.035:.028;for(const k of [-1,1]){const cx=k*.06*f,arr=[];for(let i=0;i<=20;i++){const a=i*TAU/20,x=cos(a),y=sin(a),shape=round?1:(.85+.22*Math.max(Math.abs(x),Math.abs(y)));arr.push([cx+x*wx*shape,eyeY+y*hy*shape,faceZ(cx,eyeY)+.024-k*x*.013])}b.tube(round?'#987a4e':'#262932',arr,.0037,.86,6);b.tube('#463d3c',[[k*.103,eyeY,.106],[k*.142,eyeY,-.006]],.0035,.8,6)}
  b.tube('#453c38',[[-.018,eyeY+.005,.15],[0,eyeY+.010,.154],[.018,eyeY+.005,.15]],.0037)
 });
 const mouthY=id==='arnold'||id==='noks'?.079:.072;
 const mouth=group(head,'mouth',0,mouthY,faceZ(0,mouthY)+((id==='arnold'||id==='noks')?.036:.015));
 // Animated lip contour, mouth cavity and teeth. Each small mesh follows
 // actual corner/height values, permitting asymmetry/talk letter shapes.
 const mouthParts=[];for(const [name,co] of [['cavity','#552b31'],['upper','#a45f57'],['lower','#c08172'],['teeth','#f4e3cc']]){
  const n=20,positions=new Float32Array((n+1)*2*3),indices=[];
  for(let i=0;i<n;i++){indices.push(i*2,(i+1)*2,i*2+1,(i+1)*2,(i+1)*2+1,i*2+1)}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3));geo.setIndex(indices);const c=color(co);geo.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:(n+1)*2},()=>[c.r,c.g,c.b]).flat(),3));const mesh=new T.Mesh(geo,material);mesh.frustumCulled=false;mesh.name=name;mouth.add(mesh);mouthParts.push({name,mesh,n});
 }
 function setMouth(amount,smile,skew,round){const width=lerp(.037,.024,round),gap=.003+.023*amount;for(const {name,mesh,n} of mouthParts){mesh.visible=name!=='teeth'||amount>.23;const ar=mesh.geometry.attributes.position;for(let i=0;i<=n;i++){const t=i/n,q=lerp(-1,1,t),env=Math.sqrt(Math.max(0,1-q*q)),center=(smile*.019*q*q)+skew*q*.008-.004*env,top=center+gap*.56*env,bot=center-gap*.55*env-.002*env;
    const x=q*width,z=.005-.012*q*q+(name==='cavity'?0:name==='teeth'?.003:.004);let a=bot,b=top;
    if(name==='upper'){a=top;b=top+.0045*env}
    if(name==='lower'){a=bot-.005*env;b=bot}
    if(name==='teeth'){a=top-gap*.31*env;b=top-.001}
    ar.setXYZ(i*2,x,a,z);ar.setXYZ(i*2+1,x,b,z)
   }ar.needsUpdate=true;mesh.geometry.computeVertexNormals()}}
 // Continuous weighted limbs. The same skin geometry crosses elbow/knee
 // positions and uses two adjacent bone transforms near joints. A narrow
 // proximal blend also smooths shoulder seams and connects hip to pelvis.
 const specs=[];
 for(const k of [-1,1]){
  const side=k===1?'R':'L',sh=group(spine,'shoulder.'+side,k*half,.300,0,true),el=group(sh,'elbow.'+side,0,-.212,0,true),wr=group(el,'wrist.'+side,0,-.183,0,true);
  const fingers=group(wr,'fingers.'+side,0,-.052,.008,true),index=group(wr,'index.'+side,-k*.016,-.05,.020,true),thumb=group(wr,'thumb.'+side,-k*.027,-.018,.016,true);
  const short=d.cut==='casual'||d.cut==='creative';
  paint(wr,b=>{b.profile(d.skin,[[-.054,.027,.02,.004],[-.045,.035,.025,.002],[-.018,.033,.026],[-.002,.025,.022],[.011,.022,.021]],16);if(id==='sova'||id==='leia')b.profile('#67635b',[[.003,.026,.023],[.017,.026,.023]],12)});
  paint(fingers,b=>{b.profile(d.skin,[[-.042,.016,.011,.002],[-.034,.022,.014],[.002,.026,.019],[.012,.026,.019]],14);for(let i=0;i<3;i++)b.tube(new T.Color(d.skin).multiplyScalar(.82),[[-.016+i*.014,-.03,.011],[-.017+i*.014,-.009,.02]],.0011,.7,5)});
  paint(index,b=>b.profile(d.skin,[[-.045,.005,.006],[-.038,.008,.008],[.005,.009,.009]],10));
  paint(thumb,b=>b.profile(d.skin,[[-.031,.006,.007],[-.024,.012,.013],[.005,.011,.013]],10));thumb.rotation.z=k*.22;
  const hip=group(hips,'hip.'+side,k*.084,0,0,true),knee=group(hip,'knee.'+side,0,-leg1,0,true),ankle=group(knee,'ankle.'+side,0,-leg2,0,true);
  paint(ankle,b=>{b.profile(d.shoe,[[-.088,.057,.105,.044],[-.071,.063,.113,.043],[-.044,.060,.11,.043],[-.019,.054,.084,.025],[.019,.046,.048,.002],[.033,.041,.041]],20);b.profile('#a3957f',[[-sole,.056,.107,.043],[-.078,.062,.113,.043]],20);for(let i=0;i<3;i++)b.tube(d.edge,[[-.027,-.023+i*.007,.072-i*.015],[0,-.019+i*.007,.077-i*.015],[.027,-.023+i*.007,.072-i*.015]],.0025,.7,6)});
  const slender=id==='mira'?.91:id==='taras'?.88:1,widthArm=w*.4+.6;
  const ar=[
   [-.402,.026,.025,0,0,short?d.skin:d.edge],[-.39,.029,.026,0,0,short?d.skin:d.coat],[-.353,.034,.034,0,0,short?d.skin:d.coat],
   [-.296,.043,.042,.005,0,short?d.skin:d.coat],[-.242,.046,.048,.004,0,short?d.skin:d.coat],[-.212,.049,.049,.001,0,short?d.skin:d.coat],
   [-.185,.052,.053,.003,0,d.coat],[-.152,.055,.058,.004,0,d.coat],[-.106,.061,.063,.001,0,d.coat],
   [-.056,.065,.063,-.003,-k*.007,d.coat],[-.011,.060,.056,-.004,-k*.014,d.coat],[.028,.046,.043,-.004,-k*.020,d.coat],[.040,.025,.027,-.004,-k*.023,d.coat]
  ].map(r=>[r[0],r[1]*widthArm*slender,r[2]*slender,r[3],r[4],r[5]]);
  const taper=id==='mira'?1.11:id==='noks'?1.03:id==='taras'?.85:1;
  const tr=[[-.7,.044*taper,.045,.004,0,d.pants],[-.665,.048*taper,.048,.003,0,d.pants],[-.61,.051*taper,.054,0,0,d.pants],[-.53,.056*taper,.066,-.005,0,d.pants],[-.44,.061*taper,.067,-.006,0,d.pants],[-.376,.057*taper,.061,.003,0,d.pants],[-.347,.059*taper,.064,.007,0,d.pants],[-.32,.061*taper,.067,.004,0,d.pants],[-.263,.067*taper,.074,.002,0,d.pants],[-.19,.075*taper,.079,.003,0,d.pants],[-.106,.079*taper,.084,0,0,d.pants],[-.03,.076*taper,.09,-.003,0,d.pants],[.028,.066*taper,.083,-.003,0,d.pants],[.055,.046*taper,.055,0,0,d.pants]];
  specs.push({name:'sleeve.'+side,rows:ar,target:sh,dist:.212,base:spine,middle:el,tip:wr,n:18});
  specs.push({name:'trouser.'+side,rows:tr,target:hip,dist:leg1,base:hips,middle:knee,tip:ankle,n:18});
  arm.push({k,sh,el,wr,fingers,index,thumb});leg.push({k,hip,knee,ankle});
 }
 root.updateMatrixWorld(true);
 // Skeleton is global to each resident, and each mesh binds against the
 // same rest-space transforms. Build geometry in local root coordinates.
 const allBones=[];root.traverse(n=>{if(n.isBone)allBones.push(n)});
 const skeleton=new T.Skeleton(allBones),inv=root.matrixWorld.clone().invert();
 for(const it of specs){
  const g=skinRows(it.rows,it.n);const index=[],weights=[],pre=it.target.matrixWorld.clone();pre.premultiply(inv);const rest=new T.Vector3();
  for(let i=0;i<g.attributes.position.count;i++){rest.fromBufferAttribute(g.attributes.position,i);const y=rest.y,a=clamp((.015-y)/.082,0,1),b=smooth(clamp((-y-(it.dist-.055))/.115,0,1));let end=0;
   if(it.name.startsWith('sleeve'))end=smooth(clamp((-y-.374)/.03,0,1));else end=smooth(clamp((-y-.652)/.04,0,1));
   const prox=(1-smooth(a))*.72,upper=(1-prox)*(1-b),lower=(1-prox)*b*(1-end),tip=(1-prox)*b*end;
   index.push(allBones.indexOf(it.base),allBones.indexOf(it.target),allBones.indexOf(it.middle),allBones.indexOf(it.tip));weights.push(prox,upper,lower,tip);
  }
  g.applyMatrix4(pre);g.setAttribute('skinIndex',new T.Uint16BufferAttribute(index,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  const mesh=new T.SkinnedMesh(g,material);mesh.name=it.name;mesh.frustumCulled=false;root.add(mesh);mesh.bind(skeleton,root.matrixWorld);mesh.normalizeSkinWeights()
 }
 const seed=Object.keys(P).indexOf(id)*1.46+.41;let last=null,elapsed=0,fac={smile:0,open:0,round:0,skew:0};
 const rot=(g,axis,n,f)=>g.rotation[axis]=lerp(g.rotation[axis],n,f);
 const moods={neutral:[0,0,0,0,0],happy:[.88,.17,.19,0,-.18],laugh:[1,.86,.27,.15,-.40],angry:[-.64,-.25,-.28,-.20,-.26],skeptical:[-.14,.03,0,.65,-.18],surprise:[.11,.75,.45,.05,.32],concern:[-.40,.15,.25,-.07,-.06],tired:[-.18,.13,-.25,.04,-.47],sad:[-.8,.17,.25,-.04,-.22]};
 const unique=new Set(['idle','walk','run','talk','sit','work','type','sleep','drink','carry','swim','wave','laugh','listen','argue','think','point','celebrate','stretch','wash','read','eat','kneel','reach','phone','startled','sad','shrug','inspect','yawn','sweep','shower','look','greet','repair','door','lean','gesture','cook','knock','console','check','tools']);
 function pose(raw='idle',time=0,dt=1/60,emotion=null){
  const key=typeof raw==='string'?raw:(raw?.name||'idle'),state=unique.has(key)?key:'idle',t=Number.isFinite(time)?time:0;
  dt=Number.isFinite(dt)?clamp(dt,0,.09):1/60;const blend=last===null?1:1-Math.exp(-11*dt),fb=last===null?1:1-Math.exp(-18*dt);elapsed=last===state?elapsed+dt:0;last=state;
  const walk=state==='walk'||state==='run'||state==='carry',run=state==='run',pace=d.pace*(run?1.39:1),cycle=t*7.0*pace+seed,w=walk?sin(cycle):0,breath=sin(t*2.4+seed),p=t*3+seed,step=run?.68:.43;
  const seated=['sit','work','type','read','eat','phone','check'].includes(state),work=['work','type','repair','tools','check'].includes(state),talk=['talk','argue','gesture','greet','console'].includes(state);
  const sleeping=state==='sleep',swimming=state==='swim',kneel=state==='kneel',lean=state==='lean'||state==='inspect',reach=['door','reach','knock','point'].includes(state);
  let minFoot=-2;
  for(const {k,hip,knee,ankle} of leg){
   const f=sin(cycle+(k<0?PI:0)),up=Math.max(0,-cos(cycle+(k<0?PI:0)));
   let h=walk?-step*d.stride*f:seated?-1.49:kneel?-1.08-k*.13:sleeping?-.07-.10*k:swimming?.23*sin(cycle+k):lean?-.15-.04*k:-.04;
   let n=walk?.07+(run?1.03:.78)*up:seated?1.48:kneel?2.16:sleeping?.20+.08*k:swimming?.33+.28*sin(cycle+k):lean?.28:.085;
   // Heel-toe pitch is subtle; the highest ground point follows the stance
   // leg exactly while the other foot has room to swing.
   const ax=walk?(.10*cos(cycle+(k<0?PI:0))-.06*up):0;rot(hip,'x',h,blend);rot(knee,'x',n,blend);rot(hip,'z',k*(seated?.10:kneel?.06:.018),blend);rot(ankle,'x',-hip.rotation.x-knee.rotation.x+ax,blend);
   minFoot=Math.max(minFoot,leg1*cos(hip.rotation.x)+leg2*cos(hip.rotation.x+knee.rotation.x)+sole+.10*Math.abs(sin(ankle.rotation.x+hip.rotation.x+knee.rotation.x)));
  }
  hips.position.y=lerp(hips.position.y,sleeping?.25:swimming?.64:minFoot,blend);
  hips.position.x=lerp(hips.position.x,walk?.015*w:(id==='arnold'?.017:id==='mira'?-.019:.006)*sin(seed+1)*(.78+.18*breath),blend);
  rot(hips,'y',walk?.13*w:0,blend);rot(hips,'z',sleeping?-1.56:walk?.042*w:talk?.042*sin(p):state==='startled'?-.055:state==='think'?.031:0,blend);
  rot(spine,'x',swimming?1.25:run?.20:walk?.083:(work?.18:lean?.26:seated?.06:state==='think'?.085:state==='yawn'?-.12:state==='stretch'?-.10: .017*breath),blend);
  rot(spine,'y',walk?-.18*w:talk?.08*sin(p)*d.gesture:state==='sweep'?.17*sin(p):.016*sin(.8*t+seed),blend);
  rot(spine,'z',talk?.052*sin(p)*d.gesture:state==='sad'?-.10:state==='stretch'?.075*sin(p):state==='wave'?-.08:state==='laugh'?.12*sin(t*6):state==='think'?-.10:0,blend);
  const hnod=state==='listen'?.085*(.5+.5*cos(t*3)):state==='laugh'?.13*sin(t*9):state==='think'?.10:state==='sad'?.26:state==='argue'?-.04+.105*sin(t*4):0;
  rot(head,'x',work?.18:swimming?-.60:sleeping?.07:state==='read'?.31:state==='phone'?.12:state==='drink'?-.045:state==='yawn'?-.24:hnod+.022*sin(p),blend);
  rot(head,'y',walk?.045*sin(cycle):state==='look'?.55*sin(p*.62):state==='listen'?.12*sin(p*.5):talk?.15*sin(t*1.6+seed):.08*sin(.66*t+seed),blend);
  rot(head,'z',state==='listen'?.13:state==='think'?-.18:state==='argue'?.10*sin(p):state==='skeptical'?-.08:state==='laugh'?.08*sin(p):state==='phone'?-.115:.027*sin(p+seed),blend);
  for(const {k,sh,el,wr,fingers,index,thumb} of arm){
   let x=.032,z=k*.095,y=0,ex=-.12-.04*sin(p+k),wx=.025*sin(p+k),wz=0,wry=0,grip=.22,ix=.13,th=.05;
   if(walk){x=k*w*(run?.72:.46)*d.stride;ex=-(run?.88:.26)-.20*Math.max(0,-k*w);z=k*.1;grip=.34;ix=.34}
   if(state==='carry'){x=-.68;ex=-1.05;z=k*.19;y=-k*.22;wry=k*.12;grip=.6;ix=.5}
   else if(work){x=-.67+.05*sin(t*7+k);ex=-1.08+.07*sin(t*6.4+k*2);z=k*.15;y=-k*.12;wx=.11+.06*sin(t*12+k);grip=.18+.17*sin(t*13+k*2);ix=.16+.18*sin(t*15+k);if(state==='repair'||state==='tools'){x=-.58;ex=-.95+.23*sin(t*5+k);wx=.23*cos(t*5+k)}}
   else if((talk&&state!=='greet')||state==='laugh'||state==='argue'){
    const both=(state==='argue'||state==='laugh'||id==='arnold'||id==='mira');const act=(k>0||both),g=d.gesture; x=act?-.38-.19*g*sin(p+k*.7):-.08;ex=act?-1.05-.35*g*cos(p+k*.8):-.24;z=k*(act?.25+.13*g*sin(p*.7+k):.1);y=-k*.15;wx=.09*sin(p);grip=.18+.24*cos(p+k);ix=state==='argue'?-.12:.12;th=.12;wry=k*.14
   }else if(state==='wave'||state==='greet'){if(k>0){x=-1.0;z=.93;ex=-1.56;wz=.34*sin(t*8);wry=.65;grip=-.16;ix=-.14}else{x=-.04}}
   else if(state==='drink'||state==='eat'){if(k>0){const f=.8+.2*sin(t*2.5);x=-.71*f;z=.22;ex=-1.94*f;y=-.19;grip=.7;ix=.69;th=-.11}else if(state==='eat'){x=-.45;ex=-.85;grip=.45}}
   else if(state==='sleep'){x=-.24;z=.15*k;ex=-.75;grip=.23}
   else if(swimming){x=-1.34+.87*sin(cycle+(k<0?PI:0));ex=-.72;z=.65*k;grip=-.10}
   else if(state==='lean'||state==='inspect'){x=-.45+.07*k;z=.17*k;ex=-.83;grip=.51;wx=.2}
   else if(state==='think'){if(k>0){x=-.45;z=.14;ex=-2.10;y=-.12;grip=.39;ix=-.08}else{x=-.30;ex=-1.0;z=-.20}}
   else if(reach){if(k>0){x=state==='knock'?-1.17:-1.39;z=.12;y=-.09;ex=state==='knock'?-.9+.34*sin(t*12):-.32;grip=state==='point'?.6:state==='knock'?.8:.16;ix=state==='point'?-.11:grip;th=.18;wx=.06}else{x=-.04;ex=-.24}}
   else if(state==='celebrate'){x=-1.65;z=k*(.55+.10*sin(p));ex=-.57+.20*sin(t*8+k);grip=.5;ix=.6}
   else if(state==='stretch'||state==='yawn'){x=-1.78;z=k*.83;ex=-.37;wx=.17;grip=.11;if(state==='yawn'&&k>0){x=-.71;z=.19;ex=-1.91;grip=.33;ix=.3}}
   else if(state==='wash'||state==='shower'||state==='cook'||state==='sweep'){let a=sin(t*(state==='shower'?4:6)+k);x=-.64+.16*a;z=k*.14;ex=-.88+.20*a;y=-k*.16;grip=.4;ix=.28;wz=.13*a;if(state==='shower'){x=-1.45;z=k*.23;ex=-1.52+.25*a;grip=.08}}
   else if(state==='read'){x=-.39;ex=-1.18;z=k*.18;y=-k*.25;grip=.28;ix=.18}
   else if(state==='phone'){if(k>0){x=-.85;ex=-1.82;z=.33;y=-.12;grip=.6;ix=.59;wry=.22}}
   else if(state==='startled'){x=-.89;z=k*.8;ex=-1.02;grip=-.12;ix=-.08}
   else if(state==='shrug'){x=-.30;z=k*.52;ex=-1.10;grip=.04;wry=k*.80}
   else if(state==='sad'){x=-.09;z=k*.1;ex=-.24;grip=.28}
   else if(state==='sit'||state==='kneel'){x=-.34;ex=-.64;grip=.38}
   else if(state==='listen'){if(id==='noks'||id==='leia'){x=-.38;ex=-1.39;z=k*.17;y=-k*.36;grip=.32}else{x=-.13;ex=-.43}}
   else if(id==='arnold'&&k>0){x=-.13;z=.22;ex=-.63;y=-.23;grip=.19}
   else if(id==='mira'&&k>0){x=-.12;z=.24;ex=-.67;y=-.22}
   else if(id==='taras'&&k<0){x=-.14;z=-.13;ex=-.63;grip=.41}
   else if(id==='sova'&&k>0){x=-.17;ex=-.57;y=-.13}
   rot(sh,'x',x,blend);rot(sh,'y',y,blend);rot(sh,'z',z,blend);rot(el,'x',clamp(ex,-2.36,-.04),blend);rot(wr,'x',clamp(wx,-.47,.47),blend);rot(wr,'z',clamp(wz,-.5,.5),blend);rot(wr,'y',clamp(wry,-.65,.65),blend);
   rot(fingers,'x',grip,fb);rot(index,'x',ix,fb);rot(thumb,'x',th+.25*grip,fb);rot(thumb,'z',k*(.22-.12*grip),fb)
  }
  const override=typeof emotion==='string'?emotion:(emotion?.mood||raw?.emotion?.mood||raw?.emotion);
  const defaultMood=state==='argue'?(id==='noks'?'skeptical':'angry'):state==='laugh'?'laugh':state==='celebrate'||state==='greet'?'happy':state==='startled'?'surprise':state==='sad'?'sad':state==='yawn'||sleeping?'tired':state==='think'?'concern':id==='noks'&&state==='idle'?'skeptical':'neutral';
  const mood=moods[override]?override:defaultMood;const [sm,op,br,as,eye]=moods[mood];const spoken=Boolean(talk||emotion?.talking);
  const blink=(t+seed)%(3.1+(seed%1.1));const clos=blink<.15?sin(PI*blink/.15)**1.25:0;
  const open=clamp(1+eye-.94*clos,.055,1.34),drift=state==='look'?.006*sin(p*.62):state==='think'?.006:state==='read'?-.003:.0035*sin(t*.9+seed);
  for(const {shell,pupil} of ey){shell.scale.y=lerp(shell.scale.y,sleeping?.07:open,fb);pupil.position.x=lerp(pupil.position.x,drift,fb);pupil.position.y=lerp(pupil.position.y,state==='read'?-.006:state==='think'?.005:.001+.002*sin(p*.4),fb)}
  for(const {k,brow} of brows){brow.position.y=lerp(brow.position.y,eyeY+.043+.016*br+.011*k*as,fb);rot(brow,'z',clamp(-k*(.21*br+.25*as)+(mood==='angry'?k*.27:0),-.4,.4),fb)}
  const syll=spoken?.12+.67*(sin(t*12+seed)**2)*(.73+.27*cos(t*5+seed)):0;const amount=state==='yawn'?.86*Math.sin(PI*clamp(elapsed/2,0,1))+.12:state==='laugh'?.42+.45*sin(t*10)**2:sleeping?.025:clamp(op+syll,0,1);
  fac.smile=lerp(fac.smile,sm,fb);fac.open=lerp(fac.open,amount,fb);fac.skew=lerp(fac.skew,as,fb);fac.round=lerp(fac.round,spoken?(.5+.5*cos(t*11+seed))*.7:state==='yawn'?.9:.1,fb);setMouth(fac.open,fac.smile,fac.skew,fac.round);
  root.userData.state=state;root.userData.mood=mood;
 }
 pose('idle',0,1);return {group:root,pose}
}
export const PERSON_STATES=Object.freeze(['idle','walk','run','talk','sit','work','type','sleep','drink','carry','swim','wave','laugh','listen','argue','think','point','celebrate','stretch','wash','read','eat','kneel','reach','phone','startled','sad','shrug','inspect','yawn','sweep','shower','look','greet','repair','door','lean','gesture','cook','knock','console','check','tools']);
export function createPerson(roleId){const id=Object.prototype.hasOwnProperty.call(P,roleId)?roleId:'arnold';return build(id,P[id])}
