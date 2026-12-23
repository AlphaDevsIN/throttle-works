'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createSyntheticCheckout,quoteDraft}=require('../server/checkout.cjs');
const {applyTestCapture}=require('../server/payment-audit.cjs');
const {changeStatus,allowedNext}=require('../server/admin-orders.cjs');
const {randomUUID}=require('node:crypto');
const clone=structuredClone;
const stock=(productId='1',n=3)=>({productId,name:'Synthetic '+productId,stockQuantity:n,inventoryMode:'stocked',synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false,currency:'INR',pricePaise:19900});
const request=(quantity=2,productId='1')=>{const name='Synthetic checkout buyer';return {requestKey:'TEST-'+randomUUID(),items:[{productId,quantity}],customer:{name,email:'checkout-smoke@example.invalid'},shippingAddress:{name,line1:'Synthetic checkout address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'}};};
// Deterministic in-memory transaction model: concurrent transactions serialize;
// mutation failures roll back all writes. This tests control flow, conditional
// filters, idempotence and atomicity expectations, not a live MongoDB driver.
function fixture(products=[stock()]){
 let data={products:clone(products),orders:[],customers:[],payment_events:[],order_audit:[]},queue=Promise.resolve(),id=0;
 let failCollection=null,failProduct=null;
 const operations=[];
 function matches(doc,filter){return Object.entries(filter).every(([k,v])=>{
  if(v instanceof RegExp)return v.test(doc[k]||'');
  if(v&&typeof v==='object'&&'$in' in v)return v.$in.includes(doc[k]);
  if(v&&typeof v==='object'&&'$exists' in v)return Object.hasOwn(doc,k)===v.$exists;
  return doc[k]===v;
 });}
 function set(doc,key,v){const parts=key.split('.');let d=doc;for(let i=0;i<parts.length-1;i++)d=d[parts[i]];d[parts.at(-1)]=v;}
 const cursor=rows=>({sort(){return this;},skip(){return this;},limit(){return this;},async toArray(){return clone(rows);}});
 const db={databaseName:'throttleworks_staging',collection(name){return {
  find(f){return cursor(data[name].filter(d=>matches(d,f)));},
  async findOne(f){return clone(data[name].find(d=>matches(d,f))||null);},
  async countDocuments(f){return data[name].filter(d=>matches(d,f)).length;},
  async insertOne(doc,o){if(failCollection===name)throw Error('forced transaction error');
   const _id=doc._id||'id'+ ++id;
   if(name==='orders'&&data.orders.some(d=>d.checkoutKey===doc.checkoutKey))throw Object.assign(Error('duplicate'),{code:11000});
   data[name].push(clone({...doc,_id}));operations.push({name,action:'insert',session:o?.session});return {insertedId:_id};},
  async updateOne(f,u,o){operations.push({name,action:'update',filter:clone(f),update:clone(u),session:o?.session});
   if(name==='products'&&f.productId===failProduct)return {modifiedCount:0};
   const doc=data[name].find(d=>matches(d,f));if(!doc)return {modifiedCount:0};
   for(const [k,v] of Object.entries(u.$inc||{}))doc[k]=(doc[k]??0)+v;
   for(const [k,v] of Object.entries(u.$set||{}))set(doc,k,clone(v));
   return {modifiedCount:1};}
 };}};
 const client={startSession(){const session={async withTransaction(fn){
  const prior=queue;let unlock;queue=new Promise(resolve=>unlock=resolve);await prior;
  const before=clone(data);try{return await fn();}catch(e){data=before;throw e;}finally{unlock();}
 },async endSession(){}};return session;}};
 return {db,client,operations,state:()=>data,failInsert:n=>{failCollection=n;},failStock:p=>{failProduct=p;}};
}
const capture=(o,provider='razorpay_test',id='p1')=>({provider,eventId:'e-'+id,providerOrderId:o.providerOrderId,providerPaymentId:id,orderId:o._id,eventType:'captured',amountPaise:o.totalPaise,currency:'INR',verified:true,synthetic:true});
async function attachPayment(f,order,provider='razorpay_test'){
 await f.db.collection('orders').updateOne({orderNumber:order.orderNumber},{$set:{status:'pending_payment',paymentStatus:'pending',paymentProvider:provider,providerOrderId:'provider-'+order.orderNumber}});
 return f.state().orders.find(o=>o.orderNumber===order.orderNumber);
}
test('stock quote subtracts holds and rejects invalid reserved state',()=>{
 assert.throws(()=>quoteDraft(request(),[{...stock(),reservedQuantity:2}]),/insufficient stock/);
 for(const reservedQuantity of [-1,4,null,1.5])assert.throws(()=>quoteDraft(request(),[{...stock(),reservedQuantity}]),/insufficient stock/);
 assert.equal(quoteDraft(request(),[{...stock(),reservedQuantity:1}]).totalPaise,39800);
});
test('two competing stocked checkouts cannot oversell; replay holds only once',async()=>{
 const f=fixture(),first=request(),second=request();
 const outcomes=await Promise.allSettled([createSyntheticCheckout(f.client,f.db,first),createSyntheticCheckout(f.client,f.db,second)]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.match(outcomes[1].reason.message,/insufficient stock/);
 assert.equal(f.state().orders.length,1);assert.equal(f.state().customers.length,1);
 assert.equal(f.state().products[0].reservedQuantity,2);assert.equal(f.state().products[0].stockQuantity,3);
 const replay=await createSyntheticCheckout(f.client,f.db,first);assert.equal(replay.replay,true);
 assert.equal(f.state().products[0].inventoryVersion,1);assert.equal(f.state().products[0].reservedQuantity,2);
 assert.equal(f.state().orders[0].inventoryReservation.state,'held');
 assert.deepEqual(f.state().orders[0].inventoryReservation.items,[{productId:'1',quantity:2}]);
 await assert.rejects(createSyntheticCheckout(f.client,f.db,{...first,items:[{productId:'1',quantity:1}]}),/request key conflict/);
 const hold=f.operations.find(x=>x.name==='products');assert.equal(hold.filter.stockQuantity,3);
 assert.deepEqual(hold.filter.reservedQuantity,{$exists:false});assert.deepEqual(hold.filter.inventoryVersion,{$exists:false});
 const insert=f.operations.find(x=>x.name==='orders');assert.equal(hold.session,insert.session);
});
test('partial multi-product write and order insert failure roll back every hold',async()=>{
 const f=fixture([stock('1'),stock('2')]),raw={...request(),items:[{productId:'1',quantity:1},{productId:'2',quantity:1}]};
 f.failStock('2');await assert.rejects(createSyntheticCheckout(f.client,f.db,raw),/insufficient stock/);
 assert.equal(f.state().orders.length,0);assert.equal(f.state().products[0].reservedQuantity,undefined);
 f.failStock(null);f.failInsert('orders');await assert.rejects(createSyntheticCheckout(f.client,f.db,raw),/forced transaction error/);
 assert.equal(f.state().customers.length,0);assert.equal(f.state().products[0].reservedQuantity,undefined);
 assert.equal(f.state().products[1].reservedQuantity,undefined);
});
test('verified capture consumes once; replay or conflicting capture does not decrement twice',async()=>{
 const f=fixture(),draft=await createSyntheticCheckout(f.client,f.db,request()),order=await attachPayment(f,draft);
 const event=capture(order);
 await assert.rejects(applyTestCapture(f.client,f.db,{...event,amountPaise:1}),/amount or currency mismatch/);
 assert.equal(f.state().products[0].reservedQuantity,2);
 assert.equal(await applyTestCapture(f.client,f.db,event),'applied');
 assert.equal(await applyTestCapture(f.client,f.db,event),'duplicate');
 await assert.rejects(applyTestCapture(f.client,f.db,capture(order,'razorpay_test','p2')),/order not payable/);
 const p=f.state().products[0],o=f.state().orders[0];assert.equal(p.stockQuantity,1);assert.equal(p.reservedQuantity,0);assert.equal(p.inventoryVersion,2);
 assert.equal(o.inventoryReservation.state,'consumed');assert.equal(o.paymentStatus,'paid');
 assert.equal(f.state().payment_events.length,1);assert.equal(f.state().order_audit.length,1);
});
test('safe draft cancellation releases stock only once and makes it available again',async()=>{
 const f=fixture(),draft=await createSyntheticCheckout(f.client,f.db,request());
 await changeStatus(f.client,f.db,draft.orderNumber,{fromStatus:'draft',toStatus:'cancelled'},'staging_owner:owner');
 assert.equal(f.state().products[0].reservedQuantity,0);assert.equal(f.state().products[0].stockQuantity,3);
 assert.equal(f.state().orders[0].inventoryReservation.state,'released');
 assert.equal(f.state().order_audit[0].actorId,'staging_owner:owner');
 await assert.rejects(changeStatus(f.client,f.db,draft.orderNumber,{fromStatus:'draft',toStatus:'cancelled'}),/refresh_required/);
 assert.equal(f.state().products[0].inventoryVersion,2);
 await createSyntheticCheckout(f.client,f.db,request(3));assert.equal(f.state().products[0].reservedQuantity,3);
});
test('Razorpay attempt creation and retryable failed payment cannot free reservation',async()=>{
 const f=fixture(),draft=await createSyntheticCheckout(f.client,f.db,request());
 await f.db.collection('orders').updateOne({orderNumber:draft.orderNumber},{$set:{paymentProvider:'razorpay_test',paymentAttemptState:'creating'}});
 assert.deepEqual(allowedNext(f.state().orders[0]),[]);
 await assert.rejects(changeStatus(f.client,f.db,draft.orderNumber,{fromStatus:'draft',toStatus:'cancelled'}),/transition_not_allowed/);
 const order=await attachPayment(f,draft);assert.deepEqual(allowedNext({...order,paymentStatus:'failed'}),[]);
 assert.equal(f.state().products[0].reservedQuantity,2);
 const event=capture(order);assert.equal(await applyTestCapture(f.client,f.db,event),'applied');
 assert.equal(f.state().products[0].reservedQuantity,0);
});
test('unconfirmed/made-to-order products preserve sandbox behavior, no artificial stock hold',async()=>{
 const p={...stock(),inventoryMode:'unconfirmed'};delete p.stockQuantity;
 const f=fixture([p]);const draft=await createSyntheticCheckout(f.client,f.db,request());
 assert.deepEqual(f.state().orders[0].inventoryReservation,{state:'none',items:[]});
 assert.equal(f.state().products[0].reservedQuantity,undefined);
 const o=await attachPayment(f,draft);assert.equal(await applyTestCapture(f.client,f.db,capture(o)),'applied');
 assert.equal(f.state().products[0].stockQuantity,undefined);
 await assert.rejects(createSyntheticCheckout(f.client,{...f.db,databaseName:'production'},request()),/staging database required/);
});
test('legacy synthetic checkout lacking hold cannot capture against explicitly stocked inventory',async()=>{
 const f=fixture(),p=f.state().products[0];
 const temp=f.state().products;temp[0].inventoryMode='unconfirmed';
 const d=await createSyntheticCheckout(f.client,f.db,request());
 p.inventoryMode='stocked';delete f.state().orders[0].inventoryReservation;
 const order=await attachPayment(f,d);
 await assert.rejects(applyTestCapture(f.client,f.db,capture(order)),/legacy stocked order needs inventory reconciliation/);
 assert.equal(f.state().products[0].stockQuantity,3);
 assert.equal(f.state().payment_events.length,0);
});
test('local checkout handler returns 409 for an oversold synthetic cart',async()=>{
 const {createLocalCheckout}=require('../server/local-checkout.cjs'),{Readable}=require('node:stream');
 const f=fixture(),h=createLocalCheckout({submit:raw=>createSyntheticCheckout(f.client,f.db,raw)});
 async function call(raw){let code,body;const req=Readable.from([Buffer.from(JSON.stringify(raw))]);Object.assign(req,{method:'POST',socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','content-type':'application/json','x-tw-preview':'synthetic_checkout'}});await h(req,{writeHead(n){code=n;},end(data){body=JSON.parse(data);}});return {code,body};}
 const first=await call(request()),second=await call(request());
 assert.equal(first.code,201);assert.equal(second.code,409);assert.equal(second.body.error,'demo_product_unavailable');
 assert.equal(f.state().orders.length,1);assert.equal(f.state().products[0].reservedQuantity,2);
});
