'use strict';
const {createHmac,timingSafeEqual,randomBytes}=require('node:crypto');
const UUID=/^TEST-ORDER-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OWNER=/^[0-9a-f]{24}$/;
const STATES=new Set(['draft','pending_payment','confirmed','processing','shipped','delivered','cancelled']);
const PAYMENT=new Set(['unpaid','pending','paid','failed','refunded']);
const DENIED='I could not securely verify this order. Please use the verified support channel.';
const preview=(intent,reply,handoff=true)=>({previewOnly:true,sendAllowed:false,intent,reply,handoff});
const fail=()=>preview('order_unverified',DENIED);
const mac=(key,body)=>createHmac('sha256',key).update(body).digest('base64url');
function makePrivateOrderStatus({key,lookup,now=()=>Date.now()}){
 if(!Buffer.isBuffer(key)||key.length<32||typeof lookup!=='function')throw Error('private test configuration required');
 const used=new Map();
 // This issuer is ONLY a synthetic harness; never expose as a customer endpoint.
 function issueSyntheticClaim({customerId,orderNumber}){
  if(!OWNER.test(customerId)||!UUID.test(orderNumber))throw Error('invalid fictional fixture');
  const body=Buffer.from(JSON.stringify({aud:'tw-private-order-status',sub:customerId,order:orderNumber,iat:now(),nonce:randomBytes(16).toString('hex')})).toString('base64url');
  return body+'.'+mac(key,body);
 }
 async function lookupOrder({orderNumber,claim}={}){
  const t=now();let c;
  try{
   if(typeof orderNumber!=='string'||!UUID.test(orderNumber)||typeof claim!=='string'||claim.length>1024||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(claim))return fail();
   const [body,sig]=claim.split('.');const a=Buffer.from(sig),b=Buffer.from(mac(key,body));
   if(a.length!==b.length||!timingSafeEqual(a,b))return fail();
   c=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));
   if(c.aud!=='tw-private-order-status'||!OWNER.test(c.sub)||c.order!==orderNumber||!Number.isSafeInteger(c.iat)||c.iat>t||t-c.iat>120000||!(/^[0-9a-f]{32}$/.test(c.nonce)))return fail();
   for(const [nonce,expiry] of used)if(expiry<t)used.delete(nonce);
   if(used.has(c.nonce)||used.size>=10000)return fail();
   used.set(c.nonce,c.iat+120000); // consume before I/O, including denied lookups.
   const row=await lookup({synthetic:true,orderNumber,customerId:c.sub});
   if(!row||row.synthetic!==true||row.orderNumber!==orderNumber||String(row.customerId)!==c.sub||!STATES.has(row.status)||!PAYMENT.has(row.paymentStatus))return fail();
   return preview('order_status','Fictional order preview: '+row.status.replaceAll('_',' ')+'. Payment: '+row.paymentStatus+'.',false);
  }catch{return fail();}
 }
 return {issueSyntheticClaim,lookupOrder};
}
module.exports={makePrivateOrderStatus,DENIED};
