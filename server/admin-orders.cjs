'use strict';
const {randomUUID}=require('node:crypto');
const {transitionInventory}=require('./checkout.cjs');
const statuses=['draft','pending_payment','confirmed','processing','shipped','delivered','cancelled'];
const payments=['unpaid','pending','paid','failed','refunded'];
const orderPattern=/^(?:TEST-ORDER-|PAYMENT-SMOKE-|ADMIN-ORDER-SMOKE-)[a-f0-9-]{36}$/i;
const isolated={synthetic:true,orderNumber:orderPattern};
const projection={_id:0,orderNumber:1,createdAt:1,updatedAt:1,status:1,paymentStatus:1,currency:1,totalPaise:1,subtotalPaise:1,shippingPaise:1,taxPaise:1,items:1};
function fail(code,status=400){const e=new Error(code);e.status=status;throw e;}
function staging(db){if(db.databaseName!=='throttleworks_staging')fail('staging_only',403);}
function parseDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('invalid_date');const d=new Date(value+'T00:00:00.000Z');if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==value)fail('invalid_date');return d;}
function listQuery(params){
 for(const k of params.keys())if(!['q','status','payment','from','to','page','limit'].includes(k)||params.getAll(k).length!==1)fail('invalid_filters');
 const q=params.get('q')||'',status=params.get('status')||'',payment=params.get('payment')||'',from=params.get('from')||'',to=params.get('to')||'';
 if(q.length>80||!/^[-a-z0-9]*$/i.test(q)||status&&!statuses.includes(status)||payment&&!payments.includes(payment))fail('invalid_filters');
 const num=(k,def,max)=>{const v=params.get(k);if(v===null)return def;if(!/^[1-9]\d*$/.test(v)||Number(v)>max)fail('invalid_page');return Number(v);};
 const page=num('page',1,1000),limit=num('limit',20,50);
 const filter={...isolated};if(q)filter.$and=[{orderNumber:{$regex:q,$options:'i'}}];if(status)filter.status=status;if(payment)filter.paymentStatus=payment;
 if(from||to){filter.createdAt={};if(from)filter.createdAt.$gte=parseDate(from);if(to){const end=parseDate(to);if(from&&end<filter.createdAt.$gte)fail('invalid_date_range');end.setUTCDate(end.getUTCDate()+1);filter.createdAt.$lt=end;}}
 return {filter,page,limit};
}
function allowedNext(order){
 if(!order||order.synthetic!==true||!orderPattern.test(order.orderNumber||''))return [];
 // A provider attempt may have been created even when the order still says draft;
 // a failed Razorpay payment can be retried. Do not free its hold on ambiguity.
 if(['draft','pending_payment'].includes(order.status)&&['unpaid','failed'].includes(order.paymentStatus)&&
    (order.paymentProvider===undefined||order.paymentProvider==='test'))return ['cancelled'];
 if(order.paymentStatus!=='paid'||order.paymentProvider!=='test')return [];
 return ({confirmed:['processing'],processing:['shipped'],shipped:['delivered']})[order.status]||[];
}
function validateChange(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==2||!statuses.includes(body.fromStatus)||!statuses.includes(body.toStatus)||body.fromStatus===body.toStatus)fail('invalid_status_change');
 return body;
}
function safeOrder(order){return {orderNumber:order.orderNumber,createdAt:order.createdAt,updatedAt:order.updatedAt,status:order.status,paymentStatus:order.paymentStatus,currency:order.currency,totalPaise:order.totalPaise};}
async function listOrders(db,params){
 staging(db);const {filter,page,limit}=listQuery(params),orders=db.collection('orders');
 const [total,rows]=await Promise.all([orders.countDocuments(filter),orders.find(filter,{projection:{_id:0,orderNumber:1,createdAt:1,updatedAt:1,status:1,paymentStatus:1,currency:1,totalPaise:1}}).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).toArray()]);
 return {page,limit,total,orders:rows.map(safeOrder)};
}
async function orderDetails(db,id){
 staging(db);if(!orderPattern.test(id))fail('order_not_found',404);
 const order=await db.collection('orders').findOne({...isolated,orderNumber:id},{projection:{...projection,_id:1,synthetic:1,paymentProvider:1,inventoryReservation:1}});
 if(!order)fail('order_not_found',404);
 const events=await db.collection('order_audit').find({orderId:order._id,synthetic:true},{projection:{_id:0,action:1,fromStatus:1,toStatus:1,fromPaymentStatus:1,toPaymentStatus:1,actor:1,actorId:1,createdAt:1}}).sort({createdAt:-1,_id:-1}).limit(100).toArray();
 return {...safeOrder(order),subtotalPaise:order.subtotalPaise,shippingPaise:order.shippingPaise,taxPaise:order.taxPaise,items:(order.items||[]).map(({productId,name,quantity,unitPricePaise,lineTotalPaise})=>({productId,name,quantity,unitPricePaise,lineTotalPaise})),allowedNext:allowedNext(order),inventoryReservation:['held','none','consumed','released'].includes(order.inventoryReservation?.state)?order.inventoryReservation.state:'legacy',audit:events};
}
async function changeStatus(client,db,id,raw,actorId='staging_test_owner'){
 if(typeof actorId!=='string'||!/^(?:staging_test_owner|staging_(?:owner|staff):[A-Za-z0-9._@-]{1,64})$/.test(actorId))fail('invalid_actor',403);
 staging(db);if(!orderPattern.test(id))fail('order_not_found',404);const change=validateChange(raw),session=client.startSession();
 try{
  await session.withTransaction(async()=>{
   const orders=db.collection('orders'),audit=db.collection('order_audit');
   const order=await orders.findOne({...isolated,orderNumber:id},{session,projection:{_id:1,orderNumber:1,synthetic:1,status:1,paymentStatus:1,paymentProvider:1,inventoryReservation:1,items:1}});
   if(!order)fail('order_not_found',404);
   if(order.status!==change.fromStatus)fail('refresh_required',409);
   if(!allowedNext(order).includes(change.toStatus))fail('transition_not_allowed',409);
   const now=new Date(),eventId='ORDER-ADMIN-'+randomUUID();
   const reservationSet=change.toStatus==='cancelled'?await transitionInventory(db,order,'released',session,now):{};
   // Observe the provider atomically; a concurrent gateway claim must not be overwritten.
   const r=await orders.updateOne({_id:order._id,synthetic:true,orderNumber:id,status:order.status,paymentStatus:order.paymentStatus,
    paymentProvider:order.paymentProvider===undefined?{$exists:false}:order.paymentProvider},
    {$set:{status:change.toStatus,updatedAt:now,...reservationSet}},{session});
   if(r.modifiedCount!==1)fail('refresh_required',409);
   await audit.insertOne({orderId:order._id,action:'order_status_changed',fromStatus:order.status,toStatus:change.toStatus,fromPaymentStatus:order.paymentStatus,toPaymentStatus:order.paymentStatus,provider:'local_staging_admin',eventId,actor:'admin',actorId,createdAt:now,schemaVersion:1,synthetic:true},{session});
  });
 }finally{await session.endSession();}
 return orderDetails(db,id);
}
module.exports={listQuery,allowedNext,validateChange,listOrders,orderDetails,changeStatus};
