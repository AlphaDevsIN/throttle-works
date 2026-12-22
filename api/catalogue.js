'use strict';
const {MongoClient,ServerApiVersion}=require('mongodb');
const {publicProduct}=require('../server/catalogue-model.cjs');
let connection;
function getClient(){
 if(!connection){
  const c=new MongoClient(process.env.MONGODB_URI,{maxPoolSize:3,minPoolSize:0,maxIdleTimeMS:20000,serverSelectionTimeoutMS:7000,connectTimeoutMS:5000,serverApi:{version:ServerApiVersion.v1,strict:true,deprecationErrors:true}});
  connection=c.connect().catch(async e=>{connection=undefined;await c.close().catch(()=>{});throw e});
 }
 return connection;
}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='feature/storefront-pages')return res.status(404).json({ok:false});
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false});}
 const q=new URL(req.url,'https://local.invalid').searchParams;
 const demo=q.get('demo')==='1';
 const id=q.get('id');
 if(id!==null&&!/^[A-Za-z0-9_-]{1,64}$/.test(id))return res.status(400).json({ok:false,error:'invalid_product_id'});
 if(!process.env.MONGODB_URI)return res.status(503).json({ok:false,error:'catalogue_unavailable'});
 try{
  const c=(await getClient()).db('throttleworks_staging').collection('products');
  const filter=demo?{synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false}:{active:true,synthetic:{$ne:true},priceConfirmed:true};
  if(id)filter.productId=id;
  const rows=await c.find(filter,{projection:{_id:0,productId:1,name:1,category:1,description:1,images:1,currency:1,pricePaise:1,priceConfirmed:1,active:1}}).sort({productId:1}).limit(100).toArray();
  if(id&&!rows.length)return res.status(404).json({ok:false,error:'product_not_found'});
  return res.status(200).json({ok:true,previewOnly:demo,products:rows.map(p=>publicProduct(p,demo))});
 }catch(e){console.error('Catalogue unavailable');return res.status(503).json({ok:false,error:'catalogue_unavailable'});}
};
