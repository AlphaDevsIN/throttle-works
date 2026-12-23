'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {listQuery,allowedNext,validateChange,changeStatus,listOrders,orderDetails}=require('../server/admin-orders.cjs');
const id='TEST-ORDER-12345678-1234-1234-1234-123456789abc';
const original={_id:'fake',orderNumber:id,synthetic:true,status:'confirmed',paymentStatus:'paid',paymentProvider:'test',currency:'INR',totalPaise:1000,customer:{name:'DO NOT RETURN'},shippingAddress:{name:'DO NOT RETURN'},items:[{productId:'1',name:'Test',quantity:1,unitPricePaise:1000,lineTotalPaise:1000}],createdAt:new Date(),updatedAt:new Date()};
test('order search strictly scoped with UTC dates and bounded paging',()=>{
 const {filter,page,limit}=listQuery(new URLSearchParams('q=TEST-ORDER&status=confirmed&payment=paid&from=2026-12-22&to=2026-12-23&page=2&limit=10'));
 assert.equal(filter.synthetic,true);assert.ok(filter.orderNumber.test(id));assert.ok(!filter.orderNumber.test('order1'));assert.deepEqual(filter.$and,[{orderNumber:{$regex:'TEST-ORDER',$options:'i'}}]);assert.equal(filter.status,'confirmed');assert.equal(filter.paymentStatus,'paid');assert.equal(filter.createdAt.$lt.toISOString(),'2026-12-24T00:00:00.000Z');assert.equal(page,2);assert.equal(limit,10);
 for(const x of ['status=paid','payment=cancelled','q=.*','page=0','page=1001','limit=51','from=2026-02-31','from=2026-12-24&to=2026-12-23','page=1&page=2','customer=anything'])assert.throws(()=>listQuery(new URLSearchParams(x)));
});
test('strict fulfilment graph leaves payment status unchanged',()=>{
 assert.deepEqual(allowedNext(original),['processing']);
 assert.deepEqual(allowedNext({...original,status:'processing'}),['shipped']);
 assert.deepEqual(allowedNext({...original,status:'shipped'}),['delivered']);
 assert.deepEqual(allowedNext({...original,status:'delivered'}),[]);
 assert.deepEqual(allowedNext({...original,paymentStatus:'unpaid'}),[]);
 assert.deepEqual(allowedNext({...original,paymentProvider:'live'}),[]);
 assert.deepEqual(allowedNext({...original,synthetic:false}),[]);
 assert.deepEqual(allowedNext({...original,orderNumber:'REAL'}),[]);
 assert.deepEqual(allowedNext({...original,status:'draft',paymentStatus:'unpaid'}),['cancelled']);
 assert.deepEqual(allowedNext({...original,status:'pending_payment',paymentStatus:'pending'}),[]);
 assert.throws(()=>validateChange({fromStatus:'confirmed',toStatus:'processing',paymentStatus:'paid'}));
});
function fake(){
 let order={...original},events=[],ops=[],query,opts,skip,limit;
 const cursor=rows=>({sort(){return this;},skip(n){skip=n;return this;},limit(n){limit=n;return this;},async toArray(){return rows;}});
 const orders={async countDocuments(f){query=f;return 1;},find(f,o){query=f;opts=o;return cursor([order]);},async findOne(f,o){query=f;opts=o;return order;},async updateOne(f,update,o){ops.push(['update',f,o]);order={...order,...update.$set};return {modifiedCount:1};}};
 const audit={find(){return cursor(events);},async insertOne(doc,o){ops.push(['audit',o]);events.push(doc);}};
 const session={async withTransaction(fn){await fn();},async endSession(){}};
 return {db:{databaseName:'throttleworks_staging',collection:n=>n==='orders'?orders:audit},client:{startSession:()=>session},state:()=>({order,events,ops,query,opts,skip,limit})};
}
test('list/detail redact identity and serialize only order data',async()=>{
 const {db,state}=fake();
 const list=await listOrders(db,new URLSearchParams('page=2&limit=5'));
 assert.equal(list.total,1);assert.equal(state().skip,5);assert.equal(state().limit,5);assert.equal(state().query.synthetic,true);assert.equal(state().opts.projection.customer,undefined);assert.ok(!JSON.stringify(list).includes('DO NOT RETURN'));
 const detail=await orderDetails(db,id);assert.equal(detail.items[0].name,'Test');assert.ok(!JSON.stringify(detail).includes('DO NOT RETURN'));assert.deepEqual(detail.allowedNext,['processing']);
 await assert.rejects(orderDetails({...db,databaseName:'production'},id),/staging_only/);
});
test('status transitions enforce expected state and atomic audit',async()=>{
 const {db,client,state}=fake();
 await assert.rejects(changeStatus(client,db,id,{fromStatus:'confirmed',toStatus:'delivered'}),/transition_not_allowed/);
 await assert.rejects(changeStatus(client,db,id,{fromStatus:'draft',toStatus:'cancelled'}),/refresh_required/);
 assert.equal(state().ops.length,0);
 const result=await changeStatus(client,db,id,{fromStatus:'confirmed',toStatus:'processing'});
 assert.equal(result.status,'processing');assert.equal(result.paymentStatus,'paid');assert.equal(state().events.length,1);assert.equal(state().events[0].synthetic,true);assert.equal(state().events[0].action,'order_status_changed');assert.equal(state().events[0].fromStatus,'confirmed');assert.equal(state().ops[0][2].session,state().ops[1][1].session);
});
