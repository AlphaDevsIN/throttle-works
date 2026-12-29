'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../live-checkout/checkout-core.js');
test('buyer explicitly reconfirms server total including tax and free shipping',()=>{const q={ok:true,currency:'INR',taxInclusive:true,subtotalPaise:11800,shippingPaise:0,taxPaise:1800,totalPaise:11800};assert.equal(C.quoteTotal(q),11800);for(const v of [{...q,totalPaise:1},{...q,shippingPaise:100},{...q,taxInclusive:false},{...q,taxPaise:11801},{...q,totalPaise:13600}])assert.throws(()=>C.quoteTotal(v))});
test('checkout rejects test credentials or payment reference mismatch',()=>{const o={ok:true,paymentStatus:'pending',status:'pending_payment',totalPaise:11800,keyId:'rzp_live_Fictional',providerOrderId:'order_Fictional',orderNumber:'TW-ORDER-12345678-1234-1234-1234-123456789abc'};assert.equal(C.paymentOptions(o,11800).amount,11800);for(const v of [{...o,keyId:'rzp_test_Fictional'},{...o,totalPaise:1},{...o,paymentStatus:'paid'}])assert.throws(()=>C.paymentOptions(v,11800))});
test('cart rejects duplicates; browser never treats unverified payment as paid',()=>{assert.ok(C.validItems([{productId:'1',quantity:2}]));assert.ok(!C.validItems([{productId:'1',quantity:2},{productId:'1',quantity:1}]));assert.ok(!C.confirmed({ok:true,paymentStatus:'pending'}));assert.ok(!C.confirmed({ok:false,paymentStatus:'paid'}));assert.ok(C.confirmed({ok:true,paymentStatus:'paid'}))});

test('product image allows only static assets or matching approved image endpoint',()=>{const file='/images/tw-upload-'+'a'.repeat(32)+'.jpg',path='/api/production-payments?'+new URLSearchParams({route:'image',productId:'1',file});assert.equal(C.productImage(path,'1'),path);assert.equal(C.productImage(path,'2'),'');assert.equal(C.productImage('https://evil.invalid'+path,'1'),'');assert.equal(C.productImage('/images/demo.jpg','1'),'/images/demo.jpg');assert.equal(C.productImage(file,'1'),'');});

const details={name:'Demo Buyer & Co.',email:'demo@example.invalid',phone:'9999999999',address:'Apartment #1 / Example Road',city:'Hyderabad',state:'Telangana',pin:'500016'};
const products=[{productId:'1',name:'Redline clock',pricePaise:699900,availableQuantity:3,desc:'Made to order · 5 days'},{productId:'2',name:'V8 stand',pricePaise:149900,availableQuantity:4,desc:'In stock'}];
test('WhatsApp enquiry contains all selected items, accurate totals, local date and contact details',()=>{
 const r=C.enquiry({items:[{productId:'1',quantity:2},{productId:'2',quantity:1}],products,details,date:new Date('2026-12-29T20:00:00Z')});
 assert.equal(r.total,1549700);
 const url=new URL(r.url);assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/917288953413');assert.equal(url.searchParams.get('text'),r.message);
 for(const value of ['Redline clock (Build 1) × 2','V8 stand (Build 2) × 1','15,497.00','30 Dec 2026','IST','Demo Buyer & Co.','+919999999999','demo@example.invalid','Apartment #1 / Example Road','Hyderabad, Telangana - 500016','Payment: Not made','Shipping: Included'])assert.ok(r.message.includes(value),value);
});
test('WhatsApp enquiry rejects invalid inputs and does not silently drop unavailable products',()=>{
 const base={items:[{productId:'1',quantity:2}],products,details};
 for(const opts of [{items:[]},{items:[{productId:'99',quantity:1}]},{items:[{productId:'1',quantity:4}]},{details:{...details,email:'not-email'}},{details:{...details,phone:'1234'}},{details:{...details,name:'  '}},{details:{...details,pin:'123'}}])assert.throws(()=>C.enquiry({...base,...opts}));
});
test('public checkout only redirects on explicit user action; does not invoke payment SDK or create an order',()=>{
 const fs=require('node:fs'),path=require('node:path'),dir=path.join(__dirname,'../live-checkout');
 const html=fs.readFileSync(path.join(dir,'index.html'),'utf8'),js=fs.readFileSync(path.join(dir,'checkout.js'),'utf8');
 assert.match(html,/Online payments are currently unavailable/);assert.match(html,/id="draft" readonly/);assert.match(html,/press Send in WhatsApp/);
 assert.match(js,/location\.assign\(reviewed\.url\)/);assert.doesNotMatch(js,/loadRazorpay|new window\.Razorpay|api\('start'|api\('quote'|api\('verify'/);
});
