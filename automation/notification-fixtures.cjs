'use strict';
async function runNotificationFixtures(){
 const time=1700000000000;
 const order={synthetic:true,id:'111111111111111111111111',customerId:'222222222222222222222222',orderNumber:'TEST-ORDER-11111111-1111-4111-8111-111111111111',status:'confirmed',paymentStatus:'paid',totalPaise:449900,providerPaymentId:'fictional-payment'};
 const customer={synthetic:true,id:order.customerId,whatsappConsent:true,optedOut:false,channelVerified:true};
 const capture={synthetic:true,eventId:'FIXTURE-confirm',orderId:order.id,verified:true,eventType:'captured',providerPaymentId:order.providerPaymentId,amountPaise:order.totalPaise,currency:'INR'};
 const event={synthetic:true,eventId:'FIXTURE-confirm',orderId:order.id,occurredAt:time,action:'payment_captured',actor:'verified_payment_event',fromStatus:'pending_payment',fromPaymentStatus:'pending',toStatus:'confirmed',toPaymentStatus:'paid'};
 const bundles=new Map(),claimed=new Set();
 const make=(name,e={},o={},c={},p={})=>{const eventId='FIXTURE-'+name;bundles.set(eventId,{event:{...event,eventId,...e},order:{...order,...o},customer:{...customer,...c},capture:{...capture,...p}});return eventId;};
 const confirm=make('confirm');
 const ignored=make('optout',{}, {},{optedOut:true},{eventId:'FIXTURE-optout'});
 const unconsented=make('no-consent',{}, {},{whatsappConsent:false},{eventId:'FIXTURE-no-consent'});
 const badIdentity=make('wrong-customer',{}, {},{id:'333333333333333333333333'},{eventId:'FIXTURE-wrong-customer'});
 const unverified=make('unverified',{}, {}, {},{eventId:'FIXTURE-unverified',verified:false});
 const unpaid=make('unpaid',{}, {paymentStatus:'pending'}, {}, {eventId:'FIXTURE-unpaid'});
 const stale=make('stale',{occurredAt:time-300001},{},{},{eventId:'FIXTURE-stale'});
 const duplicate=make('duplicate',{}, {}, {},{eventId:'FIXTURE-duplicate'});
 const shipped=make('ship',{action:'order_status_changed',actor:'admin',provider:'local_staging_admin',fromStatus:'processing',fromPaymentStatus:'paid',toStatus:'shipped'},{status:'shipped'});
 const delivered=make('deliver',{action:'order_status_changed',actor:'admin',provider:'local_staging_admin',fromStatus:'shipped',fromPaymentStatus:'paid',toStatus:'delivered'},{status:'delivered'});
 const invalidTransition=make('fake-shipment',{action:'order_status_changed',actor:'admin',provider:'local_staging_admin',fromStatus:'draft',fromPaymentStatus:'paid',toStatus:'shipped'},{status:'shipped'});
 const service=makeNotificationPreviewer({now:()=>time,lookup:async id=>bundles.get(id),claim:async id=>{if(claimed.has(id))return false;claimed.add(id);return true;}});
 const results=[];
 for(const [scenario,id] of [['confirmed',confirm],['same event replay',confirm],['different event same transition',duplicate],['shipped',shipped],['delivered',delivered],['opted out',ignored],['no opt-in',unconsented],['wrong customer',badIdentity],['unverified capture',unverified],['unpaid',unpaid],['stale event',stale],['invalid transition',invalidTransition],['unknown event','FIXTURE-unknown']])results.push({scenario,...await service(id)});
 return results;
}
module.exports={runNotificationFixtures};
