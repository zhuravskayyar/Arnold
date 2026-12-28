/* One independent renderer for Arnold; the office remains the authority for position, facing,
   dialogue, tasks, click targets and zoom. This module does not write office state. */
(()=>{
'use strict';
let installed=false;
function install(){
  if(installed)return;
  const actor=document.querySelector('.oHQ-person[data-role="arnold"]'),avatar=actor?.querySelector('.oHQ-avatar');
  if(!avatar)return;installed=true;
  const media=window.matchMedia('(prefers-reduced-motion: reduce)'),canvas=document.createElement('canvas');
  canvas.className='hqArnoldRig';canvas.width=96;canvas.height=144;canvas.setAttribute('aria-hidden','true');
  avatar.append(canvas);
  let frame=0,raf=0,onScreen=false,loaded=false,inFlight=false,lost=false,failed=false,ready=false,playing=false,clip='',lastDraw=0,view=null;
  const allowed=()=>onScreen&&!document.hidden&&document.body.dataset.mode==='office'&&!media.matches&&!lost&&!failed;
  function show(yes){if(ready!==yes){ready=yes;actor.dataset.modelReady=yes?'true':'false';}}
  function status(s){actor.dataset.modelState=s;}
  // Small read-only self-test surface. Does not expose tasks, messages or scene mutation.
  window.HQ_ARNOLD_3D_STATUS=()=>({version:'R02',state:actor.dataset.modelState,clip,frames:frame,visible:onScreen,
    playing,ready,drawCalls:view?.calls||0,triangles:view?.tris||0,joints:view?.joints||0,morphMeshes:view?.morphMeshes||0,
    morphWeight:view?.morphWeight||0,contextLost:lost});
  function stop(){if(raf)cancelAnimationFrame(raf);raf=0;lastDraw=0;playing=false;}
  function fallback(s){stop();show(false);status(s);}
  function update(){
    if(!allowed()){
      if(failed)return fallback('sprite-unavailable');
      if(lost)return fallback('sprite-context-lost');
      if(media.matches)return fallback('sprite-reduced-motion');
      stop();status(loaded?'paused':'waiting');return;
    }
    if(!loaded){if(!inFlight)load();return;}
    status(ready?'live':'starting');if(!raf){playing=true;raf=requestAnimationFrame(draw);}
  }
  function draw(now){
    raf=0;if(!allowed()){update();return;}
    const travelling=actor.dataset.travel==='true';
    // The report typer and the meeting system are existing public presentation state.
    // Previously published/archived reports never trigger the greeting.
    const speaking=actor.dataset.speaking==='true'||!!document.querySelector('.hqD-tray:not([hidden]) .hqD-line[data-typing="true"][data-role="arnold"]');
    const chosen=travelling?'HQ_Walk_InPlace':speaking?'HQ_Greet':'HQ_Idle';
    const fps=chosen==='HQ_Idle'?15:24;
    if(lastDraw===0||now-lastDraw>=1000/fps-1){
      try{
        const dt=lastDraw===0?0:Math.min(.12,(now-lastDraw)/1000);
        view.render(chosen,dt,travelling?parseFloat(actor.style.getPropertyValue('--walk-period')):0);
        if(clip!==chosen){clip=chosen;actor.dataset.modelClip=clip;}
        lastDraw=now;frame++;show(true);status('live');
      }catch(err){
        console.warn('[Arnold HQ] R02 unavailable; using sprite.',err);failed=true;fallback('sprite-unavailable');return;
      }
    }
    raf=requestAnimationFrame(draw);
  }
  async function load(){
    inFlight=true;status('loading');
    try{
      const ctxAttrs={alpha:true,antialias:false,premultipliedAlpha:true,powerPreference:'low-power',preserveDrawingBuffer:false};
      const gl=canvas.getContext('webgl2',ctxAttrs)||canvas.getContext('webgl',ctxAttrs);
      if(!gl)throw Error('WebGL unavailable');
      const [mod,response]=await Promise.all([import('./arnold-model.js'),fetch('arnold-r02.glb',{credentials:'same-origin'})]);
      if(!response.ok)throw Error('Model HTTP '+response.status);
      const {T,readArnoldGLB}=mod,{model,clips,skins}=readArnoldGLB(await response.arrayBuffer());
      const render=new T.WebGLRenderer({canvas,context:gl,...ctxAttrs});
      render.setPixelRatio(1);render.setSize(96,144,false);render.setClearColor(0x000000,0);render.outputColorSpace=T.SRGBColorSpace;
      let badShader=false;render.debug.onShaderError=()=>{badShader=true;};
      const scene=new T.Scene();scene.add(model);
      const hemi=new T.HemisphereLight(0xfff3d9,0x7787a7,1.35),key=new T.DirectionalLight(0xffedd4,2.05),fill=new T.DirectionalLight(0xc8ddff,.52);
      key.position.set(-3,6,6);fill.position.set(3.5,2,-4);scene.add(hemi,key,fill);
      const dir=new T.Vector3(5.6,4.07,7.2).normalize(),right=new T.Vector3(0,1,0).cross(dir).normalize(),up=dir.clone().cross(right);
      // Match the visible 96x144 Arnold cell (feet row 138, crown row 43). For the actual
      // idle mesh the projected lowest point is -0.130, highest 3.044. Never recenter per
      // frame: that would make planted boots skid/jump as the ears or tail change posture.
      const h=4.78,w=h*96/144, aim=up.multiplyScalar(-.130+(138-72)*h/144);
      const camera=new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,.01,30);camera.position.copy(aim).addScaledVector(dir,10);camera.lookAt(aim);
      const mixer=new T.AnimationMixer(model),actions=new Map(clips.map(c=>[c.name,mixer.clipAction(c)]));
      let current=null;
      const rt=new T.WebGLRenderTarget(96,144,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,stencilBuffer:false,depthBuffer:true});
      const post=new T.Scene(),postCam=new T.OrthographicCamera(-1,1,1,-1,0,1);
      const ink=new T.ShaderMaterial({depthTest:false,depthWrite:false,transparent:false,uniforms:{picture:{value:rt.texture}},
        vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:`uniform sampler2D picture;varying vec2 v;
        void main(){vec2 p=vec2(1./96.,1./144.);vec4 c=texture2D(picture,v);
        if(c.a < .5){float n=max(max(texture2D(picture,v+vec2(p.x,0.)).a,texture2D(picture,v-vec2(p.x,0.)).a),
          max(texture2D(picture,v+vec2(0.,p.y)).a,texture2D(picture,v-vec2(0.,p.y)).a));c=n>.5?vec4(.023,.036,.027,1.):vec4(0.);}
        gl_FragColor=c;
        #include <colorspace_fragment>
        }`});
      post.add(new T.Mesh(new T.PlaneGeometry(2,2),ink));render.info.autoReset=false;
      const faces=[];model.traverse(m=>{if(m.morphTargetInfluences)faces.push(m);});
      view={calls:0,tris:0,joints:skins[0].bones.length,morphMeshes:faces.length,morphWeight:0,
        render(chosen,dt,period){
          const next=actions.get(chosen);
          if(next!==current){
            if(current)current.fadeOut(.16);
            next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
            if(current)next.fadeIn(.16);current=next;
          }
          if(chosen==='HQ_Walk_InPlace'&&period>0)next.timeScale=Math.min(2.4,Math.max(.7,next.getClip().duration/(period/1000)));
          mixer.update(dt);
          render.info.reset();render.setRenderTarget(rt);render.render(scene,camera);render.setRenderTarget(null);render.render(post,postCam);
          if(badShader)throw Error('Shader compilation failed');
          this.calls=render.info.render.calls;this.tris=render.info.render.triangles;
          this.morphWeight=+faces.reduce((sum,m)=>sum+m.morphTargetInfluences.reduce((s,n)=>s+n,0),0).toFixed(3);
        }};
      loaded=true;
    }catch(err){failed=true;console.warn('[Arnold HQ] R02 unavailable; using sprite.',err);}
    finally{inFlight=false;update();}
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;fallback('sprite-context-lost');});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;update();}); // assets are retained by Three and re-uploaded on demand
  document.addEventListener('visibilitychange',update);
  window.addEventListener('pageshow',update);window.addEventListener('pagehide',stop);
  if(media.addEventListener)media.addEventListener('change',update);else media.addListener(update);
  new MutationObserver(update).observe(document.body,{attributes:true,attributeFilter:['data-mode']});
  if('IntersectionObserver' in window)new IntersectionObserver(items=>{onScreen=items.some(x=>x.isIntersecting);update();},{threshold:0}).observe(actor);
  else{onScreen=true;update();}
  update();
}
window.addEventListener('hq-office-ready',install);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});install();
})();
