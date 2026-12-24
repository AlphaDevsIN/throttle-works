'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHmac,createHash}=require('node:crypto');
const {liveConfig,createLiveAdapter}=require('../server/razorpay-live.cjs');
const env={VERCEL_ENV:'production',TW_PROD_PAYMENT_ENABLED:'true',RAZORPAY_LIVE_KEY_ID:'rzp_live_FictionalKey',RAZORPAY_LIVE_KEY_SECRET:'fictional-secret',RAZORPAY_LIVE_WEBHOOK_SECRET:'fictional-webhook-secret'};
const o={synthetic:false,orderNumber:'TW-ORDER-12345678-1234-1234-1234-123456789abc',currency:'INR',totalPaise:449900,paymentProvider:'razorpay_live',status:'pending_payment',paymentStatus:'pending',priceConfirmed:true,gatewayAttemptState:'claimed',providerOrderId:'order_Fictional'};
const receipt='twlive_'+createHash('sha256').update(o.orderNumber).digest('hex').slice(0,32);
const payment={id:'pay_Fictional',order_id:o.providerOrderId,amount:o.totalPaise,currency:'INR',status:'captured',captured:true};
const providerOrder={id:o.providerOrderId,amount:o.totalPaise,currency:'INR',receipt,amount_paid:o.totalPaise,amount_due:0,status:'paid'};
const sign=(s,b)=>createHmac('sha256',s).update(b).digest('hex');
const signature=sign(env.RAZORPAY_LIVE_KEY_SECRET,o.providerOrderId+'|'+payment.id);
function fake(p=payment,r=providerOrder){
 const calls=[];
 const fetchImpl=async(url,options)=>{calls.push([url,options.method]);return {ok:true,json:async()=>options.method==='POST'?{...r,status:'created'}:url.includes('/payments/')?p:r}};
 return {calls,a:createLiveAdapter({env,fetchImpl})};
}
test('live configuration fails closed in preview, disabled, test key or matching webhook secret',()=>{
 for(const e of [{...env,VERCEL_ENV:'preview'},{...env,TW_PROD_PAYMENT_ENABLED:'false'},{...env,RAZORPAY_LIVE_KEY_ID:'rzp_test_Example'},{...env,RAZORPAY_LIVE_WEBHOOK_SECRET:env.RAZORPAY_LIVE_KEY_SECRET}])assert.throws(()=>liveConfig(e));
});
test('synthetic and unconfirmed orders rejected before any request',async()=>{
 const {a,calls}=fake();for(const bad of [{...o,synthetic:true},{...o,priceConfirmed:false},{...o,providerOrderId:undefined,gatewayAttemptState:'unknown'}])await assert.rejects(a.createOrder(bad));assert.equal(calls.length,0);
});
test('claimed attempt creates exact provider order through mock once',async()=>{
 const {a,calls}=fake();const r=await a.createOrder({...o,providerOrderId:undefined});assert.equal(r.amountPaise,o.totalPaise);assert.equal(calls.length,1);assert.equal(calls[0][1],'POST');
});
test('valid checkout signature, captured payment and paid order verified',async()=>{
 const {a,calls}=fake();const r=await a.verifyCheckoutCapture(o,{paymentId:payment.id,signature});assert.equal(r.verified,true);assert.equal(r.synthetic,false);assert.equal(calls.length,2);
});
test('invalid signature never fetches, amount mismatch and unpaid order rejected',async()=>{
 let f=fake();await assert.rejects(f.a.verifyCheckoutCapture(o,{paymentId:payment.id,signature:'0'.repeat(64)}));assert.equal(f.calls.length,0);
 for(const f of [fake({...payment,amount:1}),fake({...payment,captured:false}),fake(payment,{...providerOrder,status:'attempted'})])await assert.rejects(f.a.verifyCheckoutCapture(o,{paymentId:payment.id,signature}));
});
test('signed raw webhook verified against provider, altered body rejected',async()=>{
 const {a,calls}=fake();const rawBody=Buffer.from(JSON.stringify({event:'payment.captured',payload:{payment:{entity:payment}}}));
 const signature=sign(env.RAZORPAY_LIVE_WEBHOOK_SECRET,rawBody);assert.equal((await a.verifyWebhookCapture(o,{rawBody,signature})).verified,true);assert.equal(calls.length,2);
 await assert.rejects(a.verifyWebhookCapture(o,{rawBody:Buffer.concat([rawBody,Buffer.from(' ')]),signature}));assert.equal(calls.length,2);
});
test('provider outage never automatically retries order creation',async()=>{
 let n=0;const a=createLiveAdapter({env,fetchImpl:async()=>{n++;throw Error('mock outage')}});
 await assert.rejects(a.createOrder({...o,providerOrderId:undefined}));assert.equal(n,1);
});
 
test('webhook-only mode can verify but never creates a new provider order',async()=>{
 let calls=0;const a=createLiveAdapter({env:{...env,TW_PROD_PAYMENT_ENABLED:'false',TW_PROD_WEBHOOK_ENABLED:'true'},fetchImpl:async()=>{calls++;throw Error('unexpected')}});
 await assert.rejects(a.createOrder({...o,providerOrderId:undefined}));assert.equal(calls,0);
});