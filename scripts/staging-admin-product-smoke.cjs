'use strict';
const {MongoClient}=require('mongodb'),http=require('node:http'),{randomUUID}=require('node:crypto'),assert=require('node:assert/strict');
const {createAdmin}=require('../server/local-admin.cjs');
const {hashPassword}=require('../server/admin-auth.cjs');
let phase='startup';
const step=p=>{phase=p;console.log('PRODUCT_TEST_STEP '+p);};
async function main(){
 if(process.argv[2]!=='--confirm-staging-admin'||process.env.VERCEL_ENV==='production'||!process.env.MONGODB_URI)throw Error('staging confirmation required');
 const password=randomUUID()+'-synthetic',admin=createAdmin({accountsJson:JSON.stringify([{username:'smoke-owner',role:'owner',passwordHash:hashPassword(password)}])}),testId='SMOKE-'+randomUUID(),client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:7000});
 const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://127.0.0.1:4173');return url.pathname.startsWith('/images/tw-upload-')?admin.image(req,res,url):admin.handle(req,res,url);});
 const base='http://127.0.0.1:4173';let cookie='',csrf='',id;
 async function request(path,method='GET',body){const headers={};if(cookie)headers.cookie=cookie;if(method!=='GET'){headers.origin=base;headers['content-type']='application/json';if(csrf)headers['x-csrf-token']=csrf;}const r=await fetch(base+'/api/local-admin'+path,{method,headers,body:body?JSON.stringify(body):undefined});return {status:r.status,json:await r.json(),cookie:r.headers.get('set-cookie')};}
 try{
  step('connect');await client.connect();const c=client.db('throttleworks_staging').collection('products');
  step('bind_local_port');await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4173,'127.0.0.1',resolve);});
  step('unauthenticated_check');assert.equal((await request('/dashboard')).status,401);
  step('owner_login');const login=await request('/login','POST',{username:'smoke-owner',password});assert.equal(login.status,200);cookie=login.cookie.split(';')[0];csrf=login.json.csrf;
  const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXq0AAAAASUVORK5CYII=';
  const draft={name:'Synthetic admin smoke '+testId,category:'Art',pricePaise:12300,description:'Temporary staging test only',sku:testId,inventoryMode:'stocked',stockQuantity:3,leadTimeDays:7,upload:{mime:'image/png',data:image},revision:0,inventoryVersion:0};
  step('create_draft');const added=await request('/products','POST',draft);assert.equal(added.status,201);id=added.json.id;
  let row=await c.findOne({productId:id,sku:testId});assert.equal(row.active,false);assert.equal(row.priceConfirmed,false);assert.equal(row.stockQuantity,3);
  step('read_image');const img=await fetch(base+row.images[0]);assert.equal(img.status,200);assert.equal(img.headers.get('content-type'),'image/png');assert.equal(Buffer.from(await img.arrayBuffer()).toString('base64'),image);
  step('edit_draft');const edited=await request('/products/'+id,'PATCH',{...draft,pricePaise:12400,stockQuantity:4,upload:null,revision:1,inventoryVersion:0});assert.equal(edited.status,200);
  assert.equal((await request('/products/'+id,'PATCH',{...draft,upload:null,revision:1})).status,409);
  row=await c.findOne({productId:id,sku:testId});assert.equal(row.pricePaise,12400);assert.equal(row.stockQuantity,4);
  step('archive');assert.equal((await request('/products/'+id+'/archive','PATCH',{revision:2,inventoryVersion:1})).status,200);
  row=await c.findOne({productId:id,sku:testId});assert.equal(row.catalogueState,'archived');
  step('restore');assert.equal((await request('/products/'+id+'/restore','PATCH',{revision:3,inventoryVersion:1})).status,200);
  row=await c.findOne({productId:id,sku:testId});assert.equal(row.catalogueState,'demo');assert.equal(row.adminHistory.length,4);
  step('dashboard');const view=await request('/dashboard');assert.equal(view.status,200);assert.ok(view.json.products.some(p=>p.id===id&&!p.active&&!p.priceConfirmed));
  console.log('STAGING_ADMIN_PRODUCT_PASS create=1 edit=1 archive=1 restore=1 image=1 audit=4 stale_rejected=1');
 }finally{
  try{if(id){const r=await client.db('throttleworks_staging').collection('products').deleteOne({productId:id,sku:testId,synthetic:true,active:false,priceConfirmed:false,$or:[{reservedQuantity:0},{reservedQuantity:{$exists:false}}]});assert.equal(r.deletedCount,1);console.log('STAGING_ADMIN_PRODUCT_CLEANUP_PASS');}}
  finally{server.close();await client.close();}
 }
}
main().then(()=>process.exit(0)).catch(e=>{const code=typeof e?.code==='number'||['EADDRINUSE','EACCES','ECONNREFUSED','ERR_ASSERTION','ETIMEDOUT','ENOTFOUND'].includes(e?.code)?e.code:'none';console.error('STAGING_ADMIN_PRODUCT_FAILED phase='+phase+' kind='+(e?.name||'unknown')+' code='+code);process.exit(1);});