'use strict';
const {MongoClient,ObjectId}=require('mongodb');
const {randomUUID}=require('node:crypto');
const {makeTotals}=require('../server/commerce-schema.cjs');
const {paymentCollections,applyTestCapture}=require('../server/payment-audit.cjs');
async function main(){
 if(process.argv[2]!=='--confirm-staging-payment'||process.env.VERCEL_ENV==='production')throw Error('confirm isolated staging');
 if(!process.env.MONGODB_URI)throw Error('missing URI');
 const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:3});
 const db=client.db('throttleworks_staging'),orders=db.collection('orders'),payments=db.collection('payment_events'),audit=db.collection('order_audit'),customers=db.collection('customers');
 const orderId=new ObjectId(),customerId=new ObjectId(),nonce='PAYMENT-SMOKE-'+randomUUID();
 const now=new Date(),common={schemaVersion:1,synthetic:true,createdAt:now,updatedAt:now};
 let started=false;
 try{
  await client.connect();
  for(const [name,def] of Object.entries(paymentCollections)){
   const old=await db.listCollections({name},{nameOnly:false}).next();
   if(!old)await db.createCollection(name,{validator:def.validator,validationLevel:'strict',validationAction:'error'});
   else if(JSON.stringify(old.options?.validator)!==JSON.stringify(def.validator))throw Error('validator differs; stop');
   await db.collection(name).createIndexes(def.indexes);
  }
  started=true;
  await customers.insertOne({_id:customerId,...common,name:'Synthetic buyer',email:'payment-smoke@example.invalid',whatsappConsent:false});
  const order={_id:orderId,...common,orderNumber:nonce,checkoutKey:nonce,customerId,customer:{name:'Synthetic buyer'},shippingAddress:{name:'Synthetic buyer',line1:'Test address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'},currency:'INR',status:'pending_payment',paymentStatus:'unpaid',paymentProvider:'test',providerOrderId:nonce,...makeTotals([{productId:'synthetic-payment-product',name:'Synthetic product',unitPricePaise:19900,quantity:1}],0,0)};
  await orders.insertOne(order);
  const event={provider:'test',eventId:nonce+'-event',providerOrderId:nonce,providerPaymentId:nonce+'-capture',orderId,eventType:'captured',amountPaise:19900,currency:'INR',verified:true,synthetic:true};
  let rejected=false;
  try{await applyTestCapture(client,db,{...event,amountPaise:1});}catch(e){if(e.message==='amount or currency mismatch')rejected=true;else throw e;}
  if(!rejected||(await orders.findOne({_id:orderId})).paymentStatus!=='unpaid'||await payments.countDocuments({orderId})!==0)throw Error('wrong amount not safely rejected');
  if(await applyTestCapture(client,db,event)!=='applied')throw Error('expected applied');
  if(await applyTestCapture(client,db,event)!=='duplicate')throw Error('expected duplicate');
  const saved=await orders.findOne({_id:orderId,synthetic:true});
  if(saved.status!=='confirmed'||saved.paymentStatus!=='paid'||await payments.countDocuments({orderId,synthetic:true})!==1||await audit.countDocuments({orderId,synthetic:true})!==1)throw Error('payment/audit mismatch');
  console.log('STAGING_PAYMENT_AUDIT_PASS mismatch_rejected=1 capture=1 duplicate=1 audit=1');
 }finally{
  try{
   if(started){
    await payments.deleteMany({orderId,synthetic:true});await audit.deleteMany({orderId,synthetic:true});await orders.deleteOne({_id:orderId,synthetic:true});await customers.deleteOne({_id:customerId,synthetic:true});
    if(await payments.countDocuments({orderId,synthetic:true})||await audit.countDocuments({orderId,synthetic:true})||await orders.countDocuments({_id:orderId,synthetic:true})||await customers.countDocuments({_id:customerId,synthetic:true}))throw Error('cleanup incomplete');
    console.log('STAGING_PAYMENT_CLEANUP_PASS');
   }
  }finally{await client.close();}
 }
}
main().catch(e=>{console.error('STAGING_PAYMENT_FAILED',e?.code||e?.name||'unknown');process.exitCode=1});
