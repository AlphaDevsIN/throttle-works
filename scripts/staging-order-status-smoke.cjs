'use strict';
const {MongoClient,ObjectId}=require('mongodb');
const {randomBytes}=require('node:crypto');
const {makePrivateOrderStatus,DENIED}=require('../automation/order-status.cjs');
async function main(){
 if(process.argv[2]!=='--confirm-private-staging'||process.env.VERCEL_ENV==='production'||!process.env.MONGODB_URI?.startsWith('mongodb+srv://'))throw Error('staging confirmation required');
 const client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,maxPoolSize:2});
 try{
  await client.connect();
  const db=client.db('throttleworks_staging');
  const orders=db.collection('orders');
  const projection={_id:0,synthetic:1,orderNumber:1,customerId:1,status:1,paymentStatus:1};
  const row=await orders.findOne({synthetic:true,orderNumber:/^TEST-ORDER-[0-9a-f-]{36}$/},{projection,sort:{createdAt:-1}});
  if(!row||!row.customerId)throw Error('no synthetic order to verify');
  const service=makePrivateOrderStatus({key:randomBytes(32),lookup:async q=>orders.findOne({synthetic:true,orderNumber:q.orderNumber,customerId:new ObjectId(q.customerId)},{projection})});
  const orderNumber=row.orderNumber;
  const claim=service.issueSyntheticClaim({orderNumber,customerId:String(row.customerId)});
  const verified=await service.lookupOrder({orderNumber,claim});
  const replay=await service.lookupOrder({orderNumber,claim});
  const wrong=await service.lookupOrder({orderNumber,claim:service.issueSyntheticClaim({orderNumber,customerId:new ObjectId().toHexString()})});
  const absent=await service.lookupOrder({orderNumber});
  if(verified.intent!=='order_status'||verified.sendAllowed||[replay,wrong,absent].some(r=>r.reply!==DENIED||r.sendAllowed))throw Error('order status assertion failed');
  console.log('STAGING_ORDER_STATUS_PASS owner=1 replay_blocked=1 wrong_owner_blocked=1 missing_claim_blocked=1 writes=0 sends=0');
  console.log(verified.reply);
 }finally{await client.close();}
}
main().catch(()=>{console.error('STAGING_ORDER_STATUS_FAILED; check staging connectivity and synthetic order fixture; no details shown');process.exitCode=1;});