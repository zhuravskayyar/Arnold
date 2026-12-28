/* Arnold HQ — snapshot + locally-owned task board. No remote writes. */
(() => {
  'use strict';
  const labels = { in_progress: 'У роботі', needs_attention: 'Потребує уваги', upcoming: 'Заплановано', complete: 'Готово' };
  const names = Object.keys(labels);
  const localKey = 'arnoldHQ.personalTasks.v1';
  const order = { needs_attention: 0, in_progress: 1, upcoming: 2, complete: 3 };
  const norm = s => String(s ?? '').toLocaleLowerCase('uk').trim();
  const cut = (s, n = 160) => typeof s === 'string' ? s.slice(0, n) : '';
  const slug = s => Object.hasOwn(labels, s) ? s : 'upcoming';
  let local = [], storageOK = true, readIssue = false, storeMessage = '', status = '', project = '', query = '', scope = '';
  let modal, modalTop, modalBody, modalTitle, opener, refocusHost, refocusKey;
  function h(tag, cls, txt) { const el = document.createElement(tag); if (cls) el.className = cls; if (txt !== undefined) el.textContent = txt; return el; }
  function btn(label, cls, action, key) { const el = h('button', cls, label); el.type = 'button'; if (action) el.addEventListener('click', action); if (key) el.dataset.bFocus = key; return el; }
  function announce(text) { const live = document.getElementById('bHQ-live'); if (live) live.textContent = text; }
  function cleanLocal(row) {
    if (!row || typeof row !== 'object' || !(typeof row.id === 'string' && /^[a-zA-Z0-9_-]{1,70}$/.test(row.id)) || !cut(row.title).trim()) return null;
    return { id: row.id, title: cut(row.title, 100), description: cut(row.description, 1200), status: slug(row.status), project: cut(row.project), at: cut(row.at, 48), personal: true };
  }
  function decode(raw) {
    if (raw === null) return [];
    const data = JSON.parse(raw); if (!Array.isArray(data)) throw Error('format');
    const ids = new Set(), clean = [];
    for (const row of data) { const item = cleanLocal(row); if (!item || ids.has(item.id)) throw Error('format'); ids.add(item.id); clean.push(item); }
    return clean;
  }
  function load() {
    try { local = decode(localStorage.getItem(localKey)); storageOK = true; readIssue = false; storeMessage = ''; }
    catch (e) {
      readIssue = e instanceof SyntaxError || e.message === 'format'; storageOK = false;
      storeMessage = readIssue ? 'Не вдалося прочитати локальну дошку. Попередні записи не перезаписані.' : 'Сховище браузера недоступне. Особисті завдання не можна зберегти.';
    }
  }
  function save(fn) {
    if (!storageOK || readIssue) return false;
    try {
      const current = decode(localStorage.getItem(localKey));
      const next = fn(current);
      if (!next) { local = current; storeMessage = 'Завдання змінилося на іншій вкладці. Закрий вікно й відкрий його знову.'; draw(); return false; }
      const encoded = JSON.stringify(next), normalized = decode(encoded);
      localStorage.setItem(localKey, encoded); local = normalized; storeMessage = ''; draw(); return true;
    } catch (e) {
      storeMessage = 'Не вдалося зберегти зміни у браузері. Наявні завдання не видалено.'; draw(); return false;
    }
  }
  const data = () => window.HQ_DATA || {};
  function projects() {
    const m = new Map();
    for (const p of data().projects || []) if (p && p.id && p.name) m.set(String(p.id), String(p.name));
    return m;
  }
  const projectName = (id, m = projects()) => m.get(id) || id || 'Без проєкту';
  function sourceTasks() {
    const obj = data();
    return (Array.isArray(obj.tasks) ? obj.tasks : []).filter(v => v && v.title).map((v, i) => ({
      id: String(v.id ?? i), title: String(v.title), description: String(v.description || ''), project: String(v.project || ''), status: slug(v.status), at: String(v.at || ''), personal: false
    }));
  }
  function filtered(rows, applyStatus = true, useBoardFilters = true) {
    const m = projects();
    return rows.filter(r => (!applyStatus || !status || r.status === status) &&
      (!useBoardFilters || !scope || (scope === 'local') === r.personal) &&
      (!useBoardFilters || !project || r.project === project || norm(projectName(r.project, m)) === norm(projectName(project, m))) &&
      (!query || norm([r.title, r.description, projectName(r.project, m), labels[r.status], r.personal ? 'особисте' : 'знімок'].join(' ')).includes(norm(query))));
  }
  function formatDate(v) {
    if (!v) return ''; let d = new Date(v);
    if (!isNaN(d.getTime())) return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
    return v;
  }
  function pill(s) { const x = h('span','bHQ-pill bHQ-'+s); x.append(h('i','bHQ-dot'), document.createTextNode(labels[s])); return x; }
  function goFull() {
    if (typeof window.hqNavigate === 'function') window.hqNavigate('tasks');
    else document.querySelector('[data-tab="tasks"]')?.click();
  }
  function row(r) {
    const el = btn('', 'bHQ-task bHQ-row-'+r.status, e => details(r, e.currentTarget), (r.personal ? 'local-' : 'snap-') + r.id);
    const copy = h('span','bHQ-task-body'), title = h('span','bHQ-title',r.title), meta = h('span','bHQ-meta');
    const typ = h('span', 'bHQ-origin', r.personal ? 'Особисте' : 'Проєкт');
    meta.append(typ, h('span','bHQ-sep','/'), h('span','bHQ-projectName', projectName(r.project)));
    copy.append(title, meta);
    const more = h('span','bHQ-arrow','›'); more.setAttribute('aria-hidden','true');
    el.append(pill(r.status), copy, more);
    return el;
  }
  function makeSelect(title, opts, val, change, key) {
    const label = h('label','bHQ-lbl'), s = h('select','bHQ-select'); label.append(h('span','bHQ-sr',title),s);
    opts.forEach(([k,v]) => { const op = h('option','',v); op.value=k; s.append(op); });
    s.value = val; s.dataset.bFocus = key; s.addEventListener('change', () => change(s.value)); return label;
  }
  function render(host, isFull) {
    if (!host) return;
    const active = host.contains(document.activeElement) ? document.activeElement?.dataset.bFocus : undefined;
    host.replaceChildren(); const root = h('div','bHQ'+(isFull ? ' bHQ-full' : ' bHQ-mini'));
    host.append(root);
    const all = [...sourceTasks(), ...local].sort((a,b) => order[a.status]-order[b.status]);
    const toolbar = h('div','bHQ-tools');
    const summary = h('div','bHQ-caption');
    summary.append(h('span','bHQ-hair'), document.createTextNode(isFull ? 'Записи штабу та особисті справи' : 'Огляд завдань'));
    toolbar.append(summary);
    if (isFull) {
      const a = btn('+ Додати', 'bHQ-add', e => editor(null,e.currentTarget), 'add');
      a.disabled = !storageOK; a.title = 'Додати особисте завдання на цьому пристрої'; toolbar.append(a);
    } else toolbar.append(btn('Уся дошка  ↗', 'bHQ-link', goFull, 'full'));
    root.append(toolbar);
    if (isFull) {
      const filters = h('div','bHQ-filters'), maps = projects();
      for (const r of all) if (r.project && !maps.has(r.project)) maps.set(r.project,r.project);
      const opts = Array.from(maps);
      filters.append(makeSelect('Фільтр за проєктом',[['','Усі проєкти'],...opts],project,v=>{project=v;draw();},'project'), makeSelect('Джерело завдань',[['','Усі джерела'],['snapshot','Записи штабу'],['local','Особисті']],scope,v=>{scope=v;draw();},'scope'));
      root.append(filters);
      const st = h('div','bHQ-statuses'); st.setAttribute('role','group'); st.setAttribute('aria-label','Статус завдань');
      const candidates = filtered(all, false);
      for (const k of ['',...names]) {
        const name = k ? labels[k] : 'Усі';
        const chip = btn('', 'bHQ-chip'+ (k ? ' bHQ-'+k : ''), () => {status=k;draw();}, 'status'+k);
        chip.setAttribute('aria-pressed',String(status===k)); chip.append(h('span','',name), h('span','bHQ-count',String(k ? candidates.filter(r=>r.status===k).length : candidates.length))); st.append(chip);
      } root.append(st);
    }
    const selected = isFull ? filtered(all) : filtered(all, false, false);
    if (isFull && (query || project || scope || status)) {
      const feedback = h('div','bHQ-result'); feedback.append(h('span','',query ? 'Пошук: «'+query+'» · '+selected.length : 'Знайдено: '+selected.length), btn('Скинути', 'bHQ-reset', () => {
        query=''; status='';project='';scope=''; 
        const search=document.querySelector('[type=search]'); if(search){search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));}
        draw();
      },'reset')); root.append(feedback);
    }
    if (selected.length) {
      const list = h('ul','bHQ-list');
      for (const r of (isFull ? selected : selected.slice(0,4))) {const li=h('li','');li.append(row(r));list.append(li);}
      root.append(list);
    } else {
      const emp=h('div','bHQ-empty'); emp.append(h('strong','',all.length ? 'Нічого не знайдено' : 'Поки що без завдань'),h('span','',all.length ? 'Зміни запит або фільтри.' : 'Власну справу можна додати на повній дошці.'));root.append(emp);
    }
    if (isFull) root.append(h('p','bHQ-note','Записи штабу доступні для перегляду. Особисті завдання зберігаються лише в цьому браузері.'));
    if (storeMessage) { const warning = h('p','bHQ-warning',storeMessage); warning.setAttribute('role','status');root.append(warning); }
    if (active) Array.from(host.querySelectorAll('[data-b-focus]')).find(el=>el.dataset.bFocus===active)?.focus({preventScroll:true});
  }
  function draw() {render(document.getElementById('board'),false);render(document.getElementById('boardFull'),true);}
  function ensureModal() {
    if (modal) return;
    modal=h('dialog','bHQ-dialog'); modal.setAttribute('aria-labelledby','bHQ-dialog-title');
    modalTop=h('div','bHQ-modalTop'); modalTitle=h('h2','bHQ-modalTitle');modalTitle.id='bHQ-dialog-title';
    const close=btn('×','bHQ-close',()=>modal.close());close.setAttribute('aria-label','Закрити');modalTop.append(modalTitle,close);
    modalBody=h('div','bHQ-modalBody'); modal.append(modalTop,modalBody); document.body.append(modal);
    modal.addEventListener('click',e=>{ if(e.target!==modal) return;const box=modal.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom) modal.close(); });
    modal.addEventListener('close',()=>{ const restore=opener?.isConnected ? opener : Array.from(refocusHost?.querySelectorAll('[data-b-focus]')||[]).find(el=>el.dataset.bFocus===refocusKey) || refocusHost?.querySelector('button:not(:disabled)');restore?.focus({preventScroll:true}); });
  }
  function pop(title, opening) {
    ensureModal();
    if (opening) {opener=opening;refocusHost=opening.closest('#board,#boardFull');refocusKey=opening.dataset.bFocus;}
    modalTitle.textContent=title;modalBody.replaceChildren();if (!modal.open) modal.showModal();
  }
  function errorIn(box) {box.textContent=storeMessage || 'Не вдалося зберегти завдання.';}
  function details(r, opening) {
    pop(r.title,opening); const line=h('div','bHQ-facts');line.append(pill(r.status),h('span','bHQ-fact',r.personal ? 'Особисте' : 'Запис штабу'));modalBody.append(line);
    if (r.description) modalBody.append(h('p','bHQ-desc',r.description));
    const dl=h('dl','bHQ-dl');
    const add=(a,b)=>{dl.append(h('dt','',a),h('dd','',b));};
    add('Проєкт',projectName(r.project));if(r.at) add(r.personal?'Додано':'Дата запису',formatDate(r.at));modalBody.append(dl);
    modalBody.append(h('p','bHQ-note',r.personal ? 'Це завдання доступне лише на цьому пристрої.' : 'Це знімок роботи. Зміни тут не змінюють стан завдання в Dot.'));
    const acts=h('div','bHQ-actions'); const alert=h('p','bHQ-warning');alert.setAttribute('role','alert');
    if(r.personal){
      acts.append(btn('Редагувати','bHQ-action',()=>editor(r,null)));
      if(r.status!=='complete')acts.append(btn('Завершити','bHQ-primary',()=>{
        if(save(arr=>arr.some(q=>q.id===r.id) ? arr.map(q=>q.id===r.id ? {...q,status:'complete'}:q) : null)){ modal.close();announce('Особисте завдання завершено.');} else errorIn(alert);
      }));
      acts.append(btn('Видалити','bHQ-danger',()=>confirmDelete(r)));
    } else if(r.project) acts.append(btn('Завдання цього проєкту','bHQ-action',()=>{modal.close();project=r.project;status='';scope='';goFull();draw();}));
    modalBody.append(acts,alert);
  }
  function confirmDelete(r) {
    pop('Видалити завдання?');modalBody.append(h('p','bHQ-desc','«'+r.title+'» буде видалено лише з цього браузера.')); const line=h('div','bHQ-actions'),cancel=btn('Залишити','bHQ-action',()=>details(r,null)),alert=h('p','bHQ-warning');alert.setAttribute('role','alert');line.append(cancel,btn('Так, видалити','bHQ-danger',()=>{
      if(save(a=>a.some(x=>x.id===r.id) ? a.filter(x=>x.id!==r.id) : null)) {modal.close();announce('Завдання видалено.');} else errorIn(alert);
    }));modalBody.append(line,alert);cancel.focus();
  }
  function editor(r,opening) {
    pop(r?'Редагувати завдання':'Особисте завдання',opening);
    const form=h('form','bHQ-form');modalBody.append(form);
    const field=(title,el)=>{const label=h('label','bHQ-field');label.append(h('span','',title),el);form.append(label);};
    const name=h('input','bHQ-input');name.required=true;name.maxLength=100;name.value=r?.title||'';name.placeholder='Наприклад, перевірити світло на пірсі';field('Назва',name);
    const desc=h('textarea','bHQ-input');desc.maxLength=1200;desc.rows=3;desc.value=r?.description||'';field('Нотатка (необов’язково)',desc);
    const st=h('select','bHQ-select'); for(const k of names) {const o=h('option','',labels[k]);o.value=k;st.append(o);} st.value=r?.status||'upcoming';field('Статус',st);
    const p=h('select','bHQ-select'); const maps=projects();const currentProject=r?.project ?? project;if(currentProject&&!maps.has(currentProject))maps.set(currentProject,currentProject);for(const [k,v] of [['','Без проєкту'],...maps]) {const o=h('option','',v);o.value=k;p.append(o);}p.value=currentProject;field('Проєкт',p);
    const actions=h('div','bHQ-actions'), doSave=h('button','bHQ-primary','Зберегти');doSave.type='submit';let cancel=btn('Скасувати','bHQ-action',()=>r ? details(r,null) : modal.close());
    actions.append(cancel,doSave);const alert=h('p','bHQ-warning');alert.setAttribute('role','alert');form.append(h('p','bHQ-note','Збережеться лише в цьому браузері, без синхронізації з Dot.'),actions,alert);name.focus();
    name.addEventListener('input',()=>name.setCustomValidity(''));form.addEventListener('submit',e=>{
      e.preventDefault();if(!name.value.trim()){name.setCustomValidity('Введи назву завдання.');name.reportValidity();return;}
      const next={id:r?.id || ('task-'+(window.crypto?.randomUUID?.() || (Date.now().toString(36)+Math.random().toString(36).slice(2)))),title:name.value.trim(),description:desc.value.trim(),status:st.value,project:p.value,at:r?.at||new Date().toISOString()};
      if(save(a=>r ? a.some(x=>x.id===r.id) ? a.map(x=>x.id===r.id ? next : x) : null : [...a,next])) {modal.close();announce('Завдання збережено.');} else errorIn(alert);
    });
  }
  const searchUpdated=e=>{query=cut(typeof e.detail==='string' ? e.detail : e.detail?.query,250);draw();};
  function projectUpdated(e){const raw= typeof e.detail==='string' ? e.detail : e.detail?.id ?? e.detail?.project; project=cut(raw);status='';scope='';query='';draw();}
  window.addEventListener('hq-search', searchUpdated);
  window.addEventListener('hq-project',projectUpdated);window.addEventListener('hq-board-project',projectUpdated);
  window.addEventListener('storage',e=>{if(e.key===localKey||e.key===null){load();draw();}});
  function init(){load();const live=h('span','bHQ-sr');live.id='bHQ-live';live.setAttribute('role','status');live.setAttribute('aria-live','polite');document.body.append(live);draw();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
