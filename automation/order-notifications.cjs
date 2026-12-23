'use strict';
// Private fixture harness, not a sender, webhook, or production event consumer.
const ID=/^TEST-ORDER-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HEX=/^[a-f0-9]{24}$/;
const result=(outcome,reason,reply=null)=>({outcome,reason,reply,previewOnly:true,sendAllowed:false});
function makeNotificationPreviewer({now=()=>Date.now(),lookup,claim}){
 if(typeof lookup!=='function'||typeof claim!=='function')throw Error('private lookup and claim required');
 return async function preview(eventId){
  try{
   if(typeof eventId!=='string'||!/^FIXTURE-[a-z0-9-]{1,100}$/.test(eventId))return result('suppressed','invalid_event');
   // Only server-owned stored event and order data; caller provides an opaque event ID.
   const bundle=await lookup(eventId);
   if(!bundle)return result('suppressed','unverified_event');
   const {event,order,customer,capture}=bundle;
   if(!event||!order||!customer||event.synthetic!==true||order.synthetic!==true||customer.synthetic!==true||event.eventId!==eventId||!ID.test(order.orderNumber)||!HEX.test(order.id)||!HEX.test(customer.id)||event.orderId!==order.id||order.customerId!==customer.id||customer.whatsappConsent!==true||customer.optedOut!==false||customer.channelVerified!==true)return result('suppressed','identity_or_consent');
   if(!Number.isSafeInteger(event.occurredAt)||event.occurredAt>now()||now()-event.occurredAt>300000||order.status!==event.toStatus||order.paymentStatus!=='paid'||event.toPaymentStatus!=='paid')return result('suppressed','stale_or_unpaid');
   if(!capture||capture.synthetic!==true||capture.verified!==true||capture.eventType!=='captured'||capture.orderId!==order.id||capture.providerPaymentId!==order.providerPaymentId||capture.amountPaise!==order.totalPaise||capture.currency!=='INR'||!Number.isSafeInteger(order.totalPaise)||order.totalPaise<=0)return result('suppressed','unverified_capture');
   let type,reply;
   if(event.action==='payment_captured'&&event.actor==='verified_payment_event'&&event.fromStatus==='pending_payment'&&event.fromPaymentStatus!=='paid'&&event.toStatus==='confirmed'&&capture.eventId===eventId){
    type='confirmed';reply='Your fictional test order is confirmed and payment has been verified.';
   }else if(event.action==='order_status_changed'&&event.actor==='admin'&&event.provider==='local_staging_admin'&&event.fromPaymentStatus==='paid'&&event.fromStatus==='processing'&&event.toStatus==='shipped'){
    type='shipped';reply='Your fictional test order has shipped. Tracking details will be shared when verified.';
   }else if(event.action==='order_status_changed'&&event.actor==='admin'&&event.provider==='local_staging_admin'&&event.fromPaymentStatus==='paid'&&event.fromStatus==='shipped'&&event.toStatus==='delivered'){
    type='delivered';reply='Your fictional test order is marked delivered.';
   }else return result('suppressed','unsupported_transition');
   // Semantic idempotency: changing the upstream event ID must not create another status notification.
   if(!await claim(order.id+':'+type))return result('suppressed','duplicate');
   return result('preview',type,reply);
  }catch{return result('suppressed','verification_unavailable');}
 };
}
module.exports={makeNotificationPreviewer};
