'use strict';
const {MongoClient}=require('mongodb');
const {createHandler,DB}=require('../server/production-admin.cjs');
let connection;
async function dbProvider(){
 if(!connection){const c=new MongoClient(process.env.TW_PROD_DB_URI,{tls:true,maxPoolSize:3,minPoolSize:0,maxIdleTimeMS:20000,serverSelectionTimeoutMS:7000,connectTimeoutMS:5000});connection=c.connect().catch(async e=>{connection=undefined;await c.close().catch(()=>{});throw e;});}
 return (await connection).db(DB);
}
module.exports=createHandler({dbProvider});
