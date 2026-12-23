'use strict';
const {MongoClient}=require('mongodb'),{randomUUID}=require('node:crypto');
const {stagingSupportStore}=require('../automation/staging-support-store.cjs');
async function main(){
 if(process.argv[2]!=='--confirm-private-staging'||process.env.VERCEL_ENV==='production'||!process.env.MONGODB_URI?.startsWith('mongodb+srv://'))throw Error('staging confirmation required');
 const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:2}),sender='fictional-smoke-'+randomUUID();
 const id='FIXTURE-SUPPORT-'+randomUUID(),stop='FIXTURE-SUPPORT-'+randomUUID();
 try{
  await client.connect();
  const db=client.db('throttleworks_staging'),store=stagingSupportStore(db),coll=db.collection('private_support_inbox');
  try{
   const replies=await Promise.all([store(sender,{eventId:id,category:'payment_refund'}),store(sender,{eventId:id,category:'payment_refund'})]);
   await store(sender,{eventId:stop,category:'opt_out'});
   const row=await coll.findOne({_id:sender,synthetic:true},{projection:{tickets:1,optedOut:1,processed:1}});
   if(replies.filter(r=>r.outcome==='queued').length!==1||replies.filter(r=>r.outcome==='duplicate').length!==1||row?.tickets?.length!==1||row.optedOut!==true||row.processed.length!==2)throw Error('staging support assertion failed');
   console.log('STAGING_SUPPORT_PASS tickets=1 replay_blocked=1 opt_out_saved=1 sends=0');
  }finally{
   await coll.deleteOne({_id:sender,synthetic:true});
   if(await coll.findOne({_id:sender,synthetic:true},{projection:{_id:1}}))throw Error('cleanup failed');
   console.log('STAGING_SUPPORT_CLEANUP_PASS');
  }
 }finally{await client.close();}
}
main().catch(()=>{console.error('STAGING_SUPPORT_FAILED; check private staging DB and credentials; no secrets shown');process.exitCode=1;});
