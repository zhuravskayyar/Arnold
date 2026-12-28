/* Arnold HQ — durable office queue, writes only via authenticated server API. */
(() => {
  'use strict';
  const fallbackRoles = [
    {id:'arnold',name:'Арнольд',emoji:'🧭'}, {id:'mira',name:'Міра'}, {id:'taras',name:'Тарас'},
    {id:'leia',name:'Лея'}, {id:'noks',name:'Нокс'}, {id:'bit',name:'Біт'}, {id:'sova',name:'Сова'}
  ];
  const roleIDs = new Set(fallbackRoles.map(x=>x.id));
  const names = {queued:'У черзі',running:'У роботі',done:'Завершено',needs_attention:'Потребує уваги',cancelled:'Скасовано',failed:'Не виконано'};
  const initial = {jobs:[],workers:[],messages:[],artifacts:[],meeting:null,monitor:null,now:null,connected:false,error:null};
  let state={...initial}, refreshPromise=null, mutation=null, confirmId=null, filter='', roleFilter='', pending=null;
  let form, titleInput, detailsInput, roleSel, projectSel, submit, copy, notice, connection, retry, abandon, draftNotice, statusFilter, workerFilter, jobList, jobsNotice, jobsCount, jobsRefresh;
  let renderedSignature='', jobFeedback, latestIssued=null, submitHandoff;
  const dispatchLink='https://chatgpt.com/scheduled/automation/6b3206a808b88191bb09cec9bc514fe2';
  const pendingKey='arnoldHQ.pendingOfficeJob.v1';
  const $ = id => document.getElementById(id);
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=String(txt);return n;};
  const button=(txt,cls,onClick)=>{const b=el('button',cls,txt);b.type='button';b.addEventListener('click',onClick);return b;};
  const validStatus=s=>typeof s==='string' && Object.hasOwn(names,s);
  const field=(s,max=4000)=>typeof s==='string'?s.slice(0,max):'';
  function roles(){
    const map=new Map(fallbackRoles.map(r=>[r.id,r]));
    const source=Array.isArray(window.HQ_ROLES)?window.HQ_ROLES:[];
    for(const entry of source){
      const id=typeof entry==='string'?entry:entry?.id||entry?.role||entry?.roleId;
      if(!roleIDs.has(id)||typeof entry!=='object'||!entry)continue;
      map.set(id,{...map.get(id),...entry,id,name:entry.name||entry.label||entry.title||map.get(id).name});
    }
    return [...map.values()];
  }
  const roleName=id=>roles().find(x=>x.id===id)?.name||String(id||'Невідомий виконавець');
  function projects(){const m=new Map();for(const p of window.HQ_DATA?.projects||[]){if(p?.id&&p?.name)m.set(String(p.id),String(p.name));}return m;}
  const projectName=id=>projects().get(id)||id||'Без прив’язки';
  function validJob(job){return job && typeof job.id==='string' && job.id && roleIDs.has(job.role) && typeof job.title==='string' && validStatus(job.status);}
  function safeLink(s){if(typeof s!=='string')return null;try{const u=new URL(s);return u.protocol==='https:'&&u.hostname&&!u.username&&!u.password?u.href:null;}catch{return null;}}
  function validBody(body){
    if(!body || !Array.isArray(body.jobs)||!body.jobs.every(validJob)||!Array.isArray(body.workers))return false;
    return ['messages','artifacts'].every(k=>body[k]===undefined||Array.isArray(body[k]));
  }
  function timeLabel(raw){
    const t=new Date(raw);if(!raw||!Number.isFinite(t.getTime()))return '';
    return new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(t);
  }
  function errorMessage(err, fallback='Не вдалося з’єднатися із сервером.'){
    if(err?.status===401||err?.status===403)return 'Потрібен доступ власника штабу.';
    if(err?.status===404)return 'Служба завдань не під’єднана до цього сайту.';
    if(err?.status===409)return 'Стан завдання вже змінився. Перевір актуальну чергу.';
    if(err?.status===429)return 'Сервер тимчасово обмежив запити. Спробуй ще раз пізніше.';
    if(err?.status===400||err?.status===413||err?.status===422)return 'Сервер не прийняв поля завдання. Перевір довжину й заповнення.';
    return fallback+(err?.status&&err.status>=500?' (HTTP '+err.status+')':'');
  }
  async function fetchJSON(path,body){
    const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),10000);
    try{
      const opt={headers:{Accept:'application/json'},cache:'no-store',credentials:'same-origin',signal:ctl.signal};
      if(body!==undefined){opt.method='POST';opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(body);}
      const res=await fetch(path,opt);
      let json;try{json=await res.json();}catch{}
      if(!res.ok){const err=new Error('request');err.status=res.status;throw err;}
      if(!json||typeof json!=='object'||Array.isArray(json)){const err=new Error('format');err.badResponse=true;throw err;}
      return json;
    }finally{clearTimeout(timeout);}
  }
  function publish(next){
    state=next;window.HQ_OFFICE_STATE=state;window.dispatchEvent(new CustomEvent('hq-office-state',{detail:state}));
    drawConnection();reconcileLatest();drawJobs();
  }
  function refresh(){
    if(refreshPromise)return refreshPromise;
    refreshPromise=(async()=>{
      try{
        const body=await fetchJSON('/api/office');
        if(!validBody(body))throw Object.assign(new Error('format'),{badResponse:true});
        publish({jobs:body.jobs,workers:body.workers,messages:body.messages||[],artifacts:body.artifacts||[],meeting:body.meeting||null,monitor:body.monitor||null,now:body.now||null,connected:true,error:null});
      }catch(err){
        publish({...state,connected:false,error:err?.badResponse?'Служба завдань не під’єднана: сервер не повернув дані черги.':errorMessage(err)});
      }finally{refreshPromise=null;}
    })();
    return refreshPromise;
  }
  async function freshAfterWrite(){
    if(refreshPromise)await refreshPromise;
    return refresh();
  }
  function setText(node,text){if(node&&node.textContent!==text)node.textContent=text;}
  function drawConnection(){
    const live=state.connected;
    if(connection){
    connection.className='aHQ-connection '+(live?'aHQ-online':'aHQ-offline');
    setText(connection,live?'З’єднано з сервером':state.error||'Перевіряю зв’язок із сервером…');
    submit.disabled=!live||!!mutation;
    if(copy)copy.disabled=!!pending||!!mutation;
    if(pending||mutation)$('aHQCopyText')?.remove();
    form?.setAttribute('aria-busy',String(mutation==='submit'));
    titleInput.disabled=detailsInput.disabled=roleSel.disabled=projectSel.disabled=mutation==='submit'||!!pending;
    setText(submit,mutation==='submit'?'Передаю…':pending?'Повторити передачу':'Поставити в чергу');
    retry.disabled=!!mutation;
    abandon.hidden=!pending;abandon.disabled=!!mutation;
    draftNotice.hidden=!pending;
    if(pending)setText(draftNotice,'Передача не підтверджена. Повторення використовує той самий номер запиту. Перед створенням нового перевір чергу.');
    }
    if(jobsNotice){
      jobsNotice.className='aHQ-serverMsg '+(live?'':'aHQ-warn');
      const t=live?'Стан із сервера'+(timeLabel(state.now)?' · '+timeLabel(state.now):''):state.error||'Перевіряю зв’язок…';
      setText(jobsNotice,t);
    }
    if(jobsRefresh)jobsRefresh.disabled=!!mutation;
  }
  function mkField(label,node,optional=false){
    const lbl=el('label','aHQ-label'); const caption=el('span','aHQ-fieldName',label);
    if(optional)caption.append(el('span','aHQ-optional',' · необов’язково'));
    lbl.append(caption,node);return lbl;
  }
  function opt(id,label){const n=el('option','',label);n.value=id;return n;}
  function payloadFromForm(){
    return {role:roleSel.value,title:titleInput.value.trim(),description:detailsInput.value.trim(),project:projectSel.value};
  }
  function validPayload(p){return p&&roleIDs.has(p.role)&&typeof p.title==='string'&&p.title.length>=1&&p.title.length<=160&&typeof p.description==='string'&&p.description.length<=5000&&typeof p.project==='string'&&p.project.length<=100;}
  function loadPending(){
    try{
      const p=JSON.parse(sessionStorage.getItem(pendingKey)||'null');
      if(p&&validPayload(p.payload)&&typeof p.requestId==='string'&&/^[a-z0-9-]{16,80}$/i.test(p.requestId))pending=p;
    }catch{}
  }
  function savePending(){
    try{if(pending)sessionStorage.setItem(pendingKey,JSON.stringify(pending));else sessionStorage.removeItem(pendingKey);}catch{}
  }
  function id(){
    try {if(window.crypto?.randomUUID)return crypto.randomUUID();}catch{}
    try {const arr=new Uint32Array(4);crypto.getRandomValues(arr);return 'req-'+Array.from(arr,n=>n.toString(16).padStart(8,'0')).join('');}catch{}
    return 'req-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
  }
  function report(msg,kind='info'){if(notice){notice.className='aHQ-feedback aHQ-'+kind;setText(notice,msg);}}
  function reportJob(msg,kind='info'){if(jobFeedback){jobFeedback.className='aHQ-feedback aHQ-'+kind;setText(jobFeedback,msg);}}
  // Handoff only: this UI does not start a worker or POST a second job.
  function makeHandoff(job, scope='card', expanded=false){
    const box=el('div','aHQ-launch');box.dataset.aLaunch=job.id;
    if(scope==='submit')box.append(el('strong','aHQ-launchTitle','Доручення в черзі: '+job.title));
    const top=el('div','aHQ-launchHead');
    const note=el('p','aHQ-meta','Кнопка скопіює запит. Для запуску потрібна дія в ChatGPT.');
    const instructions=el('div','aHQ-launchInstructions');instructions.hidden=!expanded;
    const prompt='Арнольде, негайно прийми доручення з Arnold HQ (ID '+job.id+')';
    const promptField=el('textarea','aHQ-control aHQ-launchPrompt');promptField.value=prompt;promptField.readOnly=true;promptField.rows=3;promptField.setAttribute('aria-label','Запит на запуск цього доручення');
    const feedback=el('p','aHQ-feedback');feedback.setAttribute('role','status');
    const link=el('a','aHQ-launchLink','Відкрити розклад у ChatGPT ↗');link.href=dispatchLink;link.target='_blank';link.rel='noopener noreferrer';link.dataset.aAction='dispatch';
    const guidance=el('p','aHQ-meta','Відкрий завдання розкладу і натисни «Запустити зараз» у ChatGPT або надішли цей запит у чаті з Арнольдом. Це та сама черга: повторно надсилати доручення не потрібно.');
    const launch=button('Запустити зараз','aHQ-launchBtn',async()=>{
      const current=getCurrent(job.id);
      instructions.hidden=false;launch.setAttribute('aria-expanded','true');
      if(current&&current.status!=='queued'){feedback.textContent='Доручення вже змінило стан. Перевір чергу.';return;}
      try{
        if(!navigator.clipboard?.writeText)throw Error('clipboard');
        await navigator.clipboard.writeText(prompt);
        feedback.textContent='Запит скопійовано. Запуск ще не виконано.';
      }catch{
        promptField.focus();promptField.select();feedback.textContent='Запит виділено для ручного копіювання. Запуск ще не виконано.';
      }
    });
    launch.dataset.aAction='launch';launch.setAttribute('aria-expanded',String(expanded));
    launch.setAttribute('aria-label','Запустити зараз: скопіювати запит на прийняття доручення '+job.title);
    top.append(launch,note);instructions.append(promptField,link,guidance,feedback);box.append(top,instructions);return box;
  }
  function showLatest(job){
    latestIssued=job?.status==='queued'?job:null;
    if(!submitHandoff)return;
    submitHandoff.replaceChildren();
    submitHandoff.hidden=!latestIssued;
    if(latestIssued)submitHandoff.append(makeHandoff(latestIssued,'submit'));
  }
  function reconcileLatest(){
    if(!latestIssued||!state.connected)return;
    const job=getCurrent(latestIssued.id);
    if(job&&job.status!=='queued')showLatest(null);
  }
  function timingNote(){
    return el('p','aHQ-timing','Автоматична перевірка черги запускається кожні 30 хв. Стан оновлюється без перезавантаження: кожні 2,5 с під час роботи та 5 с у спокої. Це не запускає роботу. Для негайного старту скористайся ручним запуском через ChatGPT.');
  }
  function formMatches(p){return p&&p.role===roleSel.value&&p.title===titleInput.value.trim()&&p.description===detailsInput.value.trim()&&p.project===projectSel.value;}
  function fillPending(){
    if(!pending)return;
    const p=pending.payload;roleSel.value=p.role;titleInput.value=p.title;detailsInput.value=p.description;
    if(p.project&&!Array.from(projectSel.options).some(o=>o.value===p.project))projectSel.append(opt(p.project,projectName(p.project)));
    projectSel.value=p.project;
  }
  async function enqueue(e){
    e?.preventDefault();if(!state.connected||mutation)return;
    const p=pending?.payload||payloadFromForm();
    if(!validPayload(p)){
      report('Вкажи виконавця та назву завдання (до 160 символів).','warn');
      if(!pending){titleInput.focus();titleInput.reportValidity();}return;
    }
    if(!pending){pending={payload:p,requestId:id()};savePending();}
    mutation='submit';report('Передача запиту на сервер…');drawConnection();
    try{
      const result=await fetchJSON('/api/jobs',{...pending.payload,requestId:pending.requestId});
      if(result.ok!==true||!validJob(result.job))throw Object.assign(new Error('format'),{badResponse:true});
      const sent=pending.payload;
      const repeated=!formMatches(sent);pending=null;savePending();
      if(!repeated){titleInput.value='';detailsInput.value='';}
      report('Завдання прийняте сервером. Поточний стан: '+names[result.job.status]+'. Повторно надсилати його не потрібно.','success');
      showLatest(result.job);
      await freshAfterWrite();
      if(!state.connected)report('Сервер прийняв завдання. Не вдалося оновити список; повторно надсилати його не потрібно.','success');
    }catch(err){
      if([400,413,422].includes(err?.status)){
        pending=null;savePending();report(errorMessage(err),'warn');
      }else if([401,403,409,429].includes(err?.status))report(errorMessage(err)+' Номер запиту збережено для перевірки або повтору.','warn');
      else report('Не отримано підтвердження передачі. Можна безпечно повторити запит після відновлення зв’язку.','warn');
      await freshAfterWrite();
    }finally{mutation=null;drawConnection();drawJobs();}
  }
  function resetPending(){
    if(!pending||mutation)return;
    if(!window.confirm('Попереднє завдання могло надійти на сервер. Перевір чергу. Відмовитися від повторення цього запиту й почати новий?'))return;
    pending=null;savePending();report('Чернетка повтору скинута. Вміст полів залишився без змін.','info');drawConnection();titleInput.focus();
  }
  async function copyPrompt(){
    if(pending||mutation){report('Передача ще не підтверджена. Перевір чергу або повтори той самий запит; не створюй нове доручення через чат.','warn');return;}
    const p=payloadFromForm();
    const text='Арнольде, завдання для '+roleName(p.role)+': '+(p.title||'…')+(p.project?'\nПроєкт: '+projectName(p.project):'')+(p.description?'\n'+p.description:'')+'\nПеревір перед виконанням, повідом фактичний результат.';
    try{
      if(!navigator.clipboard?.writeText)throw Error('clipboard');
      await navigator.clipboard.writeText(text);if(pending||mutation)return;report('Текст скопійовано. Встав його у чат з Арнольдом. Це не ставить завдання в чергу.','success');
    }catch{
      if(pending||mutation)return;
      let fallback=$('aHQCopyText');if(!fallback){fallback=el('textarea','aHQ-control aHQ-copyText');fallback.id='aHQCopyText';fallback.rows=5;fallback.readOnly=true;fallback.setAttribute('aria-label','Текст для ручного копіювання');notice.after(fallback);}
      fallback.value=text;fallback.focus();fallback.select();report('Виділений текст можна скопіювати вручну. Завдання не передано.','info');
    }
  }
  function buildForm(host){
    host.replaceChildren();host.classList.add('aHQ-root','aHQ-assign');
    const header=el('div','aHQ-header');header.append(el('div','aHQ-title','Доручити завдання'),el('span','aHQ-tag','Робоча черга'));host.append(header);
    const intro=el('p','aHQ-hint','Обери спеціаліста або координатора для завдання команди. Доручення зберігається на сервері; час початку та завершення не гарантований.');
    connection=el('div','aHQ-connection');connection.setAttribute('role','status');
    retry=button('Перевірити зв’язок','aHQ-textBtn',()=>refresh());
    const line=el('div','aHQ-connect');line.append(connection,retry);host.append(intro,timingNote(),line);
    form=el('form','aHQ-form');
    roleSel=el('select','aHQ-control');roleSel.id='aHQRole';roleSel.required=true;
    for(const r of roles())roleSel.append(opt(r.id,r.name+(r.id==='arnold'?' · координація команди':r.role&&!roleIDs.has(r.role)?' · '+r.role:'')));
    projectSel=el('select','aHQ-control');projectSel.id='aHQProject';projectSel.append(opt('','Без прив’язки'));
    for(const [k,v] of projects())projectSel.append(opt(k,v));
    let duo=el('div','aHQ-duo');duo.append(mkField('Хто виконує',roleSel),mkField('Проєкт',projectSel,true));form.append(duo);
    titleInput=el('input','aHQ-control');titleInput.id='aHQJobTitle';titleInput.type='text';titleInput.placeholder='Що потрібно зробити?';titleInput.maxLength=160;titleInput.required=true;form.append(mkField('Завдання',titleInput));
    detailsInput=el('textarea','aHQ-control');detailsInput.placeholder='Контекст, критерії якості, обмеження…';detailsInput.id='aHQJobDetail';detailsInput.maxLength=5000;detailsInput.rows=4;
    form.append(mkField('Деталі',detailsInput,true));
    draftNotice=el('p','aHQ-pending');draftNotice.hidden=true;form.append(draftNotice);
    const actions=el('div','aHQ-actions');submit=el('button','aHQ-primary','Поставити в чергу');submit.type='submit';submit.disabled=true;
    copy=button('Скопіювати для чату','aHQ-secondary',copyPrompt);
    abandon=button('Скинути повтор запиту','aHQ-secondary aHQ-abandon',resetPending);abandon.hidden=true;
    actions.append(submit,copy,abandon);form.append(actions);
    notice=el('p','aHQ-feedback');notice.setAttribute('role','status');form.append(notice);
    submitHandoff=el('div','aHQ-submitHandoff');submitHandoff.hidden=true;
    host.append(form,submitHandoff);
    form.addEventListener('submit',enqueue);
    fillPending();drawConnection();
  }
  function statusBadge(s){const n=el('span','aHQ-badge aHQ-s-'+s);n.append(el('i',''),document.createTextNode(names[s]||'Невідомий стан'));return n;}
  function getCurrent(id){return state.jobs.find(j=>j.id===id);}
  function askCancel(job){if(!state.connected||mutation||getCurrent(job.id)?.status!=='queued')return;confirmId=job.id;renderedSignature='';drawJobs();jobList.querySelector('[data-a-action="confirm"]')?.focus();}
  async function cancelJob(job){
    if(!state.connected||mutation||getCurrent(job.id)?.status!=='queued')return;
    mutation='cancel';renderedSignature='';drawConnection();drawJobs();
    try{
      const result=await fetchJSON('/api/jobs/cancel',{id:job.id});
      if(result.ok!==true||!validJob(result.job)||result.job.status!=='cancelled')throw Error('format');
      if(latestIssued?.id===job.id)showLatest(null);
      reportJob('Сервер підтвердив скасування.','success');
    }catch(err){reportJob(errorMessage(err,'Не отримано підтвердження скасування. Перевір чергу.'),'warn');}
    finally{confirmId=null;await freshAfterWrite();mutation=null;renderedSignature='';drawConnection();drawJobs();}
  }
  function jobCard(job,handExpanded=false){
    const card=el('article','aHQ-card');card.dataset.aJob=job.id;
    const top=el('div','aHQ-cardTop');top.append(statusBadge(job.status),el('span','aHQ-meta',roleName(job.role)));card.append(top);
    card.append(el('h3','aHQ-cardTitle',job.title));
    const met=el('p','aHQ-meta',projectName(job.project)+(timeLabel(job.updatedAt||job.createdAt)?' · '+timeLabel(job.updatedAt||job.createdAt):''));card.append(met);
    const art=state.artifacts.filter(a=>a&&a.jobId===job.id&&safeLink(a.url));
    if(job.description||job.detail||art.length){
      const more=el('details','aHQ-more');more.dataset.aOpen=job.id;more.append(el('summary','','Деталі й результати'));
      if(job.description)more.append(el('p','aHQ-description',job.description));
      if(job.detail){const result=el('div','aHQ-detail');result.append(el('strong','','Останній звіт виконавця'),el('p','aHQ-description',typeof job.detail==='string'?job.detail:JSON.stringify(job.detail)));more.append(result);}
      if(art.length){const files=el('div','aHQ-files');files.append(el('strong','','Результати'));for(const a of art){const link=el('a','aHQ-file',a.title||'Відкрити результат');link.href=safeLink(a.url);link.target='_blank';link.rel='noopener noreferrer';files.append(link);}more.append(files);}
      card.append(more);
    }
    if(job.status==='queued'&&state.connected){
      const footer=el('div','aHQ-cardActions');
      if(confirmId===job.id){footer.append(el('p','aHQ-cancelText','Скасувати ще не розпочате завдання?'));let no=button('Залишити','aHQ-textBtn',()=>{confirmId=null;renderedSignature='';drawJobs();});no.dataset.aAction='leave';let yes=button('Скасувати','aHQ-danger',()=>cancelJob(job));yes.dataset.aAction='confirm';yes.disabled=no.disabled=!!mutation;footer.append(no,yes);}
      else{let b=button('Скасувати','aHQ-textBtn',()=>askCancel(job));b.dataset.aAction='cancel';b.disabled=!!mutation;footer.append(b);}
      card.append(footer);
      if(confirmId!==job.id)card.append(makeHandoff(job,'card',handExpanded));
    }
    return card;
  }
  function drawJobs(){
    if(!jobList)return;
    const jobArray=state.jobs;const active=jobArray.filter(j=>!['done','cancelled','failed'].includes(j.status)).length;
    setText(jobsCount,state.connected?active+' активних із '+jobArray.length:state.now?'Останні підтверджені записи ('+jobArray.length+')':'Даних сервера ще немає');
    if(confirmId&&getCurrent(confirmId)?.status!=='queued')confirmId=null;
    const target=jobArray.filter(j=>(!filter||filter===j.status)&&(!roleFilter||roleFilter===j.role));
    const signature=JSON.stringify([target,state.artifacts,confirmId,state.connected,mutation,filter,roleFilter]);
    if(signature===renderedSignature)return;renderedSignature=signature;
    const wasOpen=new Set(Array.from(jobList.querySelectorAll('details[open]')).map(x=>x.dataset.aOpen));
    const handExpanded=new Set(Array.from(jobList.querySelectorAll('[data-a-launch]')).filter(box=>box.querySelector('[data-a-action=launch]')?.getAttribute('aria-expanded')==='true').map(box=>box.dataset.aLaunch));
    const focused=document.activeElement,focusedId=jobList.contains(focused)?focused.closest('[data-a-job]')?.dataset.aJob:null,focusedAction=focused?.dataset.aAction;
    jobList.replaceChildren();
    if(!target.length){const empty=el('div','aHQ-empty');empty.append(el('strong','',!state.connected&&!jobArray.length?'Список недоступний':jobArray.length?'Нічого за цим фільтром':'Черга порожня'),el('p','',!state.connected&&!jobArray.length?'Перевір зв’язок або скористайся текстом для чату.':jobArray.length?'Зміни фільтри.':'Доручи справу через форму вище.'));jobList.append(empty);return;}
    const ranks={running:0,needs_attention:1,queued:2,failed:3,done:4,cancelled:5};
    target.sort((a,b)=>ranks[a.status]-ranks[b.status]||String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
    for(const job of target){const card=jobCard(job,handExpanded.has(job.id));jobList.append(card);if(wasOpen.has(job.id)){const d=card.querySelector('details');if(d)d.open=true;}}
    if(focusedId){const c=Array.from(jobList.children).find(x=>x.dataset.aJob===focusedId);(focusedAction?Array.from(c?.querySelectorAll('[data-a-action]')||[]).find(x=>x.dataset.aAction===focusedAction):c?.querySelector('summary'))?.focus({preventScroll:true});}
  }
  function buildJobs(host){
    host.replaceChildren();host.classList.add('aHQ-root','aHQ-jobs');
    const head=el('div','aHQ-header');head.append(el('div','aHQ-title','Завдання команди'),el('span','aHQ-tag','Стан із сервера'));host.append(head);
    jobsNotice=el('p','aHQ-serverMsg');jobsNotice.setAttribute('role','status');host.append(jobsNotice,el('p','aHQ-meta','Автоматичний прийом: перевірка раз на 30 хв. Стан оновлюється без перезавантаження: кожні 2,5 с під час роботи й 5 с у спокої.'));
    const f=el('div','aHQ-filters');statusFilter=el('select','aHQ-control');statusFilter.setAttribute('aria-label','Фільтр за статусом');statusFilter.append(opt('','Усі стани'));for(const [k,v] of Object.entries(names))statusFilter.append(opt(k,v));
    workerFilter=el('select','aHQ-control');workerFilter.setAttribute('aria-label','Фільтр за виконавцем');workerFilter.append(opt('','Усі виконавці'));for(const r of roles())workerFilter.append(opt(r.id,r.name));
    statusFilter.addEventListener('change',()=>{filter=statusFilter.value;confirmId=null;drawJobs();});workerFilter.addEventListener('change',()=>{roleFilter=workerFilter.value;confirmId=null;drawJobs();});
    jobsRefresh=button('Оновити','aHQ-secondary',()=>refresh());f.append(statusFilter,workerFilter,jobsRefresh);host.append(f);
    jobsCount=el('p','aHQ-meta aHQ-count');jobFeedback=el('p','aHQ-feedback');jobFeedback.setAttribute('role','status');host.append(jobsCount,jobFeedback);jobList=el('div','aHQ-list');host.append(jobList);drawConnection();drawJobs();
  }
  function chooseRole(e){
    const detail=e.detail;const id=typeof detail==='string'?detail:detail?.roleId||detail?.role||detail?.id;
    if(!roleIDs.has(id)||!roleSel)return;
    const host=$('officeAssignments'),view=host?.closest('[data-view]');if(view?.hidden&&typeof window.hqNavigate==='function')window.hqNavigate(view.dataset.view);
    if(!pending&&!mutation){roleSel.value=id;if(!titleInput.value)report('','info');}
    else if(pending&&pending.payload.role!==id)report('Спочатку перевір або повтори попередню непідтверджену передачу.','warn');
    setTimeout(()=>{host?.scrollIntoView?.({block:'start',behavior:'auto'});if(titleInput&&!titleInput.disabled)titleInput.focus({preventScroll:true});else submit?.focus({preventScroll:true});},0);
  }
  function init(){
    const a=$('officeAssignments'),j=$('officeJobs');if(!a&&!j)return;
    loadPending();if(a)buildForm(a);if(j)buildJobs(j);
    // Initial status is disconnected until the server confirms.
    window.HQ_OFFICE_STATE=state;
    window.addEventListener('hq-assign-role',chooseRole);
    let timer=0, generation=0, failures=0;
    function startPoll(){const seq=++generation;clearTimeout(timer);if(document.hidden)return;
      async function tick(){if(seq!==generation||document.hidden)return;
        if(!mutation){await refresh();if(seq!==generation||document.hidden)return;failures=state.connected?0:Math.min(4,failures+1);}
        const delay=failures?Math.min(30000,2500*2**failures):state.jobs.some(j=>j.status==='running')?2500:5000;
        timer=setTimeout(tick,delay);
      }tick();
    }
    document.addEventListener('visibilitychange',startPoll);startPoll();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
