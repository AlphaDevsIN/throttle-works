'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHandler,config,DB,FILTER}=require('../server/production-admin.cjs');
const {hashPassword}=require('../server/admin-auth.cjs');
const owner='fictional-owner',staff='fictional-staff',pw='fictional-private-password-123';
const env={VERCEL_ENV:'production',TW_PROD_ADMIN_ENABLED:'true',TW_PROD_DB_URI:'mongodb+srv://tw_production_app:fictional-test-password@throttleworksproduction.f5h3byg.mongodb.net/',TW_PROD_ADMIN_ACCOUNTS:JSON.stringify([{username:owner,role:'owner',passwordHash:hashPassword(pw)},{username:staff,role:'staff',passwordHash:hashPassword(pw)}])};
function mockDB(){
 const data=new Map(),get=n=>{if(!data.has(n))data.set(n,[]);return data.get(n);};
 const matches=(row,q)=>Object.entries(q).every(([k,v])=>{
  if(k==='$and')return v.every(x=>matches(row,x));if(k==='$or')return v.some(x=>matches(row,x));
  if(v&&typeof v==='object'&&!(v instanceof Date)){if('$in'in v)return v.$in.includes(row[k]);if('$gt'in v)return row[k]>v.$gt;if('$exists'in v)return Object.hasOwn(row,k)===v.$exists;return false;}return row[k]===v;
 });
 const apply=(row,u,fresh)=>{if(fresh)Object.assign(row,u.$setOnInsert||{});Object.assign(row,u.$set||{});for(const [k,v] of Object.entries(u.$inc||{}))row[k]=(row[k]||0)+v;for(const k of Object.keys(u.$unset||{}))delete row[k];for(const [k,v] of Object.entries(u.$push||{}))row[k]=[...(row[k]||[]),...v.$each].slice(v.$slice);};
 return {databaseName:DB,data,collection(n){const a=get(n);return{
  async createIndex(){},async findOne(q){return a.find(x=>matches(x,q))||null;},
  async findOneAndUpdate(q,u,opt={}){let row=a.find(x=>matches(x,q)),fresh=!row;if(fresh){if(!opt.upsert)return null;row={...q};a.push(row);}apply(row,u,fresh);return row;},
  async updateOne(q,u,opt={}){let row=a.find(x=>matches(x,q)),fresh=!row;if(fresh){if(!opt.upsert)return{matchedCount:0};row={...q};a.push(row);}apply(row,u,fresh);return{matchedCount:fresh?0:1};},
  async insertOne(row){a.push(row);return{acknowledged:true};},async deleteOne(q){const i=a.findIndex(x=>matches(x,q));if(i>=0)a.splice(i,1);},
  async countDocuments(q){return a.filter(x=>matches(x,q)).length;},
  find(q){return {sort(){return this;},limit(){return this;},async toArray(){return a.filter(x=>matches(x,q));}};}
 };}};
}
const req=async(h,route,method='GET',body,options={})=>{
 const headers={host:'throttlearts.com',origin:'https://throttlearts.com','content-type':'application/json',...options};
 let result;const r={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},end(v){result=v;}};
 await h({method,query:{route},headers,body},r);return {status:r.statusCode,body:JSON.parse(result),headers:r.headers};
};
const signIn=async(h,username=owner)=>{const r=await req(h,'login','POST',{username,password:pw});assert.equal(r.status,200);assert.match(r.headers['Set-Cookie'],/^__Host-tw-admin=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=900$/);return {cookie:r.headers['Set-Cookie'].split(';')[0],'x-csrf-token':r.body.csrf};};
test('fails closed outside production, without enablement or invalid config',async()=>{
 let calls=0;for(const e of [{...env,VERCEL_ENV:'preview'},{...env,TW_PROD_ADMIN_ENABLED:'false'},{...env,TW_PROD_DB_URI:'mongodb://fictional.invalid'},{...env,TW_PROD_DB_URI:'mongodb+srv://example.invalid/?tls=false'},{...env,TW_PROD_ADMIN_ACCOUNTS:'[]'}]){
  assert.equal(config(e),null);const h=createHandler({env:e,dbProvider:()=>{calls++;}});assert.equal((await req(h,'login-mode')).status,503);
 }assert.equal(calls,0);
});
test('exact host and origin, owner and staff role, logout and persistent cross-instance sessions',async()=>{
 const db=mockDB(),clock=()=>1000000,make=()=>createHandler({env,dbProvider:async()=>db,clock}),h=make(),other=make();
 assert.equal((await req(h,'login','POST',{username:owner,password:pw},{host:'throttle-works-demo.vercel.app'})).status,404);
 assert.equal((await req(h,'login','POST',{username:owner,password:pw},{origin:'https://bad.invalid'})).status,403);
 assert.equal((await req(h,'dashboard')).status,401);
 const creds=await signIn(h);
 const dashboard=await req(other,'dashboard','GET',undefined,creds);assert.equal(dashboard.status,200);assert.equal(dashboard.body.account.role,'owner');assert.ok(dashboard.body.products.length>0);assert.ok(dashboard.body.products.every(p=>p.pricePaise===0&&!p.active&&!p.priceConfirmed));
 assert.ok(db.data.get('products').every(p=>p.synthetic===false&&p.catalogueState==='draft'));
 const raw=db.data.get('admin_sessions')[0];assert.notEqual(raw._id,creds.cookie.split('=')[1]);assert.equal(raw._id.length,64);
 assert.equal((await req(other,'products','POST',{}, {cookie:creds.cookie})).status,403);
 assert.equal((await req(other,'products/1','PATCH',{revision:0,inventoryVersion:0,active:true},creds)).status,400);
 assert.equal((await req(other,'products/1/archive','PATCH',{revision:0,inventoryVersion:0},creds)).status,200);
 assert.equal((await req(other,'products/1/restore','PATCH',{revision:0,inventoryVersion:0},creds)).status,409);
 const staffCreds=await signIn(h,staff);
 assert.equal((await req(other,'products/1/restore','PATCH',{revision:1,inventoryVersion:0},staffCreds)).status,403);
 assert.equal((await req(other,'products/1/restore','PATCH',{revision:1,inventoryVersion:0},creds)).status,200);
 assert.equal((await req(other,'logout','POST',{},creds)).status,200);
 assert.equal((await req(h,'dashboard','GET',undefined,creds)).status,401);
});
test('rate limit across instances, expired sessions, changed credentials, wrong database',async()=>{
 const db=mockDB();let now=1000000;const make=(e=env,d=db)=>createHandler({env:e,dbProvider:async()=>d,clock:()=>now});
 const h=make(),session=await signIn(h);now+=901000;assert.equal((await req(make(),'dashboard','GET',undefined,session)).status,401);
 for(let i=0;i<8;i++)assert.equal((await req(make(),'login','POST',{username:owner,password:'bad'})).status,401);
 assert.equal((await req(make(),'login','POST',{username:owner,password:pw})).status,429);
 now+=60000;const fresh=await signIn(make());
 const changed={...env,TW_PROD_ADMIN_ACCOUNTS:JSON.stringify([{username:owner,role:'owner',passwordHash:hashPassword('new-fictional-password') }])};
 assert.equal((await req(make(changed),'dashboard','GET',undefined,fresh)).status,401);
 const wrong={...db,databaseName:'throttleworks_staging'};assert.equal((await req(make(env,wrong),'login','POST',{username:owner,password:pw})).status,503);
});
 
test('only owner can mark an inactive draft commerce-ready, archive invalidates approval; never publishes',async()=>{
 const db=mockDB(),h=createHandler({env,dbProvider:async()=>db}),creds=await signIn(h),staffCreds=await signIn(h,staff);
 await req(h,'dashboard','GET',undefined,creds);
 const draft=db.data.get('products')[0],id=draft.productId;
 const payload={name:draft.name,category:draft.category,pricePaise:10000,sku:'FICTIONAL-1',description:'Fixture',inventoryMode:'stocked',stockQuantity:3,leadTimeDays:2,revision:0,inventoryVersion:0,commerce:{hsn:'1234',gstRateBps:1800,noVariants:true,approved:true,priceBasis:'gst_inclusive'}};
 assert.equal((await req(h,'products/'+id,'PATCH',payload,staffCreds)).status,403);
 assert.equal((await req(h,'products/'+id,'PATCH',payload,creds)).status,200);
 assert.equal(draft.commerceApproved,true);assert.equal(draft.gstConfirmed,true);assert.equal(draft.active,false);assert.equal(draft.priceConfirmed,false);assert.equal(draft.catalogueState,'draft');
 const dash=await req(h,'dashboard','GET',undefined,creds);assert.equal(dash.body.products.find(p=>p.id===id).gstRateBps,1800);
 assert.equal((await req(h,'products/'+id+'/archive','PATCH',{revision:1,inventoryVersion:1},creds)).status,200);assert.equal(draft.commerceApproved,false);assert.equal(draft.gstConfirmed,false);
});
test('owner can save 3D Arts and a custom category and reload it; invalid category cannot alter draft',async()=>{
 const db=mockDB(),h=createHandler({env,dbProvider:async()=>db}),creds=await signIn(h);
 await req(h,'dashboard','GET',undefined,creds);const draft=db.data.get('products')[0],id=draft.productId;
 const payload={name:draft.name,category:'3D Arts',pricePaise:10000,sku:'FICTIONAL-1',description:'Fixture',inventoryMode:'made_to_order',stockQuantity:null,leadTimeDays:2,revision:0,inventoryVersion:0};
 assert.equal((await req(h,'products/'+id,'PATCH',payload,creds)).status,200);
 assert.equal((await req(h,'dashboard','GET',undefined,creds)).body.products.find(p=>p.id===id).category,'3D Arts');
 assert.equal((await req(h,'products/'+id,'PATCH',{...payload,category:'Wood Carvings',revision:1,inventoryVersion:1},creds)).status,200);
 assert.equal((await req(h,'dashboard','GET',undefined,creds)).body.products.find(p=>p.id===id).category,'Wood Carvings');
 assert.equal((await req(h,'products/'+id,'PATCH',{...payload,category:'Others',revision:2,inventoryVersion:1},creds)).status,400);
 assert.equal(draft.category,'Wood Carvings');assert.equal(draft.active,false);
});

test('owner can publish only approved no-GST catalogue draft, and unpublish without altering price',async()=>{
 const db=mockDB(),h=createHandler({env,dbProvider:async()=>db}),creds=await signIn(h),staffCreds=await signIn(h,staff);
 await req(h,'dashboard','GET',undefined,creds);const p=db.data.get('products')[0],id=p.productId;
 assert.equal((await req(h,'products/'+id+'/publish','PATCH',{revision:0,inventoryVersion:0},creds)).status,409);
 const payload={name:p.name,category:p.category,pricePaise:123400,sku:'FICTIONAL',description:'Fixture',inventoryMode:'stocked',stockQuantity:2,leadTimeDays:1,revision:0,inventoryVersion:0,commerce:{priceBasis:'no_gst_collected',hsn:'',gstRateBps:null,noVariants:true,approved:true}};
 assert.equal((await req(h,'products/'+id,'PATCH',payload,creds)).status,200);
 const ready=(await req(h,'dashboard','GET',undefined,creds)).body.products.find(x=>x.id===id);assert.equal(ready.canPublish,true);
 assert.equal((await req(h,'products/'+id+'/publish','PATCH',{revision:1,inventoryVersion:1},staffCreds)).status,403);
 assert.equal((await req(h,'products/'+id+'/publish','PATCH',{revision:1,inventoryVersion:1},creds)).status,200);
 const published=(await req(h,'dashboard','GET',undefined,creds)).body.products.find(x=>x.id===id);assert.equal(published.published,true);assert.equal(published.pricePaise,123400);
 assert.equal((await req(h,'products/'+id+'/archive','PATCH',{revision:2,inventoryVersion:2},creds)).status,409);
 p.reservedQuantity=1;assert.equal((await req(h,'products/'+id+'/unpublish','PATCH',{revision:2,inventoryVersion:2},creds)).status,409);
 p.reservedQuantity=0;assert.equal((await req(h,'products/'+id+'/unpublish','PATCH',{revision:2,inventoryVersion:2},creds)).status,200);assert.equal(p.active,false);assert.equal(p.pricePaise,123400);
});

test('production order list and detail expose only safe live fields, paid fulfilment and owner reconciliation refs',async()=>{
 const O=require('../server/production-admin-orders.cjs'),id='TW-ORDER-12345678-1234-1234-1234-123456789abc';
 const o={_id:'fixture',orderNumber:id,synthetic:false,paymentProvider:'razorpay_live',status:'confirmed',paymentStatus:'paid',currency:'INR',totalPaise:1000,subtotalPaise:1000,shippingPaise:0,taxPaise:0,taxMode:'no_gst_collected',providerPaymentId:'pay_Fictional',providerOrderId:'order_Fictional',customer:{name:'Fixture',email:'fixture@example.invalid',phone:'+919999999999'},shippingAddress:{line1:'Fixture address',city:'Hyderabad',state:'Telangana',postalCode:'500001',country:'IN'},items:[],checkoutKey:'private'};
 const db={databaseName:DB,collection(name){return {async countDocuments(q){assert.equal(q.synthetic,false);if(name==='orders')assert.equal(q.paymentProvider,'razorpay_live');return 1},find(q){assert.equal(q.synthetic,false);return {sort(){return this},skip(){return this},limit(){return this},async toArray(){return name==='orders'?[o]:[]}}},async findOne(q){assert.equal(q.synthetic,false);assert.equal(q.paymentProvider,'razorpay_live');return o}}}};
 const list=await O.list(db,new URLSearchParams());assert.equal(list.orders[0].checkoutKey,undefined);assert.equal(list.orders[0].customer,undefined);
 const staff=await O.details(db,id,'staff');assert.equal(staff.providerPaymentId,undefined);assert.equal(staff.fulfilment.city,'Hyderabad');assert.deepEqual(staff.allowedNext,['processing']);assert.equal(staff.checkoutKey,undefined);
 assert.equal((await O.details(db,id,'owner')).providerPaymentId,'pay_Fictional');
 o.paymentStatus='pending';assert.equal((await O.details(db,id,'owner')).fulfilment,null);assert.deepEqual(O.allowedNext(o),[]);
 assert.deepEqual(O.allowedNext({...o,paymentStatus:'paid',synthetic:true}),[]);await assert.rejects(O.list({...db,databaseName:'throttleworks_staging'},new URLSearchParams()));
});
test('production fulfilment changes only verified paid status with atomic audit, rejects unpaid and refund transitions',async()=>{
 const O=require('../server/production-admin-orders.cjs'),id='TW-ORDER-12345678-1234-1234-1234-123456789abc';
 let o={_id:'fixture',orderNumber:id,synthetic:false,paymentProvider:'razorpay_live',status:'confirmed',paymentStatus:'paid',providerPaymentId:'pay_Fixture',items:[]},audit=[];const db={databaseName:DB,collection(n){return {async findOne(){return o},async updateOne(q,u){assert.equal(q.paymentStatus,'paid');Object.assign(o,u.$set);return {modifiedCount:1}},async insertOne(x){assert.equal(n,'order_audit');audit.push(x)},find(){return {sort(){return this},limit(){return this},async toArray(){return audit}}}}}};
 const client={startSession(){return {async withTransaction(fn){await fn()},async endSession(){}}}};
 await O.transition(client,db,id,{fromStatus:'confirmed',toStatus:'processing'},'owner','owner');assert.equal(o.status,'processing');assert.equal(o.paymentStatus,'paid');assert.equal(audit.length,1);o.paymentStatus='pending';
 await assert.rejects(O.transition(client,db,id,{fromStatus:'processing',toStatus:'shipped'},'owner','owner'));assert.equal(audit.length,1);
 o.paymentStatus='paid';await assert.rejects(O.transition(client,db,id,{fromStatus:'processing',toStatus:'cancelled'},'owner','owner'));assert.equal(audit.length,1);
});
