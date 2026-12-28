/* Arnold HQ / role room. Visual states derive exclusively from the queue's service data. */
(() => {
  'use strict';
  const init=()=>{
    const host=document.getElementById('officeRoom'); if(!host||host.dataset.officeReady)return;
    host.dataset.officeReady='true';
    const raw=window.HQ_ROLES, layout=window.HQ_OFFICE_LAYOUT;
    if(!Array.isArray(raw)||!layout||!Number.isFinite(layout.width)||!Number.isFinite(layout.height)||layout.width<=0||layout.height<=0){
      host.textContent='Не вдалося завантажити карту ролей штабу.';return;
    }
    const ids=new Set(['arnold','mira','taras','leia','noks','bit','sova']);
    const roles=raw.filter(r=>r&&ids.has(r.id)&&layout.roles?.[r.id]);
    const el=(tag,cls,txt)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(txt!==undefined)a.textContent=String(txt);return a;};
    const add=(a,...items)=>{for(const n of items)if(n)a.append(n);return a;};
    const btn=(cls,txt,fn)=>{const b=el('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b;};
    const toText=(s,fallback='')=>s==null||s===''?fallback:String(s);
    const array=x=>Array.isArray(x)?x:[];
    const short=(s,n)=>{const v=toText(s);return v.length>n?v.slice(0,n-1)+'…':v;};
    const normalize=s=>toText(s).toLowerCase();
    const stamp=s=>{const d=new Date(s);return s&&Number.isFinite(d.getTime())?d.getTime():0;};
    const timeLabel=s=>{if(!stamp(s))return '';return new Intl.DateTimeFormat('uk-UA',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(s));};
    const urlOf=x=>{try{const u=new URL(String(x));if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;}catch{}return null;};
    const labels={unknown:'Стан невідомий',idle:'Без завдання',queued:'У черзі',running:'У роботі',done:'Завершено',failed:'Помилка',needs_attention:'Потребує уваги',cancelled:'Скасовано',meeting:'На нараді'};
    const palette={arnold:'#8be4c2',mira:'#a8d1ff',taras:'#ffc482',leia:'#eaa5ef',noks:'#acb2fc',bit:'#9ff0d1',sova:'#edd0a4'};
    const color=r=>typeof r.color==='string'&&/^#[a-f0-9]{6}$/i.test(r.color)?r.color:palette[r.id];
    const nodes=new Map(),seenArtifacts=new Set(),carryQueue=new Set();let activeCarrier=null,localMover=null,hadConnection=false,state=window.HQ_OFFICE_STATE||null,shownId='',lastStatus='',lastLogKey='',lastArtifactsKey='',detailKey='',motionSignature='';
    const screen=el('section','oHQ');screen.setAttribute('aria-label','Живий офіс штабу');host.append(screen);
    const viewport=el('div','oHQ-viewport');viewport.tabIndex=0;
    viewport.setAttribute('aria-label','Піксельний офіс. Масштаб змінюється колесом або двома пальцями. Переміщуй кімнату перетягуванням чи стрілками.');
    const stage=el('div','oHQ-stage');stage.style.width=layout.width+'px';stage.style.height=layout.height+'px';
    stage.style.setProperty('--actor-width',(Number.isFinite(layout.avatarWidth)?layout.avatarWidth:96)+'px');
    const image=el('img','oHQ-roomArt');image.src='office-room-pixel.webp';image.alt='Піксельна майстерня з панорамними вікнами, спальним ярусом і великим спільним столом.';image.width=layout.width;image.height=layout.height;image.draggable=false;
    add(stage,image);add(viewport,stage);screen.append(viewport);
    const toolbar=el('div','oHQ-camTools');screen.append(toolbar);
    const cam=window.HQ_PIXEL_CAMERA?.attach({viewport,stage,toolbar,width:layout.width,height:layout.height,fullscreenTarget:screen});
    // A single, optional roster button. The default room contains no work boards or administration.
    const crewBtn=btn('oHQ-crewButton','',()=>openCrew(0));crewBtn.setAttribute('aria-label','Команда офісу, діалоги та матеріали');crewBtn.setAttribute('aria-haspopup','dialog');
    add(crewBtn,el('span','oHQ-crewIcon'),el('span','oHQ-crewTitle','Команда'));screen.append(crewBtn);
    const drawer=el('dialog','oHQ-dialog oHQ-crewDialog');drawer.setAttribute('aria-labelledby','oHQMenuTitle');screen.append(drawer);
    const heading=el('h3','','Команда офісу');heading.id='oHQMenuTitle';
    const drawerClose=btn('oHQ-close','×',()=>drawer.close());drawerClose.setAttribute('aria-label','Закрити журнал офісу');
    drawer.append(add(el('div','oHQ-dTop'),add(el('div',''),el('span','oHQ-kicker','ARNOLD HQ / ОФІС'),heading),drawerClose));
    const conn=el('span','oHQ-connection','Статус невідомий'),hint=el('p','oHQ-stateHint');
    const summary=add(el('div','oHQ-summary'),conn,hint);drawer.append(summary);hint.title='Короткі прогулянки та рухи біля столу є декоративною анімацією. Стани й повідомлення надходять лише із сервісу.';
    const switches=el('div','oHQ-switches');switches.setAttribute('role','group');switches.setAttribute('aria-label','Розділи офісу');
    const roster=el('div','oHQ-roster'),log=el('div','oHQ-log'),deliverables=el('div','oHQ-deliverables');
    const sections=[roster,log,deliverables],switchButtons=['Люди','Діалоги','Матеріали'].map((name,i)=>{
      const x=btn('oHQ-switch',name,()=>setCrewTab(i));x.setAttribute('aria-controls','oHQ-pane-'+i);sections[i].id='oHQ-pane-'+i;sections[i].setAttribute('aria-label',name);switches.append(x);return x;
    });
    function setCrewTab(index){sections.forEach((v,i)=>{v.hidden=i!==index;switchButtons[i].setAttribute('aria-pressed',String(i===index));});}
    function openCrew(index){setCrewTab(index);if(!drawer.open)drawer.showModal();drawerClose.focus();}
    let skipCrewRestore=false;drawer.addEventListener('close',()=>{if(!skipCrewRestore)crewBtn.focus({preventScroll:true});skipCrewRestore=false;});
    add(drawer,switches,...sections);setCrewTab(0);
    const folder=btn('oHQ-folder','',()=>openArtifacts(folder));folder.hidden=true;folder.setAttribute('aria-label','Готові матеріали на столі');
    const folderIcon=el('span','oHQ-folderGlyph'),folderCount=el('span','oHQ-folderCount');folderIcon.setAttribute('aria-hidden','true');add(folder,folderIcon,folderCount);
    const folderPoint=Array.isArray(layout.artifact)?layout.artifact:Array.isArray(layout.artifactPoint)?layout.artifactPoint:null;
    if(folderPoint?.length>=2){folder.style.left=`${folderPoint[0]/layout.width*100}%`;folder.style.top=`${folderPoint[1]/layout.height*100}%`;folder.style.zIndex=String(Math.round(folderPoint[1])+3);stage.append(folder);}
    const dialog=el('dialog','oHQ-dialog');dialog.setAttribute('aria-labelledby','oHQDialogTitle');dialog.setAttribute('aria-describedby','oHQDialogIntro');
    const dTop=el('div','oHQ-dTop'),dTitle=el('h3','','Роль');dTitle.id='oHQDialogTitle';const close=btn('oHQ-close','×',()=>dialog.close());close.setAttribute('aria-label','Закрити деталі');add(dTop,dTitle,close);
    const dIntro=el('p','oHQ-dIntro');dIntro.id='oHQDialogIntro';const dDetails=el('div','oHQ-dDetails'),dFooter=el('div','oHQ-dFooter');
    const focusRole=btn('oHQ-secondary','Показати на карті',()=>{const id=shownId;skipRestore=true;dialog.close();if(drawer.open){skipCrewRestore=true;drawer.close();}requestAnimationFrame(()=>focusMap(id));});
    const assign=btn('oHQ-primary','Доручити завдання',()=>{const id=shownId;skipRestore=true;dialog.close();if(drawer.open){skipCrewRestore=true;drawer.close();}requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent('hq-assign-role',{detail:{roleId:id}})));});
    add(dFooter,focusRole,assign);add(dialog,dTop,dIntro,dDetails,dFooter);screen.append(dialog);
    let lastTrigger=null,skipRestore=false;
    dialog.addEventListener('close',()=>{shownId='';detailKey='';if(!skipRestore&&lastTrigger?.isConnected){if(lastTrigger.hidden)viewport.focus({preventScroll:true});else lastTrigger.focus({preventScroll:true});}skipRestore=false;lastTrigger=null;});
    for(const modal of [dialog,drawer])modal.addEventListener('click',e=>{if(e.target!==modal)return;const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();});
    function position(n,pt){if(!Array.isArray(pt)||pt.length<2||!pt.slice(0,2).every(Number.isFinite))return;const x=pt[0],y=pt[1];n.style.left=`${Math.max(0,Math.min(100,x/layout.width*100))}%`;n.style.top=`${Math.max(0,Math.min(100,y/layout.height*100))}%`;n.style.zIndex=String(Math.max(1,Math.round(y)));}
    for(const role of roles){
      const actor=el('div','oHQ-person');actor.dataset.role=role.id;actor.dataset.state='unknown';actor.style.setProperty('--oHQ-role',color(role));
      const actorWidth=Number(layout.roles[role.id].avatarWidth||layout.avatarWidth)||96;actor.style.setProperty('--actor-width',actorWidth+'px');const sprite=el('span','oHQ-avatar');sprite.setAttribute('aria-hidden','true');actor.style.setProperty('--strip',`url("sprite-${role.id}.png?v=5")`);actor.style.setProperty('--blink-delay',(-1.73*nodes.size)+'s');actor.style.setProperty('--idle-delay',(-3.23*nodes.size)+'s');actor.style.setProperty('--idle-period',(20+nodes.size*2.7)+'s');actor.style.setProperty('--work-period',({arnold:'1.68s',mira:'1.38s',taras:'.76s',leia:'1.04s',noks:'1.28s',bit:'.88s',sova:'1.52s'})[role.id]);
      const name=el('span','oHQ-name',role.name);const speech=el('span','oHQ-speech');speech.hidden=true;
      const target=btn('oHQ-target','',()=>openRole(role.id,target));target.setAttribute('aria-label',`${role.name}: ${role.role}. Стан невідомий`);
      add(actor,sprite,name,speech,target);position(actor,layout.roles[role.id].idle);stage.append(actor);
      const row=btn('oHQ-roleRow','',()=>openRole(role.id,row));row.dataset.role=role.id;row.dataset.state='unknown';row.style.setProperty('--oHQ-role',color(role));
      const p=el('span','oHQ-portrait');p.style.setProperty('--strip',`url("sprite-${role.id}.png?v=5")`);p.setAttribute('aria-hidden','true');
      const roleName=el('span','oHQ-roleName',role.name),rLabel=el('span','oHQ-roleLabel',role.role),job=el('span','oHQ-job','Стан невідомий');
      const status=el('span','oHQ-status','Стан невідомий');
      add(row,p,add(el('span','oHQ-roleCopy'),roleName,rLabel,job),status,el('span','oHQ-more','›'));roster.append(row);
      nodes.set(role.id,{role,actor,actorWidth,sprite,target,speech,row,job,status,current:'unknown',selected:null,lastMessage:null,location:'idle',walk:null,worker:null,carrying:false,carryTimer:null,pendingDest:'idle',onArrival:null,emoteTimer:null,canRelax:false,speakerTimer:null,speakerKey:'',local:null,localTimer:null,motion:null,nextLocal:Date.now()+3200+nodes.size*1550});
    }
    const prefersReduced=()=>Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    // Carefully chosen clear floor spots for this particular room artwork, never on a tabletop.
    // Other layouts may provide explicit rest, desk, review and meetingRoute points.
    const extraSpots=layout.width===1672&&layout.height===941?{
      mira:{desk:[477,830],rest:[470,790]},
      taras:{desk:[688,408],rest:[735,388]},
      leia:{desk:[1162,676],rest:[1127,752]},
      noks:{desk:[493,700],rest:[497,586]},
      bit:{desk:[1191,552],meetingRoute:[[1172,525],[1145,484]]},
      sova:{desk:[1074,391],rest:[927,390]},
      arnold:{desk:[515,722],rest:[740,805]}
    }:{};
    function pointOf(n,k){
      const ps=layout.roles[n.role.id],extras=extraSpots[n.role.id]||{};
      return k==='cabinet'?layout.artifactApproach:k==='review'?(ps.review||extras.review||ps.desk||extras.desk||ps.work):ps[k]||extras[k];
    }
    function idlePath(n,k){
      const ps=layout.roles[n.role.id],extra=extraSpots[n.role.id]||{};
      switch(k){
        case 'cabinet':return array(ps.cabinetRoute);
        case 'meeting':return array(ps.meetingRoute||extra.meetingRoute);
        case 'review':case 'desk':return [...array(ps.route),ps.work];
        case 'work':return array(ps.route);
        default:return [];
      }
    }
    const deskFamily=new Set(['work','desk','review']);
    function routeBetween(n,from,to){
      if(from===to)return [];
      if(deskFamily.has(from)&&deskFamily.has(to))return [];
      if(from==='idle')return idlePath(n,to);
      if(to==='idle')return idlePath(n,from).slice().reverse();
      // Route through the role's own aisle anchor rather than cutting across the meeting table.
      return [...idlePath(n,from).slice().reverse(),pointOf(n,'idle'),...idlePath(n,to)];
    }
    function focusMap(id){const n=nodes.get(id);if(!n)return;const p=pointOf(n,n.location);if(p)cam?.centerOn(p[0],p[1]-30,Math.max(2.4,cam?.getState().zoom||1));n.target.focus({preventScroll:true});}
    function realMessages(){if(!state?.connected)return [];return array(state.messages).filter(m=>m&&toText(m.text||m.message||m.content||m.detail)).slice().sort((a,b)=>stamp(b.createdAt||b.at||b.updatedAt)-stamp(a.createdAt||a.at||a.updatedAt));}
    function realArtifacts(){if(!state?.connected)return [];return array(state.artifacts).filter(a=>a&&toText(a.title||a.name)).slice().sort((a,b)=>stamp(b.createdAt||b.at||b.updatedAt)-stamp(a.createdAt||a.at||a.updatedAt));}
    const msgRole=m=>m.role||m.roleId||m.from;
    const msgText=m=>toText(m?.text||m?.message||m?.content||m?.detail);
    const fromRole=m=>nodes.get(msgRole(m))?.role.name||toText(m?.sender||msgRole(m),'Команда');
    const isMeeting=(id,worker,selected)=>Boolean(state?.connected&&Array.isArray(layout.roles[id]?.meeting)&&((selected?.status==='running'&&worker?.status==='running'&&worker.stage==='meeting')||(state.meeting&&(state.meeting.active===true||state.meeting.status==='running')&&array(state.meeting.participants).some(x=>(typeof x==='string'?x:x?.role||x?.id)===id))));
    const stageLabel=s=>({meeting:'Нарада',work:'Робота',review:'Перевірка'})[s]||'';
    const naturalFace=id=>['mira','taras','leia'].includes(id)?1:-1;
    const deskFace={mira:-1,taras:-1,leia:1,noks:-1,bit:1,sova:-1,arnold:1};
    function restFace(n,dest){
      const p=layout.roles[n.role.id];
      return deskFamily.has(dest)?deskFace[n.role.id]:dest==='meeting'?(p.meeting[0]<layout.width*.5?1:-1):naturalFace(n.role.id);
    }
    const pointValid=p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite);
    const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const segmentDistance=(p,a,b)=>{
      const x=b[0]-a[0],y=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
      return dist(p,[a[0]+x*t,a[1]+y*t]);
    };
    function actualPosition(n){
      if(n.walk){
        const style=window.getComputedStyle?.(n.actor),xy=style?[parseFloat(style.left),parseFloat(style.top)]:null;
        if(xy?.every(Number.isFinite))return xy;
      }
      return pointOf(n,n.location);
    }
    function moveActor(n,dest,onArrival){
      if(dest===n.location){
        if(n.walk&&onArrival){const old=n.onArrival;n.onArrival=()=>{old?.();onArrival();};}
        else onArrival?.();return;
      }
      const to=pointOf(n,dest);if(!pointValid(to)){onArrival?.();return;}
      clearEmote(n);
      let from=actualPosition(n),fromKey=n.location,bridge=[];
      if(n.walk){
        const transform=window.getComputedStyle?.(n.sprite)?.transform||'';
        const scale=parseFloat(transform.match(/^matrix\(([-.\d]+)/)?.[1]);
        if(Number.isFinite(scale)&&Math.abs(scale)>.5)n.facing=Math.sign(scale)*naturalFace(n.role.id);
      }
      if(n.walk){
        // Re-use the nearest end of the interrupted, known-safe path before choosing its new corridor.
        const m=n.motion,path=m?.trajectory;
        if(pointValid(from)&&Array.isArray(path)&&path.length>1){
          let index=0,nearest=Infinity;
          for(let i=0;i<path.length-1;i++){const e=segmentDistance(from,path[i],path[i+1]);if(e<nearest){nearest=e;index=i;}}
          const toward=i=>i<=index?path.slice(i,index+1).reverse():path.slice(index+1,i+1);
          const back=toward(m.fromIndex??0),ahead=toward(path.length-1);
          const length=pts=>pts.reduce((sum,p,i)=>sum+dist(i?pts[i-1]:from,p),0);
          if(length(back)<=length(ahead)){bridge=back;fromKey=m.fromKey;}
          else{bridge=ahead;fromKey=m.toKey;}
        }
        n.walk.cancel();n.walk=null;n.faceWalk?.cancel();n.faceWalk=null;n.onArrival=null;n.motion=null;
      }
      const route=routeBetween(n,fromKey,dest);
      const trajectory=[from,...bridge,...route,to].filter(pointValid).filter((p,i,all)=>!i||dist(p,all[i-1])>1);
      const startFace=n.facing||naturalFace(n.role.id),endFace=restFace(n,dest);n.location=dest;position(n.actor,to);delete n.actor.dataset.travel;
      n.facing=endFace;n.sprite.style.transform='scaleX('+(endFace*naturalFace(n.role.id))+')';
      if(n.current==='unknown'||prefersReduced()||trajectory.length<2||typeof n.actor.animate!=='function'){onArrival?.();return;}
      const distances=trajectory.map((p,i)=>i?dist(p,trajectory[i-1]):0),total=distances.reduce((a,b)=>a+b,0);if(total<1){onArrival?.();return;}
      // Preserve a whole-number gait cycle. Body speed is tied to actual sprite size and measured step span.
      const strideWidth=n.actorWidth*(n.role.id==='arnold'?.39:(n.carrying?.39:.49));
      const cycles=Math.max(1,Math.round(total/strideWidth)),duration=Math.max(300,total/strideWidth*(n.role.id==='arnold'?475:490));
      n.actor.dataset.travel='true';n.actor.style.setProperty('--walk-period',duration/cycles+'ms');
      let distance=0;const frames=trajectory.map((p,i)=>{distance+=distances[i];return{left:`${p[0]/layout.width*100}%`,top:`${p[1]/layout.height*100}%`,zIndex:Math.round(p[1]),offset:distance/total};});
      const sourceHub=pointOf(n,fromKey),fromIndex=pointValid(sourceHub)?trajectory.findIndex(p=>dist(p,sourceHub)<1.5):0;
      n.motion={trajectory,fromKey,toKey:dest,fromIndex:fromIndex<0?0:fromIndex};
      const walk=n.actor.animate(frames,{duration,easing:'linear'});n.walk=walk;
      let dir=startFace;
      const faceFrames=trajectory.map((p,i)=>{
        const q=trajectory[i+1];
        // Near-vertical travel retains its previous facing; tiny waypoint corrections never flip the sprite.
        if(q&&Math.abs(q[0]-p[0])>Math.max(7,Math.abs(q[1]-p[1])*.18))dir=Math.sign(q[0]-p[0]);
        return{transform:'scaleX('+(dir*naturalFace(n.role.id))+')',offset:frames[i].offset,easing:'steps(1,end)'};
      });
      n.faceWalk=n.sprite.animate(faceFrames,{duration,easing:'linear'});n.onArrival=onArrival;
      walk.onfinish=()=>{if(n.walk===walk){delete n.actor.dataset.travel;n.walk=null;n.faceWalk?.cancel();n.faceWalk=null;n.motion=null;const done=n.onArrival;n.onArrival=null;done?.();}};
    }
    function clearEmote(n){if(n.emoteTimer!==null)clearTimeout(n.emoteTimer);n.emoteTimer=null;delete n.actor.dataset.emote;}
    function clearSpeaking(n){if(n.speakerTimer!==null)clearTimeout(n.speakerTimer);n.speakerTimer=null;delete n.actor.dataset.speaking;}
    function setSpeaking(n,current,m){
      const key=m?String(m.id||[m.jobId,m.at||m.updatedAt||m.createdAt,msgText(m)].join('|')):'';
      if(current!=='meeting'){clearSpeaking(n);n.speakerKey=key;return;}
      if(!key||key===n.speakerKey)return;
      n.speakerKey=key;clearSpeaking(n);n.actor.dataset.speaking='true';
      n.speakerTimer=setTimeout(()=>clearSpeaking(n),1450);
    }
    function clearLocal(n){
      if(n.localTimer!==null)clearTimeout(n.localTimer);n.localTimer=null;
      n.local=null;delete n.actor.dataset.ambience;
      if(localMover===n.role.id)localMover=null;
    }
    function clearFloorRoute(n,to){
      const a=actualPosition(n),b=pointOf(n,to);if(!pointValid(a)||!pointValid(b)||dist(a,b)<35)return false;
      const path=[a,...routeBetween(n,n.location,to),b].filter(pointValid);
      const radius=n.actorWidth*.52;
      // Do not step through anyone else's boot anchor or a reserved real cabinet route.
      for(const other of nodes.values()){
        if(other===n)continue;const q=actualPosition(other);if(!pointValid(q))continue;
        if(path.slice(1).some((p,i)=>segmentDistance(q,path[i],p)<radius))return false;
      }
      return true;
    }
    function maybeLocalWalk(){
      if(state?.connected!==true||prefersReduced()||document.hidden||drawer.open||dialog.open||localMover||activeCarrier||carryQueue.size||!screen.clientWidth||!screen.clientHeight)return;
      if([...nodes.values()].some(n=>n.walk))return;
      const now=Date.now(),anyBusy=[...nodes.values()].some(n=>['queued','meeting','running'].includes(n.current));
      // Idle wander only if the room is quiet; actual working roles have their own desk-side steps.
      const candidates=[...nodes.values()].filter(n=>typeof n.actor.animate==='function'&&!n.actor.dataset.emote&&n.nextLocal<=now&&
        ((n.canRelax&&!anyBusy&&n.location==='idle'&&pointValid(pointOf(n,'rest')))||
          (n.current==='running'&&n.actor.dataset.stage==='work'&&n.location==='work'&&pointValid(pointOf(n,'desk')))))
        .sort((a,b)=>a.nextLocal-b.nextLocal);
      for(const n of candidates){
        const kind=n.current==='running'?'desk':'rest';
        n.nextLocal=now+(kind==='desk'?13500:28000)+(roles.findIndex(r=>r.id===n.role.id)+1)*600;
        if(!clearFloorRoute(n,kind))continue;
        localMover=n.role.id;n.local=kind;n.actor.dataset.ambience=kind;
        moveActor(n,kind,()=>{
          if(n.local!==kind)return;
          n.localTimer=setTimeout(()=>{
            if(n.local!==kind)return;n.localTimer=null;
            moveActor(n,n.pendingDest,()=>clearLocal(n));
          },kind==='desk'?1750:2400);
        });
        break;
      }
    }
    function setEmote(n,kind){
      clearEmote(n);if(kind==='wake')return;
      n.actor.dataset.emote=kind;
      const duration=kind==='sleep'?18000:kind==='coffee'?3500:2650;
      n.emoteTimer=setTimeout(()=>clearEmote(n),duration);
    }
    function onEmote(event){
      const role=event.detail?.role,kind=event.detail?.kind,n=nodes.get(role);
      let reason=null;
      if(!n||!['coffee','play','sleep','wake'].includes(kind))reason='invalid';
      else if(state?.connected!==true)reason='unavailable';
      else if(!n.canRelax||n.walk||n.carrying||carryQueue.has(role)||n.location!=='idle')reason='busy';
      if(!reason)setEmote(n,kind);
      // Local, decorative scene input only: never change jobs, workers, or send an API write.
      window.dispatchEvent(new CustomEvent('hq-office-emote-result',{detail:{role,kind,accepted:!reason,reason}}));
    }
    function stopCarry(n){if(n.carryTimer!==null)clearTimeout(n.carryTimer);n.carryTimer=null;n.carrying=false;delete n.actor.dataset.carry;delete n.actor.dataset.deposit;}
    function pumpCarry(){
      if(activeCarrier||state?.connected!==true||!carryQueue.size)return;
      const id=carryQueue.values().next().value,n=nodes.get(id);carryQueue.delete(id);
      if(!n){pumpCarry();return;}activeCarrier=id;
      const release=()=>{if(activeCarrier!==id)return;stopCarry(n);activeCarrier=null;pumpCarry();if(!n.carrying)moveActor(n,n.pendingDest);};
      if(prefersReduced()||!Array.isArray(layout.artifactApproach)||typeof n.actor.animate!=='function'){release();return;}
      clearEmote(n);n.carrying=true;n.actor.dataset.carry='true';
      // Only one role walks the shared cabinet approach at a time; the lock lasts through the return path.
      moveActor(n,'cabinet',()=>{
        if(!n.carrying||activeCarrier!==id)return;
        n.actor.dataset.deposit='true';delete n.actor.dataset.carry;
        n.carryTimer=setTimeout(()=>{
          if(!n.carrying||activeCarrier!==id)return;n.carryTimer=null;delete n.actor.dataset.deposit;
          moveActor(n,n.pendingDest,release);
        },560);
      });
    }
    function makeArtifact(a){
      const title=toText(a.title||a.name,'Матеріал'),desc=short(a.description||a.detail,200);const href=urlOf(a.url||a.href||a.link);
      const row=el(href?'a':'article','oHQ-artifact');if(href){row.href=href;row.target='_blank';row.rel='noopener noreferrer';row.setAttribute('aria-label',`${title} (у новій вкладці)`);}
      add(row,el('span','oHQ-artifactIcon oHQ-folderGlyph'),add(el('span','oHQ-artifactLabel'),el('strong','',title),desc?el('span','',desc):null,el('small','',href?'Відкрити ↗':'Посилання не передано')));return row;
    }
    function openArtifacts(trigger){
      lastTrigger=trigger;detailKey='';shownId='artifacts';dTitle.textContent='Папка на столі';dIntro.textContent='Матеріали, які реально зареєстрував сервіс офісу.';dFooter.hidden=true;drawDetails();dialog.showModal();close.focus();
    }
    function openRole(id,trigger){const n=nodes.get(id);if(!n)return;lastTrigger=trigger;detailKey='';shownId=id;dTitle.textContent=n.role.name;dIntro.textContent=n.role.role||'Роль штабу';dFooter.hidden=false;drawDetails();dialog.showModal();close.focus();}
    function drawDetails(){
      if(shownId==='artifacts'){const list=realArtifacts(),key=JSON.stringify(['artifacts',list]);if(detailKey===key)return;detailKey=key;dDetails.replaceChildren(...(list.length?list.map(makeArtifact):[el('p','oHQ-empty','Немає доступних матеріалів від сервісу.')]));return;}
      const n=nodes.get(shownId);if(!n)return;const job=n.selected, j=n.lastMessage;const key=JSON.stringify([shownId,n.current,job,j,n.worker,state?.connected]);if(detailKey===key)return;detailKey=key;
      const desc=el('p','oHQ-description',n.role.description||'Роль у робочому процесі.');const content=[desc,el('h4','','Поточний стан'),el('p','oHQ-detailState',n.current==='running'&&n.worker?.stage==='review'?'На перевірці':(labels[n.current]||labels.unknown))];
      if(!state?.connected){content.push(el('p','oHQ-empty','Немає підтверджених даних про виконання.'))}
      else if(job){content.push(el('h4','','Останнє доручення'),el('strong','oHQ-dJob',toText(job.title,'Без назви')),el('p','',toText(job.description)),el('p','oHQ-time',timeLabel(job.updatedAt||job.createdAt)),job.detail?el('p','oHQ-messageText',toText(job.detail)):null);}
      else {content.push(el('p','oHQ-empty','Сервіс не повернув завдань для цієї ролі.'));}
      if(j){content.push(el('h4','','Останнє повідомлення'),el('p','oHQ-messageText',msgText(j)),el('p','oHQ-time',timeLabel(j.createdAt||j.at||j.updatedAt)));}
      dDetails.replaceChildren(...content.filter(Boolean));
    }
    function updateExtras(messages,artifacts){
      const messageKey=JSON.stringify([Boolean(state?.connected),messages.slice(0,6)]);if(messageKey!==lastLogKey){lastLogKey=messageKey;log.replaceChildren();if(!messages.length)log.append(el('p','oHQ-empty',state?.connected?'Повідомлення ще не надійшли.':'Очікуємо підключення сервісу.'));for(const m of messages.slice(0,6)){log.append(add(el('article','oHQ-logRow'),add(el('div','oHQ-logMeta'),el('strong','',fromRole(m)+(stageLabel(m.stage)?' · '+stageLabel(m.stage):'')),el('time','',timeLabel(m.createdAt||m.at||m.updatedAt))),el('p','oHQ-messageText',msgText(m))));}}
      const artifactKey=JSON.stringify([Boolean(state?.connected),artifacts.slice(0,12)]);if(artifactKey!==lastArtifactsKey){lastArtifactsKey=artifactKey;deliverables.replaceChildren(...(artifacts.length?artifacts.slice(0,12).map(makeArtifact):[el('p','oHQ-empty',state?.connected?'Готових матеріалів ще немає.':'Дані сервісу недоступні.')]));}
      folder.hidden=!(folderPoint&&artifacts.length);folderCount.textContent=artifacts.length>1?String(artifacts.length):'';folder.setAttribute('aria-label',`Відкрити готові матеріали: ${artifacts.length}`);
    }
    function update(next){
      if(next&&typeof next==='object')state=next;const valid=state?.connected===true;const jobs=valid?array(state.jobs):[];const messages=realMessages();const artifacts=realArtifacts();
      const signature=valid?JSON.stringify([jobs.map(j=>[j.id,j.role,j.status]).sort(),array(state.workers).map(w=>[w.role,w.jobId,w.status,w.stage]).sort()]):'offline';
      const priorMotion=motionSignature;motionSignature=signature;
      if(localMover&&priorMotion!==signature){const old=nodes.get(localMover);if(old)clearLocal(old);}
      const deliverRoles=new Set();if(!valid){carryQueue.clear();activeCarrier=null;}
      if(valid){for(const a of artifacts){if(a.id==null)continue;const key=String(a.id);if(hadConnection&&!seenArtifacts.has(key))deliverRoles.add(a.role||a.roleId);seenArtifacts.add(key);}}hadConnection=valid;if(deliverRoles.size&&localMover){const old=nodes.get(localMover);if(old)clearLocal(old);}
      const active=jobs.filter(j=>normalize(j.status)==='running').length,queued=jobs.filter(j=>normalize(j.status)==='queued').length;
      const tag=valid?'Підключено':'Не підключено';if(lastStatus!==tag){lastStatus=tag;conn.textContent=tag;}conn.dataset.connected=String(valid);
      hint.textContent=valid?`Виконуються: ${active} · У черзі: ${queued}${timeLabel(state.now)?' · Оновлено: '+timeLabel(state.now):''}`:state?.error?`Стан ролей невідомий. ${short(state.error,140)}`:'Стан ролей невідомий. Чекаємо відповіді сервісу.';
      for(const [id,n] of nodes){
        const worker=valid?array(state.workers).filter(w=>w.role===id).sort((a,b)=>stamp(b.updatedAt)-stamp(a.updatedAt))[0]:null;
        const assigned=worker?.jobId?jobs.find(j=>String(j.id)===String(worker.jobId)):null;
        const related=jobs.filter(j=>(j.role||j.roleId)===id).sort((a,b)=>stamp(b.updatedAt||b.createdAt)-stamp(a.updatedAt||a.createdAt));
        const activeWorker=assigned&&assigned.status==='running'&&worker;
        const selected=activeWorker?assigned:(related.find(j=>normalize(j.status)==='running')||related.find(j=>normalize(j.status)==='queued')||related[0]||null);
        let current=valid?(selected?normalize(activeWorker?worker.status:selected.status):'idle'):'unknown';if(!Object.hasOwn(labels,current))current='unknown';if(isMeeting(id,activeWorker,selected))current='meeting';
        n.canRelax=valid&&['idle','done'].includes(current)&&normalize(worker?.status)!=='running';
        if(n.canRelax)n.actor.dataset.relax='true';else{delete n.actor.dataset.relax;clearEmote(n);}
        const stageName=current==='meeting'?'meeting':current==='running'?(activeWorker?.stage==='review'?'review':'work'):'';
        if(stageName)n.actor.dataset.stage=stageName;else delete n.actor.dataset.stage;
        if(n.local&&((n.local==='rest'&&!n.canRelax)||(n.local==='desk'&&stageName!=='work')||deliverRoles.has(id)))clearLocal(n);
        const statusText=current==='running'&&activeWorker?.stage==='review'?'На перевірці':labels[current];
        const message=messages.find(m=>msgRole(m)===id&&(!selected||!m.jobId||String(m.jobId)===String(selected.id)))||null;
        n.selected=selected;n.current=current;n.worker=activeWorker||null;n.lastMessage=message;n.actor.dataset.state=current;n.row.dataset.state=current;n.status.textContent=statusText;
        n.job.textContent=selected?short(selected.title||selected.description,80):(valid?'Немає активних доручень':'Очікування даних');
        n.target.setAttribute('aria-label',`${n.role.name}: ${n.role.role}. ${statusText}${selected?.title?': '+selected.title:''}`);
        const dest=current==='meeting'?'meeting':current==='running'?(stageName==='review'?'review':'work'):'idle';n.pendingDest=dest;
        setSpeaking(n,current,message);
        if(!valid){clearLocal(n);if(n.carrying)stopCarry(n);if(n.walk){n.walk.cancel();n.walk=null;n.faceWalk?.cancel();n.faceWalk=null;n.onArrival=null;n.motion=null;}delete n.actor.dataset.travel;n.sprite.style.transform='scaleX(1)';n.facing=naturalFace(n.role.id);n.location='idle';position(n.actor,layout.roles[id].idle);}
        else if(deliverRoles.has(id)){if(activeCarrier!==id)carryQueue.add(id);clearEmote(n);if(!n.carrying)moveActor(n,dest);}
        else if(!n.carrying&&!n.local)moveActor(n,dest);
        const realReport=message&&selected&&current!=='queued';const bubbleText=realReport?short(msgText(message),72):['running','queued','done','failed','needs_attention','cancelled','meeting'].includes(current)?statusText:'';
        n.speech.hidden=!bubbleText;n.speech.dataset.kind=realReport?'message':'status';n.speech.textContent=bubbleText;n.speech.title=realReport?msgText(message):bubbleText;
      }
      pumpCarry();updateExtras(messages,artifacts);if(dialog.open)drawDetails();
    }
    window.addEventListener('hq-office-state',e=>update(e.detail||window.HQ_OFFICE_STATE));
    window.addEventListener('hq-office-emote',onEmote);update(state);
    const mount=Object.freeze({stage,viewport,screen,layout,camera:cam,roleIds:Object.freeze(roles.map(r=>r.id))});
    window.HQ_OFFICE_STAGE=mount;window.dispatchEvent(new CustomEvent('hq-office-ready',{detail:mount}));
    // Display-only animation timer; hidden tabs/dialogs and reduced-motion users do not get ambient walks.
    if(typeof window.setInterval==='function')window.setInterval(maybeLocalWalk,1300);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
