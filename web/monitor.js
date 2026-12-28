/* Screen on the shared desk. Subscribes to confirmed office state, never inspects tabs or captures a screen. */
(() => {
  'use strict';
  const roles={arnold:'Арнольд',mira:'Міра',taras:'Тарас',leia:'Лея',noks:'Нокс',bit:'Біт',sova:'Сова'};
  const start='monitor-home.html';
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
  const attr=(n,a,v)=>n.setAttribute(a,v);
  function link(raw){if(typeof raw!=='string'||raw.length>2048)return null;try{const u=new URL(raw);if(u.protocol!=='https:'||!u.hostname||u.username||u.password||u.search||u.hash)return null;return u;}catch{return null;}}
  function safePicture(raw){return typeof raw==='string'&&raw.length<=25000&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(raw)?raw:'';}
  function short(v,max=160){return typeof v==='string'?v.trim().slice(0,max):'';}
  function entry(state){const m=state?.monitor;if(!state?.connected||!m||typeof m!=='object')return null;
    const u=link(m.url),d=Date.parse(m.observedAt),job=state.jobs?.find(j=>j.id===m.jobId),title=short(m.title,200);
    if(!u||!Number.isFinite(d)||!title||!Object.hasOwn(roles,m.role)||!['recent','last'].includes(m.state))return null;
    return {u,title,when:new Intl.DateTimeFormat('uk-UA',{dateStyle:'short',timeStyle:'medium'}).format(d),iso:new Date(d).toISOString(),role:roles[m.role],summary:short(m.summary,500),picture:safePicture(m.screenshot),recent:m.state==='recent'&&job?.status==='running',jobTitle:short(job?.title)};
  }
  function mount(ctx){if(!ctx?.stage||ctx.stage.querySelector('.mon-object'))return;
    const {stage,screen,layout,camera}=ctx;
    const obj=el('button','mon-object');obj.type='button';attr(obj,'aria-haspopup','dialog');attr(obj,'aria-controls','officeBrowserDialog');obj.title='Відкрити монітор на столі';obj.style.left=(944/layout.width*100)+'%';obj.style.top=(552/layout.height*100)+'%';obj.style.zIndex='541';
    const foot=el('span','mon-foot'),frame=el('span','mon-frame'),glass=el('span','mon-glass'),miniChrome=el('span','mon-miniChrome','●  ▬'),miniTitle=el('strong','mon-miniTitle'),miniDomain=el('span','mon-miniDomain'),miniImg=el('img','mon-miniImg'),miniSignal=el('i','mon-miniSignal');miniImg.alt='';glass.append(miniChrome,miniImg,miniTitle,miniDomain);frame.append(glass,miniSignal);obj.append(foot,frame);stage.append(obj);
    const dialog=el('dialog','mon-dialog');dialog.id='officeBrowserDialog';attr(dialog,'aria-labelledby','mon-head');screen.append(dialog);
    const head=el('header','mon-head'),hgroup=el('div'),idTag=el('small','mon-caption','АРНОЛЬД HQ   /   СТАНЦІЯ 01'),title=el('h2','', 'Офісний монітор');title.id='mon-head';hgroup.append(idTag,title);
    const close=el('button','mon-close','×');close.type='button';attr(close,'aria-label','Закрити монітор');head.append(hgroup,close);
    const chrome=el('section','mon-browser'),chromeTop=el('div','mon-top'),sLights=el('span','mon-lights','● ● ●');attr(sLights,'aria-hidden','true');const tabs=el('div','mon-tabs');attr(tabs,'role','group');attr(tabs,'aria-label','Сторінки монітора');const tabHome=el('button','mon-tab','Табло штабу'),tabView=el('button','mon-tab','Сторінка команди');tabHome.type=tabView.type='button';tabs.append(tabHome,tabView);chromeTop.append(sLights,tabs);
    const addressLine=el('div','mon-addressLine'),glyph=el('span','mon-globe','◉');attr(glyph,'aria-hidden','true');const address=el('span','mon-address'),openPage=el('a','mon-open','Відкрити ↗');openPage.target='_blank';openPage.rel='noopener noreferrer';addressLine.append(glyph,address,openPage);
    const view=el('div','mon-view'),homeFrame=el('iframe','mon-homeFrame');homeFrame.title='Табло штабу: поточна робота';homeFrame.referrerPolicy='no-referrer';
    const shot=el('figure','mon-shot'),img=el('img'),cap=el('figcaption','mon-shotCaption','Останній наданий кадр');img.alt='Знімок робочої сторінки від виконавця';shot.append(img,cap);
    const article=el('article','mon-article'),role=el('span','mon-eyebrow'),pageTitle=el('h3'),desc=el('p'),job=el('small','mon-related');article.append(role,pageTitle,desc,job);view.append(homeFrame,article,shot);chrome.append(chromeTop,addressLine,view);
    const footer=el('footer','mon-footer'),badge=el('span','mon-badge'),note=el('span','mon-note');footer.append(badge,note);
    const guide=el('aside','mon-help'),guideTitle=el('h3','','Як дивитися роботу наживо?'),guideText=el('p','','У ChatGPT на ПК або у вебверсії відкрийте профіль → Your dot’s browser / Your dot’s computer. Якщо в чаті є картка роботи браузера, її також можна відкрити.'),guideLink=el('a','','Інструкція ChatGPT ↗');guideLink.href='https://learn.chatgpt.com/docs/dots/computers-and-apps';guideLink.target='_blank';guideLink.rel='noopener noreferrer';guide.append(guideTitle,guideText,guideLink);dialog.append(head,chrome,footer,guide);
    let state=window.HQ_OFFICE_STATE||null, m=null, chosen=null, trigger=null, signature='';
    function current(){return chosen==='home'||!m?'home':'report';}
    function render(){const mode=current(), atHome=mode==='home';tabView.hidden=!m;for(const [tab,val] of [[tabHome,'home'],[tabView,'report']])attr(tab,'aria-pressed',String(mode===val));homeFrame.hidden=!atHome;article.hidden=atHome;shot.hidden=atHome||!m?.picture;
      if(atHome&&dialog.open&&!homeFrame.hasAttribute('src'))homeFrame.src=start;
      address.textContent=atHome?'штаб / табло':m.u.hostname+m.u.pathname;address.title=atHome?'Стартова сторінка штабу':m.u.href;openPage.href=atHome?start:m.u.href;attr(openPage,'aria-label','Відкрити '+(atHome?'табло штабу':m.title)+' у новій вкладці');
      if(m&&!atHome){role.textContent=m.role+'   /   РОБОЧИЙ БРАУЗЕР';pageTitle.textContent=m.title;desc.hidden=!m.summary;desc.textContent=m.summary;job.hidden=!m.jobTitle;job.textContent='Доручення: '+m.jobTitle;}
      if(!atHome&&m?.picture){if(img.getAttribute('src')!==m.picture)img.src=m.picture;}else img.removeAttribute('src');
      badge.dataset.kind=atHome?'home':m.recent?'fresh':'archive';badge.textContent=atHome?'Стартова вкладка':m.picture?'Останній кадр':'Сторінка без кадру';note.textContent=atHome?(state?.connected?(m?'Службова сторінка штабу.':'Екран агента не передається.'):'Черга не на зв’язку.'):`${m.when}${m.recent?'':' · попередня перевірка'} · Не пряма трансляція`;
    }
    function refresh(next){state=next||null;const observed=entry(state);const sig=JSON.stringify([!!state?.connected,observed?.title,observed?.u.href,observed?.iso,observed?.summary,observed?.recent,observed?.picture,observed?.jobTitle,observed?.role]);if(sig===signature)return;signature=sig;m=observed;
      const mini=!!m;miniSignal.dataset.status=mini&&m.recent?'on':state?.connected?'ready':'off';miniTitle.textContent=mini?m.title:'Табло штабу';miniDomain.textContent=mini?m.u.hostname:'A/HQ  /  01';miniImg.hidden=!m?.picture;if(m?.picture){if(miniImg.getAttribute('src')!==m.picture)miniImg.src=m.picture;}else miniImg.removeAttribute('src');glass.dataset.picture=m?.picture?'yes':'no';attr(obj,'aria-label','Офісний монітор: '+miniTitle.textContent+'. Збільшити.');render();}
    function open(btn){if(dialog.open)return;chosen=null;trigger=btn;dialog.showModal();render();close.focus({preventScroll:true});}
    obj.addEventListener('focus',()=>{if(!obj.matches(':focus-visible'))return;const a=obj.getBoundingClientRect(),v=ctx.viewport.getBoundingClientRect();if(a.right<v.left||a.left>v.right||a.bottom<v.top||a.top>v.bottom)camera?.centerOn(944,500);});
    obj.addEventListener('click',()=>open(obj));close.addEventListener('click',()=>dialog.close());dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});dialog.addEventListener('close',()=>{chosen=null;if(trigger?.isConnected&&!trigger.closest('[hidden]'))trigger.focus({preventScroll:true});trigger=null;});
    tabHome.addEventListener('click',()=>{chosen='home';render();});tabView.addEventListener('click',()=>{chosen='report';render();});
    const drawer=screen.querySelector('.oHQ-crewDialog');if(drawer){const alt=el('button','mon-drawerLink','▣   Відкрити монітор на столі');alt.type='button';attr(alt,'aria-haspopup','dialog');attr(alt,'aria-controls',dialog.id);drawer.querySelector('.oHQ-summary')?.after(alt);alt.addEventListener('click',()=>open(alt));}
    window.addEventListener('hq-office-state',e=>refresh(e.detail));window.addEventListener('hq-tab',e=>{if(dialog.open&&e.detail?.tab!=='hq')dialog.close();});refresh(state);
  }
  window.addEventListener('hq-office-ready',e=>mount(e.detail));if(window.HQ_OFFICE_STAGE)mount(window.HQ_OFFICE_STAGE);
})();
