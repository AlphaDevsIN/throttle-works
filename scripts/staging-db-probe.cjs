'use strict';
const {MongoClient}=require('mongodb');
async function main(){
 let c;
 try{
  if(!process.env.MONGODB_URI||!process.env.MONGODB_URI.startsWith('mongodb+srv://'))throw Object.assign(Error(),{code:'URI'});
  c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:7000,connectTimeoutMS:5000,maxPoolSize:1});
  await c.connect();const db=c.db('throttleworks_staging');await db.command({ping:1});const n=await db.collection('products').countDocuments({synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false});
  console.log('STAGING_DB_CONNECTED; DEMO_PRODUCTS='+n);if(n<1)process.exitCode=1;
 }catch(e){
  const reason=e.code==='URI'||e.name==='MongoParseError'||e.name==='MongoInvalidArgumentError'?'URI_INVALID':[13,18,8000].includes(e.code)?'AUTH_OR_PERMISSION_DENIED':e.name==='MongoServerSelectionError'?'NETWORK_UNAVAILABLE':'DB_CONNECTION_FAILED';console.log('STAGING_DB_FAILED: '+reason);process.exitCode=1;
 }finally{if(c)await c.close().catch(()=>{});}
}
main();