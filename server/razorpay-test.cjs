'use strict';
// Razorpay sandbox transport and verification only. No HTTP routes, live keys,
// automatic money movement or production database mutations are enabled here.
const {createHash,createHmac,timingSafeEqual}=require('node:crypto');
const API='https://api.razorpay.com/v1';
const TEST_ORDER=/^TEST-ORDER-[a-f0-9-]{36}$/i;
const providerId=(value,prefix)=>typeof value==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9]{1,80}$').test(value);
function reject(message){throw new Error(message);}
function money(value){return Number.isSafeInteger(value)&&value>0&&value<=1000000000;}
function assertStagingOrder(order){
 if(!order||order.synthetic!==true||!TEST_ORDER.test(order.orderNumber||'')||order.currency!=='INR'||!money(order.totalPaise)||!['draft','pending_payment'].includes(order.status)||!['unpaid','pending'].includes(order.paymentStatus))reject('synthetic unpaid order required');
}
function sandboxConfig(env=process.env){
 if(env.VERCEL_ENV==='production'||env.TW_RAZORPAY_MODE!=='test'||!/^rzp_test_[A-Za-z0-9]+$/.test(env.RAZORPAY_TEST_KEY_ID||'')||typeof env.RAZORPAY_TEST_KEY_SECRET!=='string'||env.RAZORPAY_TEST_KEY_SECRET.length<8)reject('Razorpay sandbox configuration required');
 return {configMode:'test',keyId:env.RAZORPAY_TEST_KEY_ID,keySecret:env.RAZORPAY_TEST_KEY_SECRET};
}
function hashMatches(secret,payload,signature){
 if(typeof secret!=='string'||secret.length<8||typeof signature!=='string'||! /^[a-f0-9]{64}$/i.test(signature))return false;
 const expected=createHmac('sha256',secret).update(payload).digest(),actual=Buffer.from(signature,'hex');
 return timingSafeEqual(expected,actual);
}
function verifyCheckoutSignature(secret,storedOrderId,paymentId,signature){
 return providerId(storedOrderId,'order')&&providerId(paymentId,'pay')&&hashMatches(secret,storedOrderId+'|'+paymentId,signature);
}
function verifyWebhookSignature(secret,rawBody,signature){
 return Buffer.isBuffer(rawBody)&&rawBody.length>0&&rawBody.length<=65536&&hashMatches(secret,rawBody,signature);
}
function receiptFor(orderNumber){return 'twtest_'+createHash('sha256').update(orderNumber).digest('hex').slice(0,32);}
function sandboxOrderPayload(order){
 assertStagingOrder(order);
 if(order.providerOrderId)reject('provider order already linked');
 return {amount:order.totalPaise,currency:'INR',receipt:receiptFor(order.orderNumber)};
}
function assertOrderResponse(order,payload,response){
 if(!response||!providerId(response.id,'order')||response.amount!==order.totalPaise||response.currency!=='INR'||response.receipt!==payload.receipt||response.status!=='created')reject('provider order mismatch');
 return {providerOrderId:response.id,amountPaise:response.amount,currency:response.currency,receipt:response.receipt};
}
function assertCapturedPayment(order,payment){
 assertStagingOrder(order);
 if(order.paymentProvider!=='razorpay_test'||!providerId(order.providerOrderId,'order')||!payment||!providerId(payment.id,'pay')||payment.order_id!==order.providerOrderId||payment.amount!==order.totalPaise||payment.currency!==order.currency||payment.status!=='captured'||payment.captured!==true)reject('verified provider capture mismatch');
 return {provider:'razorpay_test',providerOrderId:order.providerOrderId,providerPaymentId:payment.id,amountPaise:payment.amount,currency:payment.currency,synthetic:true,verified:true};
}
function createSandboxAdapter({env=process.env,fetchImpl=globalThis.fetch}={}){
 const config=sandboxConfig(env),authorization='Basic '+Buffer.from(config.keyId+':'+config.keySecret).toString('base64');
 async function request(path,method,body){
  const options={method,headers:{Authorization:authorization,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)};
  if(body){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
  let res;
  try{res=await fetchImpl(API+path,options);}catch{reject('Razorpay sandbox unavailable; reconcile before retry');}
  if(!res.ok)reject('Razorpay sandbox request failed; reconcile before retry');
  try{return await res.json();}catch{reject('Invalid Razorpay sandbox response');}
 }
 return {
  publicKeyId:config.keyId,
  async createOrder(order){
   const payload=sandboxOrderPayload(order);
   // Do not retry this POST automatically. Persist/reconcile the receipt before another attempt.
   return assertOrderResponse(order,payload,await request('/orders','POST',payload));
  },
  async verifyCheckoutCapture(order,{paymentId,signature}){
   assertStagingOrder(order);
   if(!verifyCheckoutSignature(config.keySecret,order.providerOrderId,paymentId,signature))reject('invalid checkout signature');
   const payment=await request('/payments/'+paymentId,'GET');
   if(payment.id!==paymentId)reject('provider payment identity mismatch');
   return assertCapturedPayment(order,payment);
  },
  async verifyFailedPayment(order,paymentId){
   assertStagingOrder(order);
   if(order.paymentProvider!=='razorpay_test'||!providerId(order.providerOrderId,'order')||!providerId(paymentId,'pay'))reject('invalid failure reference');
   const p=await request('/payments/'+paymentId,'GET');
   if(p.id!==paymentId||p.order_id!==order.providerOrderId||p.amount!==order.totalPaise||p.currency!==order.currency||p.status!=='failed'||p.captured!==false)reject('provider failure not verified');
   return true;
  },
  async verifyWebhookCapture(order,{rawBody,signature,webhookSecret}){
   assertStagingOrder(order);
   if(!verifyWebhookSignature(webhookSecret,rawBody,signature))reject('invalid webhook signature');
   let event;try{event=JSON.parse(rawBody.toString('utf8'));}catch{reject('invalid webhook payload');}
   if(event?.event!=='payment.captured')reject('unsupported webhook event');
   const p=event?.payload?.payment?.entity;
   assertCapturedPayment(order,p);
   const payment=await request('/payments/'+p.id,'GET');
   if(payment.id!==p.id)reject('provider payment identity mismatch');
   return assertCapturedPayment(order,payment);
  }
 };
}
module.exports={sandboxConfig,verifyCheckoutSignature,verifyWebhookSignature,sandboxOrderPayload,assertCapturedPayment,createSandboxAdapter};
