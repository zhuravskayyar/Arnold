/* Tiny local secrets in the office, deliberately independent of jobs, status, and storage. */
(() => {
  'use strict';
  const world = {width:1672,height:941};
  const spots = [
    {id:'coffee',label:'Кавоварка',x:1611,y:305,w:83,h:76,kind:'coffee',preferred:['bit','leia'],effect:[-40,19],
      lines:['Кава готова. Баги — ще ні.','Кавоварка: у мене один режим. Працює!','Рецепт дня: подвійна кава й жодного дедлайну.']},
    {id:'cat',label:'Кіт на дивані',x:1376,y:818,w:112,h:101,kind:'sleep',preferred:['arnold','leia'],effect:[-46,-9],
      lines:['Мур. Диван офіційно зайнятий котом.','Кіт: працюю над важливим сном.','Не баг. Просто головний тестувальник спить.']},
    {id:'plant',label:'Полити рослинку',x:845,y:524,w:82,h:83,kind:'play',preferred:['sova','mira'],effect:[57,-5],
      lines:['+1 листочок. Без жодного рядка коду.','Полив прийнято. Я — найзеленіший працівник.','Рослинка мовчки схвалила рефакторинг.']},
    {id:'duck',label:'Качечка для дебагу',x:697,y:534,w:91,h:77,kind:'play',preferred:['taras','noks'],effect:[0,12],
      lines:['Кря! Поясни мені баг — я вислухаю.','Качечка киває. Код вона, звісно, не читала.','Гумова експертка: кря, спробуй ще раз.']},
    {id:'snack',label:'Перекусити',x:1518,y:383,w:96,h:72,kind:'play',preferred:['bit','leia'],effect:[-32,21],
      lines:['Яблуко зникло. Це не витік пам’яті.','Перекус без збірки, тестів і конфліктів.','Ням! Найсмачніший модуль офісу.']}
  ];
  // Hand-drawn sprites on a strict five-pixel grid. A single CSS shadow per solid pixel;
  // no canvas, network requests, imported images, or fake task-data.
  const sprites = {
    mug: {
      colors:{o:'#4a3138',f:'#f4dbae',h:'#fff1d2',s:'#bb895d',c:'#8e4b31',g:'#482828'},
      rows:[
        '................',
        '..oooooooooo....',
        '.ofhhhhhhhhfo...',
        '.ofccccccccfoo..',
        '.ofggggggggfosoo',
        '.ofhhhhhhhhfooho',
        '.ofhhhhhhhho..fo',
        '.ofhhhhhhhhoofo.',
        '.ofhhhhhhhhssoo.',
        '.ofhffffhhso....',
        '..ofhffhhso.....',
        '...ooooooo......',
        '................',
        '.ooooooooooo....',
        'oofsssssssfoo...',
        '..ooooooooo.....'
      ]
    },
    cat: {
      colors:{o:'#4b2d38',u:'#9c5d42',f:'#dc9460',h:'#ffc080',b:'#fff0cd',p:'#e49a9c',k:'#332c32'},
      rows:[
        '................',
        '..o.....o.......',
        '..oo...oo.......',
        '..opo.ofo.......',
        '..ohfffoo.......',
        '.ohffffffo......',
        '.ohkffkffo......',
        '.offppfffo......',
        '..obbbbho..oo...',
        '..offffffoofoo..',
        '.ohhfffffhfouo..',
        '.ohhufffhfoo....',
        '..obbbobbo......',
        '...oooooo.......',
        '................',
        '................'
      ]
    },
    duck: {
      colors:{o:'#594038',f:'#e1a92f',h:'#ffdc68',b:'#fff4ad',k:'#392d37',e:'#eb8253',s:'#b87a38'},
      rows:[
        '................',
        '......ooo.......',
        '.....ohhho......',
        '....ohhhhho.....',
        '....ohhkhhoe....',
        '....ohhhhfeee...',
        '....ofhhfooo....',
        '...ohhhfo.......',
        '..ohhhhhfoo.....',
        '.ofhhbhhhffo....',
        '.ofhhhbhhffo....',
        '.ofhhhhhffso....',
        '..offfffsoo.....',
        '...ooooooo......',
        '....e...e.......',
        '................'
      ]
    },
    can: {
      colors:{o:'#313e3e',f:'#82bfb0',h:'#c5e1c4',s:'#447f83',b:'#689898',g:'#528caa'},
      rows:[
        '................',
        '.........oooo...',
        '........obbbbo..',
        '........ob..bo..',
        '..o.....ob.bbo..',
        '.obo..oooooobo..',
        '.ohfoohhhhhho...',
        '..offohfffffo...',
        '...ofohffffso...',
        '....oofhfffso...',
        '.....ohhffbso...',
        '.....offfbsoo...',
        '......oooooo....',
        '................',
        '................',
        '................'
      ]
    },
    apple: {
      colors:{o:'#49353b',f:'#d35f57',h:'#f89b6b',s:'#963e4a',b:'#ffe2ae',g:'#678c5c',d:'#705335',l:'#a6bd6f'},
      rows:[
        '........ooo.....',
        '.......dolgo....',
        '.......doooo....',
        '.......do.......',
        '...ooooo.oooo...',
        '..ohhffooffffo..',
        '.ohhfffgffffffo.',
        '.ohhfffffffffso.',
        '.ohffffffffffso.',
        '.ohfffffffffsso.',
        '..offffffffsso..',
        '..offsffffsso...',
        '...offfsfsoo....',
        '....ooo.oooo....',
        '................',
        '................'
      ]
    }
  };
  Object.values(sprites).forEach(s => {
    s.shadows=s.rows.flatMap((row,y)=>Array.from(row,(p,x)=>s.colors[p]?`${x*5}px ${y*5}px 0 ${s.colors[p]}`:null)).filter(Boolean).join(',');
  });
  const doc=document, count=new Map();let mounted=null;
  function make(tag,cls,text){const el=doc.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;}
  function hiddenLive(stage){const r=make('div','hq-fun-live');r.setAttribute('role','status');r.setAttribute('aria-live','polite');stage.append(r);return r;}
  function safeMount(data){
    if (!data || !data.stage || !data.layout || data.layout.width!==world.width || data.layout.height!==world.height) return;
    if(mounted?.data.stage===data.stage)return;
    if(mounted)mounted.remove();
    const stage=data.stage,viewport=data.viewport,list=spots.slice(),on=[];
    const wrap=make('div','hq-fun-layer');wrap.setAttribute('aria-label','Маленькі офісні сюрпризи');
    const live=hiddenLive(wrap);
    const fx=make('div','hq-fun-effect');fx.setAttribute('aria-hidden','true');
    const shadow=make('div','hq-fun-shadow'),sprite=make('div','hq-fun-sprite'),dots=make('div','hq-fun-particles');
    fx.append(shadow,sprite,dots);fx.hidden=true;
    const bubble=make('div','hq-fun-bubble');bubble.setAttribute('aria-hidden','true');bubble.hidden=true;
    const label=make('div','hq-fun-tag'),line=make('div','hq-fun-text');bubble.append(label,line);
    wrap.append(fx,bubble);
    let timer=0,active=null,activeSpot=null,lastRole=null,frameRequest=0,lastPositionKey='';
    const camera=data.camera||data.cam;
    function clear(){
      if(timer){clearTimeout(timer);timer=0;}
      fx.hidden=true;bubble.hidden=true;
      active?.classList.remove('hq-fun-selected');active=null;activeSpot=null;lastRole=null;lastPositionKey='';
      if(frameRequest)window.cancelAnimationFrame?.(frameRequest);frameRequest=0;
    }
    function emote(spot){
      // Emotes NEVER invent work, move job queues, or act on busy agents.
      // Runtime independently rechecks real role availability before accepting.
      if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
      const available=Array.from(stage.querySelectorAll('.oHQ-person')).filter(n=>['idle','done'].includes(n.dataset.state) && n.dataset.role);
      const role=spot.preferred.find(r=>available.some(n=>n.dataset.role===r))||available[0]?.dataset.role;
      if(role){lastRole=role;window.dispatchEvent(new CustomEvent('hq-office-emote',{detail:{role,kind:spot.kind}}));}
    }
    function place(spot){
      const offset=spot.effect;
      fx.style.left=(spot.x+offset[0])+'px';fx.style.top=(spot.y+offset[1])+'px';
      fx.dataset.joke=spot.id;
      sprite.style.setProperty('--hq-fun-pixels',sprites[{coffee:'mug',cat:'cat',plant:'can',duck:'duck',snack:'apple'}[spot.id]].shadows);
    }
    function positionBubble(){
      if(!activeSpot || bubble.hidden)return;
      const spot=activeSpot, c=camera?.getState?.(), scale=c?.scale||1;
      const key=[spot.id,c?.x,c?.y,scale,c?.width,c?.height].join('|');
      if(key===lastPositionKey)return;lastPositionKey=key;
      const min=(n,lo,hi)=>hi<lo?lo:Math.max(lo,Math.min(hi,n));
      // Anchor within the artwork and keep the joke readable even when the room is zoomed out.
      // The room camera remains in control; this scales only the temporary speech card.
      const left=Math.max(0,c?-c.x/scale:0),right=Math.min(world.width,c?(c.width-c.x)/scale:world.width);
      const top=Math.max(0,c?-c.y/scale:0),bottom=Math.min(world.height,c?(c.height-c.y)/scale:world.height);
      if(spot.x+spot.w/2<left || spot.x-spot.w/2>right || spot.y+spot.h/2<top || spot.y-spot.h/2>bottom){clear();return;}
      const safeX=10/scale, safeY=10/scale;
      const bubbleScale=Math.max(.12,Math.min(.95/scale,(right-left-safeX*2)/300));
      const bw=300*bubbleScale,bh=(bubble.offsetHeight||114)*bubbleScale;
      const bx=min(spot.x-bw*.5,left+safeX,right-bw-safeX);
      const above=spot.y-58-bh;const by=min(above<top+safeY?spot.y+45:above,top+safeY,bottom-bh-safeY);
      bubble.style.left=bx+'px';bubble.style.top=by+'px';bubble.style.setProperty('--hq-fun-bubble-scale',String(bubbleScale));
      bubble.style.setProperty('--hq-fun-tail',min((spot.x-bx)/bubbleScale,16,268)+'px');
    }
    function watchPosition(){
      if(!activeSpot)return;
      positionBubble();
      if(activeSpot)frameRequest=window.requestAnimationFrame?.(watchPosition)||0;
    }
    function play(spot,btn){
      const wasSame=active===btn;
      if(wasSame && spot.kind==='sleep' && lastRole){window.dispatchEvent(new CustomEvent('hq-office-emote',{detail:{role:lastRole,kind:'wake'}}));}
      const i=count.get(spot.id)||0;count.set(spot.id,i+1);
      const message=spot.lines[i%spot.lines.length];
      clear();active=btn;activeSpot=spot;active.classList.add('hq-fun-selected');
      place(spot);label.textContent='Жарт офісу • '+spot.label;line.textContent=message;
      live.textContent=spot.label+'. '+message;
      // Re-create CSS animation timeline on intentional taps, rather than a timer loop.
      void fx.offsetWidth;fx.hidden=false;bubble.hidden=false;watchPosition();
      if(!(wasSame && spot.kind==='sleep'))emote(spot);
      timer=setTimeout(clear,5200);
    }
    function panForKeyboard(spot,btn){
      if(!viewport||!btn.matches(':focus-visible'))return;
      const b=btn.getBoundingClientRect(),v=viewport.getBoundingClientRect();
      if(b.left>=v.left && b.right<=v.right && b.top>=v.top && b.bottom<=v.bottom && b.width>=42)return;
      const st=camera?.getState?.(),fitScale=st?.scale/st?.zoom;
      camera?.centerOn?.(spot.x,spot.y,Math.max(st?.zoom||1,2.4,fitScale>0?44/(fitScale*Math.min(spot.w,spot.h)):0));
      viewport.scrollLeft=viewport.scrollTop=0;
    }
    for(const spot of list){
      const btn=make('button','hq-fun-spot');
      btn.type='button';btn.dataset.joke=spot.id;
      btn.title=spot.label+' — маленький жарт';btn.setAttribute('aria-label',btn.title);
      btn.style.left=spot.x+'px';btn.style.top=spot.y+'px';btn.style.width=spot.w+'px';btn.style.height=spot.h+'px';
      const hint=make('span','hq-fun-hint','···');hint.setAttribute('aria-hidden','true');btn.append(hint);
      btn.addEventListener('click',()=>play(spot,btn));btn.addEventListener('focus',()=>panForKeyboard(spot,btn));wrap.append(btn);
    }
    stage.append(wrap);
    const esc=e=>{if(e.key==='Escape' && active)clear();};window.addEventListener('keydown',esc);
    const visibility=()=>{if(doc.hidden)clear();};doc.addEventListener('visibilitychange',visibility);
    mounted={data,remove(){clear();window.removeEventListener('keydown',esc);doc.removeEventListener('visibilitychange',visibility);wrap.remove();}};
  }
  window.addEventListener('hq-office-ready',e=>safeMount(e.detail));
  if(window.HQ_OFFICE_STAGE)safeMount(window.HQ_OFFICE_STAGE);
})();
