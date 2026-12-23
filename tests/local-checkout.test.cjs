'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Readable}=require('node:stream'),{randomUUID}=require('node:crypto');
const {createLocalCheckout}=require('../server/local-checkout.cjs');
const buyer='Synthetic checkout buyer';
const raw={requestKey:'TEST-'+randomUUID(),items:[{productId:'1',quantity:2}],customer:{name:buyer,email:'checkout-smoke@example.invalid'},shippingAddress:{name:buyer,line1:'Synthetic checkout address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'}};
function req(body=raw,overrides={}){
 const r=Readable.from([Buffer.from(JSON.stringify(body))]);Object.assign(r,{method:'POST',socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','content-type':'application/json','x-tw-preview':'synthetic_checkout'}},overrides);return r;
}
async function call(handle,request){let status,body,headers;await handle(request,{writeHead(s,h){status=s;headers=h;},end(b){body=JSON.parse(b);}});return {status,body,headers};}
test('staging guest checkout rejects external host, method, origin and invented real customer',async()=>{
 let calls=0;const handler=createLocalCheckout({submit:async()=>{calls++;throw Error('unexpected');}});
 for(const [input,status] of [[req(raw,{socket:{remoteAddress:'192.0.2.1'}}),403],[req(raw,{method:'GET'}),405],[req(raw,{headers:{host:'127.0.0.1:4173',origin:'https://example.invalid'}}),403],[req({...raw,customer:{name:'Real buyer',email:'person@example.com'}}),400],[req({...raw,totalPaise:1}),400]])assert.equal((await call(handler,input)).status,status);
 assert.equal(calls,0);
});
test('checkout returns only synthetic order receipt and identical retry status',async()=>{
 let n=0;const orderNumber='TEST-ORDER-'+randomUUID();const handler=createLocalCheckout({submit:async r=>{assert.equal(r.requestKey,raw.requestKey);return {orderNumber,totalPaise:899800,status:'draft',paymentStatus:'unpaid',replay:n++>0,secret:'not public'};}});
 const first=await call(handler,req());const replay=await call(handler,req());assert.equal(first.status,201);assert.equal(replay.status,200);assert.equal(replay.body.orderNumber,first.body.orderNumber);assert.equal(first.body.previewOnly,true);assert.equal(first.body.paymentStatus,'unpaid');assert.equal(first.body.totalPaise,899800);assert.equal(first.headers['Cache-Control'],'no-store');assert.equal(first.body.secret,undefined);
});
test('order conflict and database unavailable responses are sanitized',async()=>{
 for(const [message,code] of [['request key conflict',409],['demo product unavailable',409],['secret uri error',503]]){
  const h=createLocalCheckout({submit:async()=>{throw Error(message);}});const res=await call(h,req());assert.equal(res.status,code);assert.ok(!JSON.stringify(res.body).includes('secret uri'));
 }
});
