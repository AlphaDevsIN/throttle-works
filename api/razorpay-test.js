'use strict';
const {MongoClient}=require('mongodb');
const {sandboxConfig}=require('../server/razorpay-test.cjs');
const {startCheckout,finishCheckout,inspectCheckout,failedCheckout}=require('../server/razorpay-checkout.cjs');
let connection;
function allowed(env,headers){
 return env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='feature/storefront-pages'&&env.TW_RAZORPAY_MODE==='test'&&
 typeof env.VERCEL_URL==='string'&&env.VERCEL_URL.endsWith('.vercel.app')&&headers.host===env.VERCEL_URL&&headers.origin==='https://'+env.VERCEL_URL&&headers['x-tw-preview']==='razorpay_sandbox';
}
async function getClient(){
 if(!process.env.MONGODB_URI)throw Error('staging database unavailable');
 if(!connection){const c=new MongoClient(process.env.MONGODB_URI,{maxPoolSize:3,serverSelectionTimeoutMS:7000,connectTimeoutMS:5000});connection=c.connect().catch(async e=>{connection=undefined;await c.close().catch(()=>{});throw e;});}
 return connection;
}
async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST'||!allowed(process.env,req.headers))return res.status(404).json({ok:false});
 let body;
 try{if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error();body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>8192||!['start','verify','status','failed'].includes(body.action))throw Error();sandboxConfig();}catch{return res.status(400).json({ok:false,error:'invalid_or_unconfigured_test_request'});}
 try{
  const client=await getClient(),db=client.db('throttleworks_staging');
  const result=body.action==='start'?await startCheckout(client,db,body):body.action==='verify'?await finishCheckout(client,db,body):body.action==='failed'?await failedCheckout(db,body):await inspectCheckout(db,body);
  return res.status(200).json({ok:true,previewOnly:true,...result});
 }catch(e){const status=e.status||503;return res.status(status).json({ok:false,error:status===503?'sandbox_or_staging_unavailable_reconcile_before_retry':e.message});}
}
module.exports=handler;module.exports.allowed=allowed;
