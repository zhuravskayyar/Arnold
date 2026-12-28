/* A bounded camera for the office's own pixel coordinate system. Never zooms the document. */
(() => {
  'use strict';
  const live = new WeakMap(), clamp = (n,lo,hi) => Math.min(hi, Math.max(lo,n));
  const axis = (pos, scene, view) => scene <= view ? (view-scene)/2 : clamp(pos,view-scene,0);
  const mid = (a,b) => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  const gap = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  function attach({viewport,stage,toolbar,width,height,fullscreenTarget}) {
    if (!viewport || !stage || !toolbar || !(width>0 && height>0)) throw new TypeError('Invalid office camera configuration');
    if (live.has(viewport)) live.get(viewport).destroy();
    const doc = viewport.ownerDocument, win=doc.defaultView, clean=[];
    let frame=fullscreenTarget || viewport.parentElement;
    while (frame.parentElement && !frame.contains(toolbar)) frame=frame.parentElement;
    let W=0,H=0,base=0,z=1,x=0,y=0,framing='home',first=true,gesture=null,guard=0,viewMode=false;
    const external = () => doc.fullscreenElement || doc.webkitFullscreenElement || null;
    const nativeOK = !!(frame.requestFullscreen && doc.fullscreenEnabled!==false || frame.webkitRequestFullscreen && doc.webkitFullscreenEnabled!==false);
    const isFull = () => external()===frame || viewMode;
    const pts = new Map(), offs=[];
    function on(e,type,fn,opts) { e.addEventListener(type,fn,opts); clean.push(()=>e.removeEventListener(type,fn,opts)); }
    function addClass(e,name) { if(!e.classList.contains(name)){e.classList.add(name);clean.push(()=>e.classList.remove(name));} }
    function attr(e,name,value) { if(!e.hasAttribute(name)){e.setAttribute(name,value);clean.push(()=>e.removeAttribute(name));} }
    function button(symbol,label,handler) {
      const b=doc.createElement('button'); b.type='button'; b.className='hq-cam-btn'; b.textContent=symbol;
      b.title=label; b.setAttribute('aria-label',label); toolbar.append(b); offs.push(b); on(b,'click',handler); return b;
    }
    function point(e) { const r=viewport.getBoundingClientRect();return {x:e.clientX-r.left-viewport.clientLeft,y:e.clientY-r.top-viewport.clientTop}; }
    const center=()=>({x:W/2,y:H/2});
    const maxZoom=()=>Math.min(16,Math.max(4,3.5/(base||1)));
    function draw() {
      if (!base) return;
      z=clamp(z,1,maxZoom());
      const scale=base*z; x=axis(x,width*scale,W); y=axis(y,height*scale,H);
      // Snap only rendered translation, not internal world coordinates.
      const dpr=win.devicePixelRatio || 1;
      stage.style.transform='translate3d('+Math.round(x*dpr)/dpr+'px,'+Math.round(y*dpr)/dpr+'px,0) scale('+scale+')';
      const pct=Math.round(z*100);value.textContent=pct+'%';value.setAttribute('aria-valuenow',String(pct));value.setAttribute('aria-valuemax',String(Math.round(maxZoom()*100)));value.setAttribute('aria-valuetext',pct+'%');
      minus.disabled=z<=1.0001; plus.disabled=z>=maxZoom()-.0001;
      viewport.dataset.camZoom=z>1.3?'detail':'wide';
      viewport.classList.toggle('hq-cam-movable',width*scale>W+.1 || height*scale>H+.1);
    }
    function setView(wx,wy,zoom,where) {
      if (!base) return;
      const p=where||center(); z=clamp(zoom,1,maxZoom());x=p.x-wx*z*base;y=p.y-wy*z*base; draw();
    }
    function zoomAt(zoom,where) {if (!base || !Number.isFinite(zoom)) return; framing='manual';const p=where||center();setView((p.x-x)/(base*z),(p.y-y)/(base*z),zoom,p);}
    function fit(){framing='fit';setView(width/2,height/2,1);}
    function home(){
      if(!base) return;
      // Cover the screen at launch; the full floor plan is always one fit button away.
      const cover=Math.max(W/width,H/height)/base;
      framing='home';setView(width/2,height/2,cover);
    }
    function refresh(){
      const w=viewport.clientWidth,h=viewport.clientHeight;
      if (!(w>0 && h>0)) return;
      const oldScale=base*z;const wx=base?(W*.5-x)/(base*z):width/2,wy=base?(H*.5-y)/(base*z):height/2;
      if (w===W && h===H && !first) return;
      W=w; H=h; base=Math.min(W/width,H/height);
      if(first || framing==='home'){first=false;home();} else if(framing==='fit')fit();else setView(wx,wy,oldScale/base);
      // An orientation change invalidates all former pointer-relative anchors.
      if(pts.size){pts.clear();gesture=null;viewport.classList.remove('hq-cam-drag');guard=performance.now()+350;}
    }
    function panBy(dx,dy){if(!base || !Number.isFinite(dx+dy))return;framing='manual';x+=dx;y+=dy;draw();}
    function centerOn(wx,wy,zoom=z){if(Number.isFinite(wx+wy+zoom)){framing='manual';setView(wx,wy,zoom);}}
    function syncFull(){
      const f=isFull(); full.setAttribute('aria-pressed',String(f));
      const label=viewMode?'Вийти з розгорнутого виду':f?'Вийти з повного екрана':nativeOK?'На весь екран':'Розгорнути в межах вкладки';
      full.setAttribute('aria-label',label);full.title=label;full.textContent=f?'⤢':'⛶';
    }
    function presentation(mode) {
      viewMode=mode;frame.classList.toggle('hq-cam-immersive',mode);doc.documentElement.classList.toggle('hq-cam-lock',mode);
      syncFull();win.requestAnimationFrame(refresh);
    }
    async function toggleFull(){
      try {
        if(viewMode){presentation(false);return;}
        if(external()===frame){const fn=doc.exitFullscreen||doc.webkitExitFullscreen; if(fn) await Promise.resolve(fn.call(doc));}
        else if(nativeOK && !external()){const fn=frame.requestFullscreen||frame.webkitRequestFullscreen;await Promise.resolve(fn.call(frame));}
        else {presentation(true);}
      } catch(_) {
        // Embedded sites can be denied actual fullscreen: preserve a labelled in-tab alternative.
        if(!external()) presentation(true);
      }
      syncFull();
    }
    function start(e) {
      if(!base || (e.pointerType==='mouse' && e.button!==0) || pts.size>=2 || toolbar.contains(e.target)) return;
      const p=point(e); pts.set(e.pointerId,p);
      // Capture on the initial target, NOT viewport: exact taps still activate actor buttons.
      try{e.target.setPointerCapture(e.pointerId);}catch(_){}
      if(pts.size===1){guard=0;gesture={p,oldX:x,oldY:y,moved:false};}
      else {
        const [a,b]=pts.values(),m=mid(a,b);
        framing='manual';gesture={pinch:true,d:Math.max(1,gap(a,b)),z,wx:(m.x-x)/(base*z),wy:(m.y-y)/(base*z),moved:true};
        viewport.classList.add('hq-cam-drag');
      }
    }
    function move(e) {
      if(!gesture || !pts.has(e.pointerId))return;const p=point(e);pts.set(e.pointerId,p);
      if(pts.size===2 && gesture.pinch){
        const [a,b]=pts.values();setView(gesture.wx,gesture.wy,gesture.z*gap(a,b)/gesture.d,mid(a,b)); e.preventDefault();
      } else {
        const dx=p.x-gesture.p.x,dy=p.y-gesture.p.y;
        if(!gesture.moved && Math.hypot(dx,dy)<6)return;
        framing='manual';gesture.moved=true;viewport.classList.add('hq-cam-drag');
        x=gesture.oldX+dx; y=gesture.oldY+dy; draw();e.preventDefault();
      }
    }
    function end(e){
      if(!pts.has(e.pointerId))return;
      const moved=!!gesture?.moved; if(moved || e.type==='pointercancel')guard=performance.now()+480;
      pts.delete(e.pointerId);
      if(pts.size){const p=pts.values().next().value;gesture={p,oldX:x,oldY:y,moved:true};}
      else {gesture=null;viewport.classList.remove('hq-cam-drag');}
    }
    addClass(viewport,'hq-cam-port');addClass(stage,'hq-cam-stage');addClass(toolbar,'hq-cam-tools');addClass(frame,'hq-cam-frame');
    attr(viewport,'tabindex','0');attr(viewport,'role','region');attr(viewport,'aria-label','Офіс. Стрілки пересувають камеру; плюс і мінус змінюють масштаб; Home показує всю кімнату.');
    attr(toolbar,'role','group');attr(toolbar,'aria-label','Камера офісу');
    const original={width:stage.style.width,height:stage.style.height,transform:stage.style.transform};
    stage.style.width=width+'px';stage.style.height=height+'px';
    const minus=button('−','Віддалити',()=>zoomAt(z/1.35));
    const value=doc.createElement('span');value.className='hq-cam-pct';value.setAttribute('role','meter');value.setAttribute('aria-label','Масштаб кімнати');value.setAttribute('aria-valuemin','100');toolbar.append(value);offs.push(value);
    const plus=button('+','Наблизити',()=>zoomAt(z*1.35));
    const fitBtn=button('Умістити','Показати всю кімнату (Home)',fit);fitBtn.classList.add('hq-cam-fit');
    const full=button('⛶','На весь екран',toggleFull);syncFull();
    on(viewport,'pointerdown',start,{capture:true});on(viewport,'pointermove',move,{passive:false,capture:true});
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])on(viewport,ev,end,{capture:true});
    on(viewport,'click',e=>{if(e.detail!==0 && performance.now()<guard){e.preventDefault();e.stopImmediatePropagation();}},true);
    on(viewport,'wheel',e=>{
      if(!base || toolbar.contains(e.target))return;
      e.preventDefault();const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?H:1);
      zoomAt(z*Math.exp(clamp(-dy*.002,-.75,.75)),point(e));
    },{passive:false});
    on(viewport,'keydown',e=>{
      if(e.target!==viewport || e.altKey || e.metaKey || e.ctrlKey)return;
      const d=e.shiftKey?135:56;
      const map={ArrowLeft:()=>panBy(d,0),ArrowRight:()=>panBy(-d,0),ArrowUp:()=>panBy(0,d),ArrowDown:()=>panBy(0,-d),
        '+':()=>zoomAt(z*1.35),'=':()=>zoomAt(z*1.35),'-':()=>zoomAt(z/1.35),Home:fit,'0':fit,f:toggleFull,F:toggleFull};
      if(map[e.key]){e.preventDefault();map[e.key]();}
    });
    on(doc,'keydown',e=>{if(e.key==='Escape' && viewMode)presentation(false);});
    for(const ev of ['fullscreenchange','webkitfullscreenchange'])on(doc,ev,()=>{syncFull();win.requestAnimationFrame(refresh);});
    on(win,'resize',refresh);
    const ro=win.ResizeObserver?new win.ResizeObserver(refresh):null;ro?.observe(viewport);
    const api={fit,reset:home,refresh,centerOn,zoomAt,panBy,zoomIn:()=>zoomAt(z*1.35),zoomOut:()=>zoomAt(z/1.35),toggleFullscreen:toggleFull,
      getState:()=>({zoom:z,scale:base*z,x,y,width:W,height:H,maxZoom:maxZoom(),fullscreen:external()===frame,expanded:viewMode}),
      destroy(){if(viewMode)presentation(false);ro?.disconnect();while(clean.length)clean.pop()();offs.forEach(el=>el.remove());
        Object.assign(stage.style,original);delete viewport.dataset.camZoom; viewport.classList.remove('hq-cam-drag','hq-cam-movable');live.delete(viewport);}
    };
    live.set(viewport,api);refresh();return api;
  }
  window.HQ_PIXEL_CAMERA=Object.freeze({attach});
})();
