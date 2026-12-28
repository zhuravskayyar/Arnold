// Arnold HQ • житлове крило. Room coordinates start at the common hallway.
import * as T from './arnold-three.js';

export function buildUpper(root, register = () => {}) {
  const upper = new T.Group(); upper.name = 'Житлове крило • 2 поверх'; upper.position.y = 3.2; root.add(upper);
  const geos=new Map(), buckets=new Map(), interact=[];
  const prim=(key,fn)=>{if(!geos.has(key))geos.set(key,fn());return geos.get(key)};
  const round=prim('round',()=>{
    const s=new T.Shape(), r=.12, k=.5; s.moveTo(-k+r,-k);s.lineTo(k-r,-k);s.quadraticCurveTo(k,-k,k,-k+r);
    s.lineTo(k,k-r);s.quadraticCurveTo(k,k,k-r,k);s.lineTo(-k+r,k);s.quadraticCurveTo(-k,k,-k,k-r);s.lineTo(-k,-k+r);s.quadraticCurveTo(-k,-k,-k+r,-k);
    const g=new T.ExtrudeGeometry(s,{depth:.88,bevelEnabled:true,bevelThickness:.06,bevelSize:.038,bevelSegments:1,curveSegments:2});g.translate(0,0,-.44);return g;
  });
  const cube=prim('box',()=>new T.BoxGeometry()), cyl=prim('cyl',()=>new T.CylinderGeometry(.5,.5,1,10)), ball=prim('ball',()=>new T.SphereGeometry(.5,10,7));
  const cone=prim('cone',()=>new T.ConeGeometry(.5,1,10)), torus=prim('torus',()=>new T.TorusGeometry(.44,.06,5,14));
  const white='#ede4d2', trim='#705545', oak='#986e4c', dark='#343541', black='#252738', brass='#e3ba77', pale='#c69c6a', ink='#252f37', tile='#85a7a5';
  const group=(parent,name)=>{const a=new T.Group();a.name=name;parent.add(a);return a;};
  const shell=group(upper,'Паркет, сходовий майданчик і коридор');
  const q=new T.Quaternion(), eu=new T.Euler(), xyz=new T.Vector3(), scl=new T.Vector3();
  // Batch by interactive prop + material, retaining independent hit areas and wall toggles.
  function shape(obj,g,c,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    let bucket=buckets.get(obj);if(!bucket)buckets.set(obj,bucket=new Map()); let arr=bucket.get(c);if(!arr)bucket.set(c,arr=[]);
    xyz.set(x,y,z);scl.set(w,h,d);q.setFromEuler(eu.set(rx,ry,rz));arr.push([g,new T.Matrix4().compose(xyz,q,scl)]);
  }
  const b=(o,c,x,y,z,w,h,d,...rot)=>shape(o,cube,c,x,y,z,w,h,d,...rot);
  const r=(o,c,x,y,z,w,h,d,...rot)=>shape(o,round,c,x,y,z,w,h,d,...rot);
  const e=(o,c,x,y,z,w,h,d,...rot)=>shape(o,ball,c,x,y,z,w,h,d,...rot);
  const cy=(o,c,x,y,z,w,h,d,...rot)=>shape(o,cyl,c,x,y,z,w,h,d,...rot);
  const ring=(o,c,x,y,z,w,h,d,...rot)=>shape(o,torus,c,x,y,z,w,h,d,...rot);
  const rod=(o,c,a,b1,th)=>{let v=new T.Vector3(...a),d=new T.Vector3(...b1).sub(v),l=d.length();v.addScaledVector(d,.5);let q1=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()),rot=new T.Euler().setFromQuaternion(q1);cy(o,c,v.x,v.y,v.z,th,l,th,rot.x,rot.y,rot.z)};
  // Actual sculpted textiles and hollow ceramic bowls: curved surfaces with normal gradients,
  // not a rectangular panel painted to look like a blanket or a basin.
  function quiltSurface(kind){
    return prim('quilt-'+kind,()=>{
      const pos=[],ix=[],div=18;
      for(let j=0;j<=div;j++)for(let i=0;i<=div;i++){
        const x=i/div-.5,z=j/div-.5,drop=(Math.abs(x)/.5)**8;
        const bend=.028*Math.sin((x*4.8+z*.8+kind)*Math.PI*2)+.014*Math.cos((z*7.0-x*.85+kind*.6)*Math.PI*2);
        pos.push(x,.07+bend*(1-drop)-.20*drop,z);
      }
      for(let j=0;j<div;j++)for(let i=0;i<div;i++){let a=j*(div+1)+i;ix.push(a,a+div+1,a+1,a+1,a+div+1,a+div+2)}
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ix);g.computeVertexNormals();return g;
    });
  }
  function ceramicShape(kind=4) {
    return prim('vessel-'+kind,()=>{
      const n=40,pos=[],ix=[];
      // Section: plinth → curved outside → rolled rim → interior wall → interior floor.
      const contour=[[.24,-.5],[.38,-.47],[.46,-.25],[.5,.30],[.49,.46],[.455,.50],[.425,.44],[.402,.20],[.34,-.16],[.27,-.32],[.004,-.33]];
      for(const [rad,h] of contour)for(let k=0;k<n;k++){let a=k*Math.PI*2/n,c=Math.cos(a),q=Math.sin(a);
        pos.push(rad*Math.sign(c)*Math.pow(Math.abs(c),2/kind),h,rad*Math.sign(q)*Math.pow(Math.abs(q),2/kind));
      }
      for(let j=0;j<contour.length-1;j++)for(let k=0;k<n;k++){let a=j*n+k,c=j*n+(k+1)%n;ix.push(a,a+n,c,c,a+n,c+n);}
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ix);g.computeVertexNormals();return g;
    });
  }
  const styles=[
    {wood:'#b28c62',frame:'#b0865f',desk:'#c39c73',body:'#e7d0ac',paper:'#c9dfd1',floor:'#dac29e'},
    {wood:'#805a40',frame:'#765443',desk:'#956f52',body:'#ead4aa',paper:'#f4d0a1',floor:'#d3ae86'},
    {wood:'#433e46',frame:'#353743',desk:'#66545c',body:'#b9b8cb',paper:'#a0c4ca',floor:'#96939f'},
    {wood:'#a98959',frame:'#b6996e',desk:'#c2a778',body:'#e3dbc6',paper:'#d7e5b3',floor:'#d7c6a9'},
    {wood:'#cc9e83',frame:'#986d74',desk:'#d6baa4',body:'#f3ded1',paper:'#d4c6de',floor:'#e7c7af'},
    {wood:'#70868d',frame:'#526874',desk:'#9daa9a',body:'#cddacf',paper:'#d2e6e1',floor:'#aac3bf'}
  ];
  const animating=new WeakMap();
  function animateHinge(hinge,to,ms=350) {
    const from=hinge.rotation.y,token={};animating.set(hinge,token);
    if(typeof requestAnimationFrame!=='function'){hinge.rotation.y=to;return;}
    const start=performance.now();function step(now){
      if(animating.get(hinge)!==token)return;
      const t=Math.max(0,Math.min(1,(now-start)/ms)),q=t*t*(3-2*t);
      hinge.rotation.y=from+(to-from)*q;if(t<1)requestAnimationFrame(step);
    }requestAnimationFrame(step);
  }
  const infos=[
    ['lin','Лінь','майстерня прототипів',0,0,'#468d86','#bbddbe','#d99c44','прототип','Перевірити прототип'],
    ['samir','Самір','студія бекенду',4,0,'#c17154','#f4bd87','#626a99','табло тестів','Запустити бенчмарк'],
    ['oskar','Оскар','лабораторія інфраструктури',12,0,'#515577','#99a0c9','#ad7850','аналоговий синтезатор','Пограти на синтезаторі'],
    ['daniel','Даніель','кімната алгоритмів',0,1,'#789468','#d3d4a0','#b5755b','телескоп','Глянути в телескоп'],
    ['maya','Мая','тиха артстудія',4,1,'#b76677','#edbfaf','#6c9eac','мольберт','Роздивитися етюд'],
    ['ivo','Іво','кімната контролю якості',12,1,'#527c9b','#b0d7dc','#d7a860','кишенькова консоль','Пройти тестовий рівень']
  ];
  function reg(parent,meta,id,label,action,u,d,kind) {
    const o=group(parent,label);const [x0,side]=meta;
    interact.push({id:'up-'+id,label,action,point:[x0+u,3.2,side?7+d:5-d],object:o,floor:1,kind}); return o;
  }
  // Palm contact frames are authored directly in the registered item's room
  // coordinates. Most surfaces are static; movable handles attach to their
  // real hinge/drawer instead of using a stale world-space position.
  function contacts(o,type,left,right,leftNormal,rightNormal){
    let h=o.userData.hqContacts;if(!h)o.userData.hqContacts=h={};
    const c={};if(left!=null)c.left=left;if(right!=null)c.right=right;
    if(leftNormal)c.leftNormal=leftNormal;if(rightNormal)c.rightNormal=rightNormal;h[type]=c;return c;
  }
  function faceKeys(o,meta,a,b,type,normal=[0,1,0]){
    // Actor faces room-local +Z at the desk. North-side rooms are mirrored,
    // therefore the physical left hand is on the other local X side.
    const flip=!meta[1];contacts(o,type,flip?b:a,flip?a:b,normal,normal);
  }
  function sideKeys(o,meta,a,b,type,normal=[0,1,0]){
    // Facing room-local +X (a signature bench or wash-basin), world-space
    // left/right reverse when the room group is mirrored.
    const flip=!meta[1];contacts(o,type,flip?b:a,flip?a:b,normal,normal);
  }
  function contactAnchor(moving,name,x,y,z){
    const p=new T.Object3D();p.name='Palm · '+name;p.position.set(x,y,z);moving.add(p);return p;
  }
  function animateSlide(panel,to,ms=360){
    const from=panel.position.z,token={};animating.set(panel,token);
    if(typeof requestAnimationFrame!=='function'){panel.position.z=to;return;}
    const start=performance.now();function step(now){if(animating.get(panel)!==token)return;const t=Math.max(0,Math.min(1,(now-start)/ms)),q=t*t*(3-2*t);panel.position.z=from+(to-from)*q;if(t<1)requestAnimationFrame(step);}requestAnimationFrame(step);
  }
  function pulseWater(o,fx,ms=4200){
    let seq=0;o.userData.onUse=()=>{const ti=++seq;fx.visible=true;if(typeof setTimeout==='function'){const tm=setTimeout(()=>{if(ti===seq)fx.visible=false;},ms);if(tm?.unref)tm.unref();}};
  }
  function wall(parent,name){let g=group(parent,name);g.userData.wall=true;return g}
  function floorPiece(x1,x2,z1,z2,c){b(shell,c,(x1+x2)/2,-.09,(z1+z2)/2,x2-x1,.18,z2-z1);}
  floorPiece(0,8,0,12,oak);floorPiece(12,16,0,12,oak);
  floorPiece(8,12,5.55,12,oak);floorPiece(8,9.43,0,5.55,oak);floorPiece(11.62,12,0,5.55,oak);floorPiece(9.43,11.62,0,.52,oak);
  // Real wood parquet, offset plank joints on alternating rows. No floor mesh covers the stair flight.
  function parquet(holder,x0,x1,z0,z1,tints){const stride=.39;let k=0;
    for(let a=z0;a<z1-.01;a+=stride,k++){let width=Math.min(stride,z1-a);let p=x0;
      for(let j=0;p<x1-.01;j++){let len=Math.min(x1-p,(j===0&&k%2?1.05:2.05));b(holder,tints[(k*7+j*3)%tints.length],p+len/2,.006,a+width/2,len-.017,.018,width-.014);p+=len;}
    }}
  const wood=['#ad825d','#b88e68','#b18a67','#ae8766','#bf966d'];
  parquet(shell,0,8,0,12,wood);parquet(shell,12,16,0,12,wood);parquet(shell,8,12,5.55,12,wood);parquet(shell,8,9.43,0,5.55,wood);parquet(shell,11.62,12,0,5.55,wood);parquet(shell,9.43,11.62,0,.52,wood);
  // Runner leaves clear access from the stair; stitch border is built into the textile.
  r(shell,'#435f61',7.9,.036,6.17,15.3,.032,.88); for(const z of [5.82,6.52])b(shell,'#cab184',7.9,.06,z,15.0,.008,.025);
  for(let x=.7;x<15.5;x+=1.02){r(shell,'#af9972',x,.061,6.18,.18,.012,.07,0,.48,0);}
  const rail=group(upper,'Дубові поручні на галереї');
  for(const x of [9.42,11.65]){for(const z of [.58,1.56,2.52,3.5,4.52,5.4]){b(rail,trim,x,.47,z,.073,.93,.073);}
    r(rail,pale,x,.95,3,.105,.105,4.99); b(rail,trim,x,.36,3,.055,.055,4.86);}
  b(rail,pale,10.54,.95,.56,2.26,.105,.105);
  const left=wall(upper,'Західний фасад'),right=wall(upper,'Східний фасад');
  left.userData.cutNormal=[-1,0];right.userData.cutNormal=[1,0];
  for(const [w,x] of [[left,.028],[right,15.972]]){
    b(w,'#d7c6a6',x,.58,6,.12,1.16,12); b(w,trim,x,1.17,6,.15,.06,12);
  }
  // Separate public area from bedrooms without closing the oblique camera view.
  function roomFrame(g,meta,k,bedroom=true){
    const c=bedroom?'#dbcbad':'#b2c7ba',w=wall(g,'Внутрішня невисока перегородка');w.userData.keepInCutaway=true;
    for(const [a,ww] of [[.73,1.46],[3.3,1.4]]){b(w,c,a,.46,.045,ww,.92,.1);b(w,trim,a,.11,.06,ww,.14,.12);b(w,pale,a,.93,.04,ww,.045,.145);}
    b(w,c,.045,.50,2.55,.09,1,4.90);b(w,trim,.055,.085,2.55,.11,.13,4.90);b(w,pale,.046,1.015,2.55,.115,.045,4.90);
    // Keep a low sill in the floor-plan view; actual window posts and upper wall
    // are tucked away in the cutaway rather than leaving furniture suspended.
    b(w,c,2,.405,4.97,4,.81,.10);b(w,trim,2,.08,4.90,4,.10,.055);b(w,pale,2,.825,4.91,4,.045,.18);
    const back=wall(g,'Фасад із вікном');back.userData.cutNormal=[0,meta[1]?1:-1];
    b(back,c,2,.965,4.97,4,.31,.10);b(back,trim,2,1.10,4.83,2.63,.085,.24);
    for(const xx of [.42,3.58])b(back,c,xx,1.47,4.97,.82,.71,.10);
    for(const xx of [.83,2,3.17])b(back,'#52645e',xx,1.54,4.91,.07,.87,.075);
    for(const yy of [1.12,1.94])b(back,trim,2,yy,4.90,2.47,.085,.12);
    const pc=bedroom?infos.find(z=>z[0]===k)[5]:tile,st=bedroom?styles[infos.findIndex(z=>z[0]===k)]:styles[5];
    // Mortised frame and hinge. The entire wall stays fixed; only the door leaf rotates.
    const door=reg(g,meta,k+'-door','Двері • '+(bedroom?infos.find(z=>z[0]===k)[1]:'ванна'),'Відчинити двері',2.08,-.32,'door');
    const hinge=group(door,'Полотно · дверний шарнір');hinge.position.set(1.48,0,.104);
    const dw=1.06,dh=1.89;hinge.rotation.y=-Math.PI*.505;
    r(hinge,st.wood,dw/2,dh/2,0,dw,dh,.064);
    for(const h of [.46,1.28]) {
      r(hinge,st.frame,dw/2,h,-.041,.85,h>.7?.79:.54,.025);
      r(hinge,st.desk,dw/2,h,-.055,.74,h>.7?.68:.43,.022);
      r(hinge,st.frame,dw/2,h,.041,.85,h>.7?.79:.54,.025);
      r(hinge,st.desk,dw/2,h,.055,.74,h>.7?.68:.43,.022);
    }
    for(const z of [-.076,.076]){
      cy(hinge,brass,.91,1.00,z,.074,.04,.074,Math.PI/2);
      rod(hinge,brass,[.91,1.00,z],[.91,1.00,z*1.72],.038);
      r(hinge,brass,.855,1.00,z*1.72,.145,.045,.045);
      // Rounded return prevents the hand from overlapping a knife-like tip.
      e(hinge,brass,.786,1.00,z*1.72,.049,.043,.045);
    }
    for(const y of [.27,1.62]){cy(hinge,brass,.017,y,0,.050,.15,.050);cy(hinge,trim,.017,y+.075,0,.041,.016,.041);}
    // Anchor is part of the actual turning lever and follows its hinge.
    const handle=contactAnchor(hinge,'ручка дверей',.855,1.00,-.13072);
    contacts(door,'door',null,handle,null,[0,0,-1]);contacts(door,'reach',null,handle,null,[0,0,-1]);
    // Threshold + lower casing stay visible during cutaway. The lintel and
    // high casing restore a complete jamb in the architectural exterior.
    for(const x of [1.438,2.59]){
      b(w,st.frame,x,.47,.050,.086,.94,.18);b(w,st.desk,x,.47,.126,.032,.91,.022);
    }
    const jamb=wall(g,'Верхня частина дверної коробки');
    for(const x of [1.438,2.59]){b(jamb,st.frame,x,1.43,.05,.086,.98,.18);b(jamb,st.desk,x,1.43,.126,.032,.95,.022);}
    r(jamb,st.frame,2.014,1.96,.05,1.23,.10,.18);
    b(w,st.desk,2.02,.022,.03,1.07,.041,.24);
    b(w,st.frame,2.87,.76,-.022,.42,.18,.05);b(w,pc,2.87,.76,-.053,.34,.11,.025);
    // The animation state is idempotent and can be reopened by path-following.
    const state=door.userData;state.hinge=hinge.uuid;state.open=true;
    state.doorClearance={center:[meta[0]+2.015,meta[1]?7:5],normal:[0,meta[1]?1:-1],width:1.04,duration:.35};
    state.isDoorOpen=()=>state.open;
    function setDoor(open){if(state.open===open)return open;state.open=open;animateHinge(hinge,open?-Math.PI*.505:0,350);return open}
    state.openDoor=()=>setDoor(true);state.closeDoor=()=>setDoor(false);state.onUse=()=>setDoor(!state.open);
    return w;
  }
  function makeRoom(data,idx){
    const [id,name,title,x0,side,accent,lt,contrast,signature,verb]=data,meta=[x0,side];
    const g=group(upper,name+' · '+title);g.position.set(x0,0,side?7:5);if(!side)g.scale.z=-1;
    const wallLow=roomFrame(g,meta,id),fixed=group(g,'Декор • '+name),st=styles[idx];
    // Framed wallpaper panel below the cutaway, personalized area rugs and warm sconces.
    if(id==='daniel'||id==='maya'||id==='lin'){
      cy(fixed,accent,2.05,.036,2.29,1.51,.032,1.65);cy(fixed,lt,2.05,.057,2.29,1.39,.012,1.49);
      cy(fixed,accent,2.05,.064,2.29,1.24,.006,1.32);
      for(let j=0;j<8;j++){const a=j*Math.PI/4;ring(fixed,lt,2.05+.43*Math.cos(a),.068,2.29+.48*Math.sin(a),.13,.14,.025,Math.PI/2);}
      e(fixed,lt,2.05,.071,2.29,.34,.009,.42);
    }else{
      r(fixed,accent,2.05,.036,2.35,1.46,.032,1.62);
      for(let j=0;j<5;j++){b(fixed,lt,2.05,.056,1.67+j*.30,1.36,.009,.043);}
      for(const x of [1.37,2.74])b(fixed,lt,x,.059,2.35,.03,.010,1.53);
      for(let i=0;i<8;i++)for(const z of [1.51,3.20])b(fixed,st.paper,1.43+i*.17,.039,z,.032,.022,.12);
    }
    // A real woven roller shade is fitted above the window, alongside the
    // removable façade, rather than a texture pasted onto an empty plane.
    const shade=wall(g,'Рулонна штора');shade.userData.cutNormal=[0,side?1:-1];
    rod(shade,st.wood,[.82,1.89,4.78],[3.18,1.89,4.78],.065);
    r(shade,st.body,2.0,1.73,4.80,2.30,.30,.047);
    for(let i=0;i<19;i++){b(shade,st.paper,.9+i*.12,1.72,4.771,.014,.254,.018);}
    rod(shade,st.wood,[.85,1.56,4.775],[3.15,1.56,4.775],.025);
    rod(shade,brass,[3.19,1.85,4.79],[3.19,1.43,4.79],.012);
    const bed=reg(g,meta,id+'-bed','Ліжко • '+name,'Відпочити',1.64,3.24,'bed');
    const frame=st.frame;
    // Mattress stays at a normal character-height. Individual frame designs preserve
    // the same docking positions and leave a continuous 1.0 m bed-side aisle.
    if(id==='oskar'){
      for(const x of [.18,1.35])for(const z of [2.73,4.72])cy(bed,ink,x,.30,z,.062,.61,.062);
      for(const x of [.18,1.35])rod(bed,st.wood,[x,.28,2.74],[x,.28,4.73],.071);
      for(const z of [2.73,4.72])rod(bed,frame,[.18,.40,z],[1.35,.40,z],.081);
      for(const x of [.29,.50,.73,.96,1.19])rod(bed,frame,[x,.41,4.74],[x,.99,4.74],.042);
      rod(bed,st.wood,[.16,1.01,4.74],[1.37,1.01,4.74],.075);
    }else if(id==='maya'){
      for(const x of [.24,1.30])for(const z of [2.76,4.67])cy(bed,frame,x,.16,z,.09,.30,.09);
      r(bed,frame,.77,.32,3.73,1.38,.22,2.12);r(bed,'#ad7f8e',.77,.67,4.74,1.38,1.03,.15);
      e(bed,'#ad7f8e',.77,1.12,4.74,1.34,.28,.14);
      for(let j=0;j<3;j++)for(let i=0;i<4;i++)e(bed,'#8e697e',.34+i*.29,.49+j*.22,4.655,.06,.06,.035);
    }else if(id==='lin'||id==='ivo'){
      r(bed,frame,.77,.22,3.73,1.38,.41,2.16);
      for(const z of [3.15,4.19]){r(bed,st.wood,1.466,.23,z,.07,.25,.90);b(bed,brass,1.511,.23,z,.026,.052,.23);}
      r(bed,st.wood,.77,.67,4.77,1.39,.94,.105);
      for(let i=0;i<6;i++)b(bed,frame,.25+i*.205,.79,4.694,.035,.61,.035);
    }else{
      for(const x of [.25,1.29])for(const z of [2.77,4.69])cy(bed,frame,x,.21,z,.115,.38,.115);
      r(bed,frame,.77,.32,3.73,1.38,.19,2.16);r(bed,st.wood,.77,.69,4.76,1.40,1.06,.105);
      for(let j=0;j<4;j++)r(bed,st.frame,.30+j*.31,.86,4.7,.265,.48,.052);
      r(bed,frame,.77,1.22,4.77,1.43,.09,.15);
    }
    r(bed,st.body,.77,.448,3.73,1.25,.25,2.09);r(bed,white,.77,.575,3.74,1.25,.055,2.07);
    r(bed,accent,.77,.615,3.42,1.25,.062,1.49);
    shape(bed,quiltSurface(idx),accent,.77,.639,3.43,1.29,.26,1.51);
    // Folded duvet edge and piping, woven quilting stitches are raised textiles.
    r(bed,lt,.77,.685,4.09,1.30,.086,.21);
    for(const x of [.16,1.38])r(bed,lt,x,.615,3.42,.022,.04,1.41);
    if(id==='maya'||id==='samir'||id==='ivo'){
      for(let j=0;j<4;j++)for(let i=0;i<3;i++){let x=.36+i*.4,z=2.90+j*.31;
        r(bed,idx===4?st.paper:lt,x,.670,z,.20,.009,.12,0,(j%2?1:-1)*.52,0);
      }
    }else for(let j=0;j<4;j++){b(bed,lt,.77,.670,2.85+j*.24,1.14,.012,.024);}
    for(let i=0;i<(id==='maya'||id==='samir'?2:1);i++){
      const count=id==='maya'||id==='samir'?2:1;let x=count===2?.47+.60*i:.77;
      r(bed,idx%2?white:lt,x,.665,4.43,count===2?.53:.84,.17,.39,0,(i%2?.09:-.055),0);
      r(bed,white,x,.691,4.43,count===2?.43:.69,.10,.34,0,(i%2?.09:-.055),0);
    }
    if(id==='daniel'||id==='lin'||id==='maya'){
      const x=.22,z=4.52;rod(bed,brass,[x,.74,z],[x,1.17,z],.028);
      rod(bed,st.wood,[x,1.17,z],[x+.11,1.26,z-.09],.030);
      shape(bed,cone,st.paper,x+.15,1.23,z-.12,.19,.16,.19,-.24,0,.24);
    }
    // Mattress piping and fabric tuft seam physically read at close zoom.
    for(const z of [2.72,4.77])rod(bed,st.body,[.18,.553,z],[1.36,.553,z],.024);
    for(const x of [.16,1.39])rod(bed,white,[x,.553,2.75],[x,.553,4.73],.017);
    contacts(bed,'reach',null,[1.382,.667,3.28],null,[1,0,0]);
    const desk=reg(g,meta,id+'-desk','Робочий стіл • '+name,'Сісти до роботи',2.70,3.12,'desk');
    if(id==='lin'||id==='daniel'){
      for(const x of [2.07,3.65])for(const z of [3.98,4.57]){rod(desk,st.wood,[x,.10,z],[x+(x<2.8?.08:-.08),.81,z],.082);}
    }else if(id==='oskar'||id==='ivo'){
      for(const x of [2.12,3.61]){
        rod(desk,st.wood,[x,.10,3.97],[x,.10,4.58],.073);rod(desk,st.wood,[x,.1,3.97],[x,.81,4.56],.061);rod(desk,st.wood,[x,.1,4.58],[x,.81,3.97],.061);
      }
    }else{
      for(const x of [2.07,3.65])for(const z of [3.98,4.57]){b(desk,st.wood,x,.43,z,.075,.82,.075);}
      r(desk,st.wood,3.43,.42,4.26,.45,.75,.70);
      for(let j=0;j<3;j++){r(desk,st.frame,3.43,.23+j*.20,3.91,.40,.16,.03);b(desk,brass,3.43,.23+j*.2,3.878,.16,.032,.035);}
    }
    r(desk,st.desk,2.86,.88,4.28,1.78,.11,.83);b(desk,st.wood,2.85,.75,4.55,1.59,.18,.08);
    // Computer styles follow the owner; screen content is not shared geometry.
    const dual=id==='samir'||id==='oskar', laptop=id==='lin'||id==='daniel';
    if(laptop){
      r(desk,st.wood,2.72,.966,4.145,.79,.05,.54);r(desk,ink,2.72,1.163,4.385,.78,.46,.046,-.25);
      b(desk,id==='lin'?'#436965':'#475b70',2.72,1.163,4.357,.70,.385,.017,-.25);
      for(let i=0;i<3;i++)b(desk,st.paper,2.57+i*.035,1.27-i*.075,4.335,.24+i*.04,.018,.012,-.25);
      for(let y=0;y<4;y++)for(let x=0;x<8;x++)b(desk,'#aeb4ac',2.405+x*.082,1.0,3.985+y*.077,.053,.009,.047);
    }else{
      const mons=dual?[2.36,3.09]:[2.70];
      for(const [j,cx] of mons.entries()){
        const mw=dual?.68:1.03;
        r(desk,ink,cx,1.30,4.48,mw,.60,.085);b(desk,id==='maya'?'#f8c5a5':'#3c5961',cx,1.30,4.429,mw-.085,.51,.02);
        if(id==='maya'){
          e(desk,'#a87494',cx-.14,1.32,4.411,.33,.31,.019);e(desk,'#be9a69',cx+.09,1.39,4.411,.34,.20,.019);
          for(let t=0;t<3;t++)b(desk,st.paper,cx+.32,1.15+t*.085,4.411,.07,.045,.015);
        } else if(id==='ivo'){
          for(let t=0;t<6;t++){b(desk,t%3===0?'#dca571':'#7ebd9c',cx-.31+t*.12,1.18+t*.037,4.411,.073,.17+t*.025,.016);}
        }else for(let i=0;i<5;i++){b(desk,i%2?lt:'#8fdccb',cx-.18+.022*i+(i%2?.045:0),1.46-i*.073,4.407,.12+i*.064,.019,.012);}
        b(desk,ink,cx,1.00,4.48,.065,.19,.075);r(desk,dark,cx,.952,4.44,.28,.033,.20);
      }
      r(desk,dark,2.63,.964,4.02,.66,.033,.25);for(let y=0;y<3;y++)for(let x=0;x<8;x++)b(desk,'#aeb4ac',2.355+x*.076,.985,3.952+y*.066,.048,.009,.035);
    }
    // Physical connections and supports, with room under the desktop.
    rod(desk,st.wood,[2.19,.727,4.56],[3.54,.727,4.56],.048);
    for(const x of [2.14,3.58])rod(desk,trim,[x,.72,4.55],[x,.83,4.4],.037);
    if(laptop){
      rod(desk,dark,[2.36,1.00,4.376],[3.08,1.00,4.376],.052);
      r(desk,'#b4b1a1',2.72,.996,3.906,.30,.013,.105);
      for(let j=0;j<3;j++)b(desk,'#515856',3.08,.966,4.025+j*.105,.009,.023,.052);
      r(desk,st.wood,3.49,.33,4.36,.36,.53,.58);
      r(desk,st.desk,3.49,.606,4.36,.38,.037,.60);
      for(let j=0;j<2;j++){r(desk,st.frame,3.49,.26+j*.26,4.066,.33,.23,.04);rod(desk,brass,[3.42,.26+j*.26,4.035],[3.56,.26+j*.26,4.035],.022);}
    }else if(dual||id==='ivo'){
      // Ventilated small desktop PC under the side of the table.
      r(desk,ink,3.48,.325,4.42,.28,.52,.52);
      for(let j=0;j<5;j++)rod(desk,'#798486',[3.37,.16+j*.07,4.145],[3.59,.16+j*.07,4.145],.014);
      cy(desk,'#8dc7a3',3.48,.522,4.143,.053,.015,.053,Math.PI/2);
    }
    const leftKey=laptop?[2.545,1.027,4.072]:[2.48,1.012,4.02];
    const rightKey=laptop?[2.815,1.027,4.072]:[2.765,1.012,4.02];
    faceKeys(desk,meta,leftKey,rightKey,'type');
    faceKeys(desk,meta,leftKey,[3.13,1.027,3.975],'work');
    faceKeys(desk,meta,leftKey,[3.13,1.027,3.975],'check');
    faceKeys(desk,meta,leftKey,rightKey,'console');
    contacts(desk,'reach',null,[3.13,1.027,3.975],null,[0,1,0]);
    const lampColor=idx%2===0?accent:contrast;
    e(desk,'#343c40',3.13,.97,3.975,.12,.064,.17);
    cy(desk,lampColor,3.52,.962,4.44,.23,.05,.23);rod(desk,st.wood,[3.52,.98,4.43],[3.56,1.33,4.43],.04);rod(desk,brass,[3.56,1.33,4.43],[3.40,1.47,4.37],.034);
    shape(desk,cone,accent,3.36,1.43,4.35,.23,.18,.23,-.27,0,.44);
    // Personal objects on desk: cup, notebook, drawing tablet, compact audio.
    if(id==='maya'){
      // Low angled digitizer with a bevel, raised glass and a real stylus.
      r(desk,st.wood,3.235,.966,4.15,.36,.048,.29,-.10);
      r(desk,dark,3.235,.998,4.15,.37,.036,.30,-.10);
      r(desk,'#a9b5b9',3.235,1.015,4.15,.32,.011,.25,-.10);
      rod(desk,ink,[3.07,1.034,4.13],[3.32,1.034,4.06],.020);
      contacts(desk,'read',[3.13,1.035,4.20],[3.23,1.040,4.10],[0,1,0],[0,1,0]);
    }else if(id==='oskar'){
      for(const x of [2.12,3.62]){
        r(desk,ink,x,1.10,4.54,.18,.30,.17);e(desk,'#777588',x,1.13,4.445,.1,.1,.025);
        ring(desk,trim,x,1.13,4.428,.11,.11,.013);e(desk,'#7c817e',x,1.16,4.440,.052,.052,.012);
      }
    }else {
      // Hollow ceramic mug with rolled lip; its exact handle is the grip.
      shape(desk,ceramicShape(2),st.paper,2.15,1.025,4.15,.15,.16,.15);
      ring(desk,st.paper,2.25,1.025,4.15,.095,.095,.055,0,Math.PI/2);
      cy(desk,'#a78d65',2.15,.996,4.15,.102,.008,.102);
      contacts(desk,'drink',null,[2.25,1.025,4.15],null,[1,0,0]);
      // Two bound paper leaves, central gutter and handwritten line strokes.
      r(desk,st.paper,3.23,.973,4.05,.15,.033,.23,0,0,-.055);
      r(desk,st.paper,3.39,.973,4.05,.15,.033,.23,0,0,.055);
      rod(desk,contrast,[3.31,.959,3.94],[3.31,.959,4.16],.016);
      for(let i=0;i<4;i++){b(desk,contrast,3.23,.992,3.98+i*.047,.105,.005,.009);b(desk,contrast,3.39,.992,3.98+i*.047,.105,.005,.009);}
      faceKeys(desk,meta,[3.23,1.014,4.05],[3.39,1.014,4.05],'read');
    }
    const chair=reg(g,meta,id+'-chair','Крісло • '+name,'Сісти',2.85,3.17,'seat');
    // Tuck the seat beneath the desk; the registered approach stays outside
    // its backrest. This shortens seated hand reach by 26 cm without moving
    // any keyboard target into empty air. The 1.0 m side aisle stays clear.
    chair.position.z=.26;
    r(chair,accent,2.81,.49,3.41,.63,.13,.60);
    if(id==='maya'){
      e(chair,accent,2.81,.81,3.14,.68,.66,.18);for(const x of [2.52,3.10])rod(chair,st.wood,[x,.12,3.28],[x,.51,3.45],.055);
    }else if(id==='daniel'){
      for(const x of [2.56,3.06])for(const z of [3.2,3.64])rod(chair,st.wood,[x+(x<2.8?-.03:.03),.05,z],[x,.48,z],.065);
      r(chair,st.wood,2.81,.84,3.16,.60,.54,.10);r(chair,accent,2.81,.84,3.24,.51,.39,.09);
    }else{
      r(chair,accent,2.81,.84,3.16,.60,.59,.10,-.08);
      if(id==='samir'||id==='oskar'){
        for(const x of [2.51,3.10]){rod(chair,ink,[x,.5,3.36],[x,.73,3.36],.05);r(chair,ink,x,.74,3.40,.1,.05,.34);}
      }
      cy(chair,ink,2.81,.26,3.43,.10,.37,.10);
      for(let j=0;j<5;j++){let th=j*Math.PI*2/5+.76,X=2.81+Math.cos(th)*.36,Z=3.43+Math.sin(th)*.36;rod(chair,dark,[2.81,.15,3.43],[X,.10,Z],.055);e(chair,ink,X,.095,Z,.095,.13,.095);}
    }
    // A shaped edge seam and seat support are real parts at full zoom.
    for(const x of [2.54,3.08])rod(chair,st.wood,[x,.416,3.19],[x,.416,3.63],.033);
    rod(chair,st.frame,[2.54,.42,3.17],[3.08,.42,3.17],.038);
    contacts(chair,'reach',null,[2.81,.91,id==='maya'?3.040:3.115],null,[0,0,-1]);
    const shelf=reg(g,meta,id+'-store','Шафа • '+name,'Оглянути речі',1.32,1.55,'other');
    // Storage doors face the clear bed-side aisle, not the wall. Rotation
    // around the original footprint centre retains the established route.
    const cabinet=group(shelf,'Корпус шафи');cabinet.position.set(1.89,0,.77);cabinet.rotation.y=-Math.PI/2;
    if(id==='oskar'||id==='ivo'){
      for(const x of [.145,.975])r(cabinet,st.wood,x,.67,1.33,.060,1.24,.65);
      r(cabinet,st.wood,.56,.086,1.33,.83,.10,.65);b(cabinet,st.wood,.56,.67,1.63,.82,1.22,.045);
      r(cabinet,st.frame,.56,1.34,1.33,.94,.07,.68);b(cabinet,st.wood,.56,.956,1.35,.82,.055,.61);
      for(let j=0;j<3;j++){r(cabinet,st.desk,.56,.25+j*.291,1.00,.82,.25,.049);rod(cabinet,ink,[.45,.25+j*.291,.965],[.67,.25+j*.291,.965],.031);}
      const drawer=group(cabinet,'Верхня висувна шухляда');
      r(drawer,st.desk,.56,1.123,1.00,.82,.25,.049);
      rod(drawer,ink,[.44,1.123,.958],[.68,1.123,.958],.032);
      r(drawer,st.frame,.56,1.114,1.16,.76,.045,.35);
      for(const x of [.195,.925])b(drawer,st.wood,x,1.18,1.17,.026,.13,.34);
      b(drawer,st.wood,.56,1.18,1.328,.73,.13,.026);
      r(drawer,st.paper,.37,1.176,1.18,.27,.078,.20);
      ring(drawer,ink,.68,1.19,1.17,.20,.20,.047,Math.PI/2);
      const grip=contactAnchor(drawer,'ручка шухляди',.56,1.123,.958);
      contacts(shelf,'reach',null,grip,null,[0,0,-1]);contacts(shelf,'read',null,grip,null,[0,0,-1]);
      let open=false;shelf.userData.onUse=()=>{open=!open;animateSlide(drawer,open?-.19:0)};
      r(cabinet,idx===2?'#9c8b9b':'#cab38a',.56,1.41,1.36,.63,.07,.41);
    }else if(id==='maya'||id==='samir'){
      for(const x of [.145,.975])r(cabinet,st.wood,x,.86,1.33,.06,1.58,.65);
      for(const y of [.09,1.64])r(cabinet,st.wood,.56,y,1.33,.87,.10,.65);
      b(cabinet,st.wood,.56,.86,1.64,.82,1.52,.045);
      b(cabinet,st.frame,.56,.86,1.37,.047,1.48,.57);
      for(const y of [.25,.53,1.21])r(cabinet,st.wood,.775,y,1.35,.39,.052,.57);
      for(const [c,y,z,w0] of [[accent,.31,1.29,.29],[st.paper,.39,1.29,.28],[contrast,.60,1.33,.31]]){
        r(cabinet,c,.77,y,z,w0,.11,.41);b(cabinet,st.desk,.77,y-.027,z-.214,w0-.055,.014,.019);
      }
      rod(cabinet,brass,[.20,1.42,1.39],[.52,1.42,1.39],.035);
      for(const z of [1.19,1.42]){rod(cabinet,st.desk,[.27,1.30,z],[.37,1.42,z],.020);rod(cabinet,st.desk,[.37,1.42,z],[.47,1.30,z],.020);r(cabinet,accent,.37,1.00,z,.30,.57,.10);}

      r(cabinet,st.frame,.34,.85,.987,.41,1.45,.045);r(cabinet,st.desk,.34,.87,.954,.32,1.26,.026);
      rod(cabinet,brass,[.48,.77,.935],[.48,.95,.935],.036);
      const leaf=group(cabinet,'Праве полотно шафи');leaf.position.set(.995,0,.987);
      r(leaf,st.frame,-.205,.85,0,.41,1.45,.045);r(leaf,st.desk,-.205,.87,-.033,.32,1.26,.026);
      rod(leaf,brass,[-.355,.77,-.064],[-.355,.95,-.064],.036);
      for(const y of [.19,1.51])cy(leaf,brass,-.017,y,0,.034,.084,.034);
      let open=false;shelf.userData.onUse=()=>{open=!open;animateHinge(leaf,open?-1.12:0)};
      const grip=contactAnchor(leaf,'ручка дверцят',-.355,.86,-.064);
      contacts(shelf,'reach',null,grip,null,[0,0,-1]);contacts(shelf,'read',null,grip,null,[0,0,-1]);
      r(cabinet,st.paper,.56,1.68,1.34,.67,.12,.39);
    }else{
      for(const x of [.15,.98])b(cabinet,st.wood,x,.85,1.33,.07,1.55,.63);
      for(const y of [.14,.58,1.06,1.61])r(cabinet,st.desk,.56,y,1.33,.90,.065,.66);
      r(cabinet,accent,.57,.34,1.32,.74,.29,.55); rod(cabinet,brass,[.47,.35,.993],[.69,.35,.993],.034);
      for(let j=0;j<6;j++){const h=.22+((j*7+idx)%4)*.04;b(cabinet,[lt,accent,contrast,st.wood][j%4],.24+j*.118,.625+h/2,1.30,.084,h,.39,0,0,j===5?.1:0);}
      cy(cabinet,'#b27b65',.40,1.22,1.38,.26,.23,.26);for(let j=0;j<5;j++){const t=j*2.39;e(cabinet,'#557768',.4+.064*Math.cos(t),1.38+.015*j,1.38+.06*Math.sin(t),.11,.22,.09,.4,t,.15*j);}
      // An open book on the accessible shelf with unmistakable pages.
      r(cabinet,st.frame,.71,1.11,1.18,.36,.034,.29);
      for(const x of [.62,.80]){
        r(cabinet,white,x,1.13,1.18,.16,.026,.26,0,0,x<.7?-.04:.04);
        for(let i=0;i<4;i++)b(cabinet,'#9b9686',x,1.146,1.09+i*.051,.118,.004,.009);
      }
      const l=contactAnchor(cabinet,'ліва сторінка',.62,1.15,1.11),r0=contactAnchor(cabinet,'права сторінка',.80,1.15,1.11);
      contacts(shelf,'read',side?l:r0,side?r0:l,[0,1,0],[0,1,0]);
      contacts(shelf,'reach',null,contactAnchor(cabinet,'ручка нижньої шухляди',.58,.35,.993),null,[0,0,-1]);
    }
    const prop=reg(g,meta,id+'-sig',signature+' • '+name,verb,2.75,1.75,'other');
    // A personal display bench by the side wall; shaped silhouette differs by profession.
    for(const x of [3.25,3.76])for(const z of [1.02,1.93])b(prop,trim,x,.35,z,.05,.64,.05);
    r(prop,oak,3.5,.67,1.48,.69,.08,1.13);
    if(id==='lin'){
      r(prop,'#45796d',3.5,.74,1.47,.46,.06,.65);cy(prop,ink,3.5,.82,1.44,.28,.16,.28);
      rod(prop,lt,[3.50,.9,1.44],[3.36,1.23,1.56],.09);rod(prop,accent,[3.36,1.23,1.56],[3.49,1.40,1.69],.10);e(prop,brass,3.36,1.23,1.56,.16,.16,.16);
      for(const s of [-1,1])rod(prop,ink,[3.49,1.4,1.69],[3.49+s*.08,1.33,1.76],.045);
      // Real control panel next to the breadboard; knob, safety button,
      // cable and printed indicator remain within bench footprint.
      r(prop,st.frame,3.29,.775,1.48,.15,.08,.42);
      for(const [z,c] of [[1.35,'#d3ad61'],[1.61,'#81bfa9']])cy(prop,c,3.29,.825,z,.071,.036,.071);
      rod(prop,ink,[3.31,.78,1.51],[3.44,.78,1.72],.022);
      for(const type of ['repair','tools','check'])sideKeys(prop,meta,[3.29,.846,1.61],[3.29,.846,1.35],type);
      contacts(prop,'reach',null,[3.29,.846,1.35],null,[0,1,0]);
    }else if(id==='samir'){
      r(prop,dark,3.54,.98,1.52,.115,.52,.79);b(prop,'#424d55',3.47,1.0,1.52,.025,.4,.66);
      for(let i=0;i<6;i++)b(prop,i%2?lt:'#67b7a3',3.448,.9+i*.015,1.25+i*.098,.022,.13+i*.033,.064);
      // One local physical switch rather than hands floating over a screen.
      r(prop,st.frame,3.36,.783,1.52,.19,.09,.58);
      cy(prop,contrast,3.32,.849,1.42,.092,.044,.092);cy(prop,brass,3.32,.849,1.65,.073,.035,.073);
      cy(prop,brass,3.28,.80,1.14,.16,.11,.16);shape(prop,cone,brass,3.28,.94,1.14,.2,.20,.2,0,0,Math.PI);
      for(const type of ['repair','check','tools'])sideKeys(prop,meta,[3.32,.876,1.65],[3.32,.877,1.42],type);
      contacts(prop,'reach',null,[3.32,.877,1.42],null,[0,1,0]);
    }else if(id==='oskar'){
      r(prop,'#353342',3.5,.80,1.48,.50,.16,.87);
      for(let j=0;j<9;j++){b(prop,white,3.42,.90,1.13+.081*j,.21,.03,.063);if(j%3!==0)b(prop,ink,3.45,.924,1.17+.081*j,.11,.025,.031);}
      for(let j=0;j<5;j++)cy(prop,contrast,3.64,.915,1.19+.13*j,.044,.035,.044);
      ring(prop,dark,3.5,1.12,1.88,.30,.34,.15);e(prop,'#7f7790',3.37,1.05,1.88,.11,.17,.13);e(prop,'#7f7790',3.63,1.05,1.88,.11,.17,.13);
      rod(prop,ink,[3.58,.88,1.91],[3.61,.80,1.72],.014);
      for(const type of ['work','type','console','check'])sideKeys(prop,meta,[3.40,.947,1.62],[3.40,.947,1.30],type);
      contacts(prop,'reach',null,[3.64,.947,1.32],null,[0,1,0]);
    }else if(id==='daniel'){
      // Purposeful telescope: tilted metal tube, focusing collar, tripod
      // articulated at the centre, eyepiece toward the walkable aisle.
      for(const [a,z] of [[3.31,1.21],[3.70,1.25],[3.52,1.80]]){
        rod(prop,brass,[a,.73,z],[3.51,1.14,1.49],.050);
        cy(prop,trim,a,.733,z,.082,.031,.082);
      }
      e(prop,trim,3.51,1.14,1.49,.15,.13,.15);
      const aa=[3.065,1.20,1.72],bb0=[3.77,1.43,1.31];
      rod(prop,ink,aa,bb0,.16);
      rod(prop,lt,[3.65,1.38,1.386],bb0,.192);
      rod(prop,st.wood,[3.72,1.41,1.34],[3.78,1.435,1.305],.205);
      rod(prop,'#718f85',[3.765,1.428,1.31],[3.784,1.437,1.298],.17);
      rod(prop,trim,[3.015,1.183,1.750],[3.10,1.214,1.700],.090);
      rod(prop,pale,[3.025,1.187,1.744],[3.055,1.196,1.727],.122);
      rod(prop,brass,[3.12,1.22,1.69],[3.12,1.34,1.64],.037);
      cy(prop,st.wood,3.12,1.35,1.64,.117,.054,.117);
      for(const type of ['read','check','repair'])contacts(prop,type,[3.10,1.311,1.731],[3.12,1.391,1.64],[0,1,0],[0,1,0]);
      contacts(prop,'reach',null,[3.12,1.391,1.64],null,[0,1,0]);
    }else if(id==='maya'){
      // Rotate the easel to face its actual viewing/painting spot.
      for(const z of [1.21,1.77])rod(prop,pale,[3.26,.72,z],[3.59,1.54,1.49],.044);
      rod(prop,oak,[3.77,.72,1.49],[3.59,1.54,1.49],.045);
      r(prop,white,3.49,1.28,1.49,.055,.48,.57,0,0,-.10);
      e(prop,'#d39272',3.45,1.32,1.48,.035,.24,.37);
      e(prop,'#6b8a80',3.436,1.27,1.60,.034,.12,.22);
      r(prop,oak,3.40,1.03,1.49,.21,.05,.64);
      cy(prop,accent,3.33,.82,1.91,.15,.20,.15);
      for(let j=0;j<3;j++)rod(prop,brass,[3.33,.81,1.91],[3.30+.044*j,1.06,1.93+.02*j],.018);
      r(prop,st.paper,3.29,.755,1.19,.27,.026,.30);
      for(const [z,c] of [[1.10,accent],[1.20,contrast],[1.28,brass]])e(prop,c,3.28,.776,z,.085,.023,.065);
      rod(prop,trim,[3.18,.79,1.21],[3.36,.793,1.25],.021);
      contacts(prop,'reach',null,[3.26,.793,1.23],null,[0,1,0]);
      sideKeys(prop,meta,[3.37,1.054,1.49],[3.26,.808,1.23],'tools');
    }else{
      // Handheld controller with ergonomic grips and physical D-pad/keys.
      r(prop,accent,3.46,.775,1.49,.48,.115,.72);
      r(prop,dark,3.46,.841,1.50,.33,.016,.39);
      b(prop,'#75a594',3.46,.851,1.50,.28,.015,.31);
      for(const z of [1.18,1.82])e(prop,ink,3.36,.786,z,.22,.115,.20);
      for(const z of [1.18,1.26])cy(prop,brass,3.43,.859,z,.052,.025,.052);
      for(const x of [3.39,3.49])b(prop,ink,x,.858,1.75,.085,.021,.036);
      b(prop,ink,3.44,.859,1.75,.037,.021,.093);
      r(prop,'#404a57',3.50,.78,1.96,.38,.10,.18);for(let j=0;j<3;j++)e(prop,lt,3.38+j*.115,.846,1.96,.052,.035,.052);
      for(const type of ['console','check','tools'])sideKeys(prop,meta,[3.44,.891,1.75],[3.43,.889,1.18],type);
      contacts(prop,'reach',null,[3.43,.889,1.18],null,[0,1,0]);
    }
    // The bedside wall support holds family photographs and the owner's color palette.
    for(let j=0;j<2;j++){r(wallLow,st.frame,.098,.57,2.06+j*.35,.045,.42,.29);r(wallLow,j?contrast:accent,.128,.57,2.06+j*.35,.021,.34,.22);e(wallLow,lt,.141,.60,2.04+j*.35,.012,.12,.13);}
    // The far end carries a shallow potted succulent or spare book on a small
    // surface within existing furniture footprint, leaving all walking paths clear.
    if(id==='lin'||id==='daniel'||id==='maya'){
      cy(prop,st.paper,3.36,.78,1.99,.16,.16,.16);for(let k=0;k<4;k++){let a=k*Math.PI/2;e(prop,'#668775',3.36+.043*Math.cos(a),.90,1.99+.045*Math.sin(a),.08,.16,.08,.23,a,0);}
    }
  }
  infos.forEach(makeRoom);
  // Two wet-wall fixtures, a screen shower and a separate bath. Raised tile inlay is flush to floor.
  const bath=group(upper,'Ванна кімната');bath.position.set(8,0,7);const meta=[8,1];roomFrame(bath,meta,'bath',false);
  const tiling=group(bath,'Керамічна підлога та плитка');
  for(let i=0;i<8;i++)for(let j=0;j<10;j++)b(tiling,(i+j)%3===0?'#a1bcb4':'#bed1c6',.25+i*.5,.029,.25+j*.50,.485,.033,.485);
  for(let i=0;i<8;i++)for(let row=0;row<3;row++){
    const c=(i+row)%3===0?'#88aea9':'#adcbc3';b(tiling,c,.25+i*.50,.16+row*.27,4.908,.48,.252,.024);
  }
  for(let j=0;j<10;j++)for(let row=0;row<3;row++)b(tiling,(j+row)%3===1?'#8eb6b0':'#adccc4',.100,.16+row*.27,.25+j*.50,.025,.253,.48);
  for(const z of [2.55,4.78])b(tiling,'#749e98',2,.052,z,3.92,.012,.052);
  const tub=reg(bath,meta,'tub','Ванна','Набрати ванну',1.54,3.32,'bath');
  const vessel=ceramicShape(4);
  // Freestanding tub with an actual hollow bowl and rolled rim.
  shape(tub,vessel,'#f5eee0',.81,.36,3.65,1.24,.67,2.16);
  for(const z of [2.95,4.30])for(const x of [.37,1.25])r(tub,'#9b9b83',x,.086,z,.12,.14,.12);
  ring(tub,'#8d9e8e',.81,.155,3.46,.105,.105,.055,Math.PI/2);
  // Freestanding mixer moved to the accessible near rim. Its lever
  // is the palm centre; the inlet actually extends into the bowl.
  rod(tub,brass,[1.35,.17,3.42],[1.35,1.23,3.42],.053);
  rod(tub,brass,[1.35,1.23,3.42],[1.09,1.23,3.42],.053);
  rod(tub,brass,[1.09,1.23,3.42],[1.09,1.16,3.42],.053);
  rod(tub,brass,[1.35,1.085,3.42],[1.35,1.085,3.56],.037);
  e(tub,brass,1.35,1.085,3.56,.088,.067,.088);
  for(const type of ['reach','wash','shower'])contacts(tub,type,null,[1.35,1.085,3.53],null,[1,0,0]);
  const tubWater=group(tub,'Струмінь змішувача ванни');tubWater.visible=false;
  cy(tubWater,'#92c6c5',1.09,.80,3.42,.034,.70,.034);
  for(let i=0;i<4;i++)e(tubWater,'#bbdfd9',1.09,.47+i*.18,3.42,.048,.045,.048);
  pulseWater(tub,tubWater);
  r(tub,'#6d9d97',.75,.071,2.22,1.21,.056,.61);
  for(let j=0;j<8;j++)b(tub,'#a4c6bd',.25+j*.145,.102,2.22,.025,.012,.53);
  const shower=reg(bath,meta,'shower','Душ','Увімкнути душ',2.70,3.30,'bath');
  r(shower,white,3.23,.11,4.10,1.25,.16,1.44);ring(shower,'#728480',3.25,.20,4.03,.15,.15,.09,Math.PI/2);
  for(const z of [3.43,4.76])cy(shower,'#697c78',3.83,.98,z,.045,1.83,.045);
  rod(shower,brass,[3.76,.73,4.57],[3.76,1.77,4.57],.050);rod(shower,brass,[3.76,1.77,4.57],[3.49,1.77,4.53],.049);e(shower,'#789795',3.47,1.73,4.52,.25,.10,.21);
  // Accessible mixer on the front post, water supply from the tray.
  rod(shower,brass,[2.86,.19,3.49],[2.86,1.105,3.49],.048);
  rod(shower,brass,[2.86,1.105,3.49],[2.97,1.105,3.49],.040);
  for(const z of [3.43,3.55])e(shower,brass,2.97,1.105,z,.073,.065,.073);
  const control=[2.97,1.105,3.43];
  for(const type of ['reach','wash','shower'])contacts(shower,type,null,control,null,[0,0,-1]);
  const showerWater=group(shower,'Краплі душу');showerWater.visible=false;
  for(let i=0;i<13;i++){const a=i*2.399,x=3.47+.10*Math.cos(a),z=4.52+.08*Math.sin(a);
    rod(showerWater,'#abd4d1',[x,1.69,z],[x+.075*Math.cos(a),.28,z+.075*Math.sin(a)],.011);
  }
  pulseWater(shower,showerWater,5200);
  // Fluted translucent-looking privacy wall. Narrow colored ribs retain clear
  // floor-plan visibility and don't suffer transparent sorting in low-end browsers.
  for(let j=0;j<11;j++)b(shower,j%3===0?'#8aaba9':'#b6cebf',3.83,.96,3.48+j*.12,.028,1.42,.025);
  for(const y of [.20,1.72])rod(shower,brass,[3.83,y,3.43],[3.83,y,4.76],.045);
  const showerGlass=new T.Mesh(new T.BoxGeometry(.012,1.37,1.29),new T.MeshStandardMaterial({color:'#a7c7c1',roughness:.23,transparent:true,opacity:.27,depthWrite:false,side:T.DoubleSide}));
  showerGlass.name='Матове душове скло';showerGlass.position.set(3.83,.96,4.095);shower.add(showerGlass);
  // Linen and rails above the real wall, including the looped bath towel.
  rod(tiling,brass,[.19,.74,2.0],[.19,.74,2.74],.035);
  r(tiling,'#e1ccac',.21,.56,2.24,.05,.38,.38);
  for(let j=0;j<3;j++)b(tiling,'#c7af91',.242,.47+j*.055,2.24,.008,.015,.345);
  rod(tiling,brass,[.19,.76,1.93],[.16,.76,1.93],.045);rod(tiling,brass,[.19,.76,2.81],[.16,.76,2.81],.045);
  const sink=reg(bath,meta,'sink','Умивальник','Вмитися',1.18,1.43,'bath');
  r(sink,'#a18c70',.44,.47,1.38,.64,.72,.89);
  for(let j=0;j<2;j++){r(sink,'#c7af91',.785,.38+j*.25,1.38,.045,.225,.78);rod(sink,brass,[.815,.38+j*.25,1.23],[.815,.38+j*.25,1.51],.037);}
  shape(sink,ceramicShape(3),white,.50,.88,1.38,.76,.31,.98);
  // Tall mixer on the near half of the ceramic bowl so hands can
  // actually reach the basin without walking through its cabinet.
  cy(sink,brass,.62,1.08,1.75,.045,.22,.045);
  rod(sink,brass,[.62,1.19,1.75],[.79,1.19,1.50],.044);
  rod(sink,brass,[.79,1.19,1.50],[.79,1.16,1.50],.044);
  rod(sink,brass,[.62,1.09,1.75],[.70,1.09,1.75],.035);
  e(sink,brass,.71,1.09,1.75,.077,.055,.061);
  // Both palm centres sit just above the actual inner rim and beneath
  // the modeled stream. They do not target the inaccessible back wall.
  contacts(sink,'wash',[.79,1.100,1.445],[.80,1.111,1.535],[0,1,0],[0,1,0]);
  contacts(sink,'reach',null,[.70,1.09,1.75],null,[1,0,0]);
  const sinkWater=group(sink,'Струмінь умивальника');sinkWater.visible=false;
  cy(sinkWater,'#9fd0c8',.79,1.073,1.50,.029,.173,.029);
  pulseWater(sink,sinkWater);
  r(sink,trim,.098,1.39,1.38,.075,.65,.63);r(sink,'#a8c7c7',.146,1.39,1.38,.035,.56,.53);
  r(sink,'#d7e0d0',.175,1.34,1.38,.016,.045,.45,Math.PI/6);
  cy(sink,'#5e9288',.22,.96,1.77,.072,.16,.072);
  const wc=reg(bath,meta,'wc','Вбиральня','Скористатися',2.70,1.69,'bath');
  e(wc,white,3.49,.24,1.43,.48,.48,.54);shape(wc,ceramicShape(2),white,3.49,.48,1.38,.62,.40,.76);
  ring(wc,'#d2e0d8',3.49,.695,1.38,.61,.76,.15,Math.PI/2);
  r(wc,white,3.50,.70,1.80,.66,.70,.25);r(wc,'#cddbd1',3.5,1.07,1.80,.69,.056,.29);cy(wc,brass,3.25,1.11,1.81,.085,.02,.085);
  rod(wc,brass,[3.18,1.09,1.82],[3.18,1.165,1.82],.036);
  rod(wc,brass,[3.18,1.165,1.82],[3.065,1.165,1.82],.036);
  e(wc,brass,3.065,1.165,1.82,.076,.055,.073);
  contacts(wc,'reach',null,[3.065,1.165,1.82],null,[-1,0,0]);
  r(wc,'#83a9a0',3.48,.065,1.0,.62,.05,.34);
  // Self-contained roof/exterior envelope: hide the whole group to reveal the bedroom cutaway.
  const roof=group(upper,'Дах • кедровий ґонт');roof.userData.roof=true;roof.visible=false;
  const pitch=.29,co=Math.cos(pitch),si=Math.sin(pitch),ridge=4.18,half=6.4,eave=ridge-half*Math.tan(pitch);
  const mid=(ridge+eave)/2;
  for(const sign of [-1,1]){
    const center=6+sign*half/2;
    b(roof,'#493f3b',8,mid,center,16.56,.16,half/co,pitch*sign,0,0);
    // Staggered courses of stained wood shingles follow both slopes without overlapping packed surfaces.
    const zlen=half/12;
    const swatches=['#766256','#806c5e','#6e6057','#8b796b','#76685d'];
    for(let row=0;row<12;row++){const dist=(row+.52)*zlen;let cur=-.28;
      for(let j=0;cur<16.27;j++){let len=Math.min(16.28-cur,(row%2&&j===0)?.49:.97);
        b(roof,swatches[(row*7+j*3+Math.floor(j/3))%5],cur+len/2,ridge-dist*Math.tan(pitch)+.10,6+sign*dist,len-.019,.072,zlen/co-.008,pitch*sign);cur+=len;
      }
    }
    b(roof,'#59493e',8,eave-.035,6+sign*half,16.66,.25,.13);
    b(roof,'#b69570',8,eave-.10,6+sign*(half-.1),16.58,.075,.36,pitch*sign);
    for(const xx of [-.23,16.23])b(roof,'#c7af86',xx,mid,center,.14,.24,half/co+.06,pitch*sign);
  }
  r(roof,'#594e46',8,ridge+.15,6,16.63,.19,.30);
  // Add exterior wall above cutaway partitions only in whole-house view. Preserve eight window openings.
  for(const z of [.015,11.985]){
    for(let n=0;n<4;n++){
      const x=n*4;
      for(const [a,width] of [[.42,.84],[3.58,.84]])b(roof,'#cfbca0',x+a,1.71,z,width,1.18,.12);
      b(roof,'#cfbca0',x+2,2.13,z,4,.34,.12);b(roof,pale,x+2,2.31,z,4,.08,.14);
      for(const xx of [x+.84,x+2,x+3.16])b(roof,'#5b635b',xx,1.54,z,.065,.84,.13);
      for(const yy of [1.12,1.95])b(roof,trim,x+2,yy,z,2.44,.08,.15);
    }
  }
  // Vertical cedar gable boards, each cut to follow roof pitch.
  for(const xx of [.018,15.982]){
    for(let j=0;j<28;j++){const zz=(j+.5)*12/28;const ceiling=ridge-.13-Math.abs(zz-6)*Math.tan(pitch);
      b(roof,['#b99571','#c49e79','#bfa083'][j%3],xx,(ceiling+1.14)/2,zz,.13,ceiling-1.14,12/28+.002);
    }
    b(roof,trim,xx,2.31,6,.16,.11,12.05);
    for(const zz of [3.3,8.7]){b(roof,'#50645f',xx+(xx<8?-.085:.085),1.75,zz,.04,.74,1.66);for(const off of [-.86,0,.86])b(roof,pale,xx+(xx<8?-.12:.12),1.75,zz+off,.06,.82,.055);for(const yy of [1.36,2.14])b(roof,pale,xx+(xx<8?-.12:.12),yy,zz,.06,.055,1.80);}
  }
  r(roof,'#745448',12.15,3.98,7.92,.70,1.27,.64);
  for(let i=0;i<5;i++)b(roof,'#ae8269',12.15,3.55+i*.19,7.92,.72,.034,.66);
  r(roof,'#484749',12.15,4.68,7.92,.84,.13,.72);
  // Merge opaque details to keep mobile draw calls independent of keycaps, furniture joints and planks.
  const nmat=new T.Matrix3(),v=new T.Vector3(),n=new T.Vector3(), tint=new T.Color();
  const surface=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.82});
  for(const [owner,byColor] of buckets){
    let count=0;for(const arr of byColor.values())for(const [g] of arr) count+=g.index?g.index.count:g.attributes.position.count;
    const pos=new Float32Array(count*3),norm=new Float32Array(count*3),col=new Uint8Array(count*3);let i=0;
    for(const [color,arr] of byColor){tint.set(color);
      const cr=Math.round(tint.r*255),cg=Math.round(tint.g*255),cb=Math.round(tint.b*255);
      for(const [g,matrix] of arr){const pp=g.attributes.position,nn=g.attributes.normal,ii=g.index,len=ii?ii.count:pp.count;nmat.getNormalMatrix(matrix);
        for(let j=0;j<len;j++){const k=ii?ii.getX(j):j;v.fromBufferAttribute(pp,k).applyMatrix4(matrix).toArray(pos,i);n.fromBufferAttribute(nn,k).applyNormalMatrix(nmat).toArray(norm,i);col[i]=cr;col[i+1]=cg;col[i+2]=cb;i+=3;}}}
    const geom=new T.BufferGeometry();geom.setAttribute('position',new T.BufferAttribute(pos,3));geom.setAttribute('normal',new T.BufferAttribute(norm,3));geom.setAttribute('color',new T.BufferAttribute(col,3,true));geom.computeBoundingSphere();
    const mesh=new T.Mesh(geom,surface);mesh.receiveShadow=true;mesh.castShadow=false;mesh.userData.wall=!!owner.userData.wall;mesh.userData.keepInCutaway=!!owner.userData.keepInCutaway;
    if(owner.userData.cutNormal)mesh.userData.cutNormal=owner.userData.cutNormal;owner.add(mesh);
  }
  for(const g of geos.values())g.dispose();
  for(const prop of interact)register(prop);
  return upper;
}
