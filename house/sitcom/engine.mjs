// Standalone fictional sitcom generator. Never accesses the original HQ's DB.
export const CAST = Object.freeze({arnold:'Нестор — господар інкубатора, самовпевнений, щедрий на обіцянки',leia:'Лінь Вей — винахідливий експериментатор, іронічний і практичний',bit:'Самір — енергійний інтегратор, балакучий, намагається домовитися',noks:'Оскар — сухий саркастичний інженер, скептик',taras:'Даніель — аналітичний програміст, прискіпливий до логіки',mira:'Мая — дизайнерка, помічає невідповідності, дотепна стримано',sova:'Іво — тестувальник, прямий, любить доводити твердження фактами'});
const profiles=Object.freeze({
 nvidia:{url:'https://integrate.api.nvidia.com/v1/chat/completions',key:'NVIDIA_API_KEYS',models:['nvidia/nemotron-3.5-lightning-30b-a3b']},
 openrouter:{url:'https://openrouter.ai/api/v1/chat/completions',key:'OPENROUTER_API_KEYS',models:['liquid/lfm-3-1.7b:free','nvidia/nemotron-3.5-lightning:free']}
});
const locations=['ground','kitchen','yard','garage'];
export const names=Object.freeze({arnold:'Нестор',leia:'Лінь Вей',bit:'Самір',noks:'Оскар',taras:'Даніель',mira:'Мая',sova:'Іво'});
export const providerOptions=Object.fromEntries(Object.entries(profiles).map(([k,v])=>[k,v.models]));
export function parseScene(raw){
 const clean=String(raw).trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
 let s;
 if(clean.startsWith('{')){try{s=JSON.parse(clean)}catch{throw Error('invalid_format')}}else{
 const rows=clean.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!rows[0]?.startsWith('TOPIC|'))throw Error('invalid_format');
 const topic=rows.shift().slice(6).trim();const location=rows[0]?.startsWith('PLACE|')?rows.shift().slice(6).trim():'ground';s={topic,location,lines:rows.map(row=>{const i=row.indexOf('|');if(i<1)throw Error('invalid_format');return {role:row.slice(0,i).trim(),text:row.slice(i+1).trim()}})};
 }
  if(!s||typeof s.topic!=='string'||!s.topic.trim()||s.topic.length>100||!Array.isArray(s.lines)||s.lines.length<5||s.lines.length>9)throw Error('invalid_scene');
 if(!/[а-яіїєґ]/iu.test(s.topic)||/[ыэъё]/iu.test(s.topic)||s.lines.some(l=>typeof l?.text==='string'&&(/[ыэъё]/iu.test(l.text)||((l.text.match(/[a-z]{3,}/gi)||[]).length>4))))throw Error('invalid_language');
 const seen=new Set(),roles=new Set(); const lines=s.lines.map(l=>{
 if(!Object.hasOwn(CAST,l?.role)||typeof l.text!=='string'||l.text.trim().length<2||l.text.length>240||seen.has(l.text.trim()))throw Error('invalid_line');
 seen.add(l.text.trim());roles.add(l.role); return {role:l.role,text:l.text.trim()};});if(roles.size<2)throw Error('invalid_cast');return {topic:s.topic.trim(),location:locations.includes(s.location)?s.location:'ground',lines};
}
function promptFor(topic,prior){return [
 {role:'system',content:`Ти український сценарист ситкому. Герої:\n${Object.entries(CAST).map(([k,v])=>k+': '+v).join('\n')}\nНапиши рівно 6 коротких реплік (кожна до 120 символів), живою українською без іншомовних фраз. Обери 2–4 героїв. Кожна репліка реагує на попередню, конфлікт наростає; остання — дотепний поворот чи нова проблема. Продовжуй попередні події, не повторюй жарти. Рівно 8 рядків, без пояснень і Markdown. Перший: TOPIC|українська назва. Другий: PLACE|ground (або kitchen, yard, garage). Наступні 6 рядків: ID_героя|репліка. Використовуй лише ID з переліку. Не використовуй | у самій репліці.`},
 {role:'user',content:`Тема: ${topic}\nПопередні події: ${prior||'Нова історія.'}`}
];}
function pool(env,name){try{const a=JSON.parse(env[name]||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'&&x.length>10):[]}catch{return []}}
export async function generateScene({topic='Нестор обіцяє інвестору демо, але забув попередити команду',prior='',provider='auto'}={},env=process.env,fetcher=fetch){
 if(!['auto','nvidia','openrouter'].includes(provider)||typeof topic!=='string'||!topic.trim()||topic.length>400||typeof prior!=='string'||prior.length>2500)throw Error('invalid_input');
 const start=Date.now(),providers=provider==='auto'?['nvidia','openrouter']:[provider];let last='provider_not_configured';
 for(const name of providers){
  const cfg=profiles[name],keys=pool(env,cfg.key);if(!keys.length)continue;
  // A rejected credential can be replaced; a rate limit is respected by
  // switching providers or returning an error, never hammering other keys.
  const model=cfg.models[0];
  const body={model,messages:promptFor(topic,prior),max_tokens:750,temperature:.72,stream:false};
  if(name==='nvidia')body.chat_template_kwargs={enable_thinking:false};
  for(const key of keys.slice(0,3)){
    let response;try {response=await fetcher(cfg.url,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(name==='nvidia'?35000:17000)});}catch{last='upstream_network';break;}
    if(!response.ok){last='upstream_'+response.status;if([401,403].includes(response.status))continue;break;}
    try {const data=await response.json();const scene=parseScene(data.choices?.[0]?.message?.content??'');return {provider:name,model,elapsedMs:Date.now()-start,scene};}
    catch(e){last='upstream_invalid_scene';break;}
  }
 }
 throw Error(last);
}
