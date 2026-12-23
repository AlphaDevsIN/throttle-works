'use strict';
const {MongoClient,ObjectId}=require('mongodb'),http=require('node:http'),{randomUUID}=require('node:crypto'),assert=require('node:assert/strict');
const {createAdmin}=require('../server/local-admin.cjs');
const {hashPassword}=require('../server/admin-auth.cjs');
const {makeTotals}=require('../server/commerce-schema.cjs');
const {applyTestCapture}=require('../server/payment-audit.cjs');
let phase='startup';
const step=p=>{phase=p;console.log('ORDER_TEST_STEP '+p);};
async function main(){
 if(process.argv[2]!=='--confirm-staging-admin')throw Error('staging confirmation required');
 if(process.env.VERCEL_ENV==='production')throw Error('production blocked');
 if(!process.env.MONGODB_URI)throw Error('missing staging URI');
 const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:3});
 const db=client.db('throttleworks_staging'),orders=db.collection('orders'),customers=db.collection('customers'),audit=db.collection('order_audit'),events=db.collection('payment_events');
 const password=randomUUID()+'-synthetic',staffPassword=randomUUID()+'-synthetic',admin=createAdmin({accountsJson:JSON.stringify([{username:'smoke-owner',role:'owner',passwordHash:hashPassword(password)},{username:'smoke-staff',role:'staff',passwordHash:hashPassword(staffPassword)}])}),server=http.createServer((req,res)=>admin.handle(req,res,new URL(req.url,'http://127.0.0.1:4173'))),base='http://127.0.0.1:4173';
 const ids=[new ObjectId(),new ObjectId()],names=ids.map(()=> 'ADMIN-ORDER-SMOKE-'+randomUUID()),customerId=new ObjectId();
 let cookie='',csrf='',connected=false;
 async function request(path,method='GET',body,withCsrf=true){
  const headers={};if(cookie)headers.cookie=cookie;if(method!=='GET'){headers.origin=base;headers['content-type']='application/json';if(csrf&&withCsrf)headers['x-csrf-token']=csrf;}
  const r=await fetch(base+'/api/local-admin'+path,{method,headers,body:body?JSON.stringify(body):undefined});return {status:r.status,json:await r.json(),cookie:r.headers.get('set-cookie')};
 }
 try{
  step('connect');await client.connect();connected=true;
  step('listen');await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4173,'127.0.0.1',resolve);});
  step('auth');assert.equal((await request('/orders')).status,401);
  const login=await request('/login','POST',{username:'smoke-owner',password});assert.equal(login.status,200);cookie=login.cookie.split(';')[0];csrf=login.json.csrf;
  step('seed');const now=new Date(),common={schemaVersion:1,synthetic:true,createdAt:now,updatedAt:now};
  await customers.insertOne({_id:customerId,...common,name:'Synthetic order admin buyer',email:'admin-order-smoke@example.invalid',whatsappConsent:false});
  for(let i=0;i<2;i++)await orders.insertOne({_id:ids[i],...common,orderNumber:names[i],checkoutKey:names[i],customerId,customer:{name:'Synthetic order admin buyer'},shippingAddress:{name:'Synthetic order admin buyer',line1:'Synthetic address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'},currency:'INR',status:i?'draft':'pending_payment',paymentStatus:'unpaid',paymentProvider:'test',providerOrderId:names[i],...makeTotals([{productId:'synthetic-order',name:'Synthetic product',quantity:2,unitPricePaise:19900}],0,0)});
  const capture={provider:'test',eventId:names[0]+'-event',providerOrderId:names[0],providerPaymentId:names[0]+'-capture',orderId:ids[0],eventType:'captured',amountPaise:39800,currency:'INR',verified:true,synthetic:true};
  step('mock_capture');assert.equal(await applyTestCapture(client,db,capture),'applied');
  step('list_filter');const filter='/orders?q='+names[0]+'&status=confirmed&payment=paid&from='+now.toISOString().slice(0,10)+'&to='+now.toISOString().slice(0,10)+'&limit=1';
  const list=await request(filter);assert.equal(list.status,200);assert.equal(list.json.total,1);assert.equal(list.json.orders[0].orderNumber,names[0]);assert.equal((await request(filter+'&page=2')).json.orders.length,0);
  assert.equal((await request('/orders?limit=99')).status,400);
  step('order_detail');const detail=await request('/orders/'+names[0]);assert.equal(detail.status,200);assert.equal(detail.json.order.items[0].quantity,2);assert.equal(detail.json.order.totalPaise,39800);assert.ok(!JSON.stringify(detail.json).includes('Synthetic order admin buyer'));assert.deepEqual(detail.json.order.allowedNext,['processing']);
  step('status_transitions');const route=i=>'/orders/'+names[i]+'/status',patch=(i,fromStatus,toStatus,withCsrf=true)=>request(route(i),'PATCH',{fromStatus,toStatus},withCsrf);
  assert.equal((await patch(0,'confirmed','processing',false)).status,403);
  assert.equal((await patch(0,'confirmed','delivered')).status,409);
  assert.equal((await patch(1,'draft','shipped')).status,409);
  const staffLogin=await request('/login','POST',{username:'smoke-staff',password:staffPassword});assert.equal(staffLogin.status,200);cookie=staffLogin.cookie.split(';')[0];csrf=staffLogin.json.csrf;
  assert.equal((await patch(1,'draft','cancelled')).status,403);
  assert.equal((await request('/products','POST',{})).status,403);
  assert.equal((await patch(0,'confirmed','processing')).status,200);
  assert.equal((await patch(0,'confirmed','processing')).status,409);
  assert.equal((await patch(0,'processing','shipped')).status,200);
  assert.equal((await patch(0,'shipped','delivered')).status,200);
  const ownerLogin=await request('/login','POST',{username:'smoke-owner',password});assert.equal(ownerLogin.status,200);cookie=ownerLogin.cookie.split(';')[0];csrf=ownerLogin.json.csrf;
  assert.equal((await patch(1,'draft','cancelled')).status,200);
  step('verify_audit');const a=await orders.findOne({_id:ids[0],synthetic:true}),b=await orders.findOne({_id:ids[1],synthetic:true});
  assert.equal(a.status,'delivered');assert.equal(a.paymentStatus,'paid');assert.equal(b.status,'cancelled');assert.equal(b.paymentStatus,'unpaid');
  assert.equal(await audit.countDocuments({orderId:{$in:ids},synthetic:true,action:'order_status_changed'}),4);
  assert.equal(await audit.countDocuments({orderId:ids[0],synthetic:true,action:'order_status_changed',actorId:'staging_staff:smoke-staff'}),3);
  assert.equal(await audit.countDocuments({orderId:ids[1],synthetic:true,action:'order_status_changed',actorId:'staging_owner:smoke-owner'}),1);
  assert.equal(await events.countDocuments({orderId:{$in:ids},synthetic:true}),1);
  assert.equal((await request('/orders/'+names[0])).json.order.audit.length,4);
  console.log('STAGING_ADMIN_ORDER_PASS list=1 detail=1 pagination=1 transitions=4 audit=4 blocked=4');
 }finally{
  const originalPhase=phase;
  try{
   if(connected){
    console.log('ORDER_TEST_STEP cleanup');
    await audit.deleteMany({orderId:{$in:ids},synthetic:true});await events.deleteMany({orderId:{$in:ids},synthetic:true});
    await orders.deleteMany({_id:{$in:ids},orderNumber:{$in:names},synthetic:true});await customers.deleteOne({_id:customerId,synthetic:true,email:'admin-order-smoke@example.invalid'});
    assert.equal(await orders.countDocuments({_id:{$in:ids},synthetic:true}),0);assert.equal(await audit.countDocuments({orderId:{$in:ids},synthetic:true}),0);assert.equal(await events.countDocuments({orderId:{$in:ids},synthetic:true}),0);assert.equal(await customers.countDocuments({_id:customerId,synthetic:true}),0);
    console.log('STAGING_ADMIN_ORDER_CLEANUP_PASS');
   }
  }catch(e){phase=originalPhase+'+cleanup';throw e;}finally{server.close();await client.close();}
 }
}
main().then(()=>process.exit(0)).catch(e=>{const code=typeof e?.code==='number'||['ENOTFOUND','ECONNREFUSED','ETIMEDOUT','EAI_AGAIN','ESERVFAIL','EADDRINUSE','ERR_ASSERTION'].includes(e?.code)?e.code:'none';const reason=['staging confirmation required','production blocked','missing staging URI','amount or currency mismatch','synthetic verified capture required','order reference mismatch','order not payable','order changed before capture'].includes(e?.message)?e.message:'see phase';console.error('STAGING_ADMIN_ORDER_FAILED phase='+phase+' kind='+(e?.name||'unknown')+' code='+code+' reason='+reason);process.exit(1);});
