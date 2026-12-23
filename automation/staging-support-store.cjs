'use strict';
const {emptySupportInbox,reduceSupport}=require('./support-handover.cjs');
// Only a local staging adapter; no public endpoint, provider calls or staff alerts.
const PREFIX=/^fictional-[a-z0-9-]{1,80}$/;
const EVENT=/^FIXTURE-SUPPORT-[a-z0-9-]{1,100}$/;
const categories=new Set(['invalid','opt_out','payment_refund','cancellation_return','complaint','human_requested','order_support','unconfirmed_details','catalogue','unclear']);
function stagingSupportStore(db){
 if(db?.databaseName!=='throttleworks_staging')throw Error('staging only');
 const coll=db.collection('private_support_inbox');
 return async function apply(senderId,input){
  if(typeof senderId!=='string'||!PREFIX.test(senderId)||!input||!EVENT.test(input.eventId)||!categories.has(input.category))throw Error('synthetic inbox only');
  // One document per fictional sender: opt-out, event replay and ticket creation are a single CAS.
  for(let attempt=0;attempt<8;attempt++){
   const row=await coll.findOne({_id:senderId,synthetic:true});
   const previous=row?{revision:row.revision,optedOut:row.optedOut,processed:row.processed,tickets:row.tickets}:emptySupportInbox();
   if(!Number.isSafeInteger(previous.revision)||typeof previous.optedOut!=='boolean'||!Array.isArray(previous.processed)||!Array.isArray(previous.tickets))throw Error('invalid inbox state');
   const {state,result}=reduceSupport(previous,input);
   if(state===previous)return result;
   try{
    const doc={_id:senderId,synthetic:true,...state,updatedAt:new Date()};
    if(!row){await coll.insertOne(doc);return result;}
    const r=await coll.replaceOne({_id:senderId,synthetic:true,revision:previous.revision},doc);
    if(r.modifiedCount===1)return result;
   }catch(e){if(e.code!==11000)throw e;}
  }
  throw Error('concurrent inbox update; retry safely');
 };
}
module.exports={stagingSupportStore};
