'use strict';
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const {MongoClient}=require('mongodb');
const ORIGIN='http://127.0.0.1:4173';
const SAME_SITE='Path=/api/local-admin; HttpOnly; SameSite=Strict';
const hash=x=>createHash('sha256').update(x).digest();
function validateDraft(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==3||
    !['name','category','pricePaise'].every(k=>Object.prototype.hasOwnProperty.call(input,k)))throw Error('invalid fields');
 const name=typeof input.name==='string'?input.name.trim():'',category=typeof input.category==='string'?input.category.trim():'';
 if(!name||name.length>180||!['Clocks','Sculptures','Lighting','Art'].includes(category)||
    !Number.isSafeInteger(input.pricePaise)||input.pricePaise<0||input.pricePaise>1000000000)throw Error('invalid draft');
 return {name,category,pricePaise:input.pricePaise};
}
function safeProduct(p){return {id:p.productId,name:p.name,category:p.category,pricePaise:p.pricePaise,active:false,priceConfirmed:false,inventoryMode:p.inventoryMode,images:Array.isArray(p.images)?p.images.filter(s=>typeof s==='string'&&/^\/images\/[A-Za-z0-9_.-]+$/.test(s)).slice(0,1):[]};}
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
async function readBody(req){
 if(!(req.headers['content-type']||'').startsWith('application/json'))throw Error('json required');
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192)throw Error('body too large');chunks.push(chunk);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function createAdmin(){
 const pass=randomBytes(18).toString('base64url'),passHash=hash(pass),sessions=new Map();
 let failureCount=0,windowStart=Date.now(),connection;
 function db(){
  if(!connection){const c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:7000,maxPoolSize:3,minPoolSize:0,maxIdleTimeMS:20000});
   connection=c.connect().catch(async e=>{connection=undefined;await c.close().catch(()=>{});throw e;});
  }
  return connection.then(c=>c.db('throttleworks_staging'));
 }
 function sessionFor(req){
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('twlocaladmin='))?.slice(13);
  const s=token&&sessions.get(token);if(!s||s.expires<Date.now()){if(token)sessions.delete(token);return null;}return {token,...s};
 }
 async function handle(req,res,url){
  // Local server binds loopback. Reject DNS rebinding and cross-origin browser writes.
  if(req.headers.host!=='127.0.0.1:4173'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return send(res,403,{ok:false,error:'local_only'});
  if(req.method!=='GET'&&req.headers.origin!==ORIGIN)return send(res,403,{ok:false,error:'origin_rejected'});
  const route=url.pathname;
  if(route==='/api/local-admin/login'&&req.method==='POST'){
   const now=Date.now();if(now-windowStart>60000){failureCount=0;windowStart=now;}
   if(failureCount>=5)return send(res,429,{ok:false,error:'try_again_later'});
   let body;try{body=await readBody(req);}catch{return send(res,400,{ok:false,error:'invalid_request'});}
   const supplied=typeof body?.password==='string'&&body.password.length<256?body.password:'';
   if(!timingSafeEqual(hash(supplied),passHash)){failureCount++;return send(res,401,{ok:false,error:'invalid_access_code'});}
   failureCount=0;
   for(const [k,v] of sessions)if(v.expires<now)sessions.delete(k);
   if(sessions.size>=10)sessions.delete(sessions.keys().next().value);
   const token=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex');
   sessions.set(token,{csrf,expires:now+15*60000});
   res.setHeader('Set-Cookie','twlocaladmin='+token+'; Max-Age=900; '+SAME_SITE);
   return send(res,200,{ok:true,csrf});
  }
  const session=sessionFor(req);if(!session)return send(res,401,{ok:false,error:'sign_in_required'});
  if(req.method!=='GET'&&req.headers['x-csrf-token']!==session.csrf)return send(res,403,{ok:false,error:'csrf_rejected'});
  if(route==='/api/local-admin/logout'&&req.method==='POST'){
   sessions.delete(session.token);res.setHeader('Set-Cookie','twlocaladmin=; Max-Age=0; '+SAME_SITE);
   return send(res,200,{ok:true});
  }
  try{
   if(route==='/api/local-admin/dashboard'&&req.method==='GET'){
    const d=await db(),filter={active:false,synthetic:true,catalogueState:'demo',priceConfirmed:false};
    const [rows,total,orders,paid,events]=await Promise.all([
     d.collection('products').find(filter,{projection:{_id:0,productId:1,name:1,category:1,pricePaise:1,inventoryMode:1,images:1}}).sort({productId:1}).limit(100).toArray(),
     d.collection('products').countDocuments(filter),
     d.collection('orders').countDocuments({synthetic:true}),
     d.collection('orders').countDocuments({synthetic:true,paymentStatus:'paid'}),
     d.collection('payment_events').countDocuments({synthetic:true})
    ]);
    return send(res,200,{ok:true,csrf:session.csrf,summary:{draftProducts:total,syntheticOrders:orders,syntheticPaid:paid,syntheticEvents:events},products:rows.map(safeProduct)});
   }
   const match=route.match(/^\/api\/local-admin\/products\/([1-9]\d{0,8})$/);
   if(match&&req.method==='PATCH'){
    let values;try{values=validateDraft(await readBody(req));}catch{return send(res,400,{ok:false,error:'invalid_draft'});}
    const d=await db(),filter={productId:match[1],active:false,synthetic:true,catalogueState:'demo',priceConfirmed:false};
    const result=await d.collection('products').updateOne(filter,{$set:{...values,updatedAt:new Date()}});
    if(result.matchedCount!==1)return send(res,404,{ok:false,error:'demo_draft_not_found'});
    return send(res,200,{ok:true});
   }
   return send(res,404,{ok:false,error:'not_found'});
  }catch{console.error('Local admin operation unavailable');return send(res,503,{ok:false,error:'database_unavailable'});}
 }
 return {handle,pass};
}
module.exports={createAdmin,validateDraft,safeProduct};
