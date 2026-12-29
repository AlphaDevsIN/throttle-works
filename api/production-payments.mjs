import {MongoClient} from 'mongodb';
import routes from '../server/production-payment-http.cjs';
let connection;
async function connect(){
 if(!connection){const c=new MongoClient(process.env.TW_PROD_DB_URI,{tls:true,maxPoolSize:3,minPoolSize:0,maxIdleTimeMS:20000,serverSelectionTimeoutMS:7000,connectTimeoutMS:5000});connection=c.connect().catch(async e=>{connection=undefined;await c.close().catch(()=>{});throw e})}
 const client=await connection;return {client,db:client.db('throttleworks_production')};
}
export default {fetch:routes.createHandler({connect,enquiryOnly:true})};
