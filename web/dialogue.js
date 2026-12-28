/* Office conversation. Visible text comes from the authenticated office stream, never generated here. */
(() => {
  'use strict';
  function mount(ctx){
    const room=ctx?.screen;
    if(!room||room.dataset.dialogueReady)return;
    const cast=new Map((window.HQ_ROLES||[]).map(r=>[r.id,r]));
    const actors=new Map([...ctx.stage.querySelectorAll('.oHQ-person')].map(n=>[n.dataset.role,n]));
    if(!cast.size||!actors.size)return;
    room.dataset.dialogueReady='true';
    const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
    const button=(cls,label)=>{const n=make('button',cls,label);n.type='button';return n};
    const timeVal=v=>{const t=Date.parse(v);return Number.isFinite(t)?t:0};
    const fmt=new Intl.DateTimeFormat('uk-UA',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'});
    const shortClock=new Intl.DateTimeFormat('uk-UA',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Berlin'});
    const phases={meeting:'Нарада',work:'Робота',review:'Перевірка'};
    const jobStatus={running:'У роботі',done:'Завершено',failed:'Помилка',needs_attention:'Потребує уваги',queued:'У черзі',cancelled:'Скасовано'};
    const label=(o,k)=>Object.hasOwn(o,k)?o[k]:'';
    const main=button('hqD-launch','');main.setAttribute('aria-haspopup','dialog');main.setAttribute('aria-controls','hqD-thread');
    const icon=make('span','hqD-mark','⋯');icon.setAttribute('aria-hidden','true');
    const badge=make('span','hqD-count');badge.setAttribute('aria-hidden','true');badge.hidden=true;
    main.append(icon,make('span','hqD-launchLabel','Розмова'),badge);
    const dialog=make('dialog','hqD-modal');dialog.id='hqD-thread';dialog.setAttribute('aria-labelledby','hqD-heading');
    const head=make('header','hqD-head'),topText=make('div','hqD-headText'),eyebrow=make('p','hqD-eyebrow','ARNOLD HQ / ЕФІР'),title=make('h2','', 'Розмова команди');title.id='hqD-heading';topText.append(eyebrow,title);
    const close=button('hqD-close','×');close.setAttribute('aria-label','Закрити розмову');head.append(topText,close);
    const bar=make('div','hqD-filter'),lbl=make('label','', 'Доручення');lbl.htmlFor='hqD-pick';const pick=make('select','');pick.id='hqD-pick';bar.append(lbl,pick);
    const status=make('p','hqD-status'),list=make('ol','hqD-lines');list.tabIndex=0;list.setAttribute('aria-label','Репліки від першої до останньої');const fallback=make('p','hqD-empty');
    const foot=make('footer','hqD-foot','Тут лише повідомлення, які команда передала до штабу.');
    dialog.append(head,bar,status,list,fallback,foot);
    // Keep dialogue outside the camera-transformed stage. The room can pan or zoom
    // independently without cropping, hiding or shrinking a speaker's words.
    const tray=make('section','hqD-tray');tray.hidden=true;tray.setAttribute('role','region');tray.setAttribute('aria-label','Поточна розмова');
    const trayHead=make('header','hqD-trayHead'),trayCaption=make('div','hqD-trayCaption');
    const trayStatus=make('span','hqD-trayStatus','Розмова'),trayTitle=make('strong','hqD-trayTitle');trayCaption.append(trayStatus,trayTitle);
    const trayOpen=button('hqD-trayOpen','Уся розмова');trayOpen.setAttribute('aria-haspopup','dialog');trayOpen.setAttribute('aria-controls','hqD-thread');
    const trayHide=button('hqD-trayHide','×');trayHide.setAttribute('aria-label','Згорнути поточну розмову');
    trayHead.append(trayCaption,trayOpen,trayHide);
    const trayList=make('ol','hqD-lines hqD-liveLines');trayList.tabIndex=0;trayList.setAttribute('aria-label','Репліки команди. Довгі репліки можна прокручувати.');
    tray.append(trayHead,trayList);room.append(main,tray,dialog);
    let valid=false,jobs=[],lines=[],groups=new Map(),selected='',trigger=main,pinFocus='',optKey='',lineKey='',highlight='';
    let trayJob='',trayKey='',trayLast='',dismissedLast='';
    const observed=new Set(),trackedJobs=new Set(),queued=[],queuedIds=new Set();
    let writing=null,typingTimer=null,pinFrame=null;
    const graphemeSplit=text=>typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('uk',{granularity:'grapheme'}).segment(text),item=>item.segment):Array.from(text);
    const reduced=()=>Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    function scrollIntent(scroller){
      let held=false;
      const nearBottom=()=>scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop<44;
      const hold=()=>{held=true};
      // Only deliberate input pauses following; alignMessage's own scrollTop writes do not.
      scroller.addEventListener('wheel',hold,{passive:true});
      scroller.addEventListener('touchmove',hold,{passive:true});
      scroller.addEventListener('pointerdown',e=>{const box=scroller.getBoundingClientRect?.();if(box&&e.clientX>=box.left+scroller.clientWidth&&e.clientX<=box.right)hold()});
      scroller.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ','Spacebar'].includes(e.key))hold()});
      scroller.addEventListener('scroll',()=>{if(held&&nearBottom())held=false});
      return {follow:()=>!held||nearBottom(),reset:()=>{held=false},hold};
    }
    const trayIntent=scrollIntent(trayList),modalIntent=scrollIntent(list);
    const pins=new Map(),roleName=id=>cast.get(id)?.name||'Команда';
    function hasJob(id){return jobs.some(j=>j.id===id)}
    function defaultJob(){return jobs.find(j=>j.status==='running'&&groups.has(j.id))?.id||jobs.find(j=>j.status==='running')?.id||lines.at(-1)?.jobId||jobs[0]?.id||''}
    function open(id,from,mid){
      selected=hasJob(id)?id:defaultJob();trigger=from||main;highlight=mid||'';lineKey='';
      modalIntent.reset();if(mid)modalIntent.hold();
      if(!dialog.open)dialog.showModal();
      draw(true);close.focus({preventScroll:true});
    }
    function closeIt(){if(dialog.open)dialog.close()}
    close.addEventListener('click',closeIt);
    dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeIt()});
    dialog.addEventListener('close',()=>{selected='';highlight='';const now=trigger?.isConnected&&!trigger.hidden&&trigger.dataset.offscreen!=='true'&&(!tray.contains(trigger)||!tray.hidden)?trigger:main;if(!document.querySelector('dialog[open]'))now.focus({preventScroll:true})});
    main.addEventListener('click',()=>open('',main,''));
    pick.addEventListener('change',()=>{selected=pick.value;highlight='';lineKey='';modalIntent.reset();draw(true)});
    for(const [role,actor] of actors){
      const pin=button('hqD-pin','');pin.hidden=true;pin.setAttribute('aria-haspopup','dialog');pin.setAttribute('aria-controls','hqD-thread');
      const name=make('span','hqD-pinName',roleName(role));const copy=make('span','hqD-pinCopy','⋯');copy.setAttribute('aria-hidden','true');pin.append(name,copy);actor.append(pin);
      const entry={pin,name,copy,m:null};pins.set(role,entry);
      pin.addEventListener('click',()=>{if(entry.m)open(entry.m.jobId,pin,entry.m.id)});
      pin.addEventListener('focus',()=>{pinFocus=role});pin.addEventListener('blur',()=>{pinFocus=''});
    }
    trayOpen.addEventListener('click',()=>{if(writing||queued.length)revealNow();else open(trayJob,trayOpen,'')});
    trayHide.addEventListener('click',()=>{dismissedLast=trayLast;tray.hidden=true;trayIntent.reset();main.focus({preventScroll:true})});
    function buildRow(r,selectedId=''){
      const role=cast.get(r.role),li=make('li','hqD-line');li.style.setProperty('--speaker',role.color);li.dataset.role=r.role;li.dataset.message=r.id;
      if(r.id===selectedId)li.dataset.selected='true';
      const portrait=make('span','hqD-portrait');portrait.setAttribute('aria-hidden','true');portrait.style.setProperty('--portrait','url("sprite-'+r.role+'.png")');
      const textBody=make('div','hqD-balloon'),meta=make('div','hqD-meta');meta.append(make('strong','',role.name));if(label(phases,r.stage))meta.append(make('span','hqD-phase',label(phases,r.stage)));
      if(r.time){const ts=make('time','',shortClock.format(r.time));ts.dateTime=r.at;ts.title=fmt.format(r.time);meta.append(ts)}
      textBody.append(meta,make('p','',r.text));li.append(portrait,textBody);return li;
    }
    function alignMessage(scroller,row){
      if(!row)return;
      // Showing the beginning of a long report is more useful than jumping to its final line.
      // The list (not the whole screen) is the containing block, so focusing a message cannot
      // scroll the page or push the toolbar outside the viewport.
      if(Number.isFinite(row.offsetTop))scroller.scrollTop=Math.max(0,row.offsetTop-8);
      else row.scrollIntoView({block:'start',behavior:'instant'});
    }
    const activeReports=()=>lines.filter(m=>jobs.some(j=>j.id===m.jobId&&j.status==='running'));
    function revealNow(){
      const last=queued.at(-1)||writing?.m;if(last)trayJob=last.jobId;
      clearTimeout(typingTimer);typingTimer=null;writing=null;queued.length=0;queuedIds.clear();trayKey='';drawTray(activeReports());
    }
    function typeMore(){
      typingTimer=null;if(!writing||!valid)return;
      const {parts,m}=writing;
      const row=Array.from(trayList.children).find(n=>n.dataset.message===m.id),p=row?.querySelector('p');
      const nearBottom=trayList.scrollHeight-trayList.clientHeight-trayList.scrollTop<44;
      // Reveal actual graphemes, including a complete emoji or combining character, never random filler.
      writing.count=reduced()?parts.length:Math.min(parts.length,writing.count+1);
      if(p)p.textContent=parts.slice(0,writing.count).join('');
      if(nearBottom&&!tray.hidden)trayList.scrollTop=trayList.scrollHeight;
      if(writing.count<parts.length){typingTimer=setTimeout(typeMore,writing.delay);return}
      if(row)delete row.dataset.typing;
      // A brief beat leaves the complete message visible before the following speaker appears.
      typingTimer=setTimeout(()=>{typingTimer=null;writing=null;startNext();},queued.length?220:70);
    }
    function startNext(){
      if(writing||!valid)return;
      let m;
      while(queued.length){const next=queued.shift();queuedIds.delete(next.id);if(groups.get(next.jobId)?.some(r=>r.id===next.id)){m=next;break}}
      if(!m){drawTray(activeReports());return}
      if(reduced()){revealNow();return}
      const parts=graphemeSplit(m.text);
      writing={m,parts,count:Math.min(1,parts.length),delay:Math.max(7,Math.min(28,Math.round(7800/Math.max(1,parts.length))))};
      drawTray(activeReports());typingTimer=setTimeout(typeMore,writing.delay);
    }
    function enqueueReports(active,now){
      if(!valid){clearTimeout(typingTimer);typingTimer=null;writing=null;queued.length=0;queuedIds.clear();return}
      for(const id of active)trackedJobs.add(id);
      for(const m of lines){
        if(observed.has(m.id))continue;observed.add(m.id);
        if(!reduced()&&trackedJobs.has(m.jobId)&&m.time&&now-m.time<=120000&&m.time<=now+2000){queued.push(m);queuedIds.add(m.id)}
      }
      if(!writing)startNext();
    }
    function drawTray(activeLines){
      const latest=activeLines.at(-1),oldJob=trayJob,oldLast=trayLast;
      // A completed conversation already on screen stays readable; don't replay archives on load.
      // New reports open the window, but a manually folded window stays folded until something arrives.
      if(writing)trayJob=writing.m.jobId;
      else if(latest&&(!hasJob(trayJob)||latest.time>=(groups.get(trayJob)?.at(-1)?.time||0)))trayJob=latest.jobId;
      if(!valid||!hasJob(trayJob)||!groups.get(trayJob)?.length){
        if(tray.contains(document.activeElement))main.focus({preventScroll:true});
        tray.hidden=true;trayKey='';trayLast='';trayJob='';trayIntent.reset();return;
      }
      const job=jobs.find(j=>j.id===trayJob),rows=groups.get(trayJob).filter(r=>!queuedIds.has(r.id)),last=rows.at(-1);
      if(!last){tray.hidden=true;return}
      trayLast=last.id;trayTitle.textContent=job.title||'Доручення';
      trayStatus.textContent=job.status==='running'?'Поточна розмова':(label(jobStatus,job.status)||'Архів розмови');
      trayOpen.textContent=writing||queued.length?'Показати все':'Уся розмова';
      trayOpen.setAttribute('aria-haspopup',writing||queued.length?'false':'dialog');
      tray.hidden=dismissedLast===last.id;
      if(tray.hidden)return;
      const key=JSON.stringify([trayJob,writing?.m.id,rows.map(r=>[r.id,r.at,r.text,r.stage])]);
      if(key===trayKey)return;
      const previousPos=trayList.scrollTop;
      const follow=!trayKey||oldJob!==trayJob||(oldLast!==last.id&&trayIntent.follow());
      if(oldJob!==trayJob)trayIntent.reset();
      trayKey=key;trayList.replaceChildren(...rows.map(r=>{
        const row=buildRow(r);
        if(r.id===writing?.m.id){row.dataset.typing='true';row.querySelector('p').textContent=writing.parts.slice(0,writing.count).join('')}
        return row;
      }));
      if(follow)alignMessage(trayList,trayList.children[rows.length-1]);else trayList.scrollTop=previousPos;
    }
    function watchPins(){
      if(pinFrame!==null||!window.requestAnimationFrame)return;
      const frame=()=>{
        pinFrame=null;
        const shown=Array.from(pins.entries()).filter(([,v])=>!v.pin.hidden);
        if(!shown.length)return;
        const v=ctx.viewport.getBoundingClientRect(),s=ctx.stage.getBoundingClientRect();
        const left=Math.max(v.left,s.left)+4,right=Math.min(v.right,s.right)-4,top=Math.max(v.top,s.top)+4,bottom=Math.min(v.bottom,s.bottom)-5;
        for(const [role,{pin}] of shown){
          const actor=actors.get(role),a=actor.getBoundingClientRect(),scale=a.width/actor.offsetWidth;
          const width=pin.offsetWidth*scale,height=pin.offsetHeight*scale;
          const visible=scale>0&&width<right-left&&height<bottom-top&&a.right>left&&a.left<right&&a.bottom>top&&a.top<bottom;
          const offscreen=String(!visible);if(pin.dataset.offscreen!==offscreen){pin.dataset.offscreen=offscreen;pin.tabIndex=visible?0:-1;if(!visible&&document.activeElement===pin)main.focus({preventScroll:true})}
          if(!visible)continue;
          // Clamp the small marker to the displayed room; the full-size dialogue lives in the tray.
          const x=a.left+(a.width-width)/2,y=a.top-height+scale;
          const dx=Math.round((Math.min(right-width,Math.max(left,x))-x)/scale*10)/10,dy=Math.round((Math.min(bottom-height,Math.max(top,y))-y)/scale*10)/10;
          const shiftX=dx+'px',shiftY=dy+'px';if(pin.style.getPropertyValue('--pin-shift-x')!==shiftX)pin.style.setProperty('--pin-shift-x',shiftX);if(pin.style.getPropertyValue('--pin-shift-y')!==shiftY)pin.style.setProperty('--pin-shift-y',shiftY);
        }
        pinFrame=window.requestAnimationFrame(frame);
      };
      pinFrame=window.requestAnimationFrame(frame);
    }
    function draw(scroll){
      if(!dialog.open)return;
      if(!hasJob(selected))selected=defaultJob();
      const optionsKey=JSON.stringify(jobs.map(j=>[j.id,j.title,groups.get(j.id)?.length||0]));
      if(optKey!==optionsKey){optKey=optionsKey;pick.replaceChildren(...jobs.map(j=>{const op=make('option','',j.title||'Доручення');op.value=j.id;return op}))}
      pick.value=selected;pick.disabled=!valid||!jobs.length;bar.hidden=!valid||!jobs.length;
      const job=jobs.find(j=>j.id===selected),rows=groups.get(selected)||[];
      const key=JSON.stringify([valid,job?.status,selected,highlight,rows.map(r=>[r.id,r.at,r.text,r.stage])]);
      if(!scroll&&key===lineKey)return;lineKey=key;
      const pos=list.scrollTop,follow=modalIntent.follow();
      const pl=new Intl.PluralRules('uk');const forms={one:'репліка',few:'репліки',many:'реплік',other:'репліки'};
      status.textContent=job?[(label(jobStatus,job.status)||'Доручення'),rows.length+' '+forms[pl.select(rows.length)]].join(' · '):'';
      status.hidden=!job;
      list.replaceChildren(...rows.map(r=>buildRow(r,highlight)));
      list.hidden=!rows.length;fallback.hidden=!!rows.length;
      fallback.textContent=!valid?'Немає зв’язку зі штабом. Репліки поки недоступні.':job?'Ще немає реплік у цьому дорученні.':'Поки немає доручень для обговорення.';
      const highlighted=rows.findIndex(r=>r.id===highlight);
      if(scroll&&highlighted>=0)alignMessage(list,list.children[highlighted]);
      else if(scroll||follow)alignMessage(list,list.children[rows.length-1]);
      else list.scrollTop=pos;
    }
    function update(state){
      valid=state?.connected===true;
      jobs=valid&&Array.isArray(state.jobs)?state.jobs.filter(j=>j&&typeof j.id==='string'&&j.id).slice():[];
      jobs.sort((a,b)=>(b.status==='running')-(a.status==='running')||timeVal(b.updatedAt||b.createdAt)-timeVal(a.updatedAt||a.createdAt));
      const known=new Set(jobs.map(j=>j.id)),active=new Set(jobs.filter(j=>j.status==='running').map(j=>j.id)),seen=new Set();
      // The service returns newest first. Reverse once so equal timestamps retain its stable chronological ordering.
      lines=(valid&&Array.isArray(state.messages)?state.messages:[]).slice().reverse().filter(m=>{
        if(!m||typeof m.id!=='string'||!m.id||seen.has(m.id)||!known.has(m.jobId)||!cast.has(m.role)||typeof m.text!=='string'||!m.text.trim())return false;
        seen.add(m.id);return true
      }).map(m=>({id:m.id,role:m.role,jobId:m.jobId,text:m.text,at:m.at,time:timeVal(m.at),stage:m.stage}));
      lines.sort((a,b)=>a.time-b.time);groups=new Map();for(const line of lines){if(!groups.has(line.jobId))groups.set(line.jobId,[]);groups.get(line.jobId).push(line)}
      const activeLines=lines.filter(m=>active.has(m.jobId));
      badge.hidden=!activeLines.length;badge.textContent=activeLines.length>99?'99+':String(activeLines.length);
      main.setAttribute('aria-label','Розмова команди'+(activeLines.length?', реплік у поточних дорученнях: '+activeLines.length:''));
      const recent=new Map(),now=timeVal(state?.now)||Date.now();
      for(const m of activeLines.slice().reverse()){
        if(!m.time||now-m.time>120000||m.time-now>2000||recent.has(m.role))continue;
        if(recent.size<2||m.role===pinFocus)recent.set(m.role,m);
      }
      for(const [role,x] of pins){
        const m=recent.get(role);x.m=m||null;x.pin.hidden=!m;actors.get(role).dataset.dialoguePin=m?'true':'false';
        if(!m){if(document.activeElement===x.pin)main.focus({preventScroll:true});continue}
        x.pin.setAttribute('aria-label',roleName(role)+': '+m.text+'. Відкрити розмову доручення.');
      }
      if(recent.size)watchPins();
      enqueueReports(active,now);
      drawTray(activeLines);
      draw(false);
    }
    window.addEventListener('hq-office-state',e=>update(e.detail||window.HQ_OFFICE_STATE));
    window.addEventListener('hq-tab',e=>{if(e.detail?.mode!=='office')closeIt()});
    update(window.HQ_OFFICE_STATE);
  }
  window.addEventListener('hq-office-ready',e=>mount(e.detail));if(window.HQ_OFFICE_STAGE)mount(window.HQ_OFFICE_STAGE);
})();
