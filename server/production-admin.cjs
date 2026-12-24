'use strict';
const {randomBytes,createHash,timingSafeEqual,randomInt}=require('node:crypto');
const {parseAccounts,hashPassword,verifyPassword}=require('./admin-auth.cjs');
const {extendedDraft,safeProduct,inventoryEditAllowed}=require('./local-admin.cjs');
const {source,validateApproved}=require('./catalogue-model.cjs');
const orderAdmin=require('./production-admin-orders.cjs');
const {itemTaxEligible,inventory}=require('./production-commerce.cjs');
const {productionDraft}=require('./production-catalogue-draft.cjs');
const DB='throttleworks_production',ORIGIN='https://throttlearts.com',COOKIE='__Host-tw-admin';
const FILTER={synthetic:false,$or:[{active:false,priceConfirmed:false,catalogueState:{$in:['draft','archived']}},{active:true,priceConfirmed:true,catalogueState:'published'}]};
function canPublish(p){try{if(p.catalogueState!=='draft'||!itemTaxEligible(p,'no_gst_collected')||!p.variantsConfirmedNone||p.pricePaise<=0||!Array.isArray(p.images)||!p.images.length)return false;validateApproved({...p,priceConfirmed:true});return p.variants.length===0&&(p.inventoryMode!=='stocked'||inventory(p).available>0)}catch{return false}}
const sha=v=>createHash('sha256').update(v).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const deadline=900;
function config(env){if(env.VERCEL_ENV!=='production'||env.TW_PROD_ADMIN_ENABLED!=='true')return null;
 try{const u=new URL(env.TW_PROD_DB_URI);if(u.protocol!=='mongodb+srv:'||u.hostname!=='throttleworksproduction.f5h3byg.mongodb.net'||u.username!=='tw_production_app'||!u.password||u.port||u.search||u.hash||!['/','/throttleworks_production'].includes(u.pathname))return null;}catch{return null;}
 try{return parseAccounts(env.TW_PROD_ADMIN_ACCOUNTS)}catch{return null;}}
function body(req,max=800000){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error('invalid_request');
 let b=typeof req.body==='string'?JSON.parse(req.body):req.body;
 if(!b||Array.isArray(b)||typeof b!=='object'||Buffer.byteLength(JSON.stringify(b))>max)throw Error('invalid_request');return b;}
function send(res,status,data){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify(data));}
const err=(res,status,error)=>send(res,status,{ok:false,error});
function cookies(req){const parts=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
 const t=parts.length===1?parts[0].slice(COOKIE.length+1):'';return /^[a-f0-9]{64}$/.test(t)?sha(t):null;}
function setCookie(res,t,age){res.setHeader('Set-Cookie',COOKIE+'='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age);}
function shape(p){const v=safeProduct(p);v.images=v.images.map(x=>x.startsWith('/images/tw-upload-')?'/api/production-admin?route=image&file='+encodeURIComponent(x):x);return {...v,active:p.active===true,priceConfirmed:p.priceConfirmed===true,published:p.catalogueState==='published',canPublish:canPublish(p),hsn:p.hsn||"",gstRateBps:p.gstRateBps??null,gstConfirmed:p.priceBasis==='gst_inclusive'&&p.gstConfirmed===true,priceBasis: p.priceBasis||null,commerceApproved:p.priceBasis==='no_gst_collected'&&p.commerceApproved===true,variantsConfirmedNone:p.variantsConfirmedNone===true};}
const ver=(key,value)=>value===0?{$or:[{[key]:0},{[key]:{$exists:false}}]}:{[key]:value};
const record=(session,action,changed)=>({action,changed,actorId:session.username,at:new Date()});
async function prepare(db){
 if(db.databaseName!==DB)throw Error('wrong_database');
 await Promise.all([
  db.collection('admin_sessions').createIndex({expiresAt:1},{expireAfterSeconds:0}),
  db.collection('admin_login_attempts').createIndex({expiresAt:1},{expireAfterSeconds:0}),
  db.collection('products').createIndex({productId:1},{unique:true})
 ]);
 // Only public collection concepts; prices, quantities, and customer records are never copied.
 const c=db.collection('products');
 if(!(await db.collection('admin_setup').findOne({_id:'initial_catalogue_v1'}))){
  for(const p of source){
   const doc={productId:String(p.id),name:p.name,category:p.category,description:p.desc||'',pricePaise:0,currency:'INR',images:[...new Set([p.img,...p.gallery])],active:false,synthetic:false,catalogueState:'draft',priceConfirmed:false,inventoryMode:'unconfirmed',sku:'',schemaVersion:1,adminRevision:0,inventoryVersion:0,createdAt:new Date(),updatedAt:new Date()};
   try{await c.updateOne({productId:doc.productId},{$setOnInsert:doc},{upsert:true});}catch(e){if(e.code!==11000)throw e;}
  }
  await db.collection('admin_setup').updateOne({_id:'initial_catalogue_v1'},{$setOnInsert:{createdAt:new Date()}},{upsert:true});
 }
}
function createHandler({env=process.env,dbProvider,clock=Date.now}={}){
 let accounts,init,dummy;
 return async function handle(req,res){
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('Referrer-Policy','no-referrer');
  if(req.headers.host!=='throttlearts.com')return err(res,404,'not_found');
  if(req.method!=='GET'&&req.headers.origin!==ORIGIN)return err(res,403,'origin_rejected');
  const q=req.query||{},route=q.route;
  if(typeof route!=='string'||route.length>100)return err(res,404,'not_found');
  if(!accounts){accounts=config(env);if(!accounts)return err(res,503,'admin_not_configured');}
  if(route==='login-mode'&&req.method==='GET')return send(res,200,{ok:true,mode:'production'});
  if(!(route==='login'&&req.method==='POST')&&!cookies(req))return err(res,401,'sign_in_required');
  try{
   const db=await dbProvider();if(db.databaseName!==DB)throw Error('wrong_database');
   if(!init)init=prepare(db).catch(e=>{init=undefined;throw e;});await init;
   const sessions=db.collection('admin_sessions'),attempts=db.collection('admin_login_attempts'),products=db.collection('products');
   const now=clock(),sessionId=cookies(req);
   if(route==='login'&&req.method==='POST'){
    let b;try{b=body(req,2048);}catch{return err(res,400,'invalid_request');}
    // One atomic rate counter shared by every server instance; avoids per-process bypass.
    const bucket=Math.floor(now/60000);
    let limit;try{limit=await attempts.findOneAndUpdate({_id:'global:'+bucket},{$inc:{attempts:1},$setOnInsert:{expiresAt:new Date((bucket+3)*60000)}},{upsert:true,returnDocument:'after'});}
    catch(e){if(e.code!==11000)throw e;limit=await attempts.findOneAndUpdate({_id:'global:'+bucket},{$inc:{attempts:1}},{returnDocument:'after'});}
    if(!limit||limit.attempts>8)return err(res,429,'try_again_later');
    const a=typeof b.username==='string'?accounts.get(b.username):null;
    if(!dummy)dummy=hashPassword(token());
    const ok=verifyPassword(typeof b.password==='string'?b.password:'invalid-password',a?.passwordHash||dummy);
    if(!ok||!a||Object.keys(b).length!==2||!Object.hasOwn(b,'username')||!Object.hasOwn(b,'password'))return err(res,401,'invalid_sign_in');
    if(sessionId)await sessions.deleteOne({_id:sessionId});
    const t=token(),csrf=token(),s={_id:sha(t),csrf,username:a.username,role:a.role,accountVersion:sha(a.passwordHash+':'+a.role),expiresAt:new Date(now+deadline*1000)};
    await sessions.insertOne(s);setCookie(res,t,deadline);
    return send(res,200,{ok:true,csrf,account:{username:a.username,role:a.role,mode:'production'}});
   }
   const s=sessionId?await sessions.findOne({_id:sessionId,expiresAt:{$gt:new Date(now)}}):null;
   const a=s&&accounts.get(s.username);
   if(!s||!a||s.role!==a.role||s.accountVersion!==sha(a.passwordHash+':'+a.role))return err(res,401,'sign_in_required');
   if(req.method!=='GET'&&!same(req.headers['x-csrf-token'],s.csrf))return err(res,403,'csrf_rejected');
   if(route==='logout'&&req.method==='POST'){await sessions.deleteOne({_id:sessionId});setCookie(res,'',0);return send(res,200,{ok:true});}
   if(route==='dashboard'&&req.method==='GET'){
    const rows=await products.find(FILTER,{projection:{draftUploads:0}}).sort({productId:1}).limit(100).toArray();
    const totals=await orderAdmin.summary(db);return send(res,200,{ok:true,csrf:s.csrf,account:{username:s.username,role:s.role,mode:'production'},summary:{draftProducts:rows.filter(x=>x.catalogueState==='draft').length,syntheticOrders:totals.orderCount,syntheticPaid:totals.paidCount,syntheticEvents:totals.captureCount},products:rows.map(shape)});
   }
   if(route==='image'&&req.method==='GET'){
    const p=q.file;if(typeof p!=='string'||!/^\/images\/tw-upload-[a-f0-9]{32}\.(jpg|png|webp)$/.test(p))return err(res,404,'not_found');
    const row=await products.findOne({...FILTER,'draftUploads.path':p},{projection:{draftUploads:{$elemMatch:{path:p}}}}),img=row?.draftUploads?.[0];
    if(!img||!['image/jpeg','image/png','image/webp'].includes(img.mime))return err(res,404,'not_found');
    res.statusCode=200;res.setHeader('Content-Type',img.mime);res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");return res.end(Buffer.from(img.data,'base64'));
   }
   // Only production Razorpay orders; no refunds, charges or cancellation through admin.
   if(route==='orders'&&req.method==='GET'){
    try{const params=new URLSearchParams();for(const [k,v] of Object.entries(q))if(k!=='route'){if(typeof v!=='string')throw Error('invalid_filters');params.set(k,v)}
     return send(res,200,{ok:true,...await orderAdmin.list(db,params)});
    }catch(e){return err(res,[400,403].includes(e.status)?e.status:503,'orders_unavailable');}
   }
   const orderMatch=route.match(/^orders\/(TW-ORDER-[a-f0-9-]{36})(?:\/(status))?$/i);
   if(orderMatch){try{
    if(!orderMatch[2]&&req.method==='GET')return send(res,200,{ok:true,order:await orderAdmin.details(db,orderMatch[1],s.role)});
    if(orderMatch[2]&&req.method==='PATCH')return send(res,200,{ok:true,order:await orderAdmin.transition(db.client,db,orderMatch[1],body(req),s.username,s.role)});
    return err(res,405,'method_not_allowed');
   }catch(e){return err(res,[400,403,404,409].includes(e.status)?e.status:503,e.status===409?'transition_not_allowed':'order_unavailable');}}
   if(s.role!=='owner')return err(res,403,'owner_required');
   if(route==='products'&&req.method==='POST'){
    let d;try{d=productionDraft(body(req));if(!d.upload)throw Error('image_required');}catch{return err(res,400,'invalid_draft');}
    if(await products.countDocuments(FILTER)>=100)return err(res,409,'draft_limit');
    const productId=String(randomInt(100000000,1000000000)),date=new Date(now);
    const doc={...d.values,...d.commerce,productId,currency:'INR',active:false,synthetic:false,catalogueState:'draft',priceConfirmed:false,images:[d.upload.path],draftUploads:[d.upload],schemaVersion:1,createdAt:date,updatedAt:date,adminRevision:1,inventoryVersion:0,adminHistory:[record(s,'created',Object.keys(d.values))]};
    try{await products.insertOne(doc);}catch(e){if(e.code===11000)return err(res,409,'retry_create');throw e;}
    return send(res,201,{ok:true,id:productId});
   }
   const match=route.match(/^products\/([1-9]\d{0,8})(?:\/(archive|restore|publish|unpublish))?$/);
   if(match&&req.method==='PATCH'){
    const filter={...FILTER,productId:match[1]},p=await products.findOne(filter);if(!p)return err(res,404,'draft_not_found');
    const revision=p.adminRevision??0,iv=p.inventoryVersion??0;let b;try{b=body(req);}catch{return err(res,400,'invalid_draft');}
    if(!Number.isSafeInteger(revision)||!Number.isSafeInteger(iv)||revision<0||iv<0||b.revision!==revision||b.inventoryVersion!==iv)return err(res,409,'refresh_required');
    const cas={...filter,$and:[ver('adminRevision',revision),ver('inventoryVersion',iv)]};
    if(match[2]){
     if(Object.keys(b).some(k=>!['revision','inventoryVersion'].includes(k)))return err(res,400,'invalid_request');
     if(match[2]==='publish'||match[2]==='unpublish'){
      const publishing=match[2]==='publish';
      if(publishing?!canPublish(p):p.catalogueState!=='published'||!inventoryEditAllowed(p,p.inventoryMode,p.stockQuantity,true))return err(res,409,'catalogue_not_ready_or_stock_reserved');
      const r=await products.updateOne({...cas,catalogueState:p.catalogueState},{$set:{catalogueState:publishing?'published':'draft',active:publishing,priceConfirmed:publishing,updatedAt:new Date(now)},$inc:{adminRevision:1,inventoryVersion:1},$push:{adminHistory:{$each:[record(s,match[2],['catalogueState','active','priceConfirmed'])],$slice:-50}}});
      return r.matchedCount===1?send(res,200,{ok:true}):err(res,409,'refresh_required');
     }
     if(p.catalogueState==='published')return err(res,409,'unpublish_before_archive');
     const state=match[2]==='archive'?'archived':'draft';
     if(p.catalogueState===state)return send(res,200,{ok:true});
     if(state==='archived'&&!inventoryEditAllowed(p,p.inventoryMode,p.stockQuantity,true))return err(res,409,'stock_reserved');
     const r=await products.updateOne(cas,{$set:{catalogueState:state,commerceApproved:false,gstConfirmed:false,updatedAt:new Date(now)},$inc:{adminRevision:1},$push:{adminHistory:{$each:[record(s,match[2],['catalogueState'])],$slice:-50}}});
     return r.matchedCount===1?send(res,200,{ok:true}):err(res,409,'refresh_required');
    }
    if(p.catalogueState!=='draft')return err(res,409,'restore_before_edit');
    let d;try{d=productionDraft(b);}catch{return err(res,400,'invalid_draft');}
    if(!inventoryEditAllowed(p,d.values.inventoryMode,d.values.stockQuantity))return err(res,409,'stock_reserved');
    const set={...d.values,...d.commerce,updatedAt:new Date(now)},unset={};
    for(const k of ['stockQuantity','leadTimeDays'])if(!Object.hasOwn(d.values,k))unset[k]='';
    const changed=Object.keys({...d.values,...d.commerce}).filter(k=>JSON.stringify(p[k])!==JSON.stringify(({...d.values,...d.commerce})[k])).concat(Object.keys(unset).filter(k=>Object.hasOwn(p,k)));
    if(d.upload){if((p.images||[]).length>=12)return err(res,400,'image_limit');set.images=[...(p.images||[]),d.upload.path];set.draftUploads=[...(p.draftUploads||[]),d.upload];changed.push('images');}
    const inc={adminRevision:1};if(changed.some(k=>k==='inventoryMode'||k==='stockQuantity'))inc.inventoryVersion=1;
    const update={$set:set,$inc:inc,$push:{adminHistory:{$each:[record(s,'edited',changed)],$slice:-50}}};if(Object.keys(unset).length)update.$unset=unset;
    const r=await products.updateOne(cas,update);return r.matchedCount===1?send(res,200,{ok:true}):err(res,409,'refresh_required');
   }
   return err(res,404,'not_found');
  }catch{console.error('Production admin unavailable');return err(res,503,'admin_unavailable');}
 };
}
module.exports={createHandler,config,DB,FILTER,prepare};
