'use strict';
const {createSandboxAdapter,verifyCheckoutSignature}=require('./razorpay-test.cjs');
const {createSyntheticCheckout}=require('./checkout.cjs');
const {applyTestCapture}=require('./payment-audit.cjs');
const {orderDetails}=require('./admin-orders.cjs');
const requestPattern=/^TEST-[a-f0-9-]{36}$/i;
const orderPattern=/^TEST-ORDER-[a-f0-9-]{36}$/i;
const payPattern=/^pay_[A-Za-z0-9]{1,80}$/;
function error(code,status=400){const e=new Error(code);e.status=status;throw e;}
function guardDb(db){if(db.databaseName!=='throttleworks_staging')error('staging_only',403);}
function checkoutInput(requestKey,productId,quantity){
 const name='Synthetic checkout buyer';
 return {requestKey,items:[{productId,quantity}],customer:{name,email:'checkout-smoke@example.invalid'},shippingAddress:{name,line1:'Synthetic checkout address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'}};
}
function verifyRef(body){if(typeof body?.requestKey!=='string'||typeof body?.orderNumber!=='string'||!requestPattern.test(body.requestKey)||!orderPattern.test(body.orderNumber))error('invalid_test_reference');}
async function getOrder(db,body){guardDb(db);verifyRef(body);const o=await db.collection('orders').findOne({orderNumber:body.orderNumber,checkoutKey:body.requestKey,synthetic:true,paymentProvider:'razorpay_test'});if(!o)error('test_order_not_found',404);return o;}
async function startCheckout(client,db,body,adapter=createSandboxAdapter()){
 guardDb(db);
 if(typeof body?.requestKey!=='string'||!requestPattern.test(body.requestKey)||typeof body.productId!=='string'||! /^[1-9]\d{0,8}$/.test(body.productId)||!Number.isInteger(body.quantity)||body.quantity<1||body.quantity>3)error('invalid_test_checkout');
 const result=await createSyntheticCheckout(client,db,checkoutInput(body.requestKey,body.productId,body.quantity));
 const orders=db.collection('orders'), filter={synthetic:true,checkoutKey:body.requestKey,orderNumber:result.orderNumber};
 const initial=await orders.findOne(filter);
 if(initial.paymentProvider==='razorpay_test'&&initial.providerOrderId&&initial.status==='pending_payment'&&initial.paymentStatus==='pending')return {orderNumber:initial.orderNumber,providerOrderId:initial.providerOrderId,totalPaise:initial.totalPaise,keyId:adapter.publicKeyId,replay:true};
 if(initial.paymentProvider||initial.status!=='draft'||initial.paymentStatus!=='unpaid')error('attempt_already_started_or_reconcile_required',409);
 // Persist intent before external request; never retry an uncertain create. The provider receipt is deterministic.
 const claimed=await orders.updateOne({...filter,status:'draft',paymentStatus:'unpaid',paymentProvider:{$exists:false}},{$set:{paymentProvider:'razorpay_test',paymentAttemptState:'creating',updatedAt:new Date()}});
 if(claimed.modifiedCount!==1)error('attempt_already_started_or_reconcile_required',409);
 const provider=await adapter.createOrder(initial);
 // Unique provider-order mapping (MongoDB _id uniqueness); bind mapping and order atomically.
 const session=client.startSession();
 try{await session.withTransaction(async()=>{
  await db.collection('razorpay_test_attempts').insertOne({_id:provider.providerOrderId,orderId:initial._id,receipt:provider.receipt,synthetic:true,createdAt:new Date()},{session});
  const updated=await orders.updateOne({...filter,paymentProvider:'razorpay_test',paymentAttemptState:'creating',status:'draft',paymentStatus:'unpaid'},{$set:{providerOrderId:provider.providerOrderId,paymentAttemptState:'linked',status:'pending_payment',paymentStatus:'pending',updatedAt:new Date()}},{session});
  if(updated.modifiedCount!==1)error('attempt_reconcile_required',409);
 });}finally{await session.endSession();}
 return {orderNumber:result.orderNumber,providerOrderId:provider.providerOrderId,totalPaise:result.totalPaise,keyId:adapter.publicKeyId,replay:false};
}
async function finishCheckout(client,db,body,adapter=createSandboxAdapter(),env=process.env){
 if(typeof body?.paymentId!=='string'||typeof body?.signature!=='string'||!payPattern.test(body.paymentId)||! /^[a-f0-9]{64}$/i.test(body.signature))error('invalid_verification');
 const order=await getOrder(db,body);
 const mapping=await db.collection('razorpay_test_attempts').findOne({_id:order.providerOrderId,orderId:order._id,synthetic:true});
 if(!mapping)error('attempt_reconcile_required',409);
 if(order.paymentStatus==='paid'){
  if(order.providerPaymentId!==body.paymentId||!verifyCheckoutSignature(env.RAZORPAY_TEST_KEY_SECRET,order.providerOrderId,body.paymentId,body.signature))error('invalid_verification',403);
  return {...await inspectCheckout(db,body),replay:true};
 }
 const capture=await adapter.verifyCheckoutCapture(order,{paymentId:body.paymentId,signature:body.signature});
 const event={...capture,orderId:order._id,eventId:'checkout:'+capture.providerPaymentId,eventType:'captured'};
 await applyTestCapture(client,db,event);
 return {...await inspectCheckout(db,body),replay:false};
}
async function inspectCheckout(db,body){
 const order=await getOrder(db,body);
 const details=await orderDetails(db,order.orderNumber);
 const paymentCount=await db.collection('payment_events').countDocuments({orderId:order._id,synthetic:true,provider:'razorpay_test',eventType:'captured'});
 const auditCount=await db.collection('order_audit').countDocuments({orderId:order._id,synthetic:true,provider:'razorpay_test',action:'payment_captured'});
 return {orderNumber:order.orderNumber,paymentStatus:details.paymentStatus,status:details.status,totalPaise:details.totalPaise,paymentCount,auditCount};
}
async function failedCheckout(db,body,adapter=createSandboxAdapter()){
 const order=await getOrder(db,body);
 if(typeof body.paymentId!=='string'||!payPattern.test(body.paymentId))error('invalid_failure_reference');
 await adapter.verifyFailedPayment(order,body.paymentId);
 const state=await inspectCheckout(db,body);
 return {...state,providerFailureVerified:true};
}
module.exports={checkoutInput,startCheckout,finishCheckout,inspectCheckout,failedCheckout};
