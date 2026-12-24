'use strict';
// Production commerce data-plane. No public route until launch controls are verified.
const {createHash,randomUUID}=require('node:crypto');
const {makeTotals}=require('./commerce-schema.cjs');
const {validateApproved}=require('./catalogue-model.cjs');
const {verifyCheckoutSignature,verifyWebhookSignature}=require('./razorpay-test.cjs');
const DB='throttleworks_production';
const PROD={synthetic:false,active:true,priceConfirmed:true,catalogueState:'published',currency:'INR'};
const sha=s=>createHash('sha256').update(s).digest('hex');
const err=(m,status=400)=>{throw Object.assign(Error(m),{status})};
const exact=(o,names)=>{if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==names.length||!names.every(k=>Object.hasOwn(o,k)))err('invalid_checkout')};
const short=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>n||/[\u0000-\u001f]/.test(v))err('invalid_checkout');return v.trim()};
const key=v=>{if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))err('invalid_checkout');return sha(v)};
function dbGuard(db){if(db.databaseName!==DB)err('production_database_required',403)}
function normalize(b){
 exact(b,['requestKey','items','customer','shippingAddress']);
 const checkoutKey=key(b.requestKey);
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>20)err('invalid_items');
 const ids=new Set(), items=b.items.map(i=>{exact(i,['productId','quantity']);if(typeof i.productId!=='string'||!/^[1-9]\d{0,8}$/.test(i.productId)||ids.has(i.productId)||!Number.isSafeInteger(i.quantity)||i.quantity<1||i.quantity>20)err('invalid_items');ids.add(i.productId);return {productId:i.productId,quantity:i.quantity}}).sort((a,b)=>a.productId.localeCompare(b.productId));
 exact(b.customer,['name','email','phone']);
 const customer={name:short(b.customer.name,120),email:short(b.customer.email,254).toLowerCase(),phone:short(b.customer.phone,20)};
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)||!/^\+91[6-9]\d{9}$/.test(customer.phone))err('invalid_contact');
 exact(b.shippingAddress,['name','line1','city','state','postalCode','country']);
 const a=b.shippingAddress;
 const shippingAddress={name:short(a.name,120),line1:short(a.line1,200),city:short(a.city,100),state:short(a.state,100),postalCode:short(a.postalCode,6),country:a.country};
 if(a.country!=='IN'||! /^[1-9]\d{5}$/.test(shippingAddress.postalCode))err('invalid_shipping_address');
 return {checkoutKey,items,customer,shippingAddress};
}
function inventory(p){
 const reserved=p.reservedQuantity===undefined?0:p.reservedQuantity,version=p.inventoryVersion===undefined?0:p.inventoryVersion;
 if(!Number.isSafeInteger(p.stockQuantity)||p.stockQuantity<0||p.stockQuantity>1000000||!Number.isSafeInteger(reserved)||reserved<0||reserved>p.stockQuantity||!Number.isSafeInteger(version)||version<0||version>=1000000000)err('inventory_unavailable',409);
 return {reserved,version,available:p.stockQuantity-reserved};
}
function interstateExemptionPolicy(p){
 // Only separately confirmed eligible products can be sold interstate.
 const e=p?.interstateExemption;
 return p?.deliveryScope==='india'&&p.sellerState==='Telangana'&&e?.confirmed===true&&e.ewayBillReady===true&&typeof e.reference==='string'&&e.reference.trim().length>=5&&e.reference.length<=300&&Array.isArray(e.approvedSkus)&&e.approvedSkus.length>0&&e.approvedSkus.length<=100&&e.approvedSkus.every(s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=64)&&new Set(e.approvedSkus).size===e.approvedSkus.length;
}
function noGstPolicy(p){
 return p?.taxMode==='no_gst_collected'&&p.registeredRegular===false&&p.registrationEligibilityConfirmed===true&&(interstateExemptionPolicy(p)||p.deliveryScope==='state_only'&&p.sellerState==='Telangana'&&Array.isArray(p.allowedPostalCodes)&&p.allowedPostalCodes.length>0&&p.allowedPostalCodes.length<=10000&&p.allowedPostalCodes.every(pin=>typeof pin==='string'&&/^50[0-9]{4}$/.test(pin)));
}
function itemTaxEligible(p,mode,policy){
 if(p.commerceApproved!==true)return false;
 if(mode==='no_gst_collected')return p.priceBasis==='no_gst_collected'&&p.gstConfirmed===false&&p.gstRateBps===null&&p.hsn===''&&(policy?.deliveryScope!=='india'||interstateExemptionPolicy(policy)&&policy.interstateExemption.approvedSkus.includes(p.sku));
 return p.priceBasis==='gst_inclusive'&&p.gstConfirmed===true&&typeof p.hsn==='string'&&/^[0-9]{4,8}$/.test(p.hsn)&&Number.isSafeInteger(p.gstRateBps)&&p.gstRateBps>=0&&p.gstRateBps<=10000;
}
function quote(q,products,policy){
 // Actual shipping/tax business policy must be explicitly configured before checkout.
 if(!policy||policy.approved!==true||policy.currency!=='INR')err('shipping_or_tax_policy_unavailable',409);
 const noGst=noGstPolicy(policy),stateAllowed=noGst&&(interstateExemptionPolicy(policy)||q.shippingAddress.state.trim().toLowerCase()==='telangana'&&policy.allowedPostalCodes.includes(q.shippingAddress.postalCode));
 const included=policy.shippingMode==='included'&&policy.shippingPaise===0&&(policy.deliveryScope==='india'&&policy.taxMode==='inclusive_gst'||stateAllowed);
 const flat=policy.shippingMode==='flat'&&Number.isSafeInteger(policy.shippingPaise)&&policy.shippingPaise>=0&&policy.shippingPaise<=100000000&&Array.isArray(policy.allowedPostalCodes)&&policy.allowedPostalCodes.includes(q.shippingAddress.postalCode);
 const inclusive=policy.taxMode==='inclusive_gst';
 if(!included&&!flat||inclusive&&(policy.registeredRegular!==true||policy.taxRatesConfirmed!==true)||!inclusive&&!noGst&&(policy.taxMode!==undefined||policy.taxInclusive!==true)||noGst&&!stateAllowed)err('shipping_or_tax_policy_unavailable',409);
 const byId=new Map(products.map(p=>[p.productId,p])),lines=q.items.map(i=>{
  const p=byId.get(i.productId);
  if(!p||!Object.entries(PROD).every(([k,v])=>p[k]===v))err('product_unavailable',409);
  try{validateApproved(p)}catch{err('product_unavailable',409)}
  // Until variant fulfilment is implemented, fail closed for variant products.
  if(p.variants.length||p.pricePaise<=0||p.inventoryMode==='stocked'&&inventory(p).available<i.quantity)err('product_unavailable',409);
  const line={productId:p.productId,name:p.name,quantity:i.quantity,unitPricePaise:p.pricePaise,sku:p.sku};
  if((inclusive||noGst)&&!itemTaxEligible(p,policy.taxMode,policy))err('confirmed_tax_basis_required',409);
  if(inclusive){
   line.hsn=p.hsn;line.gstRateBps=p.gstRateBps;
   const gross=p.pricePaise*i.quantity;
   line.gstPaise=Math.round(gross*p.gstRateBps/(10000+p.gstRateBps));
   line.taxableValuePaise=gross-line.gstPaise;
  }
  return line;
 });
 const taxPaise=inclusive?lines.reduce((n,line)=>n+line.gstPaise,0):0;
 const totals=makeTotals(lines,policy.shippingPaise,0);
 return {...totals,taxPaise,taxableValuePaise:totals.subtotalPaise-taxPaise,currency:'INR',taxInclusive:true,taxMode:policy.taxMode||'fixture'};
}
async function prepare(db){
 dbGuard(db);
 await Promise.all([
 db.collection('orders').createIndex({orderNumber:1},{unique:true,name:'order_number_unique'}),
 db.collection('orders').createIndex({checkoutKey:1},{unique:true,name:'checkout_key_unique'}),
 db.collection('orders').createIndex({providerOrderId:1},{unique:true,partialFilterExpression:{providerOrderId:{$type:'string'}},name:'provider_order_unique'}),
 db.collection('payment_events').createIndex({provider:1,providerPaymentId:1},{unique:true,name:'capture_reference_unique'}),
 db.collection('order_audit').createIndex({provider:1,eventId:1,action:1},{unique:true,name:'audit_event_action_unique'})
 ]);
}
function invFilter(p){return {...PROD,productId:p.productId,stockQuantity:p.stockQuantity,inventoryMode:'stocked',reservedQuantity:p.reservedQuantity===undefined?{$exists:false}:p.reservedQuantity,inventoryVersion:p.inventoryVersion===undefined?{$exists:false}:p.inventoryVersion}}
async function reserve(client,db,raw,policy,expectedTotalPaise){
 dbGuard(db); const q=normalize(raw),fingerprint=sha(JSON.stringify(q));
 const orders=db.collection('orders'),products=db.collection('products'),session=client.startSession();
 let result;
 function replay(prior){if(prior.synthetic!==false||prior.requestFingerprint!==fingerprint||expectedTotalPaise!==undefined&&prior.totalPaise!==expectedTotalPaise)err('checkout_conflict',409);return prior}
 try{
  try{await session.withTransaction(async()=>{
   const prior=await orders.findOne({checkoutKey:q.checkoutKey},{session});if(prior){result=replay(prior);return}
   const rows=await products.find({...PROD,productId:{$in:q.items.map(i=>i.productId)}},{session}).toArray(),totals=quote(q,rows,policy),now=new Date(),held=[];
   if(expectedTotalPaise!==undefined&&totals.totalPaise!==expectedTotalPaise)err('price_changed',409);
   for(const item of q.items){const p=rows.find(x=>x.productId===item.productId);if(p.inventoryMode!=='stocked')continue;
    if(inventory(p).available<item.quantity)err('product_unavailable',409);
    const r=await products.updateOne(invFilter(p),{$inc:{reservedQuantity:item.quantity,inventoryVersion:1},$set:{updatedAt:now}},{session});if(r.modifiedCount!==1)err('inventory_changed',409);
    held.push({productId:p.productId,quantity:item.quantity});
   }
   const order={schemaVersion:1,synthetic:false,priceConfirmed:true,orderNumber:'TW-ORDER-'+randomUUID(),checkoutKey:q.checkoutKey,requestFingerprint:fingerprint,customer:q.customer,shippingAddress:q.shippingAddress,whatsappConsent:false,...totals,inventoryReservation:{state:held.length?'held':'none',items:held},status:'draft',paymentStatus:'unpaid',paymentProvider:'razorpay_live',gatewayAttemptState:'new',createdAt:now,updatedAt:now};
   const inserted=await orders.insertOne(order,{session});result={...order,_id:inserted.insertedId};
  })}catch(e){if(e?.code!==11000)throw e;const prior=await orders.findOne({checkoutKey:q.checkoutKey});if(!prior)throw e;result=replay(prior)}
  return result;
 }finally{await session.endSession()}
}
async function startCheckout(client,db,raw,policy,adapter,expectedTotalPaise){
 const order=await reserve(client,db,raw,policy,expectedTotalPaise),orders=db.collection('orders'),filter={_id:order._id,synthetic:false,paymentProvider:'razorpay_live'};
 const publicShape=o=>({orderNumber:o.orderNumber,status:o.status,paymentStatus:o.paymentStatus,totalPaise:o.totalPaise,providerOrderId:o.providerOrderId,keyId:adapter.publicKeyId});
 if(order.gatewayAttemptState==='linked'&&order.providerOrderId)return publicShape(order);
 const claim=await orders.updateOne({...filter,status:'draft',paymentStatus:'unpaid',gatewayAttemptState:'new'},{$set:{gatewayAttemptState:'claimed',updatedAt:new Date()}});if(claim.modifiedCount!==1)err('payment_attempt_reconcile_required',409);
 // The POST must not repeat on uncertain outcome. Receipt binds it to internal order.
 const linked=await adapter.createOrder({...order,gatewayAttemptState:'claimed'}),session=client.startSession();
 try{await session.withTransaction(async()=>{
  await db.collection('razorpay_live_attempts').insertOne({_id:linked.providerOrderId,orderId:order._id,receipt:linked.receipt,synthetic:false,createdAt:new Date()},{session});
  const r=await orders.updateOne({...filter,gatewayAttemptState:'claimed',status:'draft',paymentStatus:'unpaid'},{$set:{providerOrderId:linked.providerOrderId,status:'pending_payment',paymentStatus:'pending',gatewayAttemptState:'linked',updatedAt:new Date()}},{session});if(r.modifiedCount!==1)err('payment_attempt_reconcile_required',409);
 })}finally{await session.endSession()}
 return publicShape({...order,providerOrderId:linked.providerOrderId,status:'pending_payment',paymentStatus:'pending'});
}
async function capture(client,db,o,verified){
 dbGuard(db);if(!verified||verified.verified!==true||verified.synthetic!==false||verified.provider!=='razorpay_live'||verified.currency!=='INR'||verified.amountPaise!==o.totalPaise||verified.providerOrderId!==o.providerOrderId||!/^pay_[A-Za-z0-9]{1,80}$/.test(verified.providerPaymentId)||o.synthetic!==false)err('capture_mismatch',409);
 const session=client.startSession();let outcome;
 const eventId='capture:'+verified.providerPaymentId;
 try{
 await session.withTransaction(async()=>{
  const orders=db.collection('orders'),p=await orders.findOne({_id:o._id,synthetic:false,paymentProvider:'razorpay_live',providerOrderId:o.providerOrderId},{session});
  if(!p||p.totalPaise!==verified.amountPaise)err('capture_mismatch',409);
  if(p.paymentStatus==='paid'){if(p.providerPaymentId!==verified.providerPaymentId)err('capture_conflict',409);outcome='duplicate';return}
  if(p.status!=='pending_payment'||p.paymentStatus!=='pending'||p.gatewayAttemptState!=='linked')err('capture_reconcile_required',409);
  const reservation=p.inventoryReservation;
  if(!reservation||!Array.isArray(reservation.items)||!['held','none'].includes(reservation.state)||((reservation.state==='none')!==(reservation.items.length===0)))err('inventory_reconcile_required',409);
  const seen=new Set(),products=db.collection('products'),now=new Date();
  for(const h of reservation.items){if(seen.has(h.productId)||!p.items.some(i=>i.productId===h.productId&&i.quantity===h.quantity)||!Number.isSafeInteger(h.quantity)||h.quantity<1)err('inventory_reconcile_required',409);seen.add(h.productId);
   const item=await products.findOne({...PROD,productId:h.productId,inventoryMode:'stocked'},{session});if(!item||inventory(item).reserved<h.quantity)err('inventory_reconcile_required',409);
   const r=await products.updateOne(invFilter(item),{$inc:{stockQuantity:-h.quantity,reservedQuantity:-h.quantity,inventoryVersion:1},$set:{updatedAt:now}},{session});if(r.modifiedCount!==1)err('inventory_reconcile_required',409);
  }
  await db.collection('payment_events').insertOne({provider:'razorpay_live',eventId,providerOrderId:p.providerOrderId,providerPaymentId:verified.providerPaymentId,orderId:p._id,eventType:'captured',amountPaise:p.totalPaise,currency:'INR',verified:true,synthetic:false,receivedAt:now,processedAt:now,schemaVersion:1},{session});
  const r=await orders.updateOne({_id:p._id,synthetic:false,status:'pending_payment',paymentStatus:'pending',providerOrderId:p.providerOrderId,totalPaise:p.totalPaise},{$set:{status:'confirmed',paymentStatus:'paid',providerPaymentId:verified.providerPaymentId,'inventoryReservation.state':reservation.items.length?'consumed':'none',updatedAt:now}},{session});if(r.modifiedCount!==1)err('capture_reconcile_required',409);
  await db.collection('order_audit').insertOne({orderId:p._id,action:'payment_captured',fromStatus:'pending_payment',toStatus:'confirmed',fromPaymentStatus:'pending',toPaymentStatus:'paid',provider:'razorpay_live',eventId,actor:'verified_payment_event',createdAt:now,synthetic:false,schemaVersion:1},{session});outcome='applied';
 });
 return outcome;
 }finally{await session.endSession()}
}
async function findOrder(db,requestKey,orderNumber){
 dbGuard(db);if(typeof orderNumber!=='string'||!/^TW-ORDER-[a-f0-9-]{36}$/i.test(orderNumber))err('invalid_order');
 const o=await db.collection('orders').findOne({checkoutKey:key(requestKey),orderNumber,synthetic:false,paymentProvider:'razorpay_live'});if(!o)err('order_not_found',404);return o;
}
async function finishCheckout(client,db,b,adapter,secret){
 exact(b,['requestKey','orderNumber','paymentId','signature']);const o=await findOrder(db,b.requestKey,b.orderNumber);
 if(!verifyCheckoutSignature(secret,o.providerOrderId,b.paymentId,b.signature))err('invalid_verification',403);
 if(o.paymentStatus==='paid'){if(o.providerPaymentId!==b.paymentId)err('capture_conflict',409);return 'duplicate'}
 const mapping=await db.collection('razorpay_live_attempts').findOne({_id:o.providerOrderId,orderId:o._id,synthetic:false});if(!mapping)err('payment_attempt_reconcile_required',409);
 return capture(client,db,o,await adapter.verifyCheckoutCapture(o,{paymentId:b.paymentId,signature:b.signature}));
}
async function webhook(client,db,rawBody,signature,adapter,secret){
 dbGuard(db);
 if(!verifyWebhookSignature(secret,rawBody,signature))err('invalid_webhook',401);
 let e;try{e=JSON.parse(rawBody.toString('utf8'))}catch{err('invalid_webhook')}
 // Never release reservations or mark paid based on unverified failures.
 if(!['payment.captured','order.paid'].includes(e?.event))return 'ignored';
 const p=e?.payload?.payment?.entity;
 if(!p||!/^order_[A-Za-z0-9]{1,80}$/.test(p.order_id||''))err('invalid_webhook');
 const mapping=await db.collection('razorpay_live_attempts').findOne({_id:p.order_id,synthetic:false});
 if(!mapping)err('payment_attempt_reconcile_required',409);
 const o=await db.collection('orders').findOne({_id:mapping.orderId,providerOrderId:p.order_id,synthetic:false,paymentProvider:'razorpay_live'});
 if(!o)err('payment_attempt_reconcile_required',409);
 if(o.paymentStatus==='paid'){if(o.providerPaymentId!==p.id||o.totalPaise!==p.amount||p.currency!=='INR')err('capture_conflict',409);return 'duplicate'}
 return capture(client,db,o,await adapter.verifyWebhookCapture(o,{rawBody,signature}));
}
 
// Only explicitly approved, published, non-variant products are presented to buyers.
function publicCatalogue(rows,policy={taxMode:'inclusive_gst'}){
 return rows.flatMap(p=>{
  try{
   if(!Object.entries(PROD).every(([k,v])=>p[k]===v))return [];
   validateApproved(p);
   if(p.variants.length||p.pricePaise<=0||!itemTaxEligible(p,policy.taxMode,policy))return [];
   const availableQuantity=p.inventoryMode==='stocked'?inventory(p).available:20;
   if(availableQuantity<=0)return [];
   return [{id:p.productId,name:p.name,category:p.category,images:(p.images||[]).filter(i=>typeof i==='string'&&/^\/images\/[A-Za-z0-9_.-]+$/.test(i)).slice(0,12).flatMap(i=>i.startsWith('/images/tw-upload-')?(/^\/images\/tw-upload-[a-f0-9]{32}\.(jpg|png|webp)$/.test(i)?['/api/production-payments?'+new URLSearchParams({route:'image',productId:p.productId,file:i})]:[]):[i]),pricePaise:p.pricePaise,inventoryMode:p.inventoryMode,leadTimeDays:p.leadTimeDays,availableQuantity:Math.min(availableQuantity,20)}];
  }catch{return []}
 });
}
module.exports={DB,normalize,quote,noGstPolicy,itemTaxEligible,inventory,prepare,startCheckout,findOrder,finishCheckout,webhook,capture,publicCatalogue};
