import assert from 'node:assert/strict';
import {createDialogueLedger} from '../web/inc-dialogue-state.js';
const t0=Date.parse('2026-03-16T00:00:00Z');let t=t0;
const now=()=>t;const base={id:'w1',jobId:'job',roleId:'bit',kind:'work',text:'Справжній звіт.',at:new Date(t0).toISOString(),holdSeconds:3};
const row={id:'w1',jobId:'job',role:'bit',text:base.text,at:base.at,voiceState:'pending',voiceWaitUntil:t0+12000};
const ready={...row,voiceState:'ready',voiceId:'work:w1',voiceDurationMs:5000};
const ledger=()=>createDialogueLedger({now});
const advance=x=>x.advance(s=>s.length,{waitForVoice:true});
const add=(x,b=base,m=row)=>{assert(x.record(b));assert(x.enqueue(b));x.refreshWorkVoice([m],t);};
{
 const x=ledger();add(x,{...base});assert.equal(x.history.length,1);assert.equal(x.pending.length,1);assert.equal(advance(x),null);assert(x.awaitingWorkVoice);
 t+=4000;x.refreshWorkVoice([{...ready,jobId:'wrong'}],t);assert.equal(advance(x),null);assert(!x.pending[0].b.voiceId);
 x.refreshWorkVoice([{...ready,text:'Інша репліка'}],t);assert.equal(advance(x),null);
 x.refreshWorkVoice([{...ready,role:'mira'}],t);assert.equal(advance(x),null);
 x.refreshWorkVoice([ready],t);const a=advance(x);assert(!x.awaitingWorkVoice);assert.equal(a.b.voiceId,'work:w1');assert.equal(a.start,t/1000);assert(a.end-a.start>=5.5);assert(!x.enqueue(base));
}
{
 t=t0;const x=ledger();add(x,{...base});assert.equal(advance(x),null);
 t+=1000;x.refreshWorkVoice([row],t);assert.equal(x.pending[0].b.voiceWaitLocalUntil,t0+12000);t=t0+12001;
 const a=advance(x);assert(a.b.voiceWaitExpired);assert.equal(a.b.voiceId,undefined);x.refreshWorkVoice([ready],t);assert(!x.active.b.voiceId,'active expired line must not get replayed by queued metadata refresh');
}
{
 t=t0;const x=ledger();add(x,{...base});t+=5000;x.refreshWorkVoice([{...row,voiceState:'unavailable'}],t);assert(advance(x).b.voiceWaitExpired,'explicit unavailable releases wait without replay');
}
{
 t=t0;const x=ledger();assert(x.enqueue({...base}));assert(advance(x),'legacy report never waits without explicit marker');
 const y=ledger();add(y,{...base});assert(y.advance(s=>s.length,{waitForVoice:false}),'sound off never waits');
}
{
 t=t0;const storage={v:null,getItem(){return this.v},setItem(k,v){this.v=v}};let x=createDialogueLedger({now,storage});add(x,{...base});assert.equal(advance(x),null);x.save(null);
 t+=9000;x=createDialogueLedger({now,storage});x.reconcileWork(['job']);x.refreshWorkVoice([row],t);assert.equal(advance(x),null);t+=3100;assert(advance(x).b.voiceWaitExpired,'reload must not extend 12s');
}
{
 t=t0;const x=ledger();const final={...base,id:'done1',jobId:'done',final:true};assert(x.enqueue(final));x.reconcileWork([],['done']);assert.equal(advance(x).b.id,'done1');
}
{
 // Server and local wall clocks can differ substantially; the 12s budget
 // comes from office now, then uses a monotonic local clock.
 t=t0+3600000;let mono=100;const x=createDialogueLedger({now,monotonicNow:()=>mono});
 const b={...base,at:new Date(t).toISOString()};assert(x.enqueue(b));
 x.refreshWorkVoice([row],t0);assert.equal(advance(x),null);
 mono+=5000;t-=60000;x.refreshWorkVoice([row],t0+5000);assert.equal(advance(x),null);
 mono+=7001;assert(advance(x).b.voiceWaitExpired,'wall clock rewind must not extend waiting');
}
console.log('PASS work voice wait: immediate transcript, late same-id metadata, strict identity, bounded deadline, legacy/disabled bypass, reload, fresh terminal report');
