/* Standalone, owner-private local start page. Embedded: reuse the office's verified read-only response. */
(() => {
  'use strict';const by=id=>document.getElementById(id);let last='';
  const set=(id,txt)=>by(id).textContent=txt;
  function display(state){
    const connected=state?.connected===true; const jobs=connected&&Array.isArray(state.jobs)?state.jobs:[];
    const running=jobs.filter(j=>j?.status==='running'),queued=jobs.filter(j=>j?.status==='queued');
    const recent=jobs.filter(j=>j?.status==='done').sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
    const rows=running.length?running:queued.length?queued:recent.slice(0,1);const sig=JSON.stringify([connected,!!state?.error,rows.slice(0,4).map(j=>[j.title,j.status]),running.length,queued.length]);
    if(sig!==last){last=sig;set('homeStatus',!connected?(state?.error?'Немає зв’язку з чергою.':'Підключення до черги…'):running.length?`У роботі: ${running.length}. У черзі: ${queued.length}.`:queued.length?`У черзі: ${queued.length}.`:'Зараз немає активних доручень.');
      set('jobsHeading',running.length?'Зараз у роботі':queued.length?'На черзі':recent.length?'Остання завершена робота':'Робоча зміна');const list=by('homeJobs');list.replaceChildren();if(!rows.length){let li=document.createElement('li');li.textContent=connected?'Немає записів для показу.':'Очікуємо підтвердження від сервера.';list.append(li);}else rows.slice(0,4).forEach(j=>{const li=document.createElement('li'),chip=document.createElement('i');chip.className='mon-jobLed';chip.dataset.status=j.status;const title=document.createElement('span');title.textContent=String(j.title||'Доручення');li.append(chip,title);list.append(li);});}
    const d=new Date(state?.now||0);set('homeTime',connected&&Number.isFinite(d.getTime())&&d.getTime()>0?'Оновлено '+d.toLocaleTimeString('uk-UA',{hour:'2-digit',minute:'2-digit'}):'Без актуальних даних');
  }
  let host=null;try{if(window.parent!==window&&window.parent.location.origin===location.origin)host=window.parent;}catch{}
  if(host){display(host.HQ_OFFICE_STATE);host.addEventListener('hq-office-state',e=>display(e.detail));return;}
  async function load(){try{const r=await fetch('/api/office',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error();const v=await r.json();if(!Array.isArray(v.jobs))throw Error();display({...v,connected:true});}catch{display({connected:false,error:true});}}
  load();setInterval(()=>{if(!document.hidden)load();},30000);
})();
