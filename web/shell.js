/* Arnold HQ · navigation, snapshot overview, section map and search. No live telemetry. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {const node=document.createElement(tag);if(cls)node.className=cls;if(value!=null)node.textContent=String(value);return node;};
  const data = () => window.HQ_DATA || {};
  const rows = key => Array.isArray(data()[key]) ? data()[key] : [];
  const copyText = 'Арнольде, онови знімок мого Arnold HQ: звір підтверджені стани завдань, проєктів, файлів та агентів і опублікуй оновлену версію цього штабу з датою перевірки. Не позначай неперевірене як завершене.';
  const tabs = {
    hq:['Піксельний офіс',''],
    admin:['Огляд штабу','Особиста дошка, матеріали та останній знімок проєктів.'],
    assign:['Доручення','Реальні завдання та результати з серверної черги штабу.'],
    team:['Історія команди','Ролі та підтверджені стани на дату останнього знімка.'],
    tasks:['Завдання','Переглядай підтверджені стани та додавай особисті справи.'],
    projects:['Проєкти','Робочі напрями, їхній контекст та пов’язані завдання.'],
    files:['Файли','Перевірені матеріали та збірки, зібрані в одному місці.'],
    day:['План на день','Обирай дату й додавай особисті плани на цьому пристрої.'],
    journal:['Журнал подій','Що змінилося в роботі та коли це було зафіксовано.']
  };
  const labels={complete:'Завершено',completed:'Завершено',done:'Завершено',in_progress:'У роботі',upcoming:'Заплановано',needs_attention:'Потребує уваги',waiting:'Очікує',idle:'Без активного завдання'};
  const dateLabel = value => {if(!value)return '';const date = new Date(value);if(!Number.isFinite(date.getTime()))return '';return new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);};
  const evt = (type,detail) => window.dispatchEvent(new CustomEvent(type,{detail}));
  let view='hq',found=[],openTrigger=null;
  // Keep old saved URLs; own the same board and server queue, never clone data.
  const aliases={office:'hq',overview:'admin',project:'projects',file:'files',task:'tasks',board:'tasks',planner:'day',agents:'team',history:'journal',jobs:'assign',queue:'assign',officeAssignments:'assign',officeJobs:'assign'};
  function route(value){
    const key=String(value||'').replace(/^#?(tab-)?/,'');
    if(Object.hasOwn(tabs,key))return key;
    return Object.hasOwn(aliases,key)?aliases[key]:null;
  }
  function markCurrent(selector,attr,current){
    for(const node of document.querySelectorAll(selector)){if(node.dataset[attr]===current)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');}
  }
  function showTab(tab, shouldScroll) {
    tab=route(tab)||'hq';const office=tab==='hq';
    view=tab;document.body.dataset.mode=office?'office':'admin';$('adminShell').hidden=office;
    for(const node of document.querySelectorAll('[data-view]')) node.hidden=node.dataset.view!==tab;
    markCurrent('.studio-modes [data-mode-link]','modeLink',office?'office':'admin');
    markCurrent('.admin-sections [data-tab]','tab',tab);
    const t=tabs[tab];$('pageTitle').replaceChildren(document.createTextNode(t[0]),el('span','','.'));$('pageSummary').textContent=t[1];document.title=t[0]+' · Arnold HQ';
    evt('hq-tab',{tab,mode:office?'office':'admin'});if(shouldScroll)window.scrollTo({top:0,behavior:'instant'});
  }
  window.hqNavigate = target=>{const tab=route(target);if(!tab)return;hideSearch();if(location.hash!=='#'+tab)history.pushState(null,'','#'+tab);showTab(tab,true);};
  const tabFromHash=()=>route(location.hash)||'hq';
  document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.button!==0)return;const id=a.getAttribute('href').slice(1);if(id==='main'){e.preventDefault();$('main').focus();return;}if(route(id)){e.preventDefault();window.hqNavigate(id);}});
  const restore=()=>{hideSearch();const next=tabFromHash();if(view!==next)showTab(next,true);};
  window.addEventListener('hashchange',restore);window.addEventListener('popstate',restore);
  function showSignal(state){
    const connected=state?.connected===true,offline=state?.connected===false&&Boolean(state?.error||state?.now);
    const label=connected?'Черга на зв’язку':offline?'Без зв’язку':'З’єднання…',signal=$('shellSignal');
    signal.dataset.state=connected?'live':offline?'offline':'pending';signal.lastElementChild.textContent=label;signal.title=label;signal.setAttribute('aria-label',label);
  }
  window.addEventListener('hq-office-state',e=>showSignal(e.detail));showSignal(window.HQ_OFFICE_STATE);
  function openDialog(eyebrow,title,description,trigger){
    const d=$('shellDialog');if(d.open)d.close();openTrigger=trigger||document.activeElement;
    $('dlgEyebrow').textContent=eyebrow;$('dlgTitle').textContent=title;$('dlgText').textContent=description||'';$('dlgExtra').replaceChildren();
    d.setAttribute('aria-labelledby','dlgTitle');d.setAttribute('aria-describedby','dlgText');if(!d.open)d.showModal();
  }
  function dialogButton(text,onClick){const b=el('button','dlg-button',text);b.type='button';b.addEventListener('click',onClick);$('dlgExtra').append(b);return b;}
  $('closeDialog').addEventListener('click',()=>$('shellDialog').close());
  $('shellDialog').addEventListener('click',e=>{if(e.target===$('shellDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
  $('shellDialog').addEventListener('close',()=>{if(openTrigger?.isConnected && !openTrigger.closest('[hidden]'))openTrigger.focus({preventScroll:true});openTrigger=null;});
  $('openUpdate').addEventListener('click',e=>{
    openDialog('ДАНІ / ОНОВЛЕННЯ','Оновити знімок','Цей розділ проєктів показує збережений стан. Серверна черга доручень оновлюється окремо. Скопіюй запит і надішли Арнольду в чаті. Особисті записи на цьому пристрої до запиту не додаються.',e.currentTarget);
    const txt=el('textarea');txt.readOnly=true;txt.value=copyText;txt.setAttribute('aria-label','Запит для Арнольда');$('dlgExtra').append(txt);
    const result=el('p','copy-hint');result.setAttribute('role','status');
    dialogButton('Скопіювати запит',async ()=>{
      try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(copyText);result.textContent='Скопійовано. Встав запит у чаті з Арнольдом.';}
      catch{txt.focus();txt.select();let ok=false;try{ok=document.execCommand('copy');}catch{}result.textContent=ok?'Скопійовано. Встав запит у чаті з Арнольдом.':'Текст виділено. Обери «Копіювати» на пристрої.';}
    });$('dlgExtra').append(result);
  });
  const zones={cloud:['SECTOR A / CLOUD CORE','Хмарна зона','Тут зібрано проєкти й матеріали, до яких можна повернутися без робочого комп’ютера. Артефакти відкриваються за посиланнями в бібліотеці.','До бібліотеки файлів','files'],station:['SECTOR B / WORKSTATION','Робоча станція','Звідси зручно перейти до дошки: подивитися, що вже зроблено, що в роботі та що потребує перевірки. Це карта робочого процесу, а не монітор комп’ютера.','До дошки завдань','tasks']};
  document.querySelectorAll('[data-zone]').forEach(node=>node.addEventListener('click',()=>{
    const [tag,title,description,label,tab]=zones[node.dataset.zone];openDialog(tag,title,description,node);dialogButton(label,()=>{$('shellDialog').close();window.hqNavigate(tab);});
  }));
  function renderRoster(){
    const agents=rows('agents'), host=$('agentCards');host.replaceChildren();
    if(!agents.length){host.append(el('p','empty-shell','У цьому знімку команда не зазначена.'));return;}
    for(const a of agents){const b=el('button','agent-tile');b.type='button';
      const name=a.name||'Учасник',role=a.role||'Роль не зазначена';const initials=name.split(/[\s_-]+/).filter(Boolean).slice(0,2).map(s=>s[0].toLocaleUpperCase('uk')).join('');
      const badge=el('span','member-avatar',initials);badge.ariaHidden='true';
      const txt=el('span','agent-text');txt.append(el('span','agent-name',name),el('span','agent-role',role));if(a.status){const state=el('span','agent-state',labels[a.status]||a.status);state.dataset.state=a.status;txt.append(state);}b.append(badge,txt);b.setAttribute('aria-label',name+': '+role+'. Відкрити деталі.');b.title=name+' · '+role;
      b.addEventListener('click',()=>{openDialog('КОМАНДА / ЗНІМОК',name,role,b);$('dlgExtra').append(el('p','',a.detail||'У знімку немає додаткового опису.'),el('p','', 'Стан на час знімка: '+(labels[a.status]||a.status||'не зазначено')+'.'));});host.append(b);
    }
  }
  function renderSummary(){
    $('metrics').replaceChildren();[['tasks','Завдання'],['projects','Проєкти'],['files','Файли']].forEach(([k,label])=>{const a=el('a','metric');a.href='#'+k;a.append(el('strong','',rows(k).length),el('span','',label));$('metrics').append(a);});
    const stamp=dateLabel(data().snapshot);$('snapshotLabel').textContent=stamp?'Знімок: '+stamp+' · Берлін · не наживо':'Знімок стану · час не зазначено · не наживо';
  }
  const specs=[['tasks','Завдання','tasks','title','description'],['projects','Проєкт','projects','name','description'],['files','Файл','files','name','description'],['agents','Команда','team','name','detail'],['events','Подія','journal','title','detail']];
  const normalize=s=>String(s||'').normalize('NFKC').toLocaleLowerCase('uk').trim();
  function hideSearch(){$('searchLayer').hidden=true;$('searchBox').setAttribute('aria-expanded','false');}
  function search(){
    const q=normalize($('searchBox').value);evt('hq-search',{query:q});if(!q){hideSearch();return;}
    const all=[];let serial=0;
    for(const [k,type,tab,key,desc] of specs)for(const item of rows(k)){
      const name=item[key]||'',sName=normalize(name),context=normalize([item[desc],item.role,labels[item.status]||item.status].join(' '));
      const score=sName.startsWith(q)?0:sName.includes(q)?1:context.includes(q)?2:9;
      if(score<9)all.push({tab,type,name,desc:item[desc]||'',item,k,score,serial:serial++});
    }
    all.sort((a,b)=>a.score-b.score||a.serial-b.serial);found=all.slice(0,12);$('searchLayer').hidden=false;$('searchBox').setAttribute('aria-expanded','true');
    $('searchStatus').textContent=found.length?(all.length>found.length?'Перші '+found.length+' із '+all.length:'Знайдено: '+all.length)+' · у знімку штабу':'Нічого не знайдено в знімку штабу.';$('searchHits').replaceChildren();
    found.forEach(hit=>{
      const b=el('button','search-hit');b.type='button';b.append(el('span','',hit.name),el('small','',hit.type));b.addEventListener('click',()=>openResult(hit));$('searchHits').append(b);
    });
  }
  function openResult(hit){
    hideSearch();$('searchBox').value='';evt('hq-search',{query:''});
    window.hqNavigate(hit.tab);const dest=[...document.querySelectorAll('.admin-sections [data-tab]')].find(x=>x.dataset.tab===hit.tab);
    openDialog(hit.type.toLocaleUpperCase('uk')+' / ЗНІМОК',hit.name,hit.desc,dest);
    const status=labels[hit.item.status]||hit.item.status;if(status)$('dlgExtra').append(el('p','','Стан: '+status));
    const at=dateLabel(hit.item.at);if(at)$('dlgExtra').append(el('p','','Зафіксовано: '+at));
    let url;try{url=new URL(hit.k==='files'?hit.item.url:hit.k==='projects'?hit.item.link:'');}catch{}
    if(url?.protocol==='https:'&&!url.username&&!url.password){const a=el('a','dlg-button',hit.k==='files'?'Відкрити файл ↗':'Відкрити ресурс ↗');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';$('dlgExtra').append(a);}
  }
  $('searchBox').addEventListener('input',search);$('searchBox').addEventListener('focus',()=>{if($('searchBox').value.trim())search();});
  $('globalSearch').addEventListener('submit',e=>{e.preventDefault();if(!$('searchLayer').hidden&&found.length)openResult(found[0]);});
  $('globalSearch').addEventListener('keydown',e=>{if(e.key==='Escape'){hideSearch();$('searchBox').focus();hideSearch();return;}if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;const buttons=[...$('searchHits').querySelectorAll('button')];if(!buttons.length||$('searchLayer').hidden)return;e.preventDefault();let i=buttons.indexOf(document.activeElement);i=e.key==='ArrowDown'?(i+1)%buttons.length:(i<=0?buttons.length-1:i-1);buttons[i].focus();});
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#globalSearch'))hideSearch();});
  document.addEventListener('focusin',e=>{if(!e.target.closest('#globalSearch'))hideSearch();});
  document.addEventListener('keydown',e=>{if(view!=='hq'&&e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!document.querySelector('dialog[open]')&&!e.target.closest('input,textarea,select,[contenteditable="true"]')){e.preventDefault();$('searchBox').focus();}});
  window.addEventListener('hq-data',()=>{renderRoster();renderSummary();});
  showTab(tabFromHash(),false);renderSummary();renderRoster();
})();
