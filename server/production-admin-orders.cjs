'use strict';
const {randomUUID}=require('node:crypto');
const {listQuery,validateChange}=require('./admin-orders.cjs');
const DB='throttleworks_production',ORDER=/^TW-ORDER-[a-f0-9-]{36}$/i;
const filter={synthetic:false,paymentProvider:'razorpay_live',orderNumber:ORDER};
const basic={_id:0,orderNumber:1,createdAt:1,updatedAt:1,status:1,paymentStatus:1,currency:1,totalPaise:1};
function fail(message,status=400){throw Object.assign(Error(message),{status})}
function guard(db){if(db.databaseName!==DB)fail('production_database_required',403)}
function safeOrder(o){return {orderNumber:o.orderNumber,createdAt:o.createdAt,updatedAt:o.updatedAt,status:o.status,paymentStatus:o.paymentStatus,currency:o.currency,totalPaise:o.totalPaise}}
function allowedNext(o){if(o.synthetic!==false||o.paymentProvider!=='razorpay_live'||o.paymentStatus!=='paid'||!ORDER.test(o.orderNumber)||!o.providerPaymentId)return [];return ({confirmed:['processing'],processing:['shipped'],shipped:['delivered']})[o.status]||[]}
async function summary(db){guard(db);const orders=db.collection('orders'),events=db.collection('payment_events');const [orderCount,paidCount,captureCount]=await Promise.all([orders.countDocuments(filter),orders.countDocuments({...filter,paymentStatus:'paid'}),events.countDocuments({synthetic:false,provider:'razorpay_live',eventType:'captured',verified:true})]);return {orderCount,paidCount,captureCount}}
async function list(db,q){
 guard(db);const {filter:stageFilter,page,limit}=listQuery(q),{synthetic,orderNumber,...criteria}=stageFilter;
 const conditions={...filter,...criteria},c=db.collection('orders');
 const [total,rows]=await Promise.all([c.countDocuments(conditions),c.find(conditions,{projection:basic}).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).toArray()]);
 return {page,limit,total,orders:rows.map(safeOrder)};
}
async function details(db,id,role){
 guard(db);if(!ORDER.test(id))fail('order_not_found',404);
 const o=await db.collection('orders').findOne({...filter,orderNumber:id},{projection:{...basic,_id:1,synthetic:1,paymentProvider:1,providerPaymentId:1,providerOrderId:1,gatewayAttemptState:1,subtotalPaise:1,shippingPaise:1,taxPaise:1,taxMode:1,taxInclusive:1,items:1,inventoryReservation:1,shippingAddress:1,customer:1}});
 if(!o)fail('order_not_found',404);
 const rows=await db.collection('order_audit').find({orderId:o._id,synthetic:false},{projection:{_id:0,action:1,fromStatus:1,toStatus:1,fromPaymentStatus:1,toPaymentStatus:1,actorId:1,createdAt:1}}).sort({createdAt:-1}).limit(100).toArray();
 const paid=o.paymentStatus==='paid';
 const address=paid?o.shippingAddress:null,customer=paid?o.customer:null;
 return {...safeOrder(o),subtotalPaise:o.subtotalPaise,shippingPaise:o.shippingPaise,taxPaise:o.taxPaise,taxMode:o.taxMode,taxInclusive:o.taxInclusive,
 items:(o.items||[]).map(({productId,name,quantity,unitPricePaise,lineTotalPaise})=>({productId,name,quantity,unitPricePaise,lineTotalPaise})),
 allowedNext:allowedNext(o),inventoryReservation:o.inventoryReservation?.state||'legacy',audit:rows,
 fulfilment:paid&&address&&customer?{name:customer.name,email:customer.email,phone:customer.phone,line1:address.line1,city:address.city,state:address.state,postalCode:address.postalCode,country:address.country}:null,
 ...(role==='owner'?{gatewayAttemptState:o.gatewayAttemptState||null,providerOrderId:o.providerOrderId||null,providerPaymentId:o.providerPaymentId||null}:{})};
}
async function transition(client,db,id,body,username,role){
 guard(db);if(!ORDER.test(id)||!['owner','staff'].includes(role)||typeof username!=='string'||username.length>64)fail('invalid_request',403);
 const change=validateChange(body),session=client.startSession();
 try{await session.withTransaction(async()=>{
  const orders=db.collection('orders'),o=await orders.findOne({...filter,orderNumber:id},{session});
  if(!o)fail('order_not_found',404);if(o.status!==change.fromStatus||!allowedNext(o).includes(change.toStatus))fail('transition_not_allowed',409);
  const now=new Date(),r=await orders.updateOne({_id:o._id,synthetic:false,paymentProvider:'razorpay_live',paymentStatus:'paid',status:o.status,providerPaymentId:o.providerPaymentId},{$set:{status:change.toStatus,updatedAt:now}},{session});
  if(r.modifiedCount!==1)fail('refresh_required',409);
  await db.collection('order_audit').insertOne({orderId:o._id,action:'order_status_changed',fromStatus:o.status,toStatus:change.toStatus,fromPaymentStatus:'paid',toPaymentStatus:'paid',provider:'production_admin',eventId:'fulfilment:'+randomUUID(),actorId:username,createdAt:now,synthetic:false,schemaVersion:1},{session});
 })}finally{await session.endSession()}
 return details(db,id,role);
}
module.exports={summary,list,details,transition,allowedNext,filter};
