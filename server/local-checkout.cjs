'use strict';
const {MongoClient}=require('mongodb');
const {normalizeCheckout,createSyntheticCheckout}=require('./checkout.cjs');
const origin='http://127.0.0.1:4173';
function response(res,status,body){
 res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(JSON.stringify(body));
}
async function read(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw Error('json required');
 const chunks=[];let bytes=0;
 for await(const part of req){bytes+=part.length;if(bytes>16384)throw Error('too large');chunks.push(part);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
// Only called by the explicitly confirmed local staging server. Never export as a hosted API.
function createLocalCheckout({submit}={}){
 let connection,start=0,attempts=0;
 async function create(raw){
  if(!connection){const c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:7000,maxPoolSize:3});
   connection=c.connect().catch(async e=>{connection=undefined;await c.close().catch(()=>{});throw e;});
  }
  const c=await connection;return createSyntheticCheckout(c,c.db('throttleworks_staging'),raw);
 }
 return async function handle(req,res){
  if(process.env.VERCEL_ENV==='production'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||req.headers.host!=='127.0.0.1:4173')return response(res,403,{ok:false,error:'local_staging_only'});
  if(req.method!=='POST')return response(res,405,{ok:false,error:'method_not_allowed'});
  if(req.headers.origin!==origin||req.headers['x-tw-preview']!=='synthetic_checkout')return response(res,403,{ok:false,error:'origin_rejected'});
  const now=Date.now();if(now-start>60000){start=now;attempts=0;}if(++attempts>12)return response(res,429,{ok:false,error:'try_again_later'});
  let body;try{body=await read(req);normalizeCheckout(body);}catch{return response(res,400,{ok:false,error:'invalid_test_checkout'});}
  try{
   const result=await (submit||create)(body);
   return response(res,result.replay?200:201,{ok:true,previewOnly:true,orderNumber:result.orderNumber,totalPaise:result.totalPaise,status:result.status,paymentStatus:result.paymentStatus,replay:result.replay});
  }catch(e){
   if(e.message==='request key conflict')return response(res,409,{ok:false,error:'checkout_request_conflict'});
   if(['demo product unavailable','insufficient stock','lead time unavailable'].includes(e.message))return response(res,409,{ok:false,error:'demo_product_unavailable'});
   return response(res,503,{ok:false,error:'checkout_unavailable'});
  }
 };
}
module.exports={createLocalCheckout};
