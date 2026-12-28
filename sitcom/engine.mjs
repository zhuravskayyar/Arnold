// Standalone fictional sitcom generator. Never accesses the original HQ's DB.
export const CAST = Object.freeze({arnold:'Нестор — господар інкубатора, самовпевнений, щедрий на обіцянки',leia:'Лінь Вей — винахідливий експериментатор, іронічний і практичний',bit:'Самір — енергійний інтегратор, балакучий, намагається домовитися',noks:'Оскар — сухий саркастичний інженер, скептик',taras:'Даніель — аналітичний програміст, прискіпливий до логіки',mira:'Мая — дизайнерка, помічає невідповідності, дотепна стримано',sova:'Іво — тестувальник, прямий, любить доводити твердження фактами'});
const profiles = Object.freeze({nvidia:{url:'https://integrate.api.nvidia.com/v1/chat/completions',key:'NVIDIA_API_KEY',models:['nvidia/nemotron-3.5-lightning-30b-a3b','nvidia/nemotron-3.5-bolt-e4b','minimaxai/minimax-m3.1-flash','z-ai/glm-5.3-flash']},openrouter:{url:'https://openrouter.ai/api/v1/chat/completions',key:'OPENROUTER_API_KEY',models:['nvidia/nemotron-3.5-lightning:free','z-ai/glm-5.3:free','liquid/lfm-3-1.7b:free','openrouter/free']}});
export const names=Object.freeze({arnold:'Нестор',leia:'Лінь Вей',bit:'Самір',noks:'Оскар',taras:'Даніель',mira:'Мая',sova:'Іво'});
export const providerOptions=Object.fromEntries(Object.entries(profiles).map(([k,v])=>[k,v.models]));
export function parseScene(raw){
 const clean=String(raw).trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
 let s;
 if(clean.startsWith('{')){try{s=JSON.parse(clean)}catch{throw Error('invalid_format')}}else{
 const rows=clean.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!rows[0]?.startsWith('TOPIC|'))throw Error('invalid_format');
 s={topic:rows.shift().slice(6).trim(),lines:rows.map(row=>{const i=row.indexOf('|');if(i<1)throw Error('invalid_format');return {role:row.slice(0,i).trim(),text:row.slice(i+1).trim()}})};
 }
  if(!s||typeof s.topic!=='string'||!s.topic.trim()||s.topic.length>100||!Array.isArray(s.lines)||s.lines.length<5||s.lines.length>9)throw Error('invalid_scene');
 if(/[ыэъё]/iu.test(s.topic)||s.lines.some(l=>typeof l?.text==='string'&&/[ыэъё]/iu.test(l.text)))throw Error('invalid_language');
 const seen=new Set(),roles=new Set(); const lines=s.lines.map(l=>{
 if(!Object.hasOwn(CAST,l?.role)||typeof l.text!=='string'||l.text.trim().length<2||l.text.length>240||seen.has(l.text.trim()))throw Error('invalid_line');
 seen.add(l.text.trim());roles.add(l.role); return {role:l.role,text:l.text.trim()};});if(roles.size<2)throw Error('invalid_cast');return {topic:s.topic.trim(),lines};
}
function promptFor(topic,prior){return [
 {role:'system',content:`Ти сценарист оригінального українського ситкому про мешканців стартап-інкубатора. Це вигадка, а не повідомлення про реальну роботу. Пиши виключно природною сучасною українською мовою: жодних російських слів, русизмів, кальок і неприродних формулювань. Використовуй справжні імена з описів ролей, а не службові ID. Персонажі:\n${Object.entries(CAST).map(([k,v])=>k+': '+v).join('\n')}\nСтвори одну причинно пов'язану сцену: конкретна ситуація, несумісні цілі, ескалація, природний поворот або наслідок. Кожна репліка відповідає на попередню, змінює хід подій. Гумор з характерів і ситуації, дружні підколи, інколи доречна лайка, без копіювання чужих реплік. Не змушуй усіх говорити: обери 2–4 персонажів і дай їм кілька реплік, щоб виникла цікава сварка, а не коло формальних звітів. Не повторюй жарти. Уникай надто довгих фраз і канцеляриту. Поверни тільки текст такого формату, без Markdown: перший рядок TOPIC|назва сцени, потім окремий рядок на репліку: arnold|текст репліки (ID кожного персонажа з переліку вище). Не використовуй символ | усередині репліки. 5–9 коротких реплік до 240 символів, мінімум два різні персонажі.`},
 {role:'user',content:`Тема: ${topic}\nКонтекст останньої сцени (лише вигадані події): ${prior||'Нова історія.'}`}
];}
export async function generateScene({topic='Нестор обіцяє інвестору демо, але забув попередити команду',prior='',provider='nvidia',model},env=process.env,fetcher=fetch){
 const cfg=profiles[provider];if(!cfg)throw Error('invalid_provider'); model=model||cfg.models[0];if(!cfg.models.includes(model))throw Error('model_not_allowlisted');
 if(typeof topic!=='string'||!topic.trim()||topic.length>400||typeof prior!=='string'||prior.length>2500)throw Error('invalid_input');
 const key=env[cfg.key];if(!key)throw Error('provider_not_configured');
 const body={model,messages:promptFor(topic,prior),max_tokens:900,temperature:0.8,stream:false};
 if(provider==='nvidia'&&model.startsWith('nvidia/nemotron-3.5-'))body.chat_template_kwargs={enable_thinking:false};
 const start=Date.now(); let response;
 try {response=await fetcher(cfg.url,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(60000)});}catch{throw Error('upstream_network');}
 if(!response.ok)throw Error('upstream_'+response.status);
 const data=await response.json();const scene=parseScene(data.choices?.[0]?.message?.content??'');return {provider,model,elapsedMs:Date.now()-start,scene};
}
