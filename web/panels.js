/* Arnold HQ · projects, files, activity and local planner. Dates show recorded activity, not deadlines. */
(() => {
  'use strict';
  const qs = id => document.getElementById(id);
  const el = (tag, cl, txt) => {const e=document.createElement(tag); if(cl)e.className=cl; if(txt!==undefined)e.textContent=String(txt);return e;};
  const add = (e,...kids)=>{for(const k of kids)if(k)e.append(k);return e;};
  const link = (url) => {if(!url)return null;try {const u=new URL(String(url));return u.protocol==='https:' && !u.username && !u.password ? u.href:null;}catch{return null;}};
  const lc = s=>String(s??'').toLocaleLowerCase('uk').trim();
  const data = ()=>window.HQ_DATA||{};
  const arr = x => Array.isArray(x)?x:[];
  let query='', picked='', month='';
  const TZ='Europe/Berlin';
  const dayFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'});
  const dateFormats=new Map();
  function validDate(v) {if(v==null || v==='')return null;const d=new Date(v);return Number.isFinite(+d)?d:null;}
  function ymd(raw){const d=validDate(raw);if(!d)return '';return dayFmt.format(d);}
  const noon = key => new Date(key+'T12:00:00Z');
  function fmt(raw,opts){const d=validDate(raw);if(!d)return '';const key=Object.keys(opts).join('/')+' '+Object.values(opts).join('/');if(!dateFormats.has(key))dateFormats.set(key,new Intl.DateTimeFormat('uk-UA',{timeZone:TZ,...opts}));return dateFormats.get(key).format(d);}
  function dateLabel(raw){return fmt(raw,{day:'numeric',month:'long'});}
  function timeLabel(raw){return /^\d{4}-\d{2}-\d{2}$/.test(String(raw))?'':fmt(raw,{hour:'2-digit',minute:'2-digit',hour12:false});}
  const hit = (...fields)=>!query || fields.some(f=>lc(f).includes(query));
  const empty = (txt)=>el('p','hqP-empty',txt);
  function button(label,cl,on){const x=el('button',cl,label);x.type='button';x.addEventListener('click',on);return x;}
  function urlButton(label,href){const a=el('a','hqP-link',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.setAttribute('aria-label',label+' (у новій вкладці)');return a;}
  function icon(mark,color='sage'){const e=el('span','hqP-icon hqP-'+color,mark);e.setAttribute('aria-hidden','true');return e;}
  function fill(id,fn){const root=qs(id);if(!root)return;root.classList.add('hqP');const restore=document.activeElement?.dataset?.hqpFocus;root.replaceChildren(fn());if(restore){const n=Array.from(root.querySelectorAll('[data-hqp-focus]')).find(x=>x.dataset.hqpFocus===restore);n?.focus({preventScroll:true});}}
  const status=s=>{switch(lc(s)){case 'done':case 'complete':case 'completed':case 'ready':case 'готово':return 'Готово';case 'doing':case 'active':case 'progress':case 'in_progress':case 'in-progress':case 'в роботі':return 'У роботі';case 'blocked':case 'needs_attention':case 'блоковано':return 'Потрібна увага';case 'review':case 'verify':case 'на перевірці':return 'Перевірка';case 'backlog':case 'todo':case 'queued':case 'planned':case 'план':return 'У плані';default:return String(s||'Без статусу');}};
  const colors=['sage','peach','iris','ice'];
  function projectCards(full){
    const wrap=el('div','hqP-list '+(full?'hqP-full':'hqP-compact'));const tasks=arr(data().tasks);
    const all=arr(data().projects).filter(p=>hit(p.name,p.description,p.id,...tasks.filter(t=>t.project===p.id).map(t=>t.title)));
    for(const [i,p] of (full?all:all.slice(0,4)).entries()){
      const related=tasks.filter(t=>String(t.project)===String(p.id));
      const card=el('article','hqP-project');
      const body=el('div','hqP-grow');add(body,el('h3','hqP-title',p.name),el('p','hqP-desc',p.description||''));
      const byStatus=new Map();for(const t of related){const s=status(t.status);byStatus.set(s,(byStatus.get(s)||0)+1);}
      const labels=el('div','hqP-statuses');
      if(full){for(const [s,n] of byStatus)add(labels,el('span','hqP-status',s+' · '+n));}
      const actions=el('div','hqP-actions');const bt=button('Завдання · '+related.length,'hqP-link',()=>{
        const tab=document.querySelector('[data-tab="tasks"]');if(tab)tab.click();
        window.dispatchEvent(new CustomEvent('hq-project',{detail:p.id}));});
      bt.title='Завдання у знімку штабу';bt.setAttribute('aria-label','Завдання проєкту «'+p.name+'», '+related.length);
      add(actions,bt);if(full&&link(p.link))add(actions,urlButton('Відкрити проєкт ↗',link(p.link)));
      add(card,add(el('div','hqP-row'),icon(p.emoji||'◈',colors[i%4]),body));if(full&&byStatus.size)add(card,labels);add(card,actions);add(wrap,card);
    }
    if(!all.length)add(wrap,empty(query?'Проєктів за запитом немає.':'У цьому знімку немає проєктів.'));return wrap;
  }
  function fileCards(full){
    const wrap=el('div','hqP-list '+(full?'hqP-full':'hqP-compact'));const list=arr(data().files).filter(f=>hit(f.name,f.description,f.size));
    for(const f of (full?list:list.slice(0,4))){
      const url=link(f.url);const card=el(url?'a':'article','hqP-file');if(url){card.href=url;card.target='_blank';card.rel='noopener noreferrer';card.title='Відкрити файл у новій вкладці';}
      const ext=String(f.name||'').includes('.')?String(f.name).split('.').pop().toUpperCase().slice(0,6):'ФАЙЛ';
      const body=el('div','hqP-grow');add(body,el('h3','hqP-title',f.name||'Файл'),el('p','hqP-desc',f.description||''));if(f.size)add(body,el('small','hqP-small',typeof f.size==='number'?Math.ceil(f.size/1024)+' КіБ':f.size));
      add(card,icon(ext,'iris'),body,el('span','hqP-out',url?'↗':'–'));add(wrap,card);
    }
    if(!list.length)add(wrap,empty(query?'Файлів за запитом немає.':'Поки немає файлів у знімку.'));return wrap;
  }
  const events=()=>arr(data().events).slice().sort((a,b)=>(+validDate(b.at)||0)-(+validDate(a.at)||0));
  function journal(full){
    const wrap=el('div','hqP-timeline '+(full?'hqP-full':'hqP-compact'));let last=null;const list=events().filter(v=>hit(v.title,v.detail,v.at,dateLabel(v.at)));
    for(const v of (full?list:list.slice(0,4))){
      const k=ymd(v.at);if(k!==last){add(wrap,el('h3','hqP-date',k?fmt(v.at,{day:'numeric',month:'long',year:'numeric'}):'Без дати'));last=k;}
      const item=el('article','hqP-event');const t=el('time','hqP-time',timeLabel(v.at)||'•');if(validDate(v.at))t.dateTime=new Date(v.at).toISOString();
      const body=add(el('div','hqP-grow'),el('h4','hqP-title',v.title),el('p','hqP-desc',v.detail||''));add(wrap,add(item,t,body));
    }
    if(!list.length)add(wrap,empty(query?'Збігів у журналі немає.':'Поки немає записів у знімку.'));return wrap;
  }
  const storedKey='arnoldHQ.devicePlan.v1';let localItems=[];let persist=true;
  try {const v=JSON.parse(localStorage.getItem(storedKey)||'[]');if(Array.isArray(v))localItems=v.filter(x=>x&&typeof x.id==='string'&&typeof x.text==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.day)).slice(0,400);}catch{persist=false;}
  function save(){try{localStorage.setItem(storedKey,JSON.stringify(localItems));}catch{persist=false;}}
  function allDated(){
    const a=events().map(v=>({at:v.at,title:v.title,detail:v.detail,kind:'Подія'}));
    for(const t of arr(data().tasks))a.push({at:t.at,title:t.title,detail:status(t.status),kind:'Завдання'});
    return a.filter(v=>ymd(v.at)).sort((a,b)=>(+validDate(b.at))-(+validDate(a.at)));
  }
  function planner(full,source){
    const dates=allDated();if(!picked)picked=ymd(data().snapshot)||ymd(dates[0]?.at)||ymd(new Date());if(!month)month=picked.slice(0,7);
    const wrap=el('div','hqP-calendar '+(full?'hqP-full':'hqP-compact'));const [yy,mm]=month.split('-').map(Number);
    const shift=d=>{const n=new Date(Date.UTC(yy,mm-1+d,1,12));month=n.toISOString().slice(0,7);picked=month+'-01';updatePlan();};
    const nav=el('div','hqP-month');const prev=button('‹','hqP-arrow',()=>shift(-1));prev.setAttribute('aria-label','Попередній місяць');prev.dataset.hqpFocus=source+'-prev';
    const next=button('›','hqP-arrow',()=>shift(1));next.setAttribute('aria-label','Наступний місяць');next.dataset.hqpFocus=source+'-next';
    add(wrap,add(nav,prev,el('strong','hqP-monthTitle',fmt(noon(month+'-01'),{month:'long',year:'numeric'})),next));
    const grid=el('div','hqP-grid');for(const s of ['Пн','Вт','Ср','Чт','Пт','Сб','Нд'])add(grid,el('span','hqP-weekday',s));
    const first=(new Date(Date.UTC(yy,mm-1,1)).getUTCDay()+6)%7;const max=new Date(Date.UTC(yy,mm,0)).getUTCDate();
    for(let i=0;i<first;i++)add(grid,el('span','hqP-pad'));
    const marks=new Set(dates.map(x=>ymd(x.at)));const noteDates=new Set(localItems.map(x=>x.day));
    for(let i=1;i<=max;i++){const day=month+'-'+String(i).padStart(2,'0');const on=marks.has(day),own=noteDates.has(day);
      const b=button(i,'hqP-day'+(day===picked?' is-picked':'')+(on?' has-event':'')+(own?' has-note':''),()=>{picked=day;updatePlan();});b.dataset.hqpFocus=source+'-d'+day;
      b.setAttribute('aria-pressed',String(day===picked));b.setAttribute('aria-label',dateLabel(noon(day))+(on?', зафіксовано активність':'')+(own?', є власний запис':''));add(grid,b);
    }
    add(wrap,grid,el('p','hqP-legend','Крапка під датою: активність у знімку або власний запис.'));
    const hits=dates.filter(x=>ymd(x.at)===picked&&hit(x.title,x.detail,x.kind));const heading=el('h3','hqP-dayTitle',dateLabel(noon(picked)));add(wrap,heading);
    for(const v of (full?hits:hits.slice(0,2))){const row=el('div','hqP-agenda');add(row,el('span','hqP-kicker',v.kind+(timeLabel(v.at)?' · '+timeLabel(v.at):'')),el('span','hqP-agendaTitle',v.title));add(wrap,row);}
    if(!hits.length)add(wrap,empty(query?'За цю дату збігів немає.':'У знімку немає активності за цей день.'));
    if(full){const local=el('section','hqP-local');add(local,el('h3','hqP-dayTitle','Мій список на цей день'),el('p','hqP-desc',persist?'Лише в цьому браузері. Не змінює завдання штабу.':'Сховище недоступне. Записи залишаться лише до перезавантаження.'));
      const records=localItems.filter(x=>x.day===picked);for(const r of records){const row=el('div','hqP-note');const cb=el('input');cb.type='checkbox';cb.checked=!!r.done;cb.dataset.hqpFocus=source+'-cb'+r.id;
        cb.addEventListener('change',()=>{r.done=cb.checked;save();updatePlan();});const label=el('label',r.done?'is-done':'');add(label,cb,el('span','',r.text));const del=button('×','hqP-remove',()=>{localItems=localItems.filter(x=>x.id!==r.id);save();updatePlan();});del.setAttribute('aria-label','Видалити запис «'+r.text+'»');add(row,label,del);add(local,row);}
      const form=el('form','hqP-form');const inp=el('input','hqP-input');inp.type='text';inp.placeholder='Наприклад, перевірити мобільний вигляд';inp.setAttribute('aria-label','Текст нового особистого запису');inp.maxLength=180;inp.required=true;inp.dataset.hqpFocus=source+'-new';
      const submit=el('button','hqP-add','Додати');submit.type='submit';form.addEventListener('submit',e=>{e.preventDefault();const text=inp.value.trim();if(!text||localItems.length>=400){inp.setCustomValidity(!text?'Введи текст запису.':'Список заповнений: видали зайвий запис.');inp.reportValidity();return;}const id=globalThis.crypto?.randomUUID?.()||String(Date.now())+Math.random().toString(36).slice(2,7);localItems.push({id,text,day:picked,done:false});save();updatePlan();qs(source)?.querySelector('.hqP-input')?.focus();});inp.addEventListener('input',()=>inp.setCustomValidity(''));add(local,add(form,inp,submit));add(wrap,local);
    }return wrap;
  }
  function updatePlan(){for(const id of ['planner','plannerFull'])fill(id,()=>planner(id.endsWith('Full'),id));}
  function render(){for(const [base,fn] of [['projects',projectCards],['files',fileCards],['journal',journal]])for(const suff of ['','Full'])fill(base+suff,()=>fn(!!suff||(base==='files'&&!qs('filesFull'))));updatePlan();}
  window.addEventListener('hq-search',e=>{const d=e.detail;query=lc(typeof d==='string'?d:d?.query??d?.value??d?.q);render();});
  window.addEventListener('hq-data',render);window.addEventListener('storage',e=>{if(e.key!==storedKey)return;try{const v=JSON.parse(e.newValue||'[]');if(Array.isArray(v))localItems=v.filter(x=>x&&typeof x.text==='string'&&typeof x.day==='string'&&typeof x.id==='string').slice(0,400);updatePlan();}catch{}});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render,{once:true});else render();
})();
