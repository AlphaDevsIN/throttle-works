'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHmac}=require('node:crypto');
const {createHandler,policyConfig,bytes}=require('../server/production-payment-http.cjs');
const ENV={VERCEL_ENV:'production',TW_PROD_DB_URI:'mongodb+srv://tw_production_app:fictional@throttleworksproduction.f5h3byg.mongodb.net/',RAZORPAY_LIVE_KEY_ID:'rzp_live_Fictional',RAZORPAY_LIVE_KEY_SECRET:'fictional-secret',RAZORPAY_LIVE_WEBHOOK_SECRET:'fictional-webhook-secret'};
const policy={approved:true,currency:'INR',shippingMode:'included',shippingPaise:0,deliveryScope:'india',taxMode:'inclusive_gst',registeredRegular:true,taxRatesConfirmed:true,invoiceReady:true,fulfilmentReady:true,catalogueApproved:true};
const request=(route,body='{}',options={})=>new Request('https://throttlearts.com/api/production-payments?route='+route,{method:'POST',headers:{'content-type':'application/json',origin:'https://throttlearts.com',...options},body});
test('not active by default in production, preview or wrong DB; no connect',async()=>{
 for(const env of [ENV,{...ENV,VERCEL_ENV:'preview',TW_PROD_PAYMENT_ENABLED:'true'},{...ENV,TW_PROD_DB_URI:'mongodb://wrong',TW_PROD_PAYMENT_ENABLED:'true'}]){
 const h=createHandler({env,connect:()=>assert.fail('connected')});assert.equal((await h(request('start'))).status,404)
 }
});
test('checkout blocked unless catalogue tax invoice and fulfilment configured',async()=>{
 const env={...ENV,TW_PROD_PAYMENT_ENABLED:'true'};const h=createHandler({env,connect:()=>assert.fail('connected')});assert.equal((await h(request('start'))).status,503);
 assert.equal(policyConfig({...env,TW_PROD_COMMERCE_POLICY:JSON.stringify({...policy,invoiceReady:false})}),null);
 assert.equal(policyConfig({...env,TW_PROD_COMMERCE_POLICY:JSON.stringify(policy)}).shippingPaise,0);
});
test('wrong origin and invalid webhook signature blocked before database access',async()=>{
 const env={...ENV,TW_PROD_PAYMENT_ENABLED:'true',TW_PROD_WEBHOOK_ENABLED:'true',TW_PROD_COMMERCE_POLICY:JSON.stringify(policy)};
 const h=createHandler({env,connect:()=>assert.fail('connected')});
 assert.equal((await h(request('start','{}',{origin:'https://wrong.invalid'}))).status,403);
 assert.equal((await h(request('webhook','{}',{'x-razorpay-signature':'0'.repeat(64)}))).status,401);
});
test('body reader preserves whitespace and refuses oversized payload',async()=>{
 const raw=' { "event": "payment.captured" } ';
 assert.deepEqual(await bytes(request('webhook',raw),100),Buffer.from(raw));
 await assert.rejects(bytes(request('start','x'.repeat(30)),20));
});
test('webhook remains independently permitted when new checkout off',async()=>{
 const raw=' {"event":"payment.captured"} ',secret=ENV.RAZORPAY_LIVE_WEBHOOK_SECRET;
 const db={databaseName:'throttleworks_production',collection:()=>({createIndex:async()=>{}})};
 let count=0;const env={...ENV,TW_PROD_WEBHOOK_ENABLED:'true'};
 const h=createHandler({env,enquiryOnly:true,connect:async()=>({db,client:{}}),adapterFactory:()=>({}),commerce:{prepare:async()=>{},webhook:async(c,d,b,s)=>{assert.equal(b.toString(),raw);count++;return 'duplicate'}}});
 assert.equal((await h(request('start'))).status,503);
 const sign=createHmac('sha256',secret).update(raw).digest('hex');assert.equal((await h(request('webhook',raw,{'x-razorpay-signature':sign}))).status,200);assert.equal(count,1);
});
 
test('public catalogue unavailable until explicit launch readiness',async()=>{const h=createHandler({env:ENV,connect:()=>assert.fail('connected')});assert.equal((await h(new Request('https://throttlearts.com/api/production-payments?route=catalogue'))).status,404)}); 
test('Vercel entry point is a web-standard fetch export; malformed relative URL fails closed',async()=>{
 const fs=require('node:fs'),path=require('node:path');assert.match(fs.readFileSync(path.join(__dirname,'../api/production-payments.mjs'),'utf8'),/export default \{fetch:routes\.createHandler\(\{connect,enquiryOnly:true\}\)\};/);
 const h=createHandler({env:ENV,connect:()=>assert.fail('connected')});assert.equal((await h({url:'/api/production-payments?route=catalogue'})).status,404);
});
test('unregistered seller requires explicitly verified state-only sale conditions',()=>{
 const local={...policy,taxMode:'no_gst_collected',registeredRegular:false,registrationEligibilityConfirmed:true,deliveryScope:'state_only',sellerState:'Telangana',allowedPostalCodes:['500001']};
 const config=p=>policyConfig({...ENV,TW_PROD_COMMERCE_POLICY:JSON.stringify(p)});
 assert.ok(config(local));for(const bad of [{...local,deliveryScope:'india'},{...local,registrationEligibilityConfirmed:false},{...local,allowedPostalCodes:[]},{...local,allowedPostalCodes:['110001']}])assert.equal(config(bad),null);
});

test('enquiry mode blocks old payment clients even when live payment env remains enabled',async()=>{
 const env={...ENV,TW_PROD_PAYMENT_ENABLED:'true',TW_PROD_WEBHOOK_ENABLED:'true',TW_PROD_COMMERCE_POLICY:JSON.stringify(policy)};
 const h=createHandler({env,enquiryOnly:true,connect:()=>assert.fail('connected'),adapterFactory:()=>assert.fail('payment adapter')});
 for(const route of ['quote','start']){
  const res=await h(request(route));assert.equal(res.status,503);assert.equal((await res.json()).error,'payments_unavailable');
 }
});
test('enquiry catalogue remains available without Razorpay keys or payment flag',async()=>{
 const env={VERCEL_ENV:'production',TW_PROD_DB_URI:ENV.TW_PROD_DB_URI,TW_PROD_COMMERCE_POLICY:JSON.stringify(policy)};
 const rows=[{productId:'1'}];
 const db={databaseName:'throttleworks_production',collection:()=>({createIndex:async()=>{},findOneAndUpdate:async()=>({attempts:1}),find:()=>({sort:()=>({limit:()=>({toArray:async()=>rows})})})})};
 const h=createHandler({env,enquiryOnly:true,connect:async()=>({db,client:{}}),adapterFactory:()=>assert.fail('payment adapter'),commerce:{prepare:async()=>{},publicCatalogue:(r,p)=>{assert.equal(r,rows);assert.equal(p.currency,'INR');return r}}});
 const res=await h(new Request('https://throttlearts.com/api/production-payments?route=catalogue'));assert.equal(res.status,200);assert.deepEqual((await res.json()).products,rows);
});
