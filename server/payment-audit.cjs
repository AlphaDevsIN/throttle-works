'use strict';
const {transitionInventory}=require('./checkout.cjs');
const str=maxLength=>({bsonType:'string',minLength:1,maxLength});
const oid={bsonType:'objectId'};
const money={bsonType:'int',minimum:0,maximum:1000000000};
const date={bsonType:'date'};
const synthetic={bsonType:'bool'};
const version={bsonType:'int',enum:[1]};
const schema=(required,properties)=>({$jsonSchema:{bsonType:'object',required,properties}});
const paymentCollections={
 payment_events:{
  validator:schema(['provider','eventId','providerOrderId','providerPaymentId','orderId','eventType','amountPaise','currency','verified','receivedAt','processedAt','schemaVersion'],{
   provider:str(40),eventId:str(200),providerOrderId:str(200),providerPaymentId:str(200),orderId:oid,eventType:{enum:['captured','failed','refunded']},
   amountPaise:money,currency:{enum:['INR']},verified:{enum:[true]},receivedAt:date,processedAt:date,synthetic,schemaVersion:version
  }),
  indexes:[
   {key:{provider:1,eventId:1},unique:true,name:'provider_event_unique'},
   {key:{provider:1,providerPaymentId:1},unique:true,name:'capture_reference_unique',partialFilterExpression:{eventType:'captured'}},
   {key:{orderId:1,processedAt:-1},name:'payment_order_history'}
  ]
 },
 order_audit:{
  validator:schema(['orderId','action','fromStatus','toStatus','fromPaymentStatus','toPaymentStatus','provider','eventId','actor','createdAt','schemaVersion'],{
   orderId:oid,action:{enum:['payment_captured','payment_failed','payment_refunded','order_status_changed']},
   fromStatus:str(32),toStatus:str(32),fromPaymentStatus:str(32),toPaymentStatus:str(32),provider:str(40),eventId:str(200),
   actor:{enum:['verified_payment_event','admin','system']},createdAt:date,synthetic,schemaVersion:version
  }),
  indexes:[{key:{provider:1,eventId:1,action:1},unique:true,name:'audit_event_action_unique'},{key:{orderId:1,createdAt:-1},name:'audit_order_history'}]
 }
};
function assertCapture(order,event){
 if(!order||order.synthetic!==true||event.synthetic!==true||!['test','razorpay_test'].includes(event.provider)||event.verified!==true||
  order.paymentProvider!==event.provider||event.eventType!=='captured')throw Error('synthetic verified capture required');
 if(typeof event.eventId!=='string'||!event.eventId||event.eventId.length>200||
    typeof event.providerPaymentId!=='string'||!event.providerPaymentId||event.providerPaymentId.length>200||
    typeof event.providerOrderId!=='string'||!event.providerOrderId||event.providerOrderId.length>200)throw Error('invalid references');
 if(String(event.orderId)!==String(order._id)||event.providerOrderId!==order.providerOrderId)throw Error('order reference mismatch');
 if(!Number.isSafeInteger(event.amountPaise)||event.amountPaise!==order.totalPaise||event.currency!=='INR'||event.currency!==order.currency)throw Error('amount or currency mismatch');
 if(order.status!=='pending_payment'||!['unpaid','pending'].includes(order.paymentStatus))throw Error('order not payable');
 return true;
}
function sameEvent(saved,event){
 return ['provider','eventId','providerOrderId','providerPaymentId','eventType','amountPaise','currency','verified','synthetic'].every(k=>saved[k]===event[k])&&String(saved.orderId)===String(event.orderId);
}
// Test only. Real gateway adapters must verify raw webhook signatures before constructing a verified event.
// This function is never invoked by an HTTP endpoint and refuses non-synthetic orders.
async function applyTestCapture(client,db,event){
 if(db.databaseName!=='throttleworks_staging'||event?.synthetic!==true||!['test','razorpay_test'].includes(event.provider)||event.verified!==true||event.eventType!=='captured')throw Error('synthetic verified capture required');
 const session=client.startSession();
 let result;
 try{
  await session.withTransaction(async()=>{
   const payments=db.collection('payment_events'),orders=db.collection('orders'),audit=db.collection('order_audit');
   const prior=await payments.findOne({provider:event.provider,eventId:event.eventId},{session});
   if(prior){if(!sameEvent(prior,event))throw Error('event identity conflict');result='duplicate';return;}
   const order=await orders.findOne({_id:event.orderId,synthetic:true},{session});
   assertCapture(order,event);
   const now=new Date();
   // Explicit allowlist: no raw payload, payment card details or secret material is retained.
   await payments.insertOne({provider:event.provider,eventId:event.eventId,providerOrderId:event.providerOrderId,providerPaymentId:event.providerPaymentId,orderId:event.orderId,eventType:'captured',amountPaise:event.amountPaise,currency:'INR',verified:true,receivedAt:now,processedAt:now,schemaVersion:1,synthetic:true},{session});
   const reservationSet=await transitionInventory(db,order,'consumed',session,now);
   const updated=await orders.updateOne({_id:order._id,synthetic:true,status:'pending_payment',paymentStatus:order.paymentStatus,totalPaise:event.amountPaise,providerOrderId:event.providerOrderId,paymentProvider:event.provider},{$set:{status:'confirmed',paymentStatus:'paid',providerPaymentId:event.providerPaymentId,updatedAt:now,...reservationSet}},{session});
   if(updated.modifiedCount!==1)throw Error('order changed before capture');
   await audit.insertOne({orderId:order._id,action:'payment_captured',fromStatus:order.status,toStatus:'confirmed',fromPaymentStatus:order.paymentStatus,toPaymentStatus:'paid',provider:event.provider,eventId:event.eventId,actor:'verified_payment_event',createdAt:now,schemaVersion:1,synthetic:true},{session});
   result='applied';
  });
  return result;
 }finally{await session.endSession();}
}
module.exports={paymentCollections,assertCapture,sameEvent,applyTestCapture};
