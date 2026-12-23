'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {allowed}=require('../api/razorpay-test.js');
const {checkoutInput}=require('../server/razorpay-checkout.cjs');
const {normalizeCheckout}=require('../server/checkout.cjs');
const {assertCapture}=require('../server/payment-audit.cjs');
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feature/storefront-pages',TW_RAZORPAY_MODE:'test',VERCEL_URL:'example.vercel.app'};
const h={host:'example.vercel.app',origin:'https://example.vercel.app','x-tw-preview':'razorpay_sandbox'};
test('hosted payment test is exact preview branch & origin only',()=>{
 assert.equal(allowed(env,h),true);for(const patch of [{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'},{TW_RAZORPAY_MODE:'live'}])assert.equal(allowed({...env,...patch},h),false);
 for(const patch of [{host:'custom-domain.com'},{origin:'https://attacker.test'},{'x-tw-preview':'synthetic_checkout'}])assert.equal(allowed(env,{...h,...patch}),false);
});
test('sandbox checkout uses fictional fixed buyer and server catalog input',()=>{const q=normalizeCheckout(checkoutInput('TEST-00000000-0000-4000-8000-000000000001','1',1));assert.equal(q.customer.email,'checkout-smoke@example.invalid');assert.equal(q.items[0].productId,'1');});
test('Razorpay payment audit accepts only matching verified synthetic provider',()=>{
 const o={_id:'1',synthetic:true,paymentProvider:'razorpay_test',providerOrderId:'order_Rzp1',status:'pending_payment',paymentStatus:'pending',totalPaise:1500,currency:'INR'};
 const e={provider:'razorpay_test',eventId:'checkout:pay_Rzp1',providerOrderId:'order_Rzp1',providerPaymentId:'pay_Rzp1',orderId:'1',eventType:'captured',amountPaise:1500,currency:'INR',verified:true,synthetic:true};
 assert.equal(assertCapture(o,e),true);assert.throws(()=>assertCapture(o,{...e,provider:'test'}));assert.throws(()=>assertCapture(o,{...e,amountPaise:1}));assert.throws(()=>assertCapture(o,{...e,verified:false}));assert.throws(()=>assertCapture(o,{...e,synthetic:false}));
});