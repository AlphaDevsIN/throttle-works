'use strict';
const C=require('./production-commerce.cjs');
const {createLiveAdapter,liveConfig}=require('./razorpay-live.cjs');
const {verifyWebhookSignature}=require('./razorpay-test.cjs');
const DOMAIN='https://throttlearts.com';
const unavailable=()=>new Response(JSON.stringify({ok:false,error:'checkout_unavailable'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
function dbConfig(e){
 try{const u=new URL(e.TW_PROD_DB_URI);return u.protocol==='mongodb+srv:'&&u.hostname==='throttleworksproduction.f5h3byg.mongodb.net'&&u.username==='tw_production_app'&&!!u.password&&!u.port&&!u.search&&!u.hash&&['/','/throttleworks_production'].includes(u.pathname)}catch{return false}
}
function policyConfig(e){try{const p=JSON.parse(e.TW_PROD_COMMERCE_POLICY);if(p.approved!==true||p.currency!=='INR'||p.shippingMode!=='included'||p.shippingPaise!==0||(p.taxMode==='inclusive_gst'?(p.deliveryScope!=='india'||p.registeredRegular!==true||p.taxRatesConfirmed!==true):!C.noGstPolicy(p))||p.invoiceReady!==true||p.fulfilmentReady!==true||p.catalogueApproved!==true)return null;return p}catch{return null}}
async function bytes(req,max){
 if(!req.body)throw Object.assign(Error('invalid body'),{status:400});
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();throw Object.assign(Error('body too large'),{status:413})}chunks.push(Buffer.from(r.value))}}finally{reader.releaseLock()}
 if(!size)throw Object.assign(Error('invalid body'),{status:400});return Buffer.concat(chunks);
}
const response=(status,obj)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
async function rate(db,route,clock){
 // Global budget; additional provider-side abuse controls are needed before enabling.
 const n=route==='start'?10:route==='quote'?90:120,now=clock(),bucket=Math.floor(now/60000),c=db.collection('commerce_rate_limits');
 let r;try{r=await c.findOneAndUpdate({_id:route+':'+bucket},{$inc:{attempts:1},$setOnInsert:{expiresAt:new Date((bucket+3)*60000)}},{upsert:true,returnDocument:'after'})}
 catch(e){if(e.code!==11000)throw e;r=await c.findOneAndUpdate({_id:route+':'+bucket},{$inc:{attempts:1}},{returnDocument:'after'})}
 if(!r||r.attempts>n)throw Object.assign(Error('rate limited'),{status:429});
}
function createHandler({env=process.env,connect,adapterFactory=createLiveAdapter,clock=Date.now,commerce=C,enquiryOnly=false}={}){
 let initialized;
 return async function handler(req){
  let u;try{u=new URL(req.url);if(typeof req.headers?.get!=='function')throw Error('invalid request')}catch{return response(404,{ok:false,error:'not_found'})}
  const route=u.searchParams.get('route');
  if(u.origin!==DOMAIN||env.VERCEL_ENV!=='production'||!dbConfig(env))return response(404,{ok:false,error:'not_found'});
  const readOnly=route==='catalogue'||route==='image';
  if(readOnly?req.method!=='GET':req.method!=='POST')return response(405,{ok:false,error:'method_not_allowed'});
  if(!['webhook','quote','start','verify','status','catalogue','image'].includes(route))return response(404,{ok:false,error:'not_found'});
  const isWebhook=route==='webhook',newOrder=route==='quote'||route==='start'||readOnly;
  const enabled=env.TW_PROD_PAYMENT_ENABLED==='true',recover=env.TW_PROD_WEBHOOK_ENABLED==='true';
  // Enquiry mode must never create new payment orders, even for cached clients.
  if(enquiryOnly&&(route==='start'||route==='quote'))return response(503,{ok:false,error:'payments_unavailable'});
  if(isWebhook?!recover:readOnly&&enquiryOnly?false:newOrder?!enabled:!enabled&&!recover)return response(404,{ok:false,error:'not_found'});
  if(!isWebhook&&!readOnly&&req.headers.get('origin')!==DOMAIN)return response(403,{ok:false,error:'origin_rejected'});
  if(!readOnly&&!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return response(415,{ok:false,error:'invalid_content_type'});
  const policy=newOrder?policyConfig(env):null;if(newOrder&&!policy)return unavailable();
  if(!(readOnly&&enquiryOnly)){try{liveConfig(env)}catch{return unavailable()}}
  try{
   const raw=readOnly?null:await bytes(req,isWebhook?65536:16384);
   const signature=req.headers.get('x-razorpay-signature');
   if(isWebhook&&!verifyWebhookSignature(env.RAZORPAY_LIVE_WEBHOOK_SECRET,raw,signature))return response(401,{ok:false,error:'invalid_signature'});
   let body;if(!isWebhook&&!readOnly){try{body=JSON.parse(raw.toString('utf8'))}catch{return response(400,{ok:false,error:'invalid_request'})}}
   // Connect and create indexes only after strict environment and request gates.
   const {db,client}=await connect();if(db.databaseName!==C.DB)return unavailable();
   if(!initialized)initialized=Promise.all([commerce.prepare(db),db.collection('commerce_rate_limits').createIndex({expiresAt:1},{expireAfterSeconds:0})]).catch(e=>{initialized=undefined;throw e});await initialized;
   if(!isWebhook)await rate(db,route,clock);
      if(route==='image'){
    const productId=u.searchParams.get('productId'),file=u.searchParams.get('file');
    if(!/^[1-9]\d{0,8}$/.test(productId||'')||!/^\/images\/tw-upload-[a-f0-9]{32}\.(jpg|png|webp)$/.test(file||''))return response(404,{ok:false,error:'not_found'});
    const p=await db.collection('products').findOne({productId,synthetic:false,active:true,priceConfirmed:true,catalogueState:'published',currency:'INR',images:file},{projection:{draftUploads:{$elemMatch:{path:file}},priceBasis:1,commerceApproved:1,gstConfirmed:1,gstRateBps:1,hsn:1}});
    const img=p?.draftUploads?.[0],mime={'jpg':'image/jpeg',png:'image/png',webp:'image/webp'}[file.split('.').pop()];
    if(!p||!C.itemTaxEligible(p,policy.taxMode)||!img||img.path!==file||img.mime!==mime||typeof img.data!=='string'||img.data.length>700000)return response(404,{ok:false,error:'not_found'});
    const data=Buffer.from(img.data,'base64');if(data.length>500000||data.length<12||data.toString('base64')!==img.data)return response(404,{ok:false,error:'not_found'});
    return new Response(data,{status:200,headers:{'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}});
   }
   if(route==='catalogue'){
    const rows=await db.collection('products').find({synthetic:false,active:true,priceConfirmed:true,catalogueState:'published',currency:'INR'},{projection:{_id:0,productId:1,name:1,category:1,images:1,pricePaise:1,inventoryMode:1,stockQuantity:1,reservedQuantity:1,inventoryVersion:1,leadTimeDays:1,sku:1,variants:1,priceConfirmed:1,synthetic:1,active:1,catalogueState:1,currency:1,hsn:1,gstConfirmed:1,gstRateBps:1,priceBasis:1,commerceApproved:1}}).sort({productId:1}).limit(100).toArray();
    return response(200,{ok:true,products:commerce.publicCatalogue(rows,policy),taxMode:policy.taxMode,deliveryScope:policy.deliveryScope,sellerState:policy.sellerState||null});
   }
   const adapter=adapterFactory({env});
   if(isWebhook){const outcome=await commerce.webhook(client,db,raw,signature,adapter,env.RAZORPAY_LIVE_WEBHOOK_SECRET);return response(200,{ok:true,outcome})}
   if(route==='quote'){const q=commerce.normalize(body),rows=await db.collection('products').find({productId:{$in:q.items.map(i=>i.productId)},synthetic:false,active:true,priceConfirmed:true,catalogueState:'published',currency:'INR'}).toArray();
    const t=commerce.quote(q,rows,policy);return response(200,{ok:true,...t})}
   if(route==='start'){if(!body||!Number.isSafeInteger(body.expectedTotalPaise)||body.expectedTotalPaise<=0)return response(400,{ok:false,error:'invalid_total'});
    const {expectedTotalPaise,...checkout}=body;const result=await commerce.startCheckout(client,db,checkout,policy,adapter,expectedTotalPaise);return response(200,{ok:true,...result})}
   if(route==='verify'){const result=await commerce.finishCheckout(client,db,body,adapter,env.RAZORPAY_LIVE_KEY_SECRET);return response(200,{ok:true,outcome:result,paymentStatus:'paid'})}
   if(!body||Object.keys(body).length!==2||!Object.hasOwn(body,'requestKey')||!Object.hasOwn(body,'orderNumber'))return response(400,{ok:false,error:'invalid_request'});
   const o=await commerce.findOrder(db,body.requestKey,body.orderNumber);return response(200,{ok:true,orderNumber:o.orderNumber,status:o.status,paymentStatus:o.paymentStatus,totalPaise:o.totalPaise});
  }catch(e){
   // Never return private order/contact information, credential or provider payload.
   const s=[400,401,403,404,409,413,415,429].includes(e?.status)?e.status:503;
   return response(s,{ok:false,error:s===409?'order_or_payment_needs_review':s===429?'try_again_later':s===503?'checkout_unavailable':'invalid_request'});
  }
 }
}
module.exports={createHandler,dbConfig,policyConfig,bytes};
