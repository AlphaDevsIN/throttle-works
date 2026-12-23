'use strict';const test=require('node:test'),assert=require('node:assert/strict');const {normalizeCheckout,quoteDraft}=require('../server/checkout.cjs');
const name='Synthetic checkout buyer',input={requestKey:'TEST-12345678-1234-1234-1234-123456789abc',items:[{productId:'1',quantity:2}],customer:{name,email:'checkout-smoke@example.invalid'},shippingAddress:{name,line1:'Synthetic checkout address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'}};
const p={productId:'1',name:'Demo clock',synthetic:true,active:false,catalogueState:'demo',priceConfirmed:false,currency:'INR',pricePaise:449900};
test('server quotes from catalogue; no client-supplied amount accepted',()=>{assert.equal(quoteDraft(input,[p]).totalPaise,899800);assert.throws(()=>normalizeCheckout({...input,totalPaise:1}));assert.throws(()=>normalizeCheckout({...input,items:[{productId:'1',quantity:2,unitPricePaise:1}]}));});
test('invalid cart, duplicate IDs, real contact and non-demo product rejected',()=>{for(const items of [[{productId:'1',quantity:0}],[{productId:'1',quantity:100}],[{productId:'1',quantity:1},{productId:'1',quantity:1}],[]])assert.throws(()=>normalizeCheckout({...input,items}));assert.throws(()=>normalizeCheckout({...input,customer:{...input.customer,email:'actual@example.com'}}));assert.throws(()=>quoteDraft(input,[{...p,active:true}]));assert.throws(()=>quoteDraft(input,[]));});

test('staging checkout respects explicitly configured stock and made-to-order lead times',()=>{
 for(const stockQuantity of [undefined,-1,0,1,1.5])assert.throws(()=>quoteDraft(input,[{...p,inventoryMode:'stocked',stockQuantity}]),/insufficient stock/);
 assert.equal(quoteDraft(input,[{...p,inventoryMode:'stocked',stockQuantity:2}]).totalPaise,899800);
 for(const leadTimeDays of [undefined,-1,366,1.5])assert.throws(()=>quoteDraft(input,[{...p,inventoryMode:'made_to_order',leadTimeDays}]),/lead time unavailable/);
 assert.equal(quoteDraft(input,[{...p,inventoryMode:'made_to_order',leadTimeDays:7}]).totalPaise,899800);
});