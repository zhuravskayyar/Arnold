import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {conferenceView} from '../web/inc-conference.js';
const source=fs.readFileSync(new URL('../web/inc-runtime.js',import.meta.url),'utf8'),html=fs.readFileSync(new URL('../web/incubator.html',import.meta.url),'utf8');
class Element{
 constructor(tag,txt){this.tagName=tag;this.textContent=txt||'';this.dataset={};this.children=[];this.parent=null;this.attributes={};this.scrollTop=0;this.clientHeight=90;this.hidden=false;}
 get scrollHeight(){return this.children.length*100;}setAttribute(k,v){this.attributes[k]=v;}append(...xs){for(const x of xs)this.insertBefore(x,null);}
 insertBefore(x,sibling){x.remove();this.children.splice(sibling?this.children.indexOf(sibling):this.children.length,0,x);x.parent=this;}
 replaceChildren(...xs){[...this.children].forEach(x=>x.remove());this.append(...xs);}remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}}
}
const ids={};for(const match of html.matchAll(/id="([^"]+)"/g))ids[match[1]]=new Element('div');
const at='2026-03-16T00:00:02Z',state={connected:true,jobs:[{id:'one',role:'arnold',status:'running',title:'Жива перевірка конференції',updatedAt:at},{id:'old',role:'bit',status:'done',title:'Інша задача'}],workers:[{role:'mira',jobId:'one',status:'running',stage:'review',updatedAt:at}],messages:[{id:'x',role:'bit',jobId:'old',text:'Чужа тема',at,stage:'work'},{id:'a',role:'noks',jobId:'one',text:'Питання зі сцени.',at,stage:'meeting'}]};
const ctx={netState:state,conferenceView,cast:{arnold:['Нестор','продюсер'],mira:['Мая','Дизайн'],noks:['Оскар','Інфраструктура'],bit:['Самір','Бекенд']},names:{done:'Завершено',running:'У роботі'},$:id=>{assert(ids[id],id);return ids[id];},inc:ids.inc,node:(tag,text)=>new Element(tag,text)};
vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf("let confPick="),source.indexOf('let retryTimer')),ctx);
ctx.renderWork();assert.equal(ids['conf-mode'].textContent,'● Наживо');assert.equal(ids['conf-title'].textContent,state.jobs[0].title);assert.equal(ids['conf-log'].children.length,1);const first=ids['conf-log'].children[0];
assert(ids['conf-roster'].children.some(e=>e.dataset.active==='true'&&e.textContent.startsWith('Мая')));assert(!ids['conf-roster'].children.some(e=>e.textContent.startsWith('Самір')));
state.messages.unshift({id:'b',jobId:'one',role:'mira',text:'Відповідь <b>текстом</b>',at,stage:'review'});ctx.renderWork();assert.equal(ids['conf-log'].children.length,2);assert.equal(first,ids['conf-log'].children[0]);assert.equal(ids['conf-log'].children[1].children[2].textContent,'Відповідь <b>текстом</b>');assert.equal(ids['conf-log'].children[1].children[2].children.length,0);
ctx.renderWork();assert.equal(ids['conf-log'].children.length,2);state.connected=false;ctx.renderWork();assert.equal(ids['conf-mode'].textContent,'Без зв’язку');assert(!ids['conf-roster'].children.some(e=>e.dataset.active==='true'));
state.connected=true;ids.jobs.children[1].onclick();assert.equal(ids['conf-mode'].textContent,'Архів наради');assert.equal(ids['conf-log'].children.length,1);assert.equal(ids['conf-log'].children[0].children[2].textContent,'Чужа тема');
ids.jobs.children[0].onclick();state.messages=[];state.workers=[];ctx.renderWork();assert.equal(ids['conf-empty'].hidden,false);assert.equal(ids['conf-empty'].textContent,'Чекаємо на перший робочий звіт.');assert.equal(ids['conf-roster'].children.length,0);
console.log('Conference DOM: live, actual participants, archive, isolated turn, safe literal text, incremental node retention, duplicate polling, offline and empty state passed');
