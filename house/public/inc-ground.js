import * as T from './arnold-three.js';

// Ground-floor scenic model. Coordinates are metres, with the entrance at z=0.
// Objects with a ground-* identifier remain separate for picking and animation.
export function buildGround(root, register = () => {}) {
  const H=new T.Group();H.name='Будинок • перший поверх';root.add(H);
  const staticG=new T.Group();H.add(staticG);
  H.userData.groundDecorObstacles=[[12.62,13.80,.11,.59],[1.84,3.50,11.69,11.95],[.20,.65,10.72,11.16]];
  const wallG=new T.Group();wallG.name='Знімні внутрішні перегородки та підвісне освітлення';wallG.userData.wall=true;H.add(wallG);
  const facades={};
  for(const [key,n] of Object.entries({west:[-1,0],east:[1,0],front:[0,-1],rear:[0,1]})){
    const g=new T.Group();g.name='Зовнішній фасад '+key;g.userData.wall=true;g.userData.cutNormal=n;H.add(g);facades[key]=g;
  }
  function shellPart(axis,k){return axis==='x'?(k===0?facades.front:k===12?facades.rear:wallG):(k===0?facades.west:k===16?facades.east:wallG)}
  const colors={
    cream:0xf2e5ce,linen:0xe9dfca,paper:0xfef5dc,chalk:0xffefcf,vanilla:0xd9ccb4,
    mold:0x9b7661,wood:0x986842,oak:0xaf8358,edge:0x614a37,bark:0x654130,walnut:0x514136,
    grain:0xd19c63,brass:0xc99758,dark:0x3e3b3b,iron:0x535557,graphite:0x303b42,metal:0x99a9a7,
    mint:0x839d8c,sage:0x67877b,jade:0x416e63,pine:0x2f5246,tile:0x9eb7a7,
    teal:0x54766e,aqua:0x9bc4bc,screen:0x25394a,cyan:0x7bbdb2,navy:0x3e5264,
    coral:0xe79170,orange:0xc16e48,rust:0xa5513e,rose:0xc09588,wine:0x795453,
    denim:0x52667c,ink:0x343b47,black:0x282e2e,plant:0x688d5e,leaf:0x94a570,soil:0x4a3b30,
    glass:0xacd4c6,silver:0xb5c3c0,sun:0xe9bb74,white:0xf2eee2,blue:0x7a9da0, olive:0x85885f,terracotta:0xba795c,flax:0xcbb892,khaki:0xa69b7a,charcoal:0x444441,slate:0x4c5c6e,creamcloth:0xe4cfa8,midgreen:0x6d8070,dust:0x9da999,blush:0xd7b3a5
  };
  const ms={}, cache=new Map(),pi=Math.PI;
  const mat=(c)=>{let color=colors[c]??c;if(!ms[color])ms[color]=new T.MeshStandardMaterial({color,roughness:.79,metalness:['metal','brass','iron','silver'].includes(c)?.35:.015,flatShading:false});return ms[color]};
  function geo(key,make){if(!cache.has(key))cache.set(key,make());return cache.get(key)}
  const cube=()=>geo('cube',()=>new T.BoxGeometry(1,1,1));
  function mesh(p,g,c,x=0,y=0,z=0){const m=new T.Mesh(g,mat(c));p.add(m);m.position.set(x,y,z);return m}
  function box(p,x,y,z,w,h,d,c){const m=mesh(p,cube(),c,x,y,z);m.scale.set(w,h,d);return m}
  function group(p,x=0,y=0,z=0,rot=0){const g=new T.Group();p.add(g);g.position.set(x,y,z);g.rotation.y=rot;return g}
  function soft(p,x,y,z,w,h,d,c,r=.06){r=Math.min(r,w*.24,h*.35,d*.24);
    const k=['r',w,h,d,r].join('|');const geom=geo(k,()=>{const q=new T.Shape(),a=w/2-r,b=d/2-r,rr=Math.min(r*.75,a*.4,b*.4);
     q.moveTo(-a+rr,-b);q.lineTo(a-rr,-b);q.quadraticCurveTo(a,-b,a,-b+rr);q.lineTo(a,b-rr);q.quadraticCurveTo(a,b,a-rr,b);q.lineTo(-a+rr,b);q.quadraticCurveTo(-a,b,-a,b-rr);q.lineTo(-a,-b+rr);q.quadraticCurveTo(-a,-b,-a+rr,-b);
     const o=new T.ExtrudeGeometry(q,{depth:Math.max(.001,h-2*r),bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:r,bevelThickness:r,curveSegments:2});o.rotateX(-pi/2);o.center();return o;});return mesh(p,geom,c,x,y,z)}
  function oval(p,x,y,z,w,h,d,c){const m=mesh(p,geo('egg',()=>new T.SphereGeometry(1,12,8)),c,x,y,z);m.scale.set(w/2,h/2,d/2);return m}
  function cyl(p,x,y,z,rt,rb,h,c,n=12){const m=mesh(p,geo(['c',rt,rb,h,n].join('|'),()=>new T.CylinderGeometry(rt,rb,h,n)),c,x,y,z);return m}
  function rod(p,a,b,rr,c,n=7){const A=new T.Vector3(...a),B=new T.Vector3(...b),v=B.clone().sub(A),m=mesh(p,geo('rod'+n,()=>new T.CylinderGeometry(1,1,1,n)),c);m.scale.set(rr,v.length(),rr);m.position.copy(A.add(B).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return m}
  function hoops(p,x,z,y,w,d,c,r=.018){rod(p,[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],r,c);rod(p,[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],r,c);rod(p,[x-w/2,y,z-d/2],[x-w/2,y,z+d/2],r,c);rod(p,[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],r,c)}
  const interactive=[];
  function item(id,label,action,point,object,kind='other'){
    const s={id:'g-'+id,label,action,point:[point[0],0,point[1]],object,floor:0,kind};object.name=label;object.userData.interactiveId=s.id;interactive.push(s);return s}
  function location(id,label,act,x,z,ang,point,kind){const g=group(H,x,0,z,ang);item(id,label,act,point,g,kind);return g}
  // Local palm centres (metres). Null/missing limb means it must remain free.
  function contacts(o,type,left,right,leftNormal=[0,1,0],rightNormal=leftNormal){
    const c=o.userData.hqContacts??=(Object.create(null));const a={};
    if(left){a.left=left;a.leftNormal=leftNormal}if(right){a.right=right;a.rightNormal=rightNormal}
    c[type]=a;return a;
  }
  function gripNode(p,name,x,y,z){const g=group(p,x,y,z);g.name='Palm: '+name;g.userData.hqGrip=true;return g}
  // A low polygon faceted keycap, not a row of painted rectangles. One shared
  // geometry, real bevel shoulders, opaque top and bottom; static meshes are batched.
  function keycap(p,x,y,z,w,d,c){
    const shape=geo('keycap-bevel-v5',()=>{const v=[],ix=[],rings=[[-.5,1.0],[.5,.84]];
      const corners=[[-.44,-.5],[.44,-.5],[.5,-.44],[.5,.44],[.44,.5],[-.44,.5],[-.5,.44],[-.5,-.44]];
      for(const [h,r] of rings)for(const [a,b] of corners)v.push(a*r,h,b*r);
      for(let j=0;j<1;j++)for(let k=0;k<8;k++){let a=j*8+k,b=j*8+(k+1)%8;ix.push(a,b,b+8,a,b+8,a+8)}
      for(let k=1;k<7;k++)ix.push(0,k+1,k,8,8+k,8+k+1);
      for(let q=0;q<ix.length;q+=3){const t=ix[q+1];ix[q+1]=ix[q+2];ix[q+2]=t}const gg=new T.BufferGeometry();gg.setAttribute('position',new T.Float32BufferAttribute(v,3));gg.setIndex(ix);gg.computeVertexNormals();return gg});
    const m=mesh(p,shape,c,x,y,z);m.scale.set(w,.010,d);return m
  }
  function bowl(p,x,y,z,w,d,h,c){
    // Genuine concave open basin with rounded elliptical rings and an inner
    // floor; dimensions are the full rim diameter and depth, y is the rim.
    const vv=[],ix=[],rings=[[1,0],[.94,-.014],[.77,-h*.67],[.51,-h],[.06,-h]];
    const count=24;
    for(const [r,dy] of rings)for(let k=0;k<count;k++){let a=k*2*pi/count;vv.push(Math.cos(a)*w*.5*r,dy,Math.sin(a)*d*.5*r)}
    for(let j=0;j<rings.length-1;j++)for(let k=0;k<count;k++){const a=j*count+k,b=j*count+(k+1)%count;ix.push(a,a+count,b,b,a+count,b+count)}
    for(let k=1;k<count-1;k++)ix.push((rings.length-1)*count,(rings.length-1)*count+k+1,(rings.length-1)*count+k);
    const gm=new T.BufferGeometry();gm.setAttribute('position',new T.Float32BufferAttribute(vv,3));gm.setIndex(ix);gm.computeVertexNormals();
    return mesh(p,gm,c,x,y,z)
  }
  function ring(p,x,y,z,rr,r,c,sx=1,sz=1){const g=geo('ring-'+rr+'-'+r,()=>{let m=new T.TorusGeometry(rr,r,5,20);m.rotateX(-pi/2);return m});const o=mesh(p,g,c,x,y,z);o.scale.x=sx;o.scale.z=sz;return o}
  function seam(p,x,y,z,w,d,c){const pts=[],rr=.11;
    for(let i=0;i<32;i++){const a=i*pi/16;let ca=Math.cos(a),sa=Math.sin(a);pts.push(new T.Vector3(x+Math.sign(ca)*Math.pow(Math.abs(ca),.37)*w/2,y,z+Math.sign(sa)*Math.pow(Math.abs(sa),.37)*d/2))}
    const g=new T.TubeGeometry(new T.CatmullRomCurve3(pts,true,'centripetal'),24,.008,4,true);return mesh(p,g,c)}
  function openBook(p,x,y,z,w,d,c,rot=0){const g=group(p,x,y,z,rot);
    soft(g,0,.013,0,w,.023,d,c,.008);
    // Two genuinely curved paper volumes, visibly opening at the binding.
    for(const side of [-1,1]){const vv=[],ix=[];for(let i=0;i<=10;i++)for(let j=0;j<=4;j++){let t=i/10,u=j/4;vv.push(side*(.012+t*(w*.5-.026)),.042+.020*Math.sin(t*pi)+.007*t,(u-.5)*(d-.028))}
      for(let i=0;i<10;i++)for(let j=0;j<4;j++){const a=i*5+j,b=a+5;if(side>0)ix.push(a+1,b,a,a+1,b+1,b);else ix.push(a,b,a+1,b,b+1,a+1)}const gm=new T.BufferGeometry();gm.setAttribute('position',new T.Float32BufferAttribute(vv,3));gm.setIndex(ix);gm.computeVertexNormals();mesh(g,gm,'paper');
      for(let j=0;j<6;j++){const t=.23+(j%4)*.06;box(g,side*w*.265,.060,-d*.31+j*d*.118,w*.31,.002,.006,j===0?'oak':'mold')}}
    rod(g,[0,.043,-d*.47],[0,.043,d*.47],.008,'walnut');return g
  }
  function legs(p,w,d,h,c,s=0){for(let i of [-1,1])for(let j of [-1,1])rod(p,[i*(w/2+s),.07,j*(d/2+s)],[i*w/2,h,j*d/2],.048,c)}
  function plant(p,x,z,y=0,s=1){const g=group(p,x,y,z);g.scale.setScalar(s);cyl(g,0,.2,0,.245,.17,.4,'orange');cyl(g,0,.385,0,.25,.24,.085,'coral');cyl(g,0,.424,0,.219,.219,.015,'soil');for(let i=0;i<9;i++){let a=2.4*i,r=.14+.095*(i%3),hh=.73+.1*(i%4);rod(g,[0,.4,0],[Math.cos(a)*r,hh,Math.sin(a)*r],.012,'pine');const l=oval(g,Math.cos(a)*r*.85,hh-.04,Math.sin(a)*r*.85,.165,.49,.055,i%2?'plant':'leaf');l.rotation.order='YXZ';l.rotation.y=-a+pi*.5;l.rotation.z=-.49;}}
  function mug(p,x,y,z,c){const g=group(p,x,y,z);
    const gm=geo('ceramic-cup-shell',()=>new T.LatheGeometry([[0,0],[.052,0],[.063,.008],[.072,.095],[.074,.133],[.070,.142],[.064,.139],[.061,.119],[.051,.022],[0,.017]].map(([r,h])=>new T.Vector2(r,h)),16));
    mesh(g,gm,c);cyl(g,0,.112,0,.060,.060,.006,'walnut',20);ring(g,0,.140,0,.067,.006,c);
    mesh(g,geo('hand',()=>new T.TorusGeometry(.043,.011,5,14)),c,.077,.081,0);
    return g}
  function book(p,x,y,z,w,d,c,rot=0){const g=group(p,x,y,z,rot);box(g,0,.018,0,w,.028,d,c);box(g,0,.04,0,w*.95,.025,d*.955,'paper');box(g,0,.06,0,w,.014,d,c)}
  function rug(p,x,z,w,d,c,border,pattern=false){
    const g=group(p,x,0,z);soft(g,0,.033,0,w,.030,d,border,.01);soft(g,0,.052,0,w-.11,.015,d-.11,c,.005);
    for(let i=0;i<2;i++){let inset=.12+i*.045,cc=i===0?'creamcloth':border;
      for(let q of [-1,1]){box(g,q*(w/2-inset),.062,0,.027,.006,d-inset*2,cc);box(g,0,.062,q*(d/2-inset),w-inset*2,.006,.027,cc)}}
    for(const s of [-1,1])for(let j=0;j<Math.floor(w*12);j++)box(g,-w/2+.07+j/12,.035,s*(d/2+.021),.014,.013,.080,border);
    if(pattern)for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const m=box(g,a*w*.26,.059,b*d*.26,.16,.005,.16,'flax');m.rotation.y=pi/4}
    return g;
  }
  function frame(p,x,y,z,w,h,ang=0,hue='blue'){
    const g=group(p,x,y,z,ang);soft(g,0,0,0,w,h,.065,'walnut',.025);box(g,0,0,.04,w-.075,h-.075,.015,'cream');
    box(g,0,.015,.05,w-.13,h-.13,.008,hue);
    const shapes=[[-.16,-.03,.22,.14,'khaki'],[.03,-.05,.26,.12,'olive'],[.18,.09,.13,.14,'sun']];
    for(const [xx,yy,dx,dy,c] of shapes){let m=oval(g,xx*w,yy*h,.060,dx*w,dy*h,.009,c);m.rotation.z=.35+xx;}
    return g;
  }
  function pendant(p,x,z,style=0,h=2.40) { const g=group(p,x,0,z);
    cyl(g,0,2.95,0,.12,.12,.045,'brass');rod(g,[0,2.94,0],[0,h+.25,0],.014,'black');
    cyl(g,0,h+.14,0,style?.16:.085,style?.34:.27,.265,style?'charcoal':'terracotta',20);
    cyl(g,0,h+.009,0,style?.327:.26,style?.327:.26,.018,'paper',20);
    oval(g,0,h-.025,0,.125,.095,.125,'paper');
  }
  function lamp(p,x,z,scale=1){const g=group(p,x,0,z);g.scale.setScalar(scale);cyl(g,0,.065,0,.18,.21,.08,'walnut',16);rod(g,[0,.1,0],[0,1.53,0],.025,'brass');
    cyl(g,0,1.61,0,.17,.28,.32,'flax',24);oval(g,0,1.40,0,.13,.10,.13,'paper');cyl(g,0,1.78,0,.055,.055,.026,'brass')
  }
  function pillow(p,x,y,z,w,h,d,c,rot=0,tilt=0){const g=group(p,x,y,z,rot);
    const main=soft(g,0,0,0,w,h,d,c,.032);main.rotation.z=tilt;
    const inset=soft(g,0,0,d*.11,w*.88,h*.87,d*.86,c,.026);inset.rotation.z=tilt;
    return g;
  }
  function blanket(p,x,y,z,w,l,rot,c){
    const g=group(p,x,y,z,rot);
    const points=[],indices=[];
    const across=12,down=18;
    for(let i=0;i<=down;i++){let t=i/down;
      const run=l*Math.min(t*1.35,.72)+l*.20*Math.max(0,(t-.52)/.48);
      const drop=-.34*Math.max(0,(t-.54)/.46)**1.16;
      for(let j=0;j<=across;j++){let v=j/across,xx=(v-.5)*w+.015*Math.sin(t*8+v*11);
        points.push(xx,drop+.028*Math.sin(v*18+t*7)*(t>.54?1:.4),run)}}
    for(let i=0;i<down;i++)for(let j=0;j<across;j++){let a=i*(across+1)+j,b=a+across+1;indices.push(a,b,a+1,b,b+1,a+1)}
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setIndex(indices);geo.computeVertexNormals();mesh(g,geo,c);
    for(let j=0;j<10;j++){let xx=(j/9-.5)*w;rod(g,[xx,-.315,l*.9],[xx,-.405,l*.93],.012,'flax',5)}
    return g
  }
  // Foundation, broad plank boards with staggered end joints and a shallow raised trim.
  box(staticG,8,-.25,6,16.22,.42,12.22,'edge');box(staticG,8,-.03,6,16.05,.08,12.05,'walnut');
  const wc=[0xc3a17d,0xc9aa87,0xc2a180,0xc6a484,0xbf9e7a,0xc7a784];
  for(let j=0;j<40;j++){let z=.15+j*.30, x=0, seg=0;while(x<15.999){let dx=Math.min(16-x,seg===0?1.43+(j%4)*.69:3.72+((j*7+seg*3)%5)*.11);box(staticG,x+dx/2,.006,z,dx-.013,.038,.291,wc[(j+3*seg)%6]);x+=dx;seg++}}
  for(const [x,z,w,d] of [[2,6,3.8,1.9],[14.12,8.52,3.67,6.6]]){box(staticG,x,.027,z,w,.023,d,'sage');let nx=Math.ceil(w/.46),nz=Math.ceil(d/.46);for(let i=0;i<nx;i++)for(let j=0;j<nz;j++)box(staticG,x-w/2+(i+.5)*w/nx,.044,z-d/2+(j+.5)*d/nz,w/nx-.018,.015,d/nz-.018,(i+j)%3?'tile':'aqua')}
  // Colour is organised by room: soft wool, weathered kitchen tile, quiet runner.
  rug(staticG,1.60,2.47,2.92,3.54,'flax','olive',true);
  rug(staticG,7.20,3.46,2.0,3.08,'denim','charcoal',false);
  rug(staticG,8.05,8.50,5.28,3.86,'slate','ink',true);
  rug(staticG,14.01,2.52,3.3,3.87,'khaki','olive',true);
  // Wall bands: lower skirting is permanent. Full height can be hidden from the camera.
  function wall(axis,u,v,k,outer=false){let L=v-u;if(L<.01)return;const along=axis==='x';const band=(p,y,h,d,c)=>box(p,along?(u+v)/2:k,y,along?k:(u+v)/2,along?L:d,h,along?d:L,c);
    band(staticG,.42,.8,outer?.19:.14,outer?'vanilla':'linen');band(staticG,.115,.19,outer?.22:.18,'mold');band(staticG,.84,.065,outer?.21:.16,'cream');
    band(shellPart(axis,k),1.91,2.1,outer?.19:.14,outer?'cream':'linen');band(shellPart(axis,k),2.97,.10,outer?.22:.17,'cream')}
  function window(axis,u,v,k){const shell=shellPart(axis,k);let along=axis==='x',L=v-u;let make=(p,pos,y,W,height,D,c)=>box(p,along?pos:k,y,along?k:pos,along?W:D,height,along?D:W,c);
    make(staticG,(u+v)/2,.40,L,.76,.18,'vanilla');make(staticG,(u+v)/2,.80,L+.15,.095,.29,'paper');
    make(staticG,(u+v)/2,.14,L,.20,.205,'mold');
    make(shell,(u+v)/2,2.69,L,.49,.18,'cream');
    for(let pos of [u,(u+v)/2,v])make(shell,pos,1.60,.084,1.51,.19,'paper');
    for(let y of [.88,1.60,2.36])make(shell,(u+v)/2,y,L,.07,.19,'paper');
    // Blinds occupy only the top strip so a full-shell view has real window depth.
    make(shell,(u+v)/2,2.24,L-.07,.19,.085,'flax');for(let y of [2.18,2.23,2.28])make(shell,(u+v)/2,y,L-.09,.019,.106,'creamcloth');
  }
  function line(a,k,list,o=false){for(const [u,v,t] of list)if(t==='w')window(a,u,v,k);else wall(a,u,v,k,o)}
  line('x',0,[[0,.40],[.4,3.23,'w'],[3.23,5.08],[6.34,8.02],[8.02,9.42,'w'],[9.42,12.5],[12.5,15.54,'w'],[15.54,16]],true);
  line('x',12,[[0,.32],[.32,3.5,'w'],[3.5,4.42],[4.42,6.52,'w'],[6.52,7.44],[10.78,12.55],[12.55,15.62,'w'],[15.62,16]],true);
  line('z',0,[[0,.64],[.64,3.18,'w'],[3.18,5.15],[6.35,7.45],[7.45,11.38,'w'],[11.38,12]],true);
  line('z',16,[[0,.6],[.6,3.96,'w'],[3.96,6.25],[6.25,10.47,'w'],[10.47,12]],true);
  line('z',4,[[0,2.73],[3.86,5.56],[6.61,7.23],[8.78,9.49],[10.96,12]]);
  line('x',5,[[0,4],[12,12.72],[14.06,16]]);line('x',7,[[0,4]]);
  line('z',12,[[0,.54],[3.15,5.18],[5.18,5.53],[10.98,12]]);
  // Doors are authored with the mesh relative to the hinge, enabling visible interaction.
  function door(id,label,x,z,width,ang,point,slider=false){
    const base=location(id,label,slider?'Відсунути двері':'Відчинити двері',x,z,ang,point,'door'), hinge=group(base);
    // Closed leaf fits between real casing and thresholds. Triple terrace panels stack
    // outward against the outside wall, so the floor passage remains clear, rather than fading.
    const d=slider?width/3:width-.10,h=2.13;
    if(slider){
      const leaves=[];
      for(let i=0;i<3;i++){const panel=group(hinge,i*d,0,.04+i*.085);leaves.push(panel);
        for(let a of [-1,1])box(panel,d*.5+a*(d*.5-.031),h*.5,0,.063,h,.066,'cream');
        for(let y of [.075,.92,1.48,2.06])box(panel,d*.5,y,0,d-.02,.055,.075,'cream');
        for(let y of [.47,1.20,1.76])box(panel,d*.5,y,0,d-.13,y===.47?.72:.48,.025,'glass');
        for(let q of [-1,1]){rod(panel,[d-.16,.91,q*.060],[d-.16,.91,q*.091],.016,'silver');rod(panel,[d-.16,1.17,q*.060],[d-.16,1.17,q*.091],.016,'silver');rod(panel,[d-.16,.91,q*.091],[d-.16,1.17,q*.091],.020,'silver')}
      }
      box(base,width*.5,.035,.01,width+.10,.044,.18,'metal');
      base.userData.leaves=leaves;
      const pulls={positive:gripNode(leaves[0],'terrace pull exterior',d-.16,1.04,.112),negative:gripNode(leaves[0],'terrace pull interior',d-.16,1.04,-.112)};
      base.userData.hqDoorGrips=pulls;
      contacts(base,'door',null,pulls.negative,[0,0,-1],[0,0,-1]);contacts(base,'reach',null,pulls.negative,[0,0,-1],[0,0,-1]);
    }else{
      box(hinge,d*.5,h/2,0,d,h,.064,'walnut');
      for(const q of [-1,1]){
        for(let y of [1.43,.44]){
          soft(hinge,d*.5,y,q*.04,d-.13,y>1?.995:.58,.038,'oak',.012);
          box(hinge,d*.5,y,q*.069,d-.24,y>1?.86:.43,.020,'wood');
        }
        if(id==='owner-door'){
          // Latch-side tall pull: solid rail spanning .965–1.225m.
          // The upper section is anatomically reachable without slanting
          // the wrist down and stretching the arm to an imaginary lever.
          for(const yy of [.965,1.225]){
            const mount=mesh(hinge,geo('lock-rosette',()=>{let g=new T.CylinderGeometry(.040,.040,.012,16);g.rotateX(pi/2);return g}),'brass',d-.08,yy,q*.045);
            rod(hinge,[d-.08,yy,q*.05],[d-.08,yy,q*.128],.019,'brass');
          }
          rod(hinge,[d-.08,.965,q*.128],[d-.08,1.225,q*.128],.022,'brass');
          box(hinge,d-.08,.925,q*.047,.02,.039,.014,'dark');
        }else{
          const rose=mesh(hinge,geo('lock-rosette',()=>{let g=new T.CylinderGeometry(.040,.040,.012,16);g.rotateX(pi/2);return g}),'brass',d-.10,1.025,q*.045);
          rod(hinge,[d-.10,1.025,q*.050],[d-.10,1.025,q*.100],.020,'brass');
          rod(hinge,[d-.10,1.025,q*.099],[d-.245,1.025,q*.099],.023,'brass');
          oval(hinge,d-.245,1.025,q*.099,.043,.041,.045,'brass');
          box(hinge,d-.102,.954,q*.048,.02,.036,.014,'dark');
        }
      }
      for(let y of [.22,1.03,1.95])cyl(hinge,0,y,0,.038,.038,.13,'brass');
      const q=id==='entrance'?1:-1;
      const px=id==='owner-door'?d-.08:d-.17,py=id==='owner-door'?1.18:1.025,pz=id==='owner-door'?.150:.116;const grips={positive:gripNode(hinge,'door grip positive wall side',px,py,pz),negative:gripNode(hinge,'door grip negative wall side',px,py,-pz)};
      base.userData.hqDoorGrips=grips;const handle=q>0?grips.positive:grips.negative;
      contacts(base,'door',null,handle,[0,0,q],[0,0,q]);contacts(base,'reach',null,handle,[0,0,q],[0,0,q]);
    }
    const casingShell=(id==='entrance'?facades.front:id==='garage-door'?facades.west:id==='terrace'?facades.rear:wallG);
    const sign=-1;
    // Touch one real handle, pause for a brief grip, pull the first few degrees,
    // release, then allow the leaf to finish swinging before walking through.
    // These are seconds from openDoor() invocation; the animation controller
    // must release hands once releaseEnd is reached, not chase the leaf.
    const phase=slider?{holdUntil:.20,releaseStart:.215,releaseEnd:.24,total:.55}:{holdUntil:.20,releaseStart:.225,releaseEnd:.265,total:.55};
    base.userData.hqContactPhase={door:phase,reach:phase};
    base.userData.setGripSide=(worldPos)=>{
      const v=Array.isArray(worldPos)?new T.Vector3(...worldPos):worldPos?.isVector3?worldPos.clone():null;if(!v)return false;
      base.updateWorldMatrix(true,false);base.worldToLocal(v);const q=v.z>=0?1:-1,grips=base.userData.hqDoorGrips,node=q>0?grips.positive:grips.negative;
      for(const type of ['door','reach']){const c=base.userData.hqContacts[type];c.right=node;c.rightNormal=[0,0,q]}
      return true;
    };
    const act=(open)=>{let o=!!open;if(base.userData.open===o)return o;base.userData.open=o;base.userData.transitioning=true;
      const leaves=base.userData.leaves;
      const source=slider?leaves.map(p=>p.position.x):hinge.rotation.y;
      const hold=o?200:0,run=350,total=hold+run;
      motion(hinge,total,t=>{let u=Math.max(0,Math.min(1,(t*total-hold)/run));const k=u*u*(3-2*u);
        if(slider)leaves.forEach((p,i)=>{const a=o?width+.015+i*.047:i*d;p.position.x=source[i]+(a-source[i])*k});
        else hinge.rotation.y=source+((o?sign*pi*.50:0)-source)*k;
      },()=>{base.userData.transitioning=false;});
      return o;
    };
    base.userData.open=false;base.userData.transitioning=false;
    base.userData.openDoor=()=>act(true);base.userData.closeDoor=()=>act(false);
    base.userData.isDoorOpen=()=>base.userData.open&&!base.userData.transitioning;
    base.userData.onUse=()=>act(!base.userData.open);base.userData.hinge=hinge.uuid;
    base.userData.doorClearance={center:[x+Math.cos(ang)*width/2,z-Math.sin(ang)*width/2],normal:[Math.round(Math.abs(Math.sin(ang))),id==='terrace'?-1:Math.round(Math.abs(Math.cos(ang)))],width,duration:.55};
    for(let side of [0,width]){
      box(base,side,.405,0,.070,.81,.21,'cream');
      const p=group(casingShell,x,0,z,ang);box(p,side,1.52,0,.078,1.46,.21,'cream');
    }
    const p=group(casingShell,x,0,z,ang);box(p,width/2,2.203,0,width+.085,.13,.21,'cream');
    return base;
  }
  door('entrance','Вхідні двері',5.09,0,1.23,0,[5.76,.66]);door('owner-door','Двері Нестора',4,2.76,1.07,-pi/2,[4.62,3.37]);door('bath-door','Двері санвузла',4,5.57,.96,-pi/2,[4.64,6.15]);door('garage-door','Двері до гаража',0,5.19,1.1,-pi/2,[.64,5.72]);door('terrace','Вихід на терасу',7.46,12,3.27,0,[8.23,11.35],true);
  // Individual treads and sloping carriage; the middle remains an actual clear path.
  const stair=location('stairs','Сходи','Піднятися на поверх',10.5,.75,0,[10.5,.51],'other');
  for(let k=0;k<16;k++){let z=(k+.5)*4.75/16,y=(k+1)*.2;box(stair,0,y-.078,z,1.57,.156,4.75/16+.037,'oak');box(stair,0,y-.025,z-.145,1.60,.045,.045,'grain')}
  for(let s of [-1,1]){rod(stair,[s*.69,.03,-.08],[s*.69,3.04,4.61],.077,'walnut');for(let i=0;i<8;i++){let z=.15+i*.60,y=.19+i*.40;rod(stair,[s*.77,y,z],[s*.77,y+.79,z],.024,'iron')}rod(stair,[s*.77,.89,-.06],[s*.77,4.10,4.72],.048,'wood')}
  // Continuous wall shelving. Objects have a stable tactile silhouette at both levels of detail.
  function shelf(x,z,rot,label,id,point){const s=location(id,label,'Взяти книжку',x,z,rot,point);box(s,0,.92,0,1.49,1.75,.066,'edge');
    for(let q of [-1,1])box(s,q*.72,.87,.17,.085,1.70,.41,'wood');
    for(let j=0;j<4;j++){let y=.18+j*.46;box(s,0,y,.16,1.50,.07,.45,'oak');if(j===3)continue;
     let palette=['jade','coral','linen','denim','rust','brass'];for(let i=0;i<8;i++){if((i+j)%7===0)continue;let hh=.22+.055*((i+j)%3), xx=-.60+i*.163;const bk=box(s,xx,y+.04+hh/2,.25,.105,hh,.216,palette[(i+j*2)%6]);bk.rotation.z=(i===1)?.11:0;box(s,xx,y+.12,.368,.075,.023,.012,'paper')}}return s}
  const ownerShelf=shelf(1.05,4.82,pi,'Книжкова шафа','bookcase',[1.10,4.16]);
  for(let i=0;i<3;i++)box(ownerShelf,-.46+i*.41,.175,.42,.395,.24,.055,'oak');
  frame(facades.west,.15,1.62,3.58,.65,.66,pi/2,'denim');
  frame(wallG,3.86,1.86,1.28,.66,.85,-pi/2,'terracotta');
  // Owner suite: quilt laid over the mattress, stitched bands, two separate pillows.
  let bed=location('owner-bed','Ліжко Нестора','Прилягти відпочити',1.45,0+2.35,0,[2.52,2.28],'bed');
  for(let i of [-1,1])for(let j of [-1,1])cyl(bed,i*.69,.17,j*.99,.058,.048,.3,'walnut',8);
  soft(bed,0,.34,0,1.68,.22,2.27,'walnut');soft(bed,0,.53,0,1.62,.24,2.21,'paper',.081);soft(bed,0,.657,-.28,1.66,.102,1.49,'teal',.041);
  for(let j=0;j<5;j++)box(bed,0,.709,-.86+j*.24,1.54,.008,.023,'aqua');
  for(let s of [-1,1]){let p=soft(bed,s*.375,.705,.75,.66,.17,.42,'linen',.072);p.rotation.y=.07*s}
  soft(bed,0,.68,1.14,1.76,.89,.103,'oak',.035);
  soft(bed,0,1.09,1.127,1.69,.062,.141,'walnut',.02);
  soft(bed,0,.81,.105+1.00,1.53,.47,.085,'linen',.04);
  for(let i=0;i<6;i++)box(bed,-.64+i*.255,.83,1.05,.02,.36,.014,'flax');
  blanket(bed,.59,.731,-1.03,.54,.88,0,'flax');
  pillow(bed,-.31,.831,.80,.43,.22,.17,'rust',.10,.14);
  const night=location('sidelamp','Лампа біля ліжка','Перемкнути лампу',2.76,3.36,0,[2.81,2.78],'appliance');
  soft(night,0,.34,0,.5,.56,.47,'wood');box(night,0,.43,-.246,.39,.125,.02,'oak');box(night,0,.43,-.269,.12,.028,.025,'brass');
  cyl(night,0,.65,0,.12,.14,.045,'brass');rod(night,[0,.67,0],[0,.91,0],.024,'brass');cyl(night,0,1.,0,.097,.167,.19,'sun');plant(staticG,.55,.58,0,.75);
  const wardrobe=location('coat','Вішак у передпокої','Повісити куртку',4.34,1.44,0,[4.95,1.43]);cyl(wardrobe,0,.079,0,.18,.22,.115,'walnut');rod(wardrobe,[0,.11,0],[0,1.73,0],.041,'wood');
  for(let i=0;i<4;i++){let a=i*pi/2;rod(wardrobe,[0,1.42,0],[.22*Math.cos(a),1.68,.22*Math.sin(a)],.029,'oak')}
  soft(wardrobe,.13,1.25,0,.28,.59,.22,'denim');rug(staticG,5.76,1.14,1.60,1.11,'rust','brass');
  function table(p,w,d,h,kind='oak',legroom=false){
    legs(p,w-.20,d-.21,h-.09,'walnut',.025);soft(p,0,h-.065,0,w,.13,d,kind,.028);
    for(let side of [-1,1]){const yy=h-(legroom?.117:.155),ah=legroom?.038:.098;soft(p,0,yy,side*(d/2-.078),w-.21,ah,.061,'walnut',.012);soft(p,side*(w/2-.08),yy,0,.064,ah,d-.21,'walnut',.012)}
    for(let i=1;i<4;i++)box(p,0,h+.001,(-.5+i/4)*d,w-.09,.005,.009,'edge')
  }
  function chair(id,x,z,ang,point,rolling=false,notify=true){
    const g=notify?location(id,rolling?'Робоче крісло':'Стілець','Сісти',x,z,ang,point,'seat'):group(staticG,x,0,z,ang);
    // Actual ergonomic chair seat surface at 0.5025 m. Gas lift, seat,
    // arms and back move as a consistent assembly; base/wheels stay on floor.
    const delta=rolling?-.10:-.0775;
    g.userData.seatHeight=rolling?.5025:.4895;g.userData.hqSeatHeight=g.userData.seatHeight;
    if(rolling){cyl(g,0,.231,0,.042,.044,.30,'iron');for(let i=0;i<5;i++){let a=i*pi*.4,xx=Math.cos(a)*.28,zz=Math.sin(a)*.28;rod(g,[0,.16,0],[xx,.10,zz],.025,'iron');oval(g,xx,.076,zz,.07,.08,.09,'black')}}
    else{legs(g,.34,.36,.4025,'walnut',.055)}
    soft(g,0,.5+delta,0,.55,.134,.53,rolling?'graphite':'wood',.047);if(rolling)soft(g,0,.56+delta,0,.52,.085,.48,'denim',.036);
    for(const a of [-1,1])rod(g,[a*.20,.44+delta,-.20],[a*.20,.90+delta,-.27],.025,rolling?'iron':'walnut');
    const back=soft(g,0,.87+delta,-.25,.515,.40,.122,rolling?'navy':'oak',.047);back.rotation.x=-.11;
    if(rolling){for(let s of [-1,1]){rod(g,[s*.20,.52+delta,.06],[s*.27,.69+delta,.07],.019,'iron');soft(g,s*.27,.695+delta,.01,.079,.047,.29,'graphite',.012)}seam(g,0,.584+delta,0,.48,.42,'graphite')}
    contacts(g,'reach',[-.17,1.031+delta,-.28],[.17,1.031+delta,-.28]);return g}
  // Six stations: readable keyboards with independent coloured screen content.
  const desks=location('worktable','Спільний робочий стіл','Розкласти робочі матеріали',8.05,8.50,0,[5.68,8.58],'desk');table(desks,4.30,1.82,.83);
  // Central privacy strip/cable trough: six seats remain independent.
  soft(desks,0,.885,0,4.12,.09,.135,'charcoal',.028);
  for(let i=0;i<3;i++){let xx=(i-1)*1.37;rod(desks,[xx,.11,.73],[xx,.77,.73],.026,'iron');rod(desks,[xx,.44,-.69],[xx,.44,.69],.026,'iron');}
  const sharedNotes=openBook(desks,-1.92,.833,.05,.35,.27,'denim',pi/2);
  contacts(desks,'work',gripNode(sharedNotes,'notes left',-.075,.075,-.085),gripNode(sharedNotes,'notes right',.075,.075,-.085));
  contacts(desks,'read',gripNode(sharedNotes,'page left',-.075,.075,-.085),gripNode(sharedNotes,'page right',.075,.075,-.085));
  pendant(wallG,6.65,8.50,1,2.42);pendant(wallG,9.45,8.50,1,2.42);
  for(let i=0;i<6;i++){let side=i<3?-1:1,xx=8.05+(i%3-1)*1.37,zz=8.50+side*.52,an=side===-1?0:pi;
    const g=location('terminal-'+(i+1),'Станція '+(i+1),'Працювати за монітором',xx,zz,an,[xx,8.5+side*1.23],'desk');
    soft(g,0,.857,.215,.34,.036,.225,'graphite',.012);rod(g,[0,.86,.216],[0,1.08,.22],.030,'iron');
    soft(g,0,1.24,.23,.81,.45,.060,'graphite',.014);box(g,0,1.255,.193,.741,.359,.009,'screen');
    for(let j=0;j<4;j++){let width=.16+.033*((j+2*i)%5);box(g,-.29+width/2,1.36-j*.059,.183,width,.010,.009,j%3===0?'coral':'cyan');box(g,.217,1.36-j*.059,.183,.105,.009,.009,j%2?'blue':'brass')}
    // 75% keyboard with five differentiated rows and coherent home-row positions.
    soft(g,0,.853,-.259,.50,.032,.205,'graphite',.012);
    soft(g,0,.868,-.261,.480,.015,.188,'ink',.006);
    for(let row=0;row<4;row++)for(let k=0;k<13;k++){let x=-.204+k*.034,zz=-.187-row*.034;
      const col=(k===0||k===12)?'slate':(row===0?'metal':'linen');
      keycap(g,x,.882,zz,.029,.028,col)}
    for(let k=0;k<4;k++)keycap(g,-.207+k*.034,.881,-.326,.029,.030,'metal');
    keycap(g,.016,.881,-.326,.123,.030,'linen');
    for(let k=0;k<3;k++)keycap(g,.121+k*.034,.881,-.326,.028,.030,'metal');
    soft(g,0,.838,-.382,.46,.014,.042,'denim',.006);
    // Sculpted divided mouse, tactile scroll wheel, side groove and mat.
    soft(g,.353,.841,-.285,.154,.012,.194,'charcoal',.006);
    oval(g,.353,.869,-.285,.086,.055,.134,'ink');
    soft(g,.332,.883,-.252,.036,.015,.066,'graphite',.006);soft(g,.374,.883,-.252,.036,.015,.066,'graphite',.006);
    const wheel=cyl(g,.353,.897,-.248,.012,.012,.014,'silver',12);wheel.rotation.z=pi/2;
    rod(g,[.353,.840,-.219],[.353,.837,.012],.005,'black');
    // Physical monitor underside controls and cable to cable trough.
    rod(g,[0,.86,.27],[-.06,.835,.37],.009,'black');for(let k=0;k<5;k++)box(g,.275+k*.02,1.025,.263,.011,.014,.006,'charcoal');
    oval(g,.335,1.034,.193,.019,.019,.011,'cyan');
    if(i%3===0){book(g,-.38,.832,-.24,.24,.14,'denim',.13);}
    if(i%3===1){book(g,-.38,.833,-.24,.25,.14,'paper',-.08);}
    if(i%3===2){soft(g,-.42,.856,-.27,.17,.029,.10,'rust',.008)}
    const cup=mug(g,-.448,.831,-.03,['rust','mint','brass'][i%3]);
    // Actual approved rig facing local +Z: L is -X, R is +X. Keytops ~.887; centre
    // of palm is 1.9 cm above, in the real palm/key contact volume.
    contacts(g,'type',[-.095,.906,-.292],[.095,.906,-.292]);
    contacts(g,'work',[-.095,.906,-.292],[.353,.916,-.283]);
    contacts(g,'check',[-.095,.906,-.292],[.353,.916,-.283]);
    contacts(g,'drink',gripNode(cup,'ceramic handle',.11,.082,.01),null,[1,0,0]);
    chair('chair-'+i,xx,8.50+side*1.04,an,[xx+(i%3===2?.4:-.4),8.50+side*1.45],true);
  }
  plant(staticG,5.06,10.96,0,1.2);
  // Board on easel, original diagram, markers and sticky notes dedicated to this studio.
  const board=location('standup','Дошка команди','Обговорити план',5.76,11.31,0,[5.83,10.53],'desk');
  for(const s of [-1,1]){rod(board,[s*.65,.06,-.31],[s*.57,1.85,.06],.043,'oak');rod(board,[s*.65,.06,.36],[s*.57,1.80,.08],.043,'oak')}
  soft(board,0,1.50,0,1.78,1.06,.095,'wood',.029);box(board,0,1.51,-.059,1.658,.934,.017,'white');
  for(let i=0;i<3;i++){box(board,-.48+i*.49,1.77,-.072,.36,.026,.008,['teal','rust','brass'][i]);for(let j=0;j<(i===1?2:3);j++){let st=box(board,-.52+i*.49+.07*(j%2),1.58-j*.15,-.078,.17,.099,.009,['sun','coral','aqua'][(i+j)%3]);st.rotation.z=(j-1)*.07}}
  soft(board,0,.98,-.085,1.39,.06,.16,'metal',.016);
  rod(board,[-.51,1.023,-.11],[-.37,1.023,-.11],.014,'black');rod(board,[.34,1.023,-.11],[.48,1.023,-.11],.015,'rust');
  contacts(board,'work',[-.44,1.048,-.11],[.41,1.048,-.11]);contacts(board,'reach',null,[.41,1.048,-.11]);
  // Living room: individual sprung cushions, upholstered arms, piping and back buttons.
  const sofa=location('sofa','Диван у вітальні','Вмоститися на дивані',.82,9.45,pi/2,[1.70,9.56],'seat');
  for(const s of [-1,1])for(const q of [-1,1])cyl(sofa,s*.98,.112,q*.33,.045,.059,.19,'walnut',8);
  soft(sofa,0,.309,0,2.52,.40,.96,'jade',.10);const sb=soft(sofa,0,.74,-.39,2.44,.9,.28,'teal',.098);sb.rotation.x=-.07;
  for(let i=0;i<3;i++){let xx=(i-1)*.706;soft(sofa,xx,.51,.051,.698,.25,.704,'teal',.074);let back=soft(sofa,xx,.804,-.269,.70,.577,.27,'sage',.085);back.rotation.x=-.115;oval(sofa,xx,.82,-.118,.043,.039,.017,'jade')}
  for(let s of [-1,1])soft(sofa,s*1.17,.585,.018,.23,.47,.95,'teal',.072);
  for(let k=-1;k<=1;k++){seam(sofa,k*.706,.615,.051,.63,.64,'jade');rod(sofa,[k*.706-.26,.43,.392],[k*.706+.26,.43,.392],.008,'jade')}
  const remote=group(sofa,-.09,.648,.26,.18);soft(remote,0,.032,0,.075,.037,.14,'charcoal',.012);
  for(let i=0;i<4;i++)for(let k=0;k<2;k++)keycap(remote,(k-.5)*.026,.055,-.044+i*.027,.019,.019,i===0?'coral':'metal');
  contacts(sofa,'reach',null,gripNode(remote,'remote shell',0,.073,0));

  pillow(sofa,-.88,.75,.14,.38,.38,.16,'creamcloth',-.17,.13);
  pillow(sofa,.86,.75,.08,.42,.42,.16,'terracotta',.13,-.25);
  pillow(sofa,.55,.69,.22,.33,.32,.13,'olive',-.21,.17);
  blanket(sofa,-1.10,.87,-.08,.22,.58,0,'flax');
  rug(staticG,2.32,9.58,2.86,3.72,'creamcloth','khaki',true);
  const ct=location('lowtable','Журнальний столик','Переглянути журнал',2.52,9.70,pi/2,[2.52,10.48]);
  for(let t of [-1,1]){rod(ct,[t*.47,.075,-.26],[0,.32,0],.047,'walnut');rod(ct,[t*.47,.075,.26],[0,.32,0],.047,'walnut')}
  soft(ct,0,.36,0,1.43,.08,.67,'oak',.035);
  soft(ct,0,.42,0,1.31,.042,.56,'wood',.016);
  const mag=openBook(ct,-.51,.445,-.015,.33,.23,'denim',pi/2);const loungeCup=mug(ct,.38,.443,-.06,'cream');
  contacts(ct,'read',gripNode(mag,'left page',-.075,.078,-.075),gripNode(mag,'right page',.075,.078,-.075));ct.userData.hqContacts.kneel=ct.userData.hqContacts.read;ct.userData.hqPosture='kneel';
  contacts(ct,'drink',null,gripNode(loungeCup,'cup handle',.108,.081,0),[1,0,0]);
  soft(ct,.05,.465,.17,.173,.05,.091,'charcoal',.015);
  cyl(ct,-.075,.456,-.09,.092,.081,.021,'brass',16);
  lamp(staticG,.43,10.94,.83);
  const tv=location('tv','Телевізор з консоллю','Увімкнути екран',3.65,9.15,-pi/2,[3.02,9.14],'appliance');
  soft(tv,0,.29,0,1.63,.43,.43,'walnut');soft(tv,0,.53,0,1.68,.084,.49,'wood',.027);
  for(let i of [-1,1]){box(tv,i*.555,.30,.227,.427,.32,.034,'wood');rod(tv,[i*.555-.07,.33,.254],[i*.555+.07,.33,.254],.014,'brass');for(let j=0;j<4;j++)box(tv,i*.56-.14+j*.073,.31,.248,.017,.24,.012,'oak')}
  box(tv,0,.30,.223,.62,.27,.030,'dark');soft(tv,.01,.30,.245,.47,.076,.217,'black',.014);
  for(const a of [-1,1])for(const b of [-1,1])rod(tv,[a*.70,.06,b*.13],[a*.70,.095,b*.13],.038,'metal');
  for(const s of [-1,1]){rod(tv,[s*.43,.56,.05],[s*.52,.61,.16],.028,'iron');rod(tv,[s*.43,.56,-.1],[s*.43,.71,-.06],.025,'iron')}
  soft(tv,0,1.02,-.05,1.35,.71,.084,'graphite',.021);box(tv,0,1.025,.002,1.24,.61,.012,'screen');
  for(let i=0;i<4;i++){let h=.08+i*.043;box(tv,-.46+i*.222,.83+h/2,.016,.149,h,.012,['navy','blue','teal','cyan'][i])}
  // Small controller charging pedestal mounted on the TV cabinet edge.
  soft(tv,.57,.694,.17,.252,.232,.24,'walnut',.019);
  soft(tv,.57,.818,.17,.268,.035,.25,'wood',.009);
  const gp=group(tv,.57,.84,.17);soft(gp,0,.03,0,.22,.050,.13,'ink',.016);
  for(let side of [-1,1]){const handle=oval(gp,side*.091,.025,.048,.095,.074,.14,'graphite');handle.rotation.y=side*.19}
  cyl(gp,-.045,.066,0,.021,.022,.021,'metal',10);cyl(gp,.046,.066,-.015,.019,.019,.018,'metal',10);
  for(let k=0;k<4;k++)oval(gp,.068+Math.cos(k*pi/2)*.020,.066,.029+Math.sin(k*pi/2)*.020,.015,.009,.015,k===0?'coral':'metal');
  // Actual actor faces -Z here; right is -X.
  contacts(tv,'console',gripNode(gp,'left gamepad grip',.092,.062,.047),gripNode(gp,'right gamepad grip',-.092,.062,.047));
  contacts(tv,'reach',null,gripNode(gp,'right gamepad grip',-.092,.062,.047));
  plant(staticG,.38,11.61,0,.80);
  // Wall-hugging decorative pieces; none occupy the established route to living-room doors.
  const ledge=group(staticG,2.67,0,11.82,pi);
  soft(ledge,0,.10,0,1.62,.13,.26,'walnut',.02);soft(ledge,0,.36,0,1.66,.48,.26,'oak',.018);box(ledge,0,.36,.141,1.54,.35,.025,'cream');
  for(let i=0;i<3;i++){book(ledge,-.55+i*.26,.62,0,.19,.23,['rust','olive','denim'][i],.10*i)}plant(ledge,.54,.01,.64,.34);
  frame(facades.rear,1.60,1.86,11.87,1.15,.74,pi,'terracotta');
  frame(facades.west,.15,1.69,10.5,.80,.80,pi/2,'olive');
  // Coat passage is also the utility room; the path z5.65..6.15 stays unobstructed.
  const shower=location('shower','Душова кабіна','Увімкнути душ',.80,6.49,0,[.84,5.90],'bath');
  soft(shower,0,.106,0,.92,.16,.75,'paper');for(const xx of [-.424,.424])rod(shower,[xx,.18,.32],[xx,1.98,.32],.024,'silver');
  rod(shower,[-.42,1.97,.32],[.42,1.97,.32],.025,'silver');rod(shower,[-.40,.73,.24],[-.40,1.79,.24],.018,'metal');rod(shower,[-.40,1.80,.24],[-.21,1.82,.13],.021,'metal');oval(shower,-.18,1.78,.11,.14,.05,.13,'silver');cyl(shower,0,.19,0,.067,.067,.007,'silver');
  rod(shower,[-.40,1.05,.24],[-.40,1.05,-.015],.020,'silver');rod(shower,[-.40,1.05,-.015],[-.26,1.05,-.015],.021,'brass');
  contacts(shower,'reach',null,[-.33,1.075,-.027],[0,0,-1],[0,0,-1]);contacts(shower,'wash',null,[-.33,1.075,-.027],[0,0,-1],[0,0,-1]);
  const wcObj=location('toilet','Туалет у санвузлі','Скористатися санвузлом',2.04,6.62,0,[2.03,5.97],'bath');
  oval(wcObj,0,.22,-.03,.30,.40,.41,'white');oval(wcObj,0,.40,-.08,.46,.23,.54,'paper');
  ring(wcObj,0,.528,-.08,.174,.031,'white',1.0,1.24);bowl(wcObj,0,.512,-.08,.29,.35,.072,'paper');cyl(wcObj,0,.462,-.08,.094,.094,.009,'blue',16);
  soft(wcObj,0,.67,.193,.44,.46,.18,'white',.048);soft(wcObj,0,.923,.193,.46,.05,.2,'linen',.016);cyl(wcObj,0,.960,.193,.035,.035,.020,'silver',16);
  contacts(wcObj,'reach',null,[0,.994,.193]);
  const rail=group(staticG,2.67,.0,6.92,pi);rod(rail,[-.27,1.34,.06],[.27,1.34,.06],.020,'brass');
  soft(rail,-.12,1.16,.06,.22,.31,.052,'flax',.01);soft(rail,.11,1.14,.06,.18,.35,.052,'teal',.01);
  const ws=location('wash','Умивальник','Помити руки',3.11,6.66,pi,[3.09,5.98],'bath');soft(ws,0,.49,0,.76,.74,.40,'sage');soft(ws,0,.89,0,.81,.11,.47,'white',.045);oval(ws,0,.946,.01,.46,.025,.28,'aqua');rod(ws,[0,.929,-.17],[0,1.07,-.17],.016,'metal');rod(ws,[0,1.07,-.17],[0,1.07,.062],.018,'metal');soft(ws,0,1.45,-.243,.57,.72,.034,'wood',.01);soft(ws,0,1.45,-.218,.51,.65,.023,'silver',.009);
  rod(ws,[-.105,.945,-.17],[-.105,1.00,-.17],.015,'metal');rod(ws,[-.105,1.00,-.17],[-.105,1.00,-.082],.017,'silver');
  contacts(ws,'reach',null,[-.105,1.026,-.126]);contacts(ws,'wash',[.043,1.021,.062],[-.043,1.021,.062]);
  // Dining: a bent-edged solid timber table and a cluster of mismatched ceramics.
  const dt=location('dining','Обідній стіл','Зібратися на обід',14.04,2.55,0,[13.12,2.50],'desk');
  table(dt,1.33,1.95,.80,'wood',true);soft(dt,0,.809,0,.41,.014,1.78,'sage',.005);
  dt.userData.hqSeatContacts={};
  for(let i=0;i<4;i++){
    const side=i%2?-1:1,zz=i<2?-.49:.49,xx=side*.51;
    bowl(dt,xx,.861,zz,.235,.245,.059,'linen');ring(dt,xx,.862,zz,.105,.009,'paper',1,1.04);
    // Spoon on the closest bowl edge: physically raised handle, grip right.
    const spoonZ=zz+side*.20;
    // Small ceramic utensil rest under the actual handle; spoon end reaches
    // over the soup bowl, handle presented close to occupant's right hand.
    soft(dt,side*.607,.837,spoonZ,.080,.072,.062,'sage',.016);
    rod(dt,[side*.645,.880,spoonZ],[side*.515,.865,spoonZ-side*.045],.010,'metal');oval(dt,side*.485,.865,spoonZ-side*.055,.070,.020,.049,'silver');
    const cup=mug(dt,side*.48,.805,zz-side*.16,'cream');cup.rotation.y=side>0?0:pi;
    const c={
      eat:{right:[side*.625,.901,spoonZ],rightNormal:[0,1,0]},
      drink:{left:gripNode(cup,'table cup '+i,.108,.081,0),leftNormal:[1,0,0]},
      work:{left:[side*.58,.826,zz-side*.072],right:[side*.58,.826,zz+side*.072],leftNormal:[0,1,0],rightNormal:[0,1,0]},
      reach:{right:[side*.625,.901,spoonZ],rightNormal:[0,1,0]}
    };
    dt.userData.hqSeatContacts['g-dining-chair-'+i]=c;
    if(i===0)dt.userData.hqContacts=c;
    const chairObj=chair('dining-chair-'+i,14.04+side*.80,2.55+zz,-side*pi/2,[14.04+side*1.36,2.55+zz],false);
    chairObj.userData.hqDiningSeatId='g-dining-chair-'+i;
  }
  pendant(wallG,14.04,2.55,0,2.18);
  cyl(dt,0,.89,0,.155,.117,.15,'jade');for(let i=0;i<4;i++)oval(dt,Math.sin(i*2.7)*.09,.975,.07*Math.cos(i*2.7),.129,.098,.12,i%2?'sun':'coral');
  plant(staticG,15.46,.63,0,1.1);
  const dresser=group(staticG,13.21,0,.35,0);
  soft(dresser,0,.43,0,1.12,.73,.42,'walnut',.03);soft(dresser,0,.87,0,1.16,.08,.46,'wood',.023);
  for(let i=0;i<2;i++){box(dresser,-.27+i*.54,.47,.225,.48,.59,.05,'oak');box(dresser,-.27+i*.54,.48,.26,.37,.45,.025,'wood');rod(dresser,[-.39+i*.54,.56,.27],[-.16+i*.54,.56,.27],.016,'brass')}
  cyl(dresser,.37,.96,0,.093,.076,.142,'jade');mug(dresser,-.42,.92,0,'cream');book(dresser,-.06,.92,0,.28,.21,'creamcloth',.10);
  frame(facades.east,15.85,1.65,3.93,.75,.50,-pi/2,'denim');
  // Kitchen cabinetry, visible reveals, kickboards, separate cooker / sink / coffee machine.
  function cabinet(p,x,z,ang,w=.95,cutout=false){const q=group(p,x,0,z,ang);box(q,0,.10,0,w-.10,.15,.46,'graphite');
    if(cutout){
      soft(q,0,.43,0,w,.59,.60,'sage',.025);
      for(let d of [-1,1]){box(q,d*(w/2-.055),.804,0,.11,.214,.60,'sage');box(q,d*(w/2-.049),.925,0,.098,.099,.68,'cream')}
      box(q,0,.814,-.27,w-.20,.15,.065,'sage');box(q,0,.814,.287,w-.20,.15,.046,'sage');
      box(q,0,.925,-.266,w-.19,.099,.115,'cream');box(q,0,.925,.324,w-.19,.099,.032,'cream');
    }else{soft(q,0,.51,0,w,.76,.60,'sage',.025);soft(q,0,.925,0,w+.022,.099,.68,'cream',.024)}
    for(let i of [-1,1]){let xx=i*w*.243;soft(q,xx,.51,.305,w*.459,.65,.032,'mint',.009);box(q,xx,.51,.329,w*.355,.51,.01,'sage');
      rod(q,[xx-i*w*.139,.58,.35],[xx-i*w*.139,.72,.35],.014,'brass');for(let y of [.586,.714])oval(q,xx-i*w*.139,y,.345,.034,.031,.023,'brass')}
    return q
  }
  // East counters face west (local +Z), north counters face south.
  for(let i=0;i<5;i++)cabinet(staticG,15.54,6.05+i*.97,-pi/2,.964,i===2);
  for(let i=0;i<3;i++)cabinet(staticG,12.76+i*.94,11.59,pi,.934);
  for(let i=0;i<19;i++){let z=5.65+i*.268;box(staticG,15.885,1.09,z,.035,.195,.259,(i%3===0?'paper':'cream'));box(staticG,15.885,1.296,z,.035,.195,.259,(i%4===0?'flax':'linen'))}
  for(let i=0;i<11;i++){let x=12.34+i*.258;box(staticG,x,1.105,11.89,.25,.195,.035,'linen');box(staticG,x,1.311,11.89,.25,.195,.035,i%3?'paper':'cream')}
  pendant(wallG,13.44,8.15,0,2.29);pendant(wallG,13.44,9.03,0,2.29);
  const fridge=location('fridge','М’ятний холодильник','Відчинити холодильник',15.40,11.37,-pi/2,[14.48,11.32],'appliance');
  for(let side of [-1,1]){soft(fridge,side*.435,1,0,.090,1.92,.76,'sage',.015);soft(fridge,0,1+side*.915,0,.96,.09,.76,'sage',.025)}
  soft(fridge,0,1,-.324,.90,1.82,.12,'sage',.025);box(fridge,0,1,-.246,.80,1.72,.035,'paper');
  for(let i=0;i<4;i++){box(fridge,0,.38+i*.42,.05,.79,.035,.54,'silver');
    for(let j=0;j<3;j++){let xx=-.23+j*.23;soft(fridge,xx,.50+i*.42,.10,.11,.196,.134,['sage','sun','cream','coral'][(j+i)%4],.015)}
  }
  // Real split upper doors: only a narrow left leaf is swung by the occupant.
  // This avoids the previous 93 cm full-height leaf crossing the character's
  // approach line. The mint freezer drawer below remains shut.
  let fg=group(fridge,-.46,0,.405);
  soft(fg,.228,1.38,0,.445,1.16,.135,'mint',.045);
  soft(fridge,.235,1.38,.405,.445,1.16,.135,'mint',.045);
  soft(fridge,0,.447,.405,.93,.669,.135,'mint',.05);
  // Handles have actual grip depth, two real mounts and a rail.
  for(const yy of [1.035,1.365])rod(fg,[.380,yy,.072],[.380,yy,.105],.019,'silver');
  rod(fg,[.380,1.035,.105],[.380,1.365,.105],.021,'silver');
  rod(fridge,[.082,1.035,.480],[.082,1.365,.480],.021,'silver');
  for(const xx of [-.24,.24])rod(fridge,[xx,.60,.475],[xx,.60,.515],.018,'silver');
  rod(fridge,[-.24,.60,.515],[.24,.60,.515],.021,'silver');
  box(fg,.185,1.55,.071,.13,.115,.008,'sun');oval(fg,.185,1.602,.078,.030,.030,.012,'coral');
  const fridgeHandle=gripNode(fg,'fridge handle',.380,1.20,.131);
  contacts(fridge,'door',null,fridgeHandle,[0,0,1],[0,0,1]);contacts(fridge,'reach',null,fridgeHandle,[0,0,1],[0,0,1]);
  // Explicit handle phase: grip on the closed door (.32s), initial pull,
  // release by .435s; door glides open, pauses, and the spring hinge closes.
  // No hand chase during the browse/return phases. Repeated use while busy is
  // ignored, so a new animation cannot begin from an already open door.
  const fridgePhase={holdUntil:.32,releaseStart:.36,releaseEnd:.435,total:1.95};
  fridge.userData.hqContactPhase={door:fridgePhase,reach:fridgePhase};
  fridge.userData.open=false;fridge.userData.busy=false;
  fridge.userData.onUse=()=>{
    if(fridge.userData.busy)return false;
    fridge.userData.busy=true;const end=-1.10, ease=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u)};
    motion(fg,1950,t=>{
      const sec=t*1.95;let angle;
      if(sec<=.32)angle=0;
      else if(sec<.70)angle=end*ease((sec-.32)/.38);
      else if(sec<1.55)angle=end;
      else angle=end*(1-ease((sec-1.55)/.40));
      fg.rotation.y=angle;fridge.userData.open=sec>=.70&&sec<1.55;
    },()=>{fridge.userData.busy=false;fridge.userData.open=false;fg.rotation.y=0});
    return true;
  };
  const sink=location('sink','Кухонна мийка','Помити чашку',15.48,8.00,-pi/2,[14.66,8.00],'appliance');
  const deck=geo('sink-deck-v5',()=>{let sh=new T.Shape();sh.moveTo(-.404,-.27);sh.lineTo(.404,-.27);sh.lineTo(.404,.27);sh.lineTo(-.404,.27);sh.closePath();let h=new T.Path();h.absellipse(0,0,.365,.235,0,2*pi,true);sh.holes.push(h);const g=new T.ExtrudeGeometry(sh,{depth:.012,bevelEnabled:false,curveSegments:18});g.rotateX(-pi/2);return g});
  mesh(sink,deck,'silver',0,.972,0);bowl(sink,0,.985,0,.73,.47,.16,'metal');ring(sink,0,.986,0,.363,.010,'silver',1,.645);
  cyl(sink,0,.838,0,.048,.048,.008,'graphite',16);ring(sink,0,.849,0,.035,.008,'silver');
  for(let i=0;i<5;i++){let a=i*2*pi/5;oval(sink,.022*Math.cos(a),.851,.022*Math.sin(a),.012,.004,.012,'dark')}
  // Tall gooseneck tap and separate working lever physically mounted at rear.
  const path=new T.CatmullRomCurve3([new T.Vector3(0,.981,-.213),new T.Vector3(0,1.20,-.214),new T.Vector3(0,1.27,-.041),new T.Vector3(0,1.20,.095)]);
  mesh(sink,new T.TubeGeometry(path,15,.019,8,false),'silver');
  cyl(sink,0,.992,-.21,.035,.038,.026,'silver',16);
  rod(sink,[-.355,.985,.120],[-.355,1.038,.120],.021,'silver');rod(sink,[-.355,1.038,.120],[-.310,1.055,.165],.016,'silver');
  contacts(sink,'reach',null,[-.332,1.071,.144]);contacts(sink,'wash',[.048,1.10,.095],[-.048,1.10,.095]);
  const stove=location('stove','Плита та духовка','Поставити чайник',15.50,6.07,-pi/2,[14.63,6.08],'appliance');
  soft(stove,0,.982,0,.77,.037,.53,'ink',.012);for(let s of [-1,1])for(let q of [-1,1]){cyl(stove,s*.205,1.004,q*.132,.093,.092,.012,'iron');cyl(stove,s*.205,1.011,q*.132,.060,.060,.008,'black')}
  soft(stove,0,.535,.331,.78,.64,.065,'graphite',.020);box(stove,0,.51,.368,.62,.37,.017,'screen');rod(stove,[-.30,.76,.401],[.30,.76,.401],.016,'metal');
  for(let i=0;i<4;i++){const knob=cyl(stove,-.276+i*.18,.815,.397,.036,.036,.026,'silver',14);knob.rotation.x=pi/2;box(stove,-.276+i*.18,.83,.415,.013,.028,.012,'dark')}
  cyl(stove,.19,1.12,-.12,.1,.132,.18,'orange');oval(stove,.19,1.225,-.12,.203,.053,.20,'brass');rod(stove,[.11,1.18,-.12],[.13,1.34,-.12],.013,'walnut');rod(stove,[.13,1.34,-.12],[.25,1.34,-.12],.015,'walnut');rod(stove,[.25,1.34,-.12],[.27,1.18,-.12],.013,'walnut');
  const spout=new T.CatmullRomCurve3([new T.Vector3(.09,1.10,-.12),new T.Vector3(.015,1.14,-.12),new T.Vector3(-.03,1.20,-.12)]);
  mesh(stove,new T.TubeGeometry(spout,10,.026,8,false),'brass');cyl(stove,.19,1.272,-.12,.025,.025,.042,'walnut',12);
  contacts(stove,'cook',[.19,1.355,-.120],[-.096,.815,.429],[0,1,0],[0,0,1]);
  contacts(stove,'reach',null,[.084,.815,.429],[0,0,1],[0,0,1]);
  const coff=location('coffee','Кавоварка','Зварити еспресо',13.77,11.6,pi,[13.76,10.87],'appliance');
  soft(coff,0,1.16,0,.37,.39,.27,'rust',.04);soft(coff,0,1.273,.145,.32,.115,.15,'walnut',.025);soft(coff,0,1.003,.155,.37,.064,.23,'graphite',.016);const espressoCup=mug(coff,-.01,1.041,.175,'cream');espressoCup.rotation.y=pi;oval(coff,.094,1.321,.14,.042,.044,.019,'brass');soft(coff,.34,1.125,0,.151,.30,.162,'wood',.03);cyl(coff,.34,1.296,0,.093,.07,.07,'metal');
  const portafilter=group(coff,-.01,1.216,.164);cyl(portafilter,0,0,0,.049,.043,.039,'silver',16);rod(portafilter,[0,-.006,.040],[0,-.006,.139],.018,'walnut');
  for(let j=0;j<7;j++)box(coff,-.14+j*.043,1.039,.155,.012,.008,.18,'metal');
  contacts(coff,'drink',null,gripNode(espressoCup,'espresso cup handle',.108,.081,0),[1,0,0],[1,0,0]);
  contacts(coff,'reach',null,[.094,1.321,.163],[0,0,1],[0,0,1]);contacts(coff,'cook',null,gripNode(portafilter,'portafilter grip',0,.013,.102));
  const mugs=group(coff,-.41,.99,.02);mug(mugs,0,0,0,'teal');mug(mugs,0,.15,0,'flax');
  const island=location('island','Кухонний острів','Приготувати перекус',13.44,8.50,0,[13.46,7.27],'desk');
  soft(island,0,.47,0,1.24,.84,1.82,'jade',.034);soft(island,0,.94,0,1.36,.137,2.02,'grain',.028);for(let k=0;k<12;k++)box(island,0,1.012,-.86+k*.155,1.28,.006,.009,'wood');book(island,-.28,1.013,.55,.42,.29,'rust',-.17);
  for(let i=0;i<3;i++){box(island,0,.49-i*.218,-.926,.76,.185,.039,'jade');rod(island,[-.15,.52-i*.218,-.956],[.15,.52-i*.218,-.956],.016,'brass')}
  soft(island,.15,1.038,-.755,.62,.051,.35,'oak',.023);for(let i=0;i<3;i++)oval(island,-.04+i*.09,1.086,-.705,.095,.075,.09,i%2?'plant':'orange');
  cyl(island,-.24,1.085,.27,.18,.108,.13,'linen',24);cyl(island,-.24,1.148,.27,.144,.144,.015,'flax',20);
  for(let i=0;i<5;i++){let a=i*2.7;oval(island,-.24+.09*Math.sin(a),1.18,.27+.09*Math.cos(a),.105,.10,.11,['coral','olive','sun'][i%3]);}
  // Knife handle and steel wedge lie on the front edge of the wooden board.
  soft(island,.39,1.078,-.87,.045,.036,.148,'charcoal',.009);
  const blade=geo('knife-wedge-v5',()=>{const v=[-.020,0,0,.020,0,0,.022,0,.15,-.004,0,.205,-.015,0,.155,-.020,.009,0,.020,.009,0,.022,.006,.15,-.004,.003,.205,-.015,.007,.155];const f=[0,1,2,0,2,4,4,2,3,5,7,6,5,9,7,9,8,7,0,5,6,0,6,1,1,6,7,1,7,2,2,7,8,2,8,3,3,8,9,3,9,4,4,9,5,4,5,0];const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(f);g.computeVertexNormals();return g});
  mesh(island,blade,'silver',.39,1.061,-.801);
  contacts(island,'cook',[-.04,1.132,-.705],[.39,1.111,-.87]);contacts(island,'work',[-.04,1.132,-.705],[.39,1.111,-.87]);
  contacts(island,'eat',[-.04,1.132,-.705],null);contacts(island,'reach',null,[.39,1.111,-.87]);

  const hood=group(facades.east,15.54,0,6.07,-pi/2);
  soft(hood,0,2.005,0,.88,.16,.59,'metal',.036);soft(hood,0,2.37,-.13,.37,.67,.27,'metal',.025);box(hood,0,1.92,.065,.69,.025,.44,'charcoal');
  const pantry=location('pantry','Полиця зі спеціями','Обрати спеції',15.80,9.46,-pi/2,[14.7,9.52]);for(let k=0;k<2;k++){box(pantry,0,1.43+k*.37,0,.98,.054,.21,'wood');for(let i=0;i<4;i++){cyl(pantry,-.34+i*.22,1.553+k*.37,0,.068,.07,.18,['wine','brass','cream','teal'][i]);cyl(pantry,-.34+i*.22,1.66+k*.37,0,.07,.07,.04,'walnut')}}
  // The actual job archive is an empty tray until a verified delivery arrives.
  const archive=location('folder','Тумба готових робіт','Роздивитися папки',5.15,6.00,0,[5.20,6.68],'other');
  soft(archive,0,.425,0,1.08,.77,.44,'walnut');soft(archive,0,.85,0,1.14,.088,.50,'wood');for(let side of [-1,1]){box(archive,side*.26,.49,.229,.46,.50,.024,'oak');oval(archive,side*.085,.53,.249,.06,.04,.027,'brass')}
  soft(archive,0,.91,0,.66,.035,.43,'graphite',.014);
  const reserves=[];
  for(let i=0;i<5;i++){const f=group(archive,Math.sin(i*2.7)*.035,.934+i*.032,0,-.045+i*.02);
    f.userData.keepMoving=true;const c=['brass','denim','rust','teal','wine'][i];
    soft(f,0,0,0,.53,.012,.34,c,.004);box(f,0,.012,0,.49,.016,.313,'paper');soft(f,0,.025,0,.53,.009,.34,c,.003);box(f,-.17,.029,-.186,.151,.008,.058,c);box(f,-.102,.031,-.052,.171,.003,.065,'linen');f.visible=false;reserves.push(f);}
  archive.userData.artifactCount=0;archive.userData.putArtifact=()=>{const i=(archive.userData.artifactCount++)%reserves.length;reserves[i].visible=true;return archive.userData.artifactCount};
  // Remaining real touch surfaces: tray lip, stair rail, shelves, a coat hook,
  // the pillow edge and lamp switch. No dummy point on an invisible object.
  contacts(archive,'read',[.25,.947,.22],[-.25,.947,.22]);contacts(archive,'reach',null,[-.25,.947,.22]);
  contacts(ownerShelf,'read',[.055,1.27,.382],[-.111,1.27,.382],[0,0,1],[0,0,1]);contacts(ownerShelf,'reach',null,[.055,1.27,.382],[0,0,1],[0,0,1]);
  rod(night,[0,.97,-.11],[0,.852,-.11],.007,'brass');oval(night,0,.852,-.11,.029,.043,.029,'brass');contacts(night,'reach',null,[0,.852,-.128],[0,0,-1],[0,0,-1]);
  contacts(wardrobe,'reach',null,[.17,1.60,0],[1,0,0],[1,0,0]);contacts(bed,'reach',null,[.70,.69,.74]);contacts(stair,'reach',[-.77,.91,.08],[.77,.91,.08]);
  contacts(pantry,'reach',null,[.10,1.55,.069],[0,0,1],[0,0,1]);
  const moving=[...reserves];
  const motions=new Map();
  function motion(g,ms,step,done){const token={ms,elapsed:0,step,done};g.userData.motion=token;
    if(typeof requestAnimationFrame!=='function'){step(1);done?.();return}
    motions.set(g,token);step(0);
  }
  H.userData.update=(elapsed,dt)=>{for(const [g,m] of motions){
    m.elapsed+=Math.max(0,Math.min(.1,Number(dt)||0))*1000;
    const t=Math.min(1,m.elapsed/m.ms);m.step(t);
    if(t>=1){motions.delete(g);m.done?.()}
  }};
  // Visible affordances at the model, not just a generic text notification.
  function layer(g,x=0,y=0,z=0){const v=group(g,x,y,z);v.userData.keepMoving=true;v.visible=false;moving.push(v);return v}
  function pulse(obj,v,dur,step){obj.userData.onUse=()=>{v.visible=true;motion(v,dur,step,()=>{v.visible=false})}}
  const pour=layer(sink,0,1.199,.095);rod(pour,[0,0,0],[0,-.18,0],.014,'aqua');pulse(sink,pour,1850,t=>{pour.scale.y=Math.min(1,t*12,(1-t)*13);pour.scale.x=.92+.08*Math.sin(t*46)});
  const sprink=layer(shower,-.18,1.76,.11);for(let i=0;i<7;i++){const a=i*pi*2/7,r=.033;rod(sprink,[Math.cos(a)*r,-.01,Math.sin(a)*r],[Math.cos(a)*.12,-1.43,Math.sin(a)*.12],.006,'glass',5)}
  pulse(shower,sprink,2200,t=>{sprink.scale.y=Math.min(1,t*8,(1-t)*8);sprink.scale.x=.96+.04*Math.sin(t*60)});
  const handWash=layer(ws,0,1.073,.062);rod(handWash,[0,0,0],[0,-.13,0],.010,'aqua');pulse(ws,handWash,1700,t=>{handWash.scale.y=Math.min(1,t*11,(1-t)*11)});
  const espresso=layer(coff,-.01,1.216,.164);rod(espresso,[0,0,0],[0,-.052,0],.006,'walnut');pulse(coff,espresso,2400,t=>{espresso.scale.y=.25+.75*Math.min(1,t*14,(1-t)*14)});
  const burner=layer(stove,.19,1.018,-.12);for(let i=0;i<8;i++){let a=i*pi/4;oval(burner,.11*Math.cos(a),.007,.11*Math.sin(a),.033,.055,.033,'sun')}pulse(stove,burner,2600,t=>{burner.scale.y=.81+.19*Math.sin(t*79)});
  const tl=layer(tv,0,1.025,.023);box(tl,0,0,0,1.234,.608,.007,'teal');for(let k=0;k<6;k++){let l=.04*Math.sin(k*1.6);rod(tl,[-.54+k*.18,-.13+l,.015],[-.36+k*.18,.05*Math.cos(k)-.01,.015],.013,'sun')};box(tl,-.34,.19,.012,.44,.026,.008,'paper');tv.userData.onUse=()=>{tl.visible=!tl.visible};
  const glow=layer(night,0,1,0);cyl(glow,0,0,0,.102,.173,.193,'paper');night.userData.onUse=()=>{glow.visible=!glow.visible};
  const flush=layer(wcObj,0,.473,-.08);oval(flush,0,0,0,.193,.008,.227,'aqua');pulse(wcObj,flush,1450,t=>{flush.scale.setScalar(.30+.67*Math.abs(Math.cos(t*Math.PI*2)))});
  // Retain full geometry of articulated layers within independently batched props.
  // Local batching keeps ring handles, drawer fronts and book spines actual meshes without
  // thousands of draw calls. Moving hinge subtrees stay independent. No external textures.
  const combinedPaint=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.79,metalness:.055});combinedPaint.name='Фарба, дерево, тканина • палітра будинку';
  function batch(g){g.updateMatrixWorld(true);const inv=g.matrixWorld.clone().invert(),bins=new Map(),orig=[];
   const visit=o=>{for(let m of [...o.children]){if(m.isMesh){const k='paint';let bucket=bins.get(k);if(!bucket){bucket={mat:combinedPaint,pos:[],nrm:[],col:[]};bins.set(k,bucket)}const transform=new T.Matrix4().multiplyMatrices(inv,m.matrixWorld),nm=new T.Matrix3().getNormalMatrix(transform);const p=m.geometry.getAttribute('position'),n=m.geometry.getAttribute('normal'),idx=m.geometry.index,v=new T.Vector3(),nv=new T.Vector3();
      for(let j=0,L=idx?idx.count:p.count;j<L;j++){let i=idx?idx.getX(j):j;v.fromBufferAttribute(p,i).applyMatrix4(transform);nv.fromBufferAttribute(n,i).applyNormalMatrix(nm);bucket.pos.push(v.x,v.y,v.z);bucket.nrm.push(nv.x,nv.y,nv.z);const c=m.material.color;bucket.col.push(c.r,c.g,c.b)}orig.push(m)
    }else if(!m.userData.keepMoving)visit(m)}};visit(g);
   for(let m of orig)m.removeFromParent();
   for(const b of bins.values()){const out=new T.BufferGeometry();out.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));out.setAttribute('normal',new T.Float32BufferAttribute(b.nrm,3));out.setAttribute('color',new T.Float32BufferAttribute(b.col,3));out.computeBoundingSphere();const m=new T.Mesh(out,b.mat);m.castShadow=false;m.receiveShadow=true;g.add(m)}}
  // Door pivots use the first child; fridge has multiple mesh children before its pivot.
  for(let s of interactive)if(s.kind==='door'){const hinge=s.object.children[0];hinge.userData.keepMoving=true;for(const p of s.object.userData.leaves||[]){p.userData.keepMoving=true;batch(p)}batch(hinge)}
  for(const layer of moving)batch(layer);fg.userData.keepMoving=true;batch(fg);batch(staticG);batch(wallG);for(const g of Object.values(facades))batch(g);
  for(let s of interactive){batch(s.object);register(s)}
  for(const g of cache.values())g.dispose();for(const m of Object.values(ms))m.dispose();
  return H;
}

// The scene controller updates prop motion in the main render loop; no detached timers.
export function updateGround(root,elapsedSeconds,dt){root?.userData?.update?.(elapsedSeconds,dt)}
