const names={arnold:'Нестор',leia:'Лінь Вей',bit:'Самір',noks:'Оскар',taras:'Даніель',mira:'Мая',sova:'Іво'};
const $=id=>document.getElementById(id);
const readTime=text=>Math.max(3,Math.min(11,1.3+text.split(/\s+/).length/2.5));
export function mountSitcom({onScene,onLine,onPause,ready=true}){
 const start=$('start'),form=$('scene-form'),access=$('access'),topic=$('topic'),provider=$('provider'),status=$('scene-status'),log=$('story-log');
 let token='',running=false,scene=null,next=null,flight=null,timer=null,index=0,episode=0,history=[],lastContext='',generation=0,pausedLine=null,prefetchError=null,seeds=[],seedTopic='',seedLoaded=false;
 try{token=sessionStorage.getItem('arnoldAccess')||'';access.value=token;}catch{}
 start.disabled=false;
 const setStatus=t=>status.textContent=t;
 const render=()=>{start.textContent=running?'Пауза':scene?'Продовжити':'Запустити';$('live-dot').classList.toggle('live',running);};
 function cancelFlight(){if(flight){flight.controller.abort();flight=null;}}
 function stop(reason){running=false;clearTimeout(timer);timer=null;cancelFlight();generation++;onPause?.();if(reason)setStatus(reason);render();}
 function fail(e){prefetchError=null;stop(e==='unauthorized'?'Неправильний код доступу.':e==='upstream_429'?'Ліміт API. Зачекай і натисни «Продовжити».':e==='upstream_invalid_scene'?'Модель повернула некоректну сцену. Спробуй ще раз.':'Не вдалося отримати нову сцену. Спробуй ще раз.');if(e==='unauthorized')form.hidden=false;}
 function prepare(){if(flight||next||seeds.length||!token||!running||document.hidden)return;let task={controller:null,promise:null}; // controller is owned by this request
  const controller=new AbortController();task.controller=controller;const id=generation;
  task.promise=(async()=>{try{
    const r=await fetch('./api/scene',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({topic:topic.value.trim(),prior:lastContext,provider:provider.value}),signal:controller.signal});
    const result=await r.json();if(!r.ok)throw Error(result.error||'request_failed');if(id===generation)next=result;
   }catch(e){if(e.name!=='AbortError'&&id===generation){prefetchError=e.message;task.error=e.message;}}finally{if(flight===task)flight=null;}})();flight=task;return task;
 }
 function addHistory(line){history.push({role:line.role,text:line.text,episode});history=history.slice(-32);const p=document.createElement('p'),b=document.createElement('b');b.textContent=names[line.role]+': ';p.append(b,document.createTextNode(line.text));log.append(p);while(log.childElementCount>32)log.firstElementChild.remove();log.scrollTop=log.scrollHeight;}
 function display(line,seconds,record=true){$('caption').hidden=false;$('speaker').textContent=names[line.role]||line.role;$('line').textContent=line.text;if(record)addHistory(line);onLine?.(line,seconds);pausedLine={line,seconds};}
 function advance(){if(!running||document.hidden)return;if(!scene||index>=scene.lines.length){scene=null;pausedLine=null;onPause?.();void begin();return;}
  const line=scene.lines[index++],duration=readTime(line.text);display(line,duration);setStatus(next||seeds.length?'Наступна сцена готова':flight?'Готую наступну сцену…':'Сцена триває');
  if(index===1&&!next)prepare();timer=setTimeout(advance,duration*1000);
 }
 async function begin(){
  if(!running)return;const id=generation;
  let result=seeds.length?seeds.shift():next;if(result===next)next=null;
  if(!result&&!token){stop('Підготовлені сцени завершено. Введи код, щоб продовжити історію.');form.hidden=false;return;}
  if(!result&&prefetchError){fail(prefetchError);return;}
  if(!result){setStatus('Генерую сцену…');let task=flight||prepare();if(!task){stop('Зачекай трохи, потім натисни «Запустити».');return;}await task.promise;if(id!==generation||!running)return;if(task.error){fail(task.error);return;}result=next;next=null;}
  if(!result){fail('request_failed');return;}
  prefetchError=null;scene={...result.scene,id:'scene-'+(++episode)+'-'+Date.now()};index=0;lastContext=[lastContext,scene.topic+' · '+scene.lines.map(l=>names[l.role]+': '+l.text).join('\n')].join('\n').slice(-2450);
  $('scene-title').textContent=scene.topic;$('episode').textContent='Сцена '+episode+' · '+(result.provider==='starter'?'Стартовий сюжет':(result.provider==='nvidia'?'NVIDIA':'OpenRouter')+(result.edited?' · редактура':'')+' · '+(result.elapsedMs/1000).toFixed(1)+' с'); 
  const duration=scene.lines.reduce((a,l)=>a+readTime(l.text),0)+6;
  onScene?.({...scene,endsAt:Date.now()+duration*1000});setStatus('Персонажі збираються…');$('caption').hidden=true;timer=setTimeout(advance,2500);
 }
 function resume(){if(running)return;if(!token&&!seeds.length&&!scene){form.hidden=false;access.focus();return;}running=true;prefetchError=null;render();if(pausedLine&&scene){display(pausedLine.line,pausedLine.seconds,false);prepare();timer=setTimeout(advance,pausedLine.seconds*1000);}else if(scene){advance();}else void begin();}
 start.onclick=()=>running?stop('Пауза'):resume();
 $('settings').onclick=()=>{form.hidden=!form.hidden;};
 $('log-toggle').onclick=()=>{log.hidden=!log.hidden;$('log-toggle').setAttribute('aria-expanded',String(!log.hidden));};
 form.onsubmit=e=>{e.preventDefault();const keep=seedLoaded&&topic.value.trim()===seedTopic;stop();token=access.value.trim();if(!token)return;try{sessionStorage.setItem('arnoldAccess',token);}catch{}if(!keep){seeds=[];scene=null;next=null;index=0;episode=0;history=[];lastContext='';pausedLine=null;log.replaceChildren();$('caption').hidden=true;}form.hidden=true;resume();};
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)stop('Пауза — вкладка прихована');});
 setStatus(ready?'Готово до запуску.':'Статичні ракурси · текстовий сценарій доступний.');render();
 // Public starter episodes have an explicit provenance label;
 // continuing to consume private API quota still requires the owner's code.
 (async()=>{try{const r=await fetch('./seed-scenes.json',{cache:'no-cache'});if(!r.ok)return;const data=await r.json();if(!Array.isArray(data.scenes)||!data.scenes.length||running||episode||form.hidden===false)return;seeds=data.scenes.filter(s=>s.scene?.lines?.length>=5);if(!seeds.length)return;seedTopic=String(data.topic||topic.value).slice(0,400);topic.value=seedTopic;seedLoaded=true;setStatus(seeds.length+' готових сцен. Починаю показ…');if(!document.hidden)resume();}catch{}})();
 return {stop};
}
