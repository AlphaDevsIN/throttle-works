'use strict';
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {MongoClient}=require('mongodb');
const {sandboxConfig}=require('../server/razorpay-test.cjs');
const {startCheckout,finishCheckout,inspectCheckout,failedCheckout}=require('../server/razorpay-checkout.cjs');
const {publicProduct}=require('../server/catalogue-model.cjs');
const HOST='127.0.0.1:4174',ORIGIN='http://'+HOST;
const root=path.resolve(__dirname,'..');
if(process.argv[2]!=='--confirm-local-sandbox'||process.env.VERCEL_ENV==='production'||!process.env.MONGODB_URI)throw Error('Local staging confirmation and staging URI required');
sandboxConfig();
const client=new MongoClient(process.env.MONGODB_URI,{maxPoolSize:3,serverSelectionTimeoutMS:7000,connectTimeoutMS:5000});
const files={'/payment-test/':['payment-test/index.html','text/html; charset=utf-8'],'/payment-test/checkout.js':['payment-test/checkout.js','text/javascript; charset=utf-8']};
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
async function read(req){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error('json required');const a=[];let n=0;for await(const b of req){n+=b.length;if(n>8192)throw Error('too large');a.push(b);}return JSON.parse(Buffer.concat(a).toString('utf8'));}
let attempts=0,last=Date.now();
async function main(){
 await client.connect();const db=client.db('throttleworks_staging');await db.command({ping:1});
 const count=await db.collection('products').countDocuments({synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false});
 if(count<1)throw Object.assign(Error('No synthetic staging catalogue'),{code:'DEMO_EMPTY'});
 const server=http.createServer(async(req,res)=>{
  if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==HOST)return send(res,403,{ok:false});
  const u=new URL(req.url,ORIGIN),p=u.pathname;
  if(req.method==='GET'&&files[p]){const [file,type]=files[p];try{const content=await fs.readFile(path.join(root,file));res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});return res.end(content);}catch{return send(res,404,{ok:false});}}
  if(req.method==='GET'&&p==='/api/catalogue'&&u.searchParams.get('demo')==='1'){
   try{const rows=await db.collection('products').find({synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false}).sort({productId:1}).limit(100).toArray();return send(res,200,{ok:true,previewOnly:true,products:rows.map(x=>publicProduct(x,true))});}catch{return send(res,503,{ok:false});}
  }
  if(req.method!=='POST'||p!=='/api/razorpay-test'||req.headers.origin!==ORIGIN||req.headers['x-tw-preview']!=='razorpay_sandbox')return send(res,404,{ok:false});
  if(Date.now()-last>60000){last=Date.now();attempts=0;}if(++attempts>20)return send(res,429,{ok:false,error:'try_again_later'});
  try{const b=await read(req);if(!['start','verify','status','failed'].includes(b.action))return send(res,400,{ok:false,error:'invalid_action'});
   const result=b.action==='start'?await startCheckout(client,db,b):b.action==='verify'?await finishCheckout(client,db,b):b.action==='failed'?await failedCheckout(db,b):await inspectCheckout(db,b);return send(res,200,{ok:true,previewOnly:true,...result});
  }catch(e){return send(res,e.status||503,{ok:false,error:e.status?e.message:'sandbox_or_staging_unavailable_reconcile_before_retry'});}
 });
 server.listen(4174,'127.0.0.1',()=>console.log('LOCAL_RAZORPAY_TEST_READY '+ORIGIN+'/payment-test/ ('+count+' fictional products)'));
 process.once('SIGINT',()=>server.close(()=>client.close().finally(()=>process.exit(0))));
}
main().catch(e=>{const reason=e.code==='DEMO_EMPTY'?'DEMO_CATALOGUE_EMPTY':[13,18,8000].includes(e.code)?'DB_AUTH_OR_PERMISSION_DENIED':e.name==='MongoServerSelectionError'?'DB_NETWORK_UNAVAILABLE':e.name==='MongoParseError'||e.name==='MongoInvalidArgumentError'?'DB_URI_INVALID':'DB_STARTUP_FAILED';console.error('LOCAL_RAZORPAY_TEST_START_FAILED: '+reason);client.close().finally(()=>process.exit(1));});
