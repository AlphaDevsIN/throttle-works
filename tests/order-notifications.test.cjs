'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const wf=require('../automation/throttle-works-step4-notifications-private.json');
const {makeNotificationPreviewer}=require('../automation/order-notifications.cjs');
test('13 synthetic event cases: exactly three notifications, ten suppressions',async()=>{
 assert.equal(wf.active,false);assert.equal(wf.nodes.length,2);
 const out=await vm.runInNewContext('(async()=>{'+wf.nodes[1].parameters.jsCode+'})()',{});assert.equal(out.length,13);
 assert.equal(out.filter(r=>r.json.outcome==='preview').length,3);
 assert.equal(out.filter(r=>r.json.outcome==='suppressed').length,10);
 for(const r of out){assert.equal(r.json.previewOnly,true);assert.equal(r.json.sendAllowed,false);if(r.json.outcome==='suppressed')assert.equal(r.json.reply,null);}
 const expected={'confirmed':'confirmed','shipped':'shipped','delivered':'delivered','same event replay':'duplicate','different event same transition':'duplicate','opted out':'identity_or_consent','no opt-in':'identity_or_consent','wrong customer':'identity_or_consent','unverified capture':'unverified_capture','unpaid':'stale_or_unpaid','stale event':'stale_or_unpaid','invalid transition':'unsupported_transition','unknown event':'unverified_event'};
 for(const r of out)assert.equal(r.json.reason,expected[r.json.scenario]);
});
test('caller cannot supply an invented event payload or bypass fail closed',async()=>{
 const p=makeNotificationPreviewer({lookup:async()=>{throw Error('secret');},claim:async()=>{throw Error('should not claim');}});
 assert.equal((await p({eventId:'FIXTURE-confirm'})).reason,'invalid_event');
 assert.equal((await p('FIXTURE-confirm')).reason,'verification_unavailable');
});
