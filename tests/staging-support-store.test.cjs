'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {stagingSupportStore}=require('../automation/staging-support-store.cjs');
const sender='fictional-store-test';
function fake(){
 let row=null;
 return {databaseName:'throttleworks_staging',collection:()=>({findOne:async q=>row&&row._id===q._id&&row.synthetic===q.synthetic?structuredClone(row):null,insertOne:async doc=>{if(row){const e=Error('duplicate');e.code=11000;throw e;}row=structuredClone(doc);return {insertedId:doc._id};},replaceOne:async(q,doc)=>{if(row?.revision!==q.revision)return {modifiedCount:0};row=structuredClone(doc);return {modifiedCount:1};}}),read:()=>row};
}
test('staging repository persists one ticket across concurrency and new service instances',async()=>{
 const db=fake(),a=stagingSupportStore(db),b=stagingSupportStore(db);
 const [x,y]=await Promise.all([a(sender,{eventId:'FIXTURE-SUPPORT-a',category:'payment_refund'}),b(sender,{eventId:'FIXTURE-SUPPORT-a',category:'payment_refund'})]);
 assert.deepEqual([x.outcome,y.outcome].sort(),['duplicate','queued']);assert.equal(db.read().tickets.length,1);
 assert.equal((await b(sender,{eventId:'FIXTURE-SUPPORT-b',category:'payment_refund'})).outcome,'existing_ticket');
 await a(sender,{eventId:'FIXTURE-SUPPORT-stop',category:'opt_out'});
 assert.equal(db.read().optedOut,true);assert.equal((await stagingSupportStore(db)(sender,{eventId:'FIXTURE-SUPPORT-after-stop',category:'unclear'})).reason,'opted_out');
});
test('production database and non-fictional identifiers rejected before writing',async()=>{
 assert.throws(()=>stagingSupportStore({databaseName:'production'}));const db=fake(),a=stagingSupportStore(db);
 await assert.rejects(()=>a('real-customer',{eventId:'FIXTURE-SUPPORT-one',category:'complaint'}));
 await assert.rejects(()=>a(sender,{eventId:'FIXTURE-SUPPORT-one',category:'fake'}));assert.equal(db.read(),null);
});
