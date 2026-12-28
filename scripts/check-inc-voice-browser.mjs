/** Optional real Chromium integration against a local, synthetic WAV fixture.
 * Nothing is downloaded or uploaded; no owner credentials or real voice text.
 * Chromium executable + playwright should be installed in the QA environment.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const moduleSource=fs.readFileSync(new URL('../web/inc-voice.js',import.meta.url));
function wav(seconds=8){const hz=8000,n=seconds*hz,b=Buffer.alloc(44+n*2);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(hz,24);b.writeUInt32LE(hz*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);return b;}
const media=wav(),requests=[];const pageText=`<!doctype html><meta charset="utf-8"><button id="enable">Enable sound</button><button id="mute">Mute</button><button id="next">Next line</button><script type="module">
import {createVoicePlayback} from '/inc-voice.js';
let start=Number(sessionStorage.getItem('test-start')||0);if(!start){start=Date.now()/1000;sessionStorage.setItem('test-start',String(start))}
const audio=new Audio();window.media=audio;window.active={b:{id:'gpt:qa-local:0',kind:'rp',roleId:'noks',text:'Local QA fixture',voiceId:'gpt:qa-local:0',voiceDurationMs:8000},start,end:start+14};
const v=createVoicePlayback({storage:localStorage,fallback:sessionStorage,audioFactory:()=>audio});window.voice=v;
document.getElementById('enable').onclick=()=>v.enable();document.getElementById('mute').onclick=()=>v.setMuted(!v.getStatus().muted);
document.getElementById('next').onclick=()=>{window.active={b:{id:'gpt:qa-local:1',kind:'rp',roleId:'noks',text:'Second fixture',voiceId:'gpt:qa-local:1',voiceDurationMs:8000},start:Date.now()/1000,end:Date.now()/1000+12};v.sync(window.active);};
setInterval(()=>v.sync(window.active),50);v.sync(window.active);
</script>`;
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');if(u.pathname==='/inc-voice.js'){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});res.end(moduleSource);return;}
 if(u.pathname.startsWith('/api/voice/')){requests.push(decodeURIComponent(u.pathname.split('/').at(-1)));if(requests.at(-1).includes('missing')){res.writeHead(404);res.end();return;}const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');if(range){const a=Number(range[1]),z=range[2]?Math.min(Number(range[2]),media.length-1):media.length-1;res.writeHead(206,{'Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Range':`bytes ${a}-${z}/${media.length}`,'Content-Length':z-a+1,'Cache-Control':'no-store'});res.end(media.subarray(a,z+1));}else{res.writeHead(200,{'Content-Type':'audio/wav','Accept-Ranges':'bytes','Content-Length':media.length,'Cache-Control':'no-store'});res.end(media);}return;}
 res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end(pageText);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
let browser;try{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=user-gesture-required']});const context=await browser.newContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(url);await page.waitForFunction(()=>window.voice);assert.equal(await page.evaluate(()=>voice.getStatus().state),'off');assert.equal(requests.length,0);
 await page.click('#enable');await page.waitForFunction(()=>voice.getStatus().state==='playing');const first=await page.evaluate(()=>({time:media.currentTime,wall:Date.now()/1000-active.start,paused:media.paused,state:voice.getStatus().state}));assert.equal(first.paused,false);assert(Math.abs(first.time-first.wall)<.6,JSON.stringify(first));
 await page.waitForTimeout(1250);await page.reload();await page.waitForFunction(()=>window.voice&&['playing','blocked'].includes(voice.getStatus().state));const reloadState=await page.evaluate(()=>voice.getStatus().state);if(reloadState==='blocked'){await page.click('#enable');await page.waitForFunction(()=>voice.getStatus().state==='playing');}
 const resumed=await page.evaluate(()=>({time:media.currentTime,wall:Date.now()/1000-active.start,paused:media.paused}));assert(resumed.time>=1,JSON.stringify(resumed));assert(Math.abs(resumed.time-resumed.wall)<.6,JSON.stringify(resumed));
 await page.click('#mute');await page.waitForFunction(()=>voice.getStatus().state==='muted'&&media.paused);await page.waitForTimeout(300);await page.click('#mute');await page.waitForFunction(()=>voice.getStatus().state==='playing');const r=await page.evaluate(()=>({time:media.currentTime,wall:Date.now()/1000-active.start}));assert(Math.abs(r.time-r.wall)<.6,JSON.stringify(r));
 await page.click('#next');await page.waitForFunction(()=>voice.getStatus().state==='playing'&&voice.getStatus().key==='rp:gpt:qa-local:1');await page.evaluate(()=>{active.end=Date.now()/1000-.01;voice.sync(active)});await page.waitForFunction(()=>media.paused&&voice.getStatus().state==='complete');
 const count=requests.length;await page.waitForTimeout(300);assert.equal(requests.length,count,'expired bubble caused repeat network requests');assert.equal(errors.length,0,errors.join('\n'));
 console.log(JSON.stringify({ok:true,first,reloadedState:reloadState,resumed,afterUnmute:r,requests,errors},null,2));await context.close();
}finally{await browser?.close();await new Promise(r=>server.close(r));}
