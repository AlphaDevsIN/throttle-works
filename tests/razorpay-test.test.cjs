'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto');
const {sandboxConfig,verifyCheckoutSignature,verifyWebhookSignature,sandboxOrderPayload,assertCapturedPayment,createSandboxAdapter}=require('../server/razorpay-test.cjs');
const env={VERCEL_ENV:'preview',TW_RAZORPAY_MODE:'test',RAZORPAY_TEST_KEY_ID:'rzp_test_ExampleOnly',RAZORPAY_TEST_KEY_SECRET:'fake-secret-for-unit-tests'};
const order={orderNumber:'TEST-ORDER-00000000-0000-4000-8000-000000000001',synthetic:true,currency:'INR',totalPaise:449900,status:'draft',paymentStatus:'unpaid'};
const pending={...order,status:'pending_payment',paymentProvider:'razorpay_test',providerOrderId:'order_Test123'};
const captured={id:'pay_Test123',order_id:'order_Test123',amount:449900,currency:'INR',status:'captured',captured:true};
const signature=(secret,payload)=>createHmac('sha256',secret).update(payload).digest('hex');
test('refuses production, live keys and unconfigured sandbox',()=>{
 assert.throws(()=>sandboxConfig({...env,VERCEL_ENV:'production'}));
 assert.throws(()=>sandboxConfig({...env,RAZORPAY_TEST_KEY_ID:'rzp_live_ExampleOnly'}));
 assert.throws(()=>sandboxConfig({...env,TW_RAZORPAY_MODE:'off'}));
});
test('only synthetic unpaid server-order amounts can create a gateway order',()=>{
 const body=sandboxOrderPayload(order);assert.equal(body.amount,449900);assert.equal(body.currency,'INR');assert.ok(body.receipt.length<=40);assert.equal(sandboxOrderPayload(order).receipt,body.receipt);
 for(const invalid of [{...order,synthetic:false},{...order,totalPaise:0},{...order,currency:'USD'},{...order,status:'cancelled'},pending])assert.throws(()=>sandboxOrderPayload(invalid));
});
test('checkout signature binds the stored provider order and payment reference',()=>{
 const sig=signature(env.RAZORPAY_TEST_KEY_SECRET,'order_Test123|pay_Test123');
 assert.equal(verifyCheckoutSignature(env.RAZORPAY_TEST_KEY_SECRET,'order_Test123','pay_Test123',sig),true);
 assert.equal(verifyCheckoutSignature(env.RAZORPAY_TEST_KEY_SECRET,'order_Other','pay_Test123',sig),false);
 assert.equal(verifyCheckoutSignature(env.RAZORPAY_TEST_KEY_SECRET,'order_Test123','pay_Test123','invalid'),false);
});
test('webhook signature authenticates exact raw bytes',()=>{
 const raw=Buffer.from('{"event":"payment.captured"}'),sig=signature('mock-webhook-secret',raw);
 assert.equal(verifyWebhookSignature('mock-webhook-secret',raw,sig),true);
 assert.equal(verifyWebhookSignature('mock-webhook-secret',Buffer.from(raw.toString()+' '),sig),false);
 assert.equal(verifyWebhookSignature('mock-webhook-secret',raw.toString(),sig),false);
});
test('cannot recognize authorized, wrong amount, currency, order or non-test capture',()=>{
 assert.equal(assertCapturedPayment(pending,captured).providerPaymentId,'pay_Test123');
 for(const invalid of [{...captured,amount:1},{...captured,currency:'USD'},{...captured,order_id:'order_Other'},{...captured,status:'authorized',captured:false}])assert.throws(()=>assertCapturedPayment(pending,invalid));
 assert.throws(()=>assertCapturedPayment({...pending,paymentProvider:'test'},captured));
});
test('adapter creates server order, rejects mismatched response, and does not automatically retry',async()=>{
 let calls=0;const adapter=createSandboxAdapter({env,fetchImpl:async(url,opts)=>{
  calls++;assert.equal(url,'https://api.razorpay.com/v1/orders');assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.equal(JSON.parse(opts.body).amount,order.totalPaise);
  return {ok:true,json:async()=>({...JSON.parse(opts.body),id:'order_Test123',status:'created'})};
 }});
 assert.equal((await adapter.createOrder(order)).providerOrderId,'order_Test123');assert.equal(calls,1);
 const bad=createSandboxAdapter({env,fetchImpl:async()=>({ok:true,json:async()=>({id:'order_Test123',amount:1})})});
 await assert.rejects(bad.createOrder(order),/mismatch/);
 const unavailable=createSandboxAdapter({env,fetchImpl:async()=>{calls++;throw Error('network');}});
 await assert.rejects(unavailable.createOrder(order),/reconcile/);assert.equal(calls,2);
});
test('checkout verifies provider capture via server fetch only after a valid signature',async()=>{
 let calls=0;const a=createSandboxAdapter({env,fetchImpl:async(url,opts)=>{calls++;assert.equal(url,'https://api.razorpay.com/v1/payments/pay_Test123');assert.equal(opts.method,'GET');return {ok:true,json:async()=>captured};}});
 await assert.rejects(a.verifyCheckoutCapture(pending,{paymentId:'pay_Test123',signature:'bad'}),/invalid checkout signature/);assert.equal(calls,0);
 const sig=signature(env.RAZORPAY_TEST_KEY_SECRET,'order_Test123|pay_Test123');assert.equal((await a.verifyCheckoutCapture(pending,{paymentId:'pay_Test123',signature:sig})).verified,true);assert.equal(calls,1);
});
test('signed payment.captured webhook requires a matching captured payment from Razorpay API',async()=>{
 const secret='mock-webhook-secret',raw=Buffer.from(JSON.stringify({event:'payment.captured',payload:{payment:{entity:captured}}})),sig=signature(secret,raw);
 const a=createSandboxAdapter({env,fetchImpl:async()=>({ok:true,json:async()=>captured})});
 assert.equal((await a.verifyWebhookCapture(pending,{rawBody:raw,signature:sig,webhookSecret:secret})).providerOrderId,pending.providerOrderId);
 await assert.rejects(a.verifyWebhookCapture(pending,{rawBody:raw,signature:'bad',webhookSecret:secret}),/invalid webhook signature/);
 const authorized=createSandboxAdapter({env,fetchImpl:async()=>({ok:true,json:async()=>({...captured,status:'authorized',captured:false})})});
 await assert.rejects(authorized.verifyWebhookCapture(pending,{rawBody:raw,signature:sig,webhookSecret:secret}),/mismatch/);
});

test('failed payment must be a matching provider-verified failed sandbox payment',async()=>{
 const failed={...captured,status:'failed',captured:false};
 const make=p=>createSandboxAdapter({env,fetchImpl:async()=>({ok:true,json:async()=>p})});
 assert.equal(await make(failed).verifyFailedPayment(pending,'pay_Test123'),true);
 for(const invalid of [{...failed,order_id:'order_Other'},{...failed,amount:1},{...failed,currency:'USD'},captured])await assert.rejects(make(invalid).verifyFailedPayment(pending,'pay_Test123'),/not verified/);
});
