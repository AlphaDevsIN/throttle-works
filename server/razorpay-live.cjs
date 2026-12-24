'use strict';
// Isolated live gateway transport. No public route and no automatic activation.
const {createHash}=require('node:crypto');
const {verifyCheckoutSignature,verifyWebhookSignature}=require('./razorpay-test.cjs');
const id=(s,p)=>typeof s==='string'&&new RegExp('^'+p+'_[A-Za-z0-9]{1,80}$').test(s);
const money=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000000;
const fail=m=>{throw Error(m)};
function liveConfig(env){
 if(env.VERCEL_ENV!=='production'||(env.TW_PROD_PAYMENT_ENABLED!=='true'&&env.TW_PROD_WEBHOOK_ENABLED!=='true')||
 !/^rzp_live_[A-Za-z0-9]+$/.test(env.RAZORPAY_LIVE_KEY_ID||'')||
 typeof env.RAZORPAY_LIVE_KEY_SECRET!=='string'||env.RAZORPAY_LIVE_KEY_SECRET.length<8||
 typeof env.RAZORPAY_LIVE_WEBHOOK_SECRET!=='string'||env.RAZORPAY_LIVE_WEBHOOK_SECRET.length<16||
 env.RAZORPAY_LIVE_WEBHOOK_SECRET===env.RAZORPAY_LIVE_KEY_SECRET)fail('live gateway not configured');
 return {keyId:env.RAZORPAY_LIVE_KEY_ID,keySecret:env.RAZORPAY_LIVE_KEY_SECRET,webhookSecret:env.RAZORPAY_LIVE_WEBHOOK_SECRET};
}
function assertLiveOrder(o){
 if(!o||o.synthetic!==false||!/^TW-ORDER-[a-f0-9-]{36}$/i.test(o.orderNumber||'')||
 o.currency!=='INR'||!money(o.totalPaise)||o.paymentProvider!=='razorpay_live'||
 !['pending_payment','draft'].includes(o.status)||!['unpaid','pending'].includes(o.paymentStatus)||
 o.priceConfirmed!==true)fail('confirmed production unpaid order required');
}
const receipt=o=>'twlive_'+createHash('sha256').update(o.orderNumber).digest('hex').slice(0,32);
function adapter({env=process.env,fetchImpl=globalThis.fetch}={}){
 const c=liveConfig(env);
 const Authorization='Basic '+Buffer.from(c.keyId+':'+c.keySecret).toString('base64');
 async function request(path,method='GET',payload){
  const options={method,headers:{Authorization,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)};
  if(payload){options.headers['Content-Type']='application/json';options.body=JSON.stringify(payload)}
  let response;
  try{response=await fetchImpl('https://api.razorpay.com/v1'+path,options)}catch{fail('provider unavailable; reconcile before retry')}
  if(!response.ok)fail('provider request failed; reconcile before retry');
  try{return await response.json()}catch{fail('invalid provider response')}
 }
 async function verifyCapture(o,paymentId){
  assertLiveOrder(o);
  if(!id(o.providerOrderId,'order')||!id(paymentId,'pay'))fail('invalid payment reference');
  const p=await request('/payments/'+paymentId);
  if(p.id!==paymentId||p.order_id!==o.providerOrderId||p.amount!==o.totalPaise||p.currency!==o.currency||p.status!=='captured'||p.captured!==true)fail('capture mismatch');
  const r=await request('/orders/'+o.providerOrderId);
  if(r.id!==o.providerOrderId||r.currency!==o.currency||r.amount!==o.totalPaise||r.amount_paid!==o.totalPaise||r.amount_due!==0||r.status!=='paid'||r.receipt!==receipt(o))fail('provider order not paid');
  return {verified:true,synthetic:false,provider:'razorpay_live',providerOrderId:r.id,providerPaymentId:p.id,amountPaise:p.amount,currency:p.currency};
 }
 return {
  publicKeyId:c.keyId,
  async createOrder(o){
   if(env.TW_PROD_PAYMENT_ENABLED!=='true')fail('new checkout disabled');
   assertLiveOrder(o);
   // Caller must atomically claim and persist this attempt before calling us.
   if(o.providerOrderId||o.gatewayAttemptState!=='claimed')fail('persisted gateway attempt required');
   const payload={amount:o.totalPaise,currency:o.currency,receipt:receipt(o)};
   const r=await request('/orders','POST',payload);
   if(!id(r.id,'order')||r.amount!==payload.amount||r.currency!==payload.currency||r.receipt!==payload.receipt||r.status!=='created')fail('provider order mismatch');
   return {providerOrderId:r.id,amountPaise:r.amount,currency:r.currency,receipt:r.receipt};
  },
  async verifyCheckoutCapture(o,{paymentId,signature}){
   assertLiveOrder(o);
   if(!verifyCheckoutSignature(c.keySecret,o.providerOrderId,paymentId,signature))fail('invalid checkout signature');
   return verifyCapture(o,paymentId);
  },
  async verifyWebhookCapture(o,{rawBody,signature}){
   assertLiveOrder(o);
   if(!verifyWebhookSignature(c.webhookSecret,rawBody,signature))fail('invalid webhook signature');
   let e;try{e=JSON.parse(rawBody.toString('utf8'))}catch{fail('invalid webhook payload')}
   const p=e?.payload?.payment?.entity;
   if(!['payment.captured','order.paid'].includes(e?.event)||!p||p.order_id!==o.providerOrderId||p.amount!==o.totalPaise||p.currency!==o.currency||p.captured!==true||p.status!=='captured')fail('webhook capture mismatch');
   return verifyCapture(o,p.id);
  }
 };
}
module.exports={liveConfig,assertLiveOrder,createLiveAdapter:adapter};
