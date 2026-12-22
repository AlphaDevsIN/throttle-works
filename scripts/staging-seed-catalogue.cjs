'use strict';
const {MongoClient}=require('mongodb');
const {source,buildDemo}=require('../server/catalogue-model.cjs');
async function main(){
 if(process.argv[2]!=='--confirm-staging-demo'||process.env.VERCEL_ENV==='production')throw Error('staging demo confirmation required');
 if(!process.env.MONGODB_URI)throw Error('missing URI');
 const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:3});
 try{
  await client.connect();
  const db=client.db('throttleworks_staging');
  const c=db.collection('products');
  // Fail before inserting anything if a verified product conflicts with an existing demo ID.
  const docs=source.map(p=>buildDemo(p));
  const expectedIds=docs.map(d=>d.productId);
  if(new Set(expectedIds).size!==expectedIds.length)throw Error('duplicate fixture ids');
  const existing=await c.find({productId:{$in:expectedIds}}).project({productId:1,synthetic:1,active:1,catalogueState:1,priceConfirmed:1}).toArray();
  if(existing.some(p=>p.synthetic!==true||p.active!==false||p.catalogueState!=='demo'||p.priceConfirmed!==false))throw Error('refusing to overwrite non-demo product');
  let inserted=0;
  for(const d of docs){
   const r=await c.updateOne({productId:d.productId,synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false},{$setOnInsert:d},{upsert:true});
   inserted+=r.upsertedCount;
  }
  const stored=await c.find({productId:{$in:expectedIds},synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false}).toArray();
  const byId=new Map(stored.map(d=>[d.productId,d]));
  if(stored.length!==docs.length||docs.some(d=>{const a=byId.get(d.productId);return !a||a.name!==d.name||a.pricePaise!==d.pricePaise||a.currency!=='INR';}))throw Error('demo readback mismatch');
  console.log('STAGING_DEMO_CATALOGUE_PASS count='+stored.length+' inserted='+inserted);
 }finally{await client.close();}
}
main().catch(e=>{console.error('STAGING_CATALOGUE_FAILED',e?.code||e?.name||'unknown');process.exitCode=1});
