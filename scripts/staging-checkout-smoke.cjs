'use strict';
const {MongoClient,ObjectId}=require('mongodb');const {randomUUID,randomInt}=require('node:crypto');const {createSyntheticCheckout}=require('../server/checkout.cjs');const {changeStatus}=require('../server/admin-orders.cjs');
async function main(){
 if(process.argv[2]!=='--confirm-staging-checkout'||process.env.VERCEL_ENV==='production'||!process.env.MONGODB_URI)throw Error('staging only');
 const c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:3});
 const db=c.db('throttleworks_staging'),orders=db.collection('orders'),customers=db.collection('customers'),products=db.collection('products');
 const key='TEST-'+randomUUID(),name='Synthetic checkout buyer',productId=String(randomInt(100000000,999999999)),fixtureId=new ObjectId();
 const request={requestKey:key,items:[{productId,quantity:2}],customer:{name,email:'checkout-smoke@example.invalid'},shippingAddress:{name,line1:'Synthetic checkout address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'}};
 try{
  await c.connect();
  // Disposable stocked fixture; never reserve shared client catalogue products.
  const now=new Date(),p={_id:fixtureId,productId,name:'Synthetic reservation smoke',category:'Art',pricePaise:19900,currency:'INR',
   active:false,synthetic:true,catalogueState:'demo',priceConfirmed:false,inventoryMode:'stocked',stockQuantity:2,images:['/images/IMG_4157.JPG'],schemaVersion:1,createdAt:now,updatedAt:now};
  await products.insertOne(p);
  let denied=0;
  for(const bad of [{...request,totalPaise:1},{...request,items:[{productId,quantity:0}]},{...request,customer:{name,email:'not-test@example.com'}},{...request,items:[{productId:'999999999',quantity:1}]}]){
   try{await createSyntheticCheckout(c,db,bad);}catch{denied++;}
  }
  if(denied!==4||await orders.countDocuments({checkoutKey:key})!==0)throw Error('invalid order persisted');
  const first=await createSyntheticCheckout(c,db,request),second=await createSyntheticCheckout(c,db,request);
  if(first.replay||!second.replay||first.orderNumber!==second.orderNumber||first.totalPaise!==p.pricePaise*2||first.paymentStatus!=='unpaid'||await orders.countDocuments({checkoutKey:key})!==1)throw Error('checkout readback mismatch');
  let conflict=false;try{await createSyntheticCheckout(c,db,{...request,items:[{productId,quantity:3}]});}catch(e){if(e.message==='request key conflict')conflict=true;else throw e;}
  if(!conflict)throw Error('conflicting replay not rejected');
  const saved=await products.findOne({_id:fixtureId,synthetic:true}),storedOrder=await orders.findOne({checkoutKey:key,synthetic:true});
  if(saved.stockQuantity!==2||saved.reservedQuantity!==2||storedOrder.inventoryReservation?.state!=='held')throw Error('inventory hold mismatch');
  console.log('STAGING_CHECKOUT_PASS invalid_rejected='+denied+' orders=1 replay=1 conflict=1 paid=0');
 }finally{
  try{
   const o=await orders.findOne({checkoutKey:key,synthetic:true});
   if(o){
    if(o.inventoryReservation?.state==='held')await changeStatus(c,db,o.orderNumber,{fromStatus:'draft',toStatus:'cancelled'});
    const released=await orders.findOne({_id:o._id,checkoutKey:key,synthetic:true});
    if(!released||released.paymentProvider!==undefined||released.inventoryReservation?.state!=='released')throw Error('keep order for inventory reconciliation');
    const saved=await products.findOne({_id:fixtureId,synthetic:true});
    if(!saved||saved.stockQuantity!==2||saved.reservedQuantity!==0)throw Error('reservation cleanup mismatch');
    await db.collection('order_audit').deleteMany({orderId:o._id,synthetic:true,provider:'local_staging_admin',action:'order_status_changed'});
    await orders.deleteOne({_id:o._id,checkoutKey:key,synthetic:true,status:'cancelled','inventoryReservation.state':'released'});
    await customers.deleteOne({_id:o.customerId,synthetic:true,email:'checkout-smoke@example.invalid'});
   }
   // Avoid deleting a fixture that another test has reserved or consumed.
   const leftover=await products.findOne({_id:fixtureId,synthetic:true});
   if(leftover){
    const deleted=await products.deleteOne({_id:fixtureId,productId,synthetic:true,stockQuantity:2,$or:[{reservedQuantity:0},{reservedQuantity:{$exists:false}}]});
    if(deleted.deletedCount!==1)throw Error('keep stocked fixture for inventory reconciliation');
   }
   if(await orders.countDocuments({checkoutKey:key,synthetic:true})||(o&&await customers.countDocuments({_id:o.customerId,synthetic:true})))throw Error('cleanup failed');
   console.log('STAGING_CHECKOUT_CLEANUP_PASS');
  }finally{await c.close();}
 }
}
main().catch(e=>{console.error('STAGING_CHECKOUT_FAILED',e?.code||e?.name||'unknown');process.exitCode=1});
