'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../commerce-core.js');
const example={id:'1',name:'Approved clock',category:'Clocks',pricePaise:699900,inventoryMode:'made_to_order',leadTimeDays:5,availableQuantity:3,images:['/images/clock.png']};
const catalogue=(products=[example])=>({ok:true,products});
test('production catalogue never accepts demo, duplicate, invalid prices, unsafe URLs',()=>{const [p]=C.normalize(catalogue());assert.equal(p.name,example.name);assert.equal(p.pricePaise,699900);assert.equal(p.desc,'Made to order · 5 days');for(const bad of [{pricePaise:0},{availableQuantity:0},{images:['javascript:alert(1)']},{images:['https://evil.invalid/x.png']},{id:'2;alert(1)'},{leadTimeDays:null}])assert.throws(()=>C.normalize(catalogue([{...example,...bad}])));assert.throws(()=>C.normalize(catalogue([example,example])));assert.throws(()=>C.normalize({ok:false,products:[example]}));assert.deepEqual(C.normalize(catalogue([])),[])});
test('only current approved product IDs and available quantity enter persistent cart',()=>{let raw={};const storage={getItem:k=>raw[k],setItem:(k,v)=>raw[k]=v};const products=C.normalize(catalogue());let cart=C.read(storage);cart=C.change(cart,products,'1',1);cart=C.change(cart,products,'1',50);cart=C.change(cart,products,'99',1);assert.equal(C.count(cart),3);assert.equal(C.write(storage,cart),true);assert.deepEqual({...C.read(storage)},{1:3});assert.deepEqual({...C.reconcile(C.read(storage),[])},{});cart=C.change(C.read(storage),products,'1',-3);assert.equal(C.count(cart),0)});
test('cart drops malformed quantities and rejects stale product image endpoints',()=>{const storage={getItem:()=>JSON.stringify({'1':-1,'2':21,'3':1,'bad':1}),setItem(){}};assert.deepEqual({...C.read(storage)},{3:1});const f='/images/tw-upload-'+'a'.repeat(32)+'.png',url='/api/production-payments?'+new URLSearchParams({route:'image',productId:'1',file:f});assert.equal(C.image(url,'1'),url);assert.equal(C.image(url,'2'),'');assert.equal(C.image(f,'1'),'')});
test('zero-day made-to-order is a valid server-supported lead time and does not hide the catalogue',()=>{
 const fixture=[5,7,5,5,5,5,0,1].map((leadTimeDays,i)=>({...example,id:String(i+1),leadTimeDays}));
 const products=C.normalize(catalogue(fixture));assert.equal(products.length,8);
 assert.equal(products[6].desc,'Made to order');assert.equal(products[7].desc,'Made to order \u00b7 1 day');
 for(const leadTimeDays of [-1,366,0.5,null])assert.throws(()=>C.normalize(catalogue([{...example,leadTimeDays}])));
 assert.equal(C.normalize(catalogue([{...example,leadTimeDays:365}]))[0].leadTimeDays,365);
});
