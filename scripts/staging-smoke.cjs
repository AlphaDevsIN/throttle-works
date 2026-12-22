'use strict';
const {MongoClient,ObjectId}=require('mongodb');
const {randomUUID}=require('node:crypto');
const {collections,makeTotals}=require('../server/commerce-schema.cjs');
const dbName='throttleworks_staging';
async function main(){
 if(process.argv[2]!=='--confirm-staging'||process.env.VERCEL_ENV==='production') throw Error('staging confirmation required');
 if(!process.env.MONGODB_URI) throw Error('MONGODB_URI missing');
 const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:3});
 const ids={products:new ObjectId(),customers:new ObjectId(),orders:new ObjectId()};
 const nonce='SMOKE-'+randomUUID();
 const now=new Date();
 const common={schemaVersion:1,synthetic:true,createdAt:now,updatedAt:now};
 const db=client.db(dbName);
 let inserted=[];
 try{
  await client.connect();
  for(const [name,definition] of Object.entries(collections)){
   const existing=await db.listCollections({name},{nameOnly:false}).next();
   if(!existing){
    await db.createCollection(name,{validator:definition.validator,validationLevel:'strict',validationAction:'error'});
   }else if(JSON.stringify(existing.options?.validator)!==JSON.stringify(definition.validator)){
    // Never overwrite an existing collection or loosen its rules.
    throw Error('existing validator differs: '+name);
   }
   await db.collection(name).createIndexes(definition.indexes);
  }
  const product={_id:ids.products,...common,productId:nonce,name:'Synthetic staging product',category:'Test',pricePaise:12300,currency:'INR',active:false,inventoryMode:'unconfirmed'};
  const customer={_id:ids.customers,...common,name:'Synthetic staging customer',email:'smoke@example.invalid',whatsappConsent:false};
  const order={_id:ids.orders,...common,orderNumber:nonce,checkoutKey:nonce,customerId:customer._id,customer:{name:customer.name,email:customer.email},shippingAddress:{name:customer.name,line1:'Synthetic address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'},currency:'INR',status:'draft',paymentStatus:'unpaid',...makeTotals([{productId:product.productId,name:product.name,unitPricePaise:product.pricePaise,quantity:2}],0,0)};
  for(const [name,doc] of [['products',product],['customers',customer],['orders',order]]){
   // Track IDs before awaiting writes, so ambiguous network outcomes are cleaned up.
   inserted.push(name);
   const result=await db.collection(name).insertOne(doc);
   if(!result.acknowledged)throw Error('write not acknowledged: '+name);
  }
  const saved=await db.collection('orders').findOne({_id:ids.orders,synthetic:true});
  if(!saved||saved.totalPaise!==24600||saved.paymentStatus!=='unpaid')throw Error('readback mismatch');
  // A malformed order should fail schema validation. Exact test ID is cleaned up if unexpectedly accepted.
  const invalidId=new ObjectId();
  let rejected=false;
  try{await db.collection('orders').insertOne({_id:invalidId,synthetic:true});}
  catch(e){if(e.code===121)rejected=true;else throw e;}
  finally{await db.collection('orders').deleteOne({_id:invalidId,synthetic:true});}
  if(!rejected)throw Error('validator accepted invalid order');
  console.log('STAGING_WRITE_READ_VALIDATION_PASS');
 } finally {
  try{
   for(const name of inserted.reverse()) await db.collection(name).deleteOne({_id:ids[name],synthetic:true});
   for(const name of inserted)if(await db.collection(name).findOne({_id:ids[name],synthetic:true}))throw Error('synthetic cleanup incomplete');
   if(inserted.length)console.log('STAGING_SYNTHETIC_CLEANUP_PASS');
  } finally { await client.close(); }
 }
}
main().catch(e=>{console.error('STAGING_SMOKE_FAILED',e?.code||e?.name||'unknown');process.exitCode=1;});
