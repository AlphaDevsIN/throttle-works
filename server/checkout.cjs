'use strict';
const {createHash,randomUUID}=require('node:crypto');
const {makeTotals}=require('./commerce-schema.cjs');
function object(v){return v&&typeof v==='object'&&!Array.isArray(v);}
function exactKeys(v,keys){if(!object(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.prototype.hasOwnProperty.call(v,k)))throw Error('invalid checkout fields');}
function boundedText(v,max){if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error('invalid text');return v.trim();}
function normalizeCheckout(input){
 exactKeys(input,['requestKey','items','customer','shippingAddress']);
 if(typeof input.requestKey!=='string'||!/^TEST-[a-f0-9-]{36}$/i.test(input.requestKey))throw Error('invalid test request key');
 if(!Array.isArray(input.items)||input.items.length<1||input.items.length>50)throw Error('invalid items');
 const seen=new Set();
 const items=input.items.map(i=>{
  exactKeys(i,['productId','quantity']);
  if(typeof i.productId!=='string'||!/^[1-9]\d{0,8}$/.test(i.productId)||seen.has(i.productId)||!Number.isSafeInteger(i.quantity)||i.quantity<1||i.quantity>99)throw Error('invalid item');
  seen.add(i.productId);return {productId:i.productId,quantity:i.quantity};
 }).sort((a,b)=>a.productId.localeCompare(b.productId));
 exactKeys(input.customer,['name','email']);
 const name=boundedText(input.customer.name,120),email=boundedText(input.customer.email,254).toLowerCase();
 exactKeys(input.shippingAddress,['name','line1','city','state','postalCode','country']);
 const address={name:boundedText(input.shippingAddress.name,120),line1:boundedText(input.shippingAddress.line1,200),city:boundedText(input.shippingAddress.city,100),state:boundedText(input.shippingAddress.state,100),postalCode:boundedText(input.shippingAddress.postalCode,12),country:input.shippingAddress.country};
 // Test-only: reject real contact and shipping details, not merely label them.
 if(name!=='Synthetic checkout buyer'||email!=='checkout-smoke@example.invalid'||address.name!==name||
    address.line1!=='Synthetic checkout address'||address.city!=='Test city'||address.state!=='Test state'||address.postalCode!=='000000'||address.country!=='IN')throw Error('fictional test details required');
 return {requestKey:input.requestKey,items,customer:{name,email},shippingAddress:address};
}
function quoteDraft(input,products){
 const q=normalizeCheckout(input),byId=new Map(products.map(p=>[p.productId,p]));
 const lines=q.items.map(i=>{
  const p=byId.get(i.productId);
  if(!p||p.synthetic!==true||p.active!==false||p.catalogueState!=='demo'||p.priceConfirmed!==false||p.currency!=='INR')throw Error('demo product unavailable');
  // Explicitly stocked staging products must not quote more units than recorded.
  // Unconfirmed demo fixtures remain test-only; this does not reserve inventory.
  if(p.inventoryMode==='stocked'&&(!Number.isSafeInteger(p.stockQuantity)||p.stockQuantity<0||i.quantity>p.stockQuantity))throw Object.assign(Error('insufficient stock'),{status:409});
  if(p.inventoryMode==='made_to_order'&&(!Number.isSafeInteger(p.leadTimeDays)||p.leadTimeDays<0||p.leadTimeDays>365))throw Object.assign(Error('lead time unavailable'),{status:409});
  return {productId:p.productId,name:p.name,quantity:i.quantity,unitPricePaise:p.pricePaise};
 });
 // Explicit synthetic test mode, not production shipping/tax policy.
 return {...makeTotals(lines,0,0),currency:'INR',previewOnly:true};
}
function fingerprint(q){return createHash('sha256').update(JSON.stringify(q)).digest('hex');}
async function createSyntheticCheckout(client,db,raw){
 if(db.databaseName!=='throttleworks_staging')throw Error('staging database required');
 const q=normalizeCheckout(raw),fp=fingerprint(q),orders=db.collection('orders'),customers=db.collection('customers'),products=db.collection('products');
 function restore(order){
  if(order.synthetic!==true||order.requestFingerprint!==fp)throw Error('request key conflict');
  return {orderNumber:order.orderNumber,totalPaise:order.totalPaise,status:order.status,paymentStatus:order.paymentStatus,replay:true};
 }
 const session=client.startSession();
 let result;
 try{
  try{
   await session.withTransaction(async()=>{
    const prior=await orders.findOne({checkoutKey:q.requestKey},{session});
    if(prior){result=restore(prior);return;}
    const rows=await products.find({productId:{$in:q.items.map(i=>i.productId)},active:false,synthetic:true,catalogueState:'demo',priceConfirmed:false},{session}).toArray();
    const quote=quoteDraft(q,rows),{previewOnly,...totals}=quote;
    const now=new Date(),common={schemaVersion:1,createdAt:now,updatedAt:now,synthetic:true};
    const customer=await customers.insertOne({...common,...q.customer,whatsappConsent:false},{session});
    const orderNumber='TEST-ORDER-'+randomUUID();
    const order={...common,orderNumber,checkoutKey:q.requestKey,requestFingerprint:fp,customerId:customer.insertedId,customer:q.customer,shippingAddress:q.shippingAddress,...totals,status:'draft',paymentStatus:'unpaid'};
    await orders.insertOne(order,{session});
    result={orderNumber,totalPaise:order.totalPaise,status:order.status,paymentStatus:order.paymentStatus,replay:false};
   });
  }catch(e){
   if(e?.code!==11000)throw e;
   const prior=await orders.findOne({checkoutKey:q.requestKey});if(!prior)throw e;result=restore(prior);
  }
  return result;
 }finally{await session.endSession();}
}
module.exports={normalizeCheckout,quoteDraft,createSyntheticCheckout};
