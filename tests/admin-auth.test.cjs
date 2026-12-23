'use strict';
const {Readable}=require('node:stream');
const test=require('node:test'),assert=require('node:assert/strict');
const {hashPassword,verifyPassword,parseAccounts}=require('../server/admin-auth.cjs');
const {createAdmin,inventoryEditAllowed,safeProduct}=require('../server/local-admin.cjs');
const ownerPassword='synthetic owner password';
const staffPassword='synthetic staff password';
const ownerHash=hashPassword(ownerPassword),staffHash=hashPassword(staffPassword);
const accounts=JSON.stringify([{username:'test-owner',role:'owner',passwordHash:ownerHash},{username:'test-staff',role:'staff',passwordHash:staffHash}]);
const prefix='/api/local-admin',origin='http://127.0.0.1:4173';
const testProducts={productId:'123',name:'Synthetic draft',category:'Clocks',pricePaise:20000,catalogueState:'demo',inventoryMode:'stocked',stockQuantity:5,reservedQuantity:3,inventoryVersion:4,adminRevision:2,history:[]};
function fakeDb({product=testProducts,updates=[]}={}){
 const products={
  findOne:async()=>product,
  find:()=>({sort:()=>({limit:()=>({toArray:async()=>[product]})})}),
  countDocuments:async()=>1,
  updateOne:async(filter,update)=>{updates.push({filter,update});return {matchedCount:1};}
 };
 return async()=>({collection:name=>name==='products'?products:{countDocuments:async()=>0}});
}
async function call(admin,path,{method='GET',body,cookie,csrf,host='127.0.0.1:4173',requestOrigin=origin,remote='127.0.0.1'}={}){
 const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);
 req.method=method;req.socket={remoteAddress:remote};req.headers={host,origin:requestOrigin};
 if(cookie)req.headers.cookie=cookie;
 if(csrf)req.headers['x-csrf-token']=csrf;
 if(body!==undefined)req.headers['content-type']='application/json';
 const response={headers:{},setHeader(key,value){this.headers[key.toLowerCase()]=value;},writeHead(status,headers){this.status=status;for(const [key,value] of Object.entries(headers))this.setHeader(key,value);},end(value){this.body=JSON.parse(value);}};
 await admin.handle(req,response,new URL(origin+prefix+path));
 return response;
}
async function login(admin,username,password){
 const r=await call(admin,'/login',{method:'POST',body:{username,password}});
 assert.equal(r.status,200);
 assert.match(r.headers['set-cookie'],/^twlocaladmin=[a-f0-9]{64}; Max-Age=900; Path=\/api\/local-admin; HttpOnly; SameSite=Strict$/);
 assert.equal(Object.hasOwn(r.body,'token'),false);
 return {cookie:r.headers['set-cookie'].split(';')[0],csrf:r.body.csrf,account:r.body.account};
}
test('named credential hashes salted and fail closed on malformed configuration',()=>{
 assert.equal(verifyPassword(ownerPassword,ownerHash),true);
 assert.equal(verifyPassword('wrong',ownerHash),false);
 assert.equal(verifyPassword(ownerPassword,'invalid'),false);
 assert.notEqual(hashPassword(ownerPassword),ownerHash);
 assert.equal(ownerHash.includes(ownerPassword),false);
 for(const bad of ['', 'bad-json', '[]', JSON.stringify([{username:'test-staff',role:'staff',passwordHash:staffHash}]),JSON.stringify([{username:'test-owner',role:'owner',passwordHash:'plaintext'}]),JSON.stringify([{username:'test-owner',role:'owner',passwordHash:ownerHash},{username:'test-owner',role:'staff',passwordHash:staffHash}])])assert.throws(()=>parseAccounts(bad));
 assert.equal(parseAccounts(accounts).size,2);
});
test('named staging mode rejects temporary code, role spoofing, unknown login and unauthenticated routes',async()=>{
 const a=createAdmin({accountsJson:accounts,dbProvider:fakeDb()});
 assert.equal((await call(a,'/login-mode')).body.mode,'named_staging');
 assert.equal((await call(a,'/dashboard')).status,401);
 assert.equal((await call(a,'/login',{method:'POST',body:{password:a.pass}})).status,401);
 assert.equal((await call(a,'/login',{method:'POST',body:{username:'unknown-user',password:ownerPassword}})).status,401);
 assert.equal((await call(a,'/login',{method:'POST',body:{username:'test-staff',password:staffPassword,role:'owner'}})).status,401);
 assert.equal((await call(a,'/login',{method:'POST',body:{username:'test-owner',password:ownerPassword},requestOrigin:'https://evil.invalid'})).status,403);
 assert.equal((await call(a,'/login-mode',{host:'evil.invalid'})).status,403);
 assert.equal((await call(a,'/login-mode',{remote:'10.0.0.2'})).status,403);
});
test('named staff may read but cannot modify draft products or perform owner-only cancellation',async()=>{
 const a=createAdmin({accountsJson:accounts,dbProvider:fakeDb()});
 const s=await login(a,'test-staff',staffPassword);
 assert.deepEqual(s.account,{username:'test-staff',role:'staff',mode:'named_staging'});
 const dashboard=await call(a,'/dashboard',s);
 assert.equal(dashboard.status,200);assert.equal(dashboard.body.account.role,'staff');
 assert.equal(dashboard.body.products[0].reservedQuantity,3);assert.equal(dashboard.body.products[0].availableQuantity,2);
 for(const [path,method,body] of [['/products','POST',{}],['/products/123','PATCH',{}],['/products/123/archive','PATCH',{revision:2,inventoryVersion:4}],['/orders/TEST-ORDER-abc/status','PATCH',{fromStatus:'draft',toStatus:'cancelled'}]]){
  const r=await call(a,path,{...s,method,body});assert.equal(r.status,403);assert.equal(r.body.error,'owner_required');
 }
 const owner=await login(a,'test-owner',ownerPassword);
 const r=await call(a,'/products',{...owner,method:'POST',body:{}});assert.equal(r.status,400);assert.equal(r.body.error,'invalid_draft');
});
test('sessions expire, rotate on sign-in, require CSRF and are revoked on sign-out',async()=>{
 let now=1234;const a=createAdmin({accountsJson:accounts,clock:()=>now,dbProvider:fakeDb()});
 const first=await login(a,'test-owner',ownerPassword);
 assert.equal((await call(a,'/logout',{cookie:first.cookie,method:'POST',body:{}})).status,403);
 assert.equal((await call(a,'/logout',{...first,method:'POST',body:{},requestOrigin:'https://evil.invalid'})).status,403);
 const second=await call(a,'/login',{cookie:first.cookie,method:'POST',body:{username:'test-owner',password:ownerPassword}});
 assert.equal(second.status,200);assert.equal((await call(a,'/dashboard',first)).status,401);
 const cookie=second.headers['set-cookie'].split(';')[0],csrf=second.body.csrf;
 assert.notEqual(cookie,first.cookie);
 assert.equal((await call(a,'/logout',{cookie,csrf,method:'POST',body:{}})).status,200);
 assert.equal((await call(a,'/dashboard',{cookie})).status,401);
 const third=await login(a,'test-staff',staffPassword);now+=900000;
 assert.equal((await call(a,'/dashboard',third)).status,401);
});
test('named login throttles repeated failures in a window',async()=>{
 let now=0;const a=createAdmin({accountsJson:accounts,clock:()=>now});
 for(let i=0;i<5;i++)assert.equal((await call(a,'/login',{method:'POST',body:{username:'test-owner',password:'wrong'}})).status,401);
 assert.equal((await call(a,'/login',{method:'POST',body:{username:'test-owner',password:ownerPassword}})).status,429);
 now=60000;assert.equal((await login(a,'test-owner',ownerPassword)).account.role,'owner');
});
test('generated temporary access code remains test-only when no named config exists',async()=>{
 const a=createAdmin({dbProvider:fakeDb()});
 assert.equal((await call(a,'/login-mode')).body.mode,'temporary_test_code');
 const r=await call(a,'/login',{method:'POST',body:{password:a.pass}});
 assert.equal(r.status,200);assert.equal(r.body.account.mode,'temporary_test_code');
 assert.equal(r.body.account.username,'local-test');
});
test('owner cannot archive or reduce physical stock below held units and stale inventory version rejects update',async()=>{
 const updates=[];const a=createAdmin({accountsJson:accounts,dbProvider:fakeDb({updates})});const s=await login(a,'test-owner',ownerPassword);
 const draft={name:'Draft',category:'Clocks',pricePaise:20000,description:'Synthetic',sku:'T-1',inventoryMode:'stocked',stockQuantity:3,leadTimeDays:3,upload:null,revision:2,inventoryVersion:4};
 for(const body of [{...draft,stockQuantity:2},{...draft,inventoryMode:'made_to_order'},{...draft,inventoryVersion:3}]){
  const r=await call(a,'/products/123',{...s,method:'PATCH',body});assert.equal(r.status,409);
 }
 const archive=await call(a,'/products/123/archive',{...s,method:'PATCH',body:{revision:2,inventoryVersion:4}});assert.equal(archive.status,409);assert.equal(archive.body.error,'stock_reserved');
 assert.equal(updates.length,0);
 const valid=await call(a,'/products/123',{...s,method:'PATCH',body:draft});assert.equal(valid.status,200);
 assert.deepEqual(updates[0].filter.$and,[{adminRevision:2},{inventoryVersion:4}]);
 assert.equal(updates[0].update.$inc.inventoryVersion,1);
 assert.equal(updates[0].update.$set.reservedQuantity,undefined);
 assert.equal(updates[0].update.$push.adminHistory.$each[0].actorId,'staging_owner:test-owner');
});