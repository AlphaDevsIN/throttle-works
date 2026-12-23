'use strict';
const A='111111111111111111111111',B='222222222222222222222222';
const ORDER='TEST-ORDER-11111111-1111-4111-8111-111111111111';
const OTHER='TEST-ORDER-22222222-2222-4222-8222-222222222222';
async function runPrivateOrderFixtures(){
 const key=randomBytes(32); let clock=1700000000000;let reads=0;
 const rows=[{synthetic:true,customerId:A,orderNumber:ORDER,status:'shipped',paymentStatus:'paid',shippingAddress:'PRIVATE FICTIONAL ADDRESS'},{synthetic:true,customerId:B,orderNumber:OTHER,status:'processing',paymentStatus:'paid'}];
 const service=makePrivateOrderStatus({key,now:()=>clock,lookup:async q=>{reads++;return rows.find(r=>r.synthetic===q.synthetic&&r.orderNumber===q.orderNumber&&r.customerId===q.customerId);}});
 const claim=(customerId,orderNumber)=>service.issueSyntheticClaim({customerId,orderNumber});
 const results=[];
 const check=async(name,input)=>results.push({scenario:name,...await service.lookupOrder(input)});
 const valid=claim(A,ORDER);
 await check('verified owner',{orderNumber:ORDER,claim:valid});
 await check('replayed claim',{orderNumber:ORDER,claim:valid});
 await check('wrong owner',{orderNumber:ORDER,claim:claim(B,ORDER)});
 await check('claim for different order',{orderNumber:OTHER,claim:claim(A,ORDER)});
 await check('missing claim',{orderNumber:ORDER});
 const signed=claim(A,ORDER);const tampered=signed.slice(0,-1)+(signed.endsWith('a')?'b':'a');
 await check('tampered claim',{orderNumber:ORDER,claim:tampered});
 const expired=claim(A,ORDER);clock+=120001;
 await check('expired claim',{orderNumber:ORDER,claim:expired});
 const missing='TEST-ORDER-33333333-3333-4333-8333-333333333333';
 await check('missing order',{orderNumber:missing,claim:claim(A,missing)});
 return {results,reads};
}
module.exports={runPrivateOrderFixtures};
