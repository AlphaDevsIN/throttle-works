'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalize,quote,inventory,prepare,webhook}=require('../server/production-commerce.cjs');
const input={requestKey:'a'.repeat(64),items:[{productId:'1',quantity:1}],customer:{name:'Fictional customer',email:'buyer@example.invalid',phone:'+919999999999'},shippingAddress:{name:'Fictional customer',line1:'Fictional address',city:'Test',state:'Test',postalCode:'500001',country:'IN'}};
const p={productId:'1',name:'Fictional item',currency:'INR',pricePaise:12300,priceConfirmed:true,synthetic:false,active:true,catalogueState:'published',sku:'FAKE-1',variants:[],inventoryMode:'stocked',stockQuantity:1,reservedQuantity:0,leadTimeDays:1};
const policy={approved:true,currency:'INR',taxInclusive:true,shippingMode:'flat',shippingPaise:500,allowedPostalCodes:['500001']};
test('live checkout requires exact input, India shipping and high-entropy request identifier',()=>{assert.equal(normalize(input).checkoutKey.length,64);assert.notEqual(normalize(input).checkoutKey,input.requestKey);assert.throws(()=>normalize({...input,amount:1}));assert.throws(()=>normalize({...input,requestKey:'abc'}));assert.throws(()=>normalize({...input,shippingAddress:{...input.shippingAddress,postalCode:'000000'}}))});
test('exact server pricing, explicit approved tax and shipping policy',()=>{const q=normalize(input);assert.equal(quote(q,[p],policy).totalPaise,12800);for(const bad of [undefined,{...policy,approved:false},{...policy,taxInclusive:false},{...policy,allowedPostalCodes:[]}])assert.throws(()=>quote(q,[p],bad))});
test('reject demo, draft, not confirmed, zero price, variants, oversold or invalid stock',()=>{const q=normalize(input);for(const bad of [{...p,synthetic:true},{...p,catalogueState:'draft'},{...p,priceConfirmed:false},{...p,pricePaise:0},{...p,active:false},{...p,reservedQuantity:1},{...p,variants:[{sku:'V',label:'Variant',pricePaise:1,stockQuantity:2}]},{...p,stockQuantity:-1}])assert.throws(()=>quote(q,[bad],policy));assert.equal(inventory(p).available,1)});
test('production storage refuses staging before touching collections',async()=>{await assert.rejects(prepare({databaseName:'throttleworks_staging',collection:()=>assert.fail('touched db')}))});
test('unsigned webhook rejected before reading collections',async()=>{await assert.rejects(webhook(null,{databaseName:'throttleworks_production',collection:()=>assert.fail('touched db')},Buffer.from('{}'),'0'.repeat(64),null,'made-up-webhook-secret'))});

const {startCheckout,capture}=require('../server/production-commerce.cjs');
function fixture(){
 let data={products:[structuredClone(p)],orders:[],payment_events:[],order_audit:[],razorpay_live_attempts:[]},id=0,queue=Promise.resolve(),fail='';
 const matches=(d,f)=>Object.entries(f).every(([k,v])=>v&&typeof v==='object'&&'$in' in v?v.$in.includes(d[k]):v&&typeof v==='object'&&'$exists' in v?Object.hasOwn(d,k)===v.$exists:d[k]===v);
 const db={databaseName:'throttleworks_production',collection(n){return {
  find(f){return {toArray:async()=>structuredClone(data[n].filter(d=>matches(d,f))) }},
  async findOne(f){return structuredClone(data[n].find(d=>matches(d,f))||null)},
  async insertOne(d){if(fail===n)throw Error('forced failure');const _id=d._id||'id'+ ++id;data[n].push(structuredClone({...d,_id}));return {insertedId:_id}},
  async updateOne(f,u){const d=data[n].find(d=>matches(d,f));if(!d)return {modifiedCount:0};for(const [k,v] of Object.entries(u.$inc||{}))d[k]=(d[k]??0)+v;
   for(const [k,v] of Object.entries(u.$set||{})){const keys=k.split('.');let e=d;while(keys.length>1)e=e[keys.shift()];e[keys[0]]=structuredClone(v)}return {modifiedCount:1}}
 }}};
 const client={startSession(){return {async withTransaction(fn){const before=queue;let release;queue=new Promise(r=>release=r);await before;const prior=structuredClone(data);try{return await fn()}catch(e){data=prior;throw e}finally{release()}},async endSession(){}}}};
 let calls=0;const adapter={publicKeyId:'rzp_live_FictionalKey',async createOrder(o){calls++;assert.equal(o.gatewayAttemptState,'claimed');return {providerOrderId:'order_Fictional',receipt:'twlive_fictional',amountPaise:o.totalPaise,currency:'INR'}}};
 return {db,client,adapter,get data(){return data},get calls(){return calls},fail(n){fail=n}};
}
const verified=o=>({verified:true,synthetic:false,provider:'razorpay_live',currency:'INR',amountPaise:o.totalPaise,providerOrderId:o.providerOrderId,providerPaymentId:'pay_Fictional'});
test('stock held and provider order created once, replay does not create twice',async()=>{
 const f=fixture(),r=await startCheckout(f.client,f.db,input,policy,f.adapter);
 assert.equal(r.status,'pending_payment');assert.equal(r.totalPaise,12800);assert.equal(f.data.products[0].reservedQuantity,1);assert.equal(f.data.razorpay_live_attempts.length,1);
 assert.equal((await startCheckout(f.client,f.db,input,policy,f.adapter)).providerOrderId,r.providerOrderId);assert.equal(f.calls,1);
 await assert.rejects(startCheckout(f.client,f.db,{...input,requestKey:'b'.repeat(64)},policy,f.adapter));assert.equal(f.calls,1);
});
test('retry after ambiguous provider failure retains reservation and does not call provider again',async()=>{
 const f=fixture();let calls=0;const adapter={...f.adapter,createOrder:async()=>{calls++;throw Error('ambiguous')}};
 await assert.rejects(startCheckout(f.client,f.db,input,policy,adapter));await assert.rejects(startCheckout(f.client,f.db,input,policy,adapter));
 assert.equal(calls,1);assert.equal(f.data.products[0].reservedQuantity,1);assert.equal(f.data.orders[0].gatewayAttemptState,'claimed');
});
test('one verified capture consumes stock and writes audit once; mismatch rejected',async()=>{
 const f=fixture();await startCheckout(f.client,f.db,input,policy,f.adapter);const o=f.data.orders[0],v=verified(o);
 await assert.rejects(capture(f.client,f.db,o,{...v,amountPaise:1}));assert.equal(f.data.payment_events.length,0);
 assert.equal(await capture(f.client,f.db,o,v),'applied');assert.equal(f.data.products[0].stockQuantity,0);assert.equal(f.data.products[0].reservedQuantity,0);assert.equal(f.data.orders[0].paymentStatus,'paid');
 assert.equal(await capture(f.client,f.db,o,v),'duplicate');assert.equal(f.data.payment_events.length,1);assert.equal(f.data.order_audit.length,1);
 await assert.rejects(capture(f.client,f.db,o,{...v,providerPaymentId:'pay_Other'}));
});
test('failed audit insert rolls back captured state and stock',async()=>{
 const f=fixture();await startCheckout(f.client,f.db,input,policy,f.adapter);const o=f.data.orders[0];f.fail('order_audit');await assert.rejects(capture(f.client,f.db,o,verified(o)));
 assert.equal(f.data.products[0].stockQuantity,1);assert.equal(f.data.products[0].reservedQuantity,1);assert.equal(f.data.payment_events.length,0);assert.equal(f.data.orders[0].paymentStatus,'pending');
});
 
test('pan-India shipping included, GST only after explicit supplier and item tax configuration',()=>{
 const q=normalize(input),gstPolicy={approved:true,currency:'INR',shippingMode:'included',deliveryScope:'india',shippingPaise:0,taxMode:'inclusive_gst',registeredRegular:true,taxRatesConfirmed:true};
 const item={...p,hsn:'1234',gstRateBps:1800,gstConfirmed:true,priceBasis:'gst_inclusive',commerceApproved:true}; // Fictional test inputs, not a rate recommendation.
 const bill=quote(q,[item],gstPolicy);assert.equal(bill.shippingPaise,0);assert.equal(bill.subtotalPaise,12300);assert.equal(bill.taxPaise,1876);assert.equal(bill.taxableValuePaise,10424);assert.equal(bill.totalPaise,12300);assert.equal(bill.taxInclusive,true);
 for(const bad of [p,{...item,priceBasis:undefined},{...item,commerceApproved:false},{...item,gstConfirmed:false},{...item,gstRateBps:undefined},{...item,hsn:'unknown'}])assert.throws(()=>quote(q,[bad],gstPolicy));
 for(const bad of [{...gstPolicy,registeredRegular:false},{...gstPolicy,taxRatesConfirmed:false},{...gstPolicy,shippingPaise:1}])assert.throws(()=>quote(q,[item],bad));
}); 
test('changed total stops checkout before stock or provider call',async()=>{
 const f=fixture();await assert.rejects(startCheckout(f.client,f.db,input,policy,f.adapter,1));assert.equal(f.calls,0);assert.equal(f.data.orders.length,0);assert.equal(f.data.products[0].reservedQuantity,0);
 await startCheckout(f.client,f.db,input,policy,f.adapter,12800);await assert.rejects(startCheckout(f.client,f.db,input,policy,f.adapter,1));assert.equal(f.calls,1);
}); 
test('public catalogue excludes drafts and private metadata, hides unavailable items',()=>{
 const {publicCatalogue}=require('../server/production-commerce.cjs');const item={...p,hsn:'1234',gstRateBps:1800,gstConfirmed:true,priceBasis:'gst_inclusive',commerceApproved:true,adminHistory:[{actorId:'private'}],images:['/images/item.jpg','/images/tw-upload-fake.jpg']};
 const rows=publicCatalogue([item,{...item,productId:'2',catalogueState:'draft'},{...item,productId:'3',reservedQuantity:1},{...item,productId:'4',gstConfirmed:false}]);assert.equal(rows.length,1);assert.equal(rows[0].id,'1');assert.equal(rows[0].availableQuantity,1);assert.ok(!('adminHistory'in rows[0]));assert.ok(!('sku'in rows[0]));assert.deepEqual(rows[0].images,['/images/item.jpg']);
});
test('mixed GST rates on multiple final-priced items never increase the payable total',()=>{
 const q=normalize({...input,items:[{productId:'1',quantity:2},{productId:'2',quantity:1}]});
 const policy={approved:true,currency:'INR',shippingMode:'included',shippingPaise:0,deliveryScope:'india',taxMode:'inclusive_gst',registeredRegular:true,taxRatesConfirmed:true};
 const a={...p,pricePaise:11800,stockQuantity:2,hsn:'1234',gstRateBps:1800,gstConfirmed:true,priceBasis:'gst_inclusive',commerceApproved:true};
 const b={...a,productId:'2',pricePaise:10500,gstRateBps:500};
 const bill=quote(q,[a,b],policy);assert.equal(bill.totalPaise,34100);assert.equal(bill.taxPaise,4100);assert.equal(bill.taxableValuePaise,30000);assert.deepEqual(bill.items.map(i=>i.gstPaise),[3600,500]);assert.throws(()=>quote(q,[a,b],{...policy,taxMode:'exclusive_gst'}));
});

test('unregistered Telangana seller is blocked outside confirmed pin codes and charges no GST',()=>{
 const local={...input,shippingAddress:{...input.shippingAddress,state:'Telangana'}},q=normalize(local);
 const policy={approved:true,currency:'INR',shippingMode:'included',shippingPaise:0,taxMode:'no_gst_collected',registeredRegular:false,registrationEligibilityConfirmed:true,deliveryScope:'state_only',sellerState:'Telangana',allowedPostalCodes:['500001']};
 const item={...p,priceBasis:'no_gst_collected',commerceApproved:true,gstConfirmed:false,gstRateBps:null,hsn:''};
 const bill=quote(q,[item],policy);assert.equal(bill.totalPaise,12300);assert.equal(bill.taxPaise,0);
 for(const bad of [{...policy,registrationEligibilityConfirmed:false},{...policy,deliveryScope:'india'},{...policy,allowedPostalCodes:['500002']},{...policy,allowedPostalCodes:['400001']}])assert.throws(()=>quote(q,[item],bad));
 assert.throws(()=>quote(normalize({...local,shippingAddress:{...local.shippingAddress,state:'Maharashtra'}}),[item],policy));assert.throws(()=>quote(q,[{...item,gstRateBps:1800}],policy));
 assert.equal(require('../server/production-commerce.cjs').publicCatalogue([item],policy).length,1);
});

test('confirmed interstate exemption is SKU-specific and never adds GST or shipping',()=>{
 const q=normalize({...input,shippingAddress:{...input.shippingAddress,state:'Maharashtra',postalCode:'400001'}});
 const policy={approved:true,currency:'INR',shippingMode:'included',shippingPaise:0,taxMode:'no_gst_collected',registeredRegular:false,registrationEligibilityConfirmed:true,deliveryScope:'india',sellerState:'Telangana',interstateExemption:{confirmed:true,ewayBillReady:true,reference:'Fictional test-only reference',approvedSkus:['FAKE-1']}};
 const item={...p,priceBasis:'no_gst_collected',commerceApproved:true,gstConfirmed:false,gstRateBps:null,hsn:''};
 const b=quote(q,[item],policy);assert.equal(b.totalPaise,12300);assert.equal(b.taxPaise,0);assert.equal(b.shippingPaise,0);
 for(const patch of [{confirmed:false},{ewayBillReady:false},{reference:''},{approvedSkus:[]},{approvedSkus:['OTHER']}])assert.throws(()=>quote(q,[item],{...policy,interstateExemption:{...policy.interstateExemption,...patch}}));
 const C=require('../server/production-commerce.cjs');assert.equal(C.publicCatalogue([item,{...item,sku:'OTHER',productId:'2'}],policy).length,1);
 assert.throws(()=>quote(q,[{...item,sku:'OTHER'}],policy));
});
