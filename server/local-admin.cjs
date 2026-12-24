'use strict';
const {randomBytes,randomInt}=require('node:crypto');
const {createAuth}=require('./admin-auth.cjs');
const {MongoClient}=require('mongodb');
const {listOrders,orderDetails,changeStatus}=require('./admin-orders.cjs');
const ORIGIN='http://127.0.0.1:4173';
const SAME_SITE='Path=/api/local-admin; HttpOnly; SameSite=Strict';

const CATEGORY_PRESETS=['Clocks','Sculptures','Lighting','Art','3D Arts'];
function normalizeCategory(value){
 if(typeof value!=='string'||/[\p{Cc}\p{Cf}]/u.test(value))throw Error('invalid category');
 const category=value.trim().replace(/ +/g,' ');
 if(category.length<1||category.length>80||!/^([\p{L}\p{N}])[\p{L}\p{M}\p{N} .&'()_+/-]*$/u.test(category)||/^others$/i.test(category))throw Error('invalid category');
 return CATEGORY_PRESETS.find(c=>c.toLowerCase()===category.toLowerCase())||category;
}
function validateDraft(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==3||
    !['name','category','pricePaise'].every(k=>Object.prototype.hasOwnProperty.call(input,k)))throw Error('invalid fields');
 const name=typeof input.name==='string'?input.name.trim():'',category=normalizeCategory(input.category);
 if(!name||name.length>180||
    !Number.isSafeInteger(input.pricePaise)||input.pricePaise<0||input.pricePaise>1000000000)throw Error('invalid draft');
 return {name,category,pricePaise:input.pricePaise};
}
const demoFilter={active:false,synthetic:true,catalogueState:{$in:['demo','archived']},priceConfirmed:false};
const fields=['name','category','pricePaise','description','sku','inventoryMode','stockQuantity','leadTimeDays','upload','revision','inventoryVersion'];
function validateUpload(upload){
 if(upload==null)return null;
 if(typeof upload!=='object'||!['image/jpeg','image/png','image/webp'].includes(upload.mime)||typeof upload.data!=='string'||upload.data.length>700000||!/^[A-Za-z0-9+/]+={0,2}$/.test(upload.data))throw Error('invalid_image');
 const buf=Buffer.from(upload.data,'base64');
 if(buf.length<12||buf.length>500000||buf.toString('base64')!==upload.data)throw Error('invalid_image');
 const valid=upload.mime==='image/jpeg'?buf[0]===255&&buf[1]===216&&buf[2]===255:upload.mime==='image/png'?buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP';
 if(!valid)throw Error('invalid_image');
 return {path:'/images/tw-upload-'+randomBytes(16).toString('hex')+'.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[upload.mime]),mime:upload.mime,data:upload.data};
}
function extendedDraft(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!fields.includes(k)))throw Error('invalid_fields');
 const base=validateDraft({name:input.name,category:input.category,pricePaise:input.pricePaise});
 const description=typeof input.description==='string'?input.description.trim():null,sku=typeof input.sku==='string'?input.sku.trim():null;
 if(description===null||description.length>4000||sku===null||sku.length>64||!['unconfirmed','stocked','made_to_order'].includes(input.inventoryMode))throw Error('invalid_fields');
 const v={...base,description,sku,inventoryMode:input.inventoryMode};
 if(input.inventoryMode==='stocked'){if(!Number.isInteger(input.stockQuantity)||input.stockQuantity<0||input.stockQuantity>1000000)throw Error('invalid_stock');v.stockQuantity=input.stockQuantity;}
 if(input.leadTimeDays!=null){if(!Number.isInteger(input.leadTimeDays)||input.leadTimeDays<0||input.leadTimeDays>365)throw Error('invalid_lead_time');v.leadTimeDays=input.leadTimeDays;}
 if(input.revision!=null&&(!Number.isInteger(input.revision)||input.revision<0))throw Error('invalid_revision');
 if(input.inventoryVersion!=null&&(!Number.isSafeInteger(input.inventoryVersion)||input.inventoryVersion<0))throw Error('invalid_inventory_version');
 return {values:v,upload:validateUpload(input.upload),revision:input.revision??0,inventoryVersion:input.inventoryVersion??0};
}
function audit(action,changed,actorId){return {action,changed,actorId,at:new Date()};}
function inventoryEditAllowed(current,nextMode,nextStock,archive=false){
 const held=current.reservedQuantity??0;
 if(!Number.isSafeInteger(held)||held<0||held>0&&(current.inventoryMode!=='stocked'||!Number.isSafeInteger(current.stockQuantity)||current.stockQuantity<held))return false;
 return held===0||(!archive&&nextMode==='stocked'&&Number.isSafeInteger(nextStock)&&nextStock>=held);
}
function safeProduct(p){return {id:p.productId,name:p.name,category:p.category,pricePaise:p.pricePaise,active:false,priceConfirmed:false,inventoryMode:p.inventoryMode,images:Array.isArray(p.images)?p.images.filter(s=>typeof s==='string'&&/^\/images\/[A-Za-z0-9_.-]+$/.test(s)).slice(0,12):[],description:p.description||'',sku:p.sku||'',stockQuantity:p.stockQuantity??null,reservedQuantity:p.reservedQuantity??0,availableQuantity:p.inventoryMode==='stocked'&&Number.isSafeInteger(p.stockQuantity)?Math.max(0,p.stockQuantity-(p.reservedQuantity??0)):null,inventoryVersion:p.inventoryVersion??0,leadTimeDays:p.leadTimeDays??null,archived:p.catalogueState==='archived',revision:p.adminRevision??0,history:Array.isArray(p.adminHistory)?p.adminHistory.slice(-50).map(e=>({action:e.action,changed:e.changed,actorId:e.actorId,at:e.at})):[]};}
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
async function readBody(req,max=8192){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw Error('json required');
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>max)throw Error('body too large');chunks.push(chunk);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function createAdmin({accountsJson=process.env.TW_STAGING_ADMIN_ACCOUNTS,clock=Date.now,dbProvider}={}){
 const auth=createAuth({accountsJson,clock});
 let connection;
 function db(){
  if(dbProvider)return dbProvider();
  if(!connection){const c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:7000,maxPoolSize:3,minPoolSize:0,maxIdleTimeMS:20000});
   connection=c.connect().catch(async e=>{connection=undefined;await c.close().catch(()=>{});throw e;});
  }
  return connection.then(c=>c.db('throttleworks_staging'));
 }
 async function handle(req,res,url){
  // Local server binds loopback. Reject DNS rebinding and cross-origin browser writes.
  if(process.env.VERCEL_ENV==='production'||req.headers.host!=='127.0.0.1:4173'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return send(res,403,{ok:false,error:'local_only'});
  if(req.method!=='GET'&&req.headers.origin!==ORIGIN)return send(res,403,{ok:false,error:'origin_rejected'});
  const route=url.pathname;
  if(route==='/api/local-admin/login-mode'&&req.method==='GET')return send(res,200,{ok:true,mode:auth.mode});
  if(route==='/api/local-admin/login'&&req.method==='POST'){
   let body;try{body=await readBody(req);}catch{return send(res,400,{ok:false,error:'invalid_request'});}
   const previous=auth.sessionFor(req),result=auth.login(body);
   if(result.status!==200)return send(res,result.status,{ok:false,error:result.error});
   auth.revoke(previous);
   res.setHeader('Set-Cookie','twlocaladmin='+result.token+'; Max-Age=900; '+SAME_SITE);
   return send(res,200,{ok:true,csrf:result.csrf,account:result.account});
  }
  const session=auth.sessionFor(req);if(!session)return send(res,401,{ok:false,error:'sign_in_required'});
  if(req.method!=='GET'&&req.headers['x-csrf-token']!==session.csrf)return send(res,403,{ok:false,error:'csrf_rejected'});
  if(route==='/api/local-admin/logout'&&req.method==='POST'){
   auth.revoke(session);res.setHeader('Set-Cookie','twlocaladmin=; Max-Age=0; '+SAME_SITE);
   return send(res,200,{ok:true});
  }
  try{
   if(route==='/api/local-admin/dashboard'&&req.method==='GET'){
    const d=await db(),filter=demoFilter;
    const [rows,total,orders,paid,events]=await Promise.all([
     d.collection('products').find(filter,{projection:{_id:0,productId:1,name:1,category:1,pricePaise:1,inventoryMode:1,images:1,description:1,sku:1,stockQuantity:1,reservedQuantity:1,inventoryVersion:1,leadTimeDays:1,catalogueState:1,adminRevision:1,adminHistory:1}}).sort({productId:1}).limit(100).toArray(),
     d.collection('products').countDocuments({...filter,catalogueState:'demo'}),
     d.collection('orders').countDocuments({synthetic:true}),
     d.collection('orders').countDocuments({synthetic:true,paymentStatus:'paid'}),
     d.collection('payment_events').countDocuments({synthetic:true})
    ]);
    return send(res,200,{ok:true,csrf:session.csrf,account:auth.identity(session),summary:{draftProducts:total,syntheticOrders:orders,syntheticPaid:paid,syntheticEvents:events},products:rows.map(safeProduct)});
   }
   if(route==='/api/local-admin/orders'&&req.method==='GET'){
    try{return send(res,200,{ok:true,...await listOrders(await db(),url.searchParams)});}catch(e){if(e.status)return send(res,e.status,{ok:false,error:e.message});throw e;}
   }
   const orderMatch=route.match(/^\/api\/local-admin\/orders\/([A-Za-z0-9-]{1,80})(?:\/(status))?$/);
   if(orderMatch&&((req.method==='GET'&&!orderMatch[2])||(req.method==='PATCH'&&orderMatch[2]))){
    try{
     if(req.method==='GET')return send(res,200,{ok:true,order:await orderDetails(await db(),orderMatch[1])});
     let body;try{body=await readBody(req);}catch{return send(res,400,{ok:false,error:'invalid_status_change'});}
     if(!auth.canWrite(session)&&!['processing','shipped','delivered'].includes(body?.toStatus))return send(res,403,{ok:false,error:'owner_required'});
     const d=await db(),order=await changeStatus(await connection,d,orderMatch[1],body,auth.actor(session));return send(res,200,{ok:true,order});
    }catch(e){if(e.status)return send(res,e.status,{ok:false,error:e.message});throw e;}
   }
   const products=async()=> (await db()).collection('products');
   if(route==='/api/local-admin/products'&&req.method==='POST'){
    if(!auth.canWrite(session))return send(res,403,{ok:false,error:'owner_required'});
    let draft;try{draft=extendedDraft(await readBody(req,800000));if(!draft.upload)throw Error('image_required');}catch(e){return send(res,400,{ok:false,error:e.message==='image_required'?'image_required':'invalid_draft'});}
    const c=await products();
    if(await c.countDocuments(demoFilter)>=100)return send(res,409,{ok:false,error:'draft_limit'});
    const now=new Date(),productId=String(randomInt(100000000,1000000000));
    const doc={...draft.values,productId,currency:'INR',active:false,synthetic:true,catalogueState:'demo',priceConfirmed:false,images:[draft.upload.path],draftUploads:[draft.upload],schemaVersion:1,createdAt:now,updatedAt:now,adminRevision:1,inventoryVersion:0,adminHistory:[audit('created',Object.keys(draft.values),auth.actor(session))]};
    try{await c.insertOne(doc);}catch(e){if(e.code===11000)return send(res,409,{ok:false,error:'retry_create'});throw e;}
    return send(res,201,{ok:true,id:productId});
   }
   const match=route.match(/^\/api\/local-admin\/products\/([1-9]\d{0,8})(?:\/(archive|restore))?$/);
   if(match&&req.method==='PATCH'){
    if(!auth.canWrite(session))return send(res,403,{ok:false,error:'owner_required'});
    const c=await products(),filter={...demoFilter,productId:match[1]};
    const current=await c.findOne(filter);if(!current)return send(res,404,{ok:false,error:'demo_draft_not_found'});
    let body;try{body=await readBody(req,800000);}catch{return send(res,400,{ok:false,error:'invalid_draft'});}
    const revision=current.adminRevision??0,inventoryVersion=current.inventoryVersion??0;
    if(!Number.isSafeInteger(inventoryVersion)||inventoryVersion<0)return send(res,409,{ok:false,error:'refresh_required'});
    const equalVersion=(key,value)=>value===0?{$or:[{[key]:{$exists:false}},{[key]:0}]}:{[key]:value};
    const versionFilter={$and:[equalVersion('adminRevision',revision),equalVersion('inventoryVersion',inventoryVersion)]};
    if(match[2]){
     if(!body||Object.keys(body).some(k=>!['revision','inventoryVersion'].includes(k))||body.revision!==revision||(body.inventoryVersion??0)!==inventoryVersion)return send(res,409,{ok:false,error:'refresh_required'});
     const state=match[2]==='archive'?'archived':'demo';
     if(current.catalogueState===state)return send(res,200,{ok:true});
     if(state==='archived'&&!inventoryEditAllowed(current,current.inventoryMode,current.stockQuantity,true))return send(res,409,{ok:false,error:'stock_reserved'});
     const result=await c.updateOne({...filter,...versionFilter},{$set:{catalogueState:state,updatedAt:new Date()},$inc:{adminRevision:1},$push:{adminHistory:{$each:[audit(match[2],['catalogueState'],auth.actor(session))],$slice:-50}}});
     return send(res,result.matchedCount===1?200:409,{ok:result.matchedCount===1,error:result.matchedCount===1?undefined:'refresh_required'});
    }
    if(current.catalogueState!=='demo')return send(res,409,{ok:false,error:'restore_before_edit'});
    let draft;try{draft=extendedDraft(body);}catch{return send(res,400,{ok:false,error:'invalid_draft'});}
    if(draft.revision!==revision||draft.inventoryVersion!==inventoryVersion)return send(res,409,{ok:false,error:'refresh_required'});
    if(!inventoryEditAllowed(current,draft.values.inventoryMode,draft.values.stockQuantity))return send(res,409,{ok:false,error:'stock_reserved'});
    const set={...draft.values,updatedAt:new Date()},unset={};
    if(!Object.hasOwn(draft.values,'stockQuantity'))unset.stockQuantity='';
    if(!Object.hasOwn(draft.values,'leadTimeDays'))unset.leadTimeDays='';
    const changed=Object.keys(draft.values).filter(k=>current[k]!==draft.values[k]).concat(Object.keys(unset).filter(k=>Object.hasOwn(current,k)));
    if(draft.upload){if((current.images||[]).length>=12)return send(res,400,{ok:false,error:'image_limit'});set.images=[...(current.images||[]),draft.upload.path];set.draftUploads=[...(current.draftUploads||[]),draft.upload];changed.push('images');}
    const increment={adminRevision:1};if(changed.some(k=>k==='inventoryMode'||k==='stockQuantity'))increment.inventoryVersion=1;
    const update={$set:set,$inc:increment,$push:{adminHistory:{$each:[audit('edited',changed,auth.actor(session))],$slice:-50}}};
    if(Object.keys(unset).length)update.$unset=unset;
    const result=await c.updateOne({...filter,...versionFilter},update);return send(res,result.matchedCount===1?200:409,{ok:result.matchedCount===1,error:result.matchedCount===1?undefined:'refresh_required'});
   }
   return send(res,404,{ok:false,error:'not_found'});
  }catch{console.error('Local admin operation unavailable');return send(res,503,{ok:false,error:'database_unavailable'});}
 }
 async function image(req,res,url){
  if(process.env.VERCEL_ENV==='production'||req.method!=='GET'||req.headers.host!=='127.0.0.1:4173'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return send(res,403,{ok:false});
  const p=url.pathname;
  if(!/^\/images\/tw-upload-[a-f0-9]{32}\.(jpg|png|webp)$/.test(p))return send(res,404,{ok:false});
  try{const d=await db(),row=await d.collection('products').findOne({...demoFilter,'draftUploads.path':p},{projection:{_id:0,draftUploads:{$elemMatch:{path:p}}}}),img=row?.draftUploads?.[0];
   if(!img||!['image/jpeg','image/png','image/webp'].includes(img.mime))return send(res,404,{ok:false});
   res.writeHead(200,{'Content-Type':img.mime,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; sandbox"});res.end(Buffer.from(img.data,'base64'));
  }catch{return send(res,503,{ok:false});}
 }
 return {handle,pass:auth.pass??'Disabled (named staging accounts configured)',image};
}
module.exports={createAdmin,validateDraft,safeProduct,extendedDraft,validateUpload,inventoryEditAllowed};
