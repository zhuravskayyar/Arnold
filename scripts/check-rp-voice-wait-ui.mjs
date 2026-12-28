import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../web/inc-runtime.js',import.meta.url),'utf8');
let t=1000,cb=null,delay=0,st={enabled:true,muted:false,state:'idle',volume:.7};
const voiceButton={dataset:{},setAttribute(){}},voiceNote={},ctx={Date:{now:()=>t},voice:{getStatus:()=>st},voiceButton,voiceNote,voiceVolume:null,document:{},clearTimeout(){cb=null;},setTimeout(f,d){cb=f;delay=d;return 7;}};
vm.createContext(ctx);vm.runInContext(src.slice(src.indexOf('let voiceStatusAt='),src.indexOf('const voice=createVoicePlayback')),ctx);
ctx.setRpVoiceWaiting(undefined);assert.equal(voiceButton.dataset.audioState,'on');
ctx.setRpVoiceWaiting(t+10000+200,200);assert.equal(voiceButton.dataset.audioState,'waiting');assert.match(voiceNote.textContent,/наступної сцени/);assert.equal(delay,10005);
for(const [state,mode] of [['playing','on'],['blocked','blocked'],['loading','on'],['unsupported','text-only']]){st.state=state;ctx.renderVoiceState(st);assert.equal(voiceButton.dataset.audioState,mode);}
st.state='idle';ctx.renderVoiceState(st);assert.equal(voiceButton.dataset.audioState,'waiting');t+=10005;cb();assert.equal(voiceButton.dataset.audioState,'on');
ctx.setRpVoiceWaiting(t+90000);assert.equal(delay,15005,'bounded unknown timestamps');ctx.setRpVoiceWaiting(null);assert.equal(voiceButton.dataset.audioState,'on');assert.equal(cb,null);
ctx.setRpVoiceWaiting(t-1);assert.equal(voiceButton.dataset.audioState,'on');ctx.setRpVoiceWaiting(t+15000);st.enabled=false;ctx.renderVoiceState(st);assert.equal(voiceButton.dataset.audioState,'off');assert.equal(voiceNote.textContent,'Озвучка вимкнена');
console.log('RP voice-wait UI passes: absent metadata, bounded grace, expiration, priority, cancellation and disabled voice');
