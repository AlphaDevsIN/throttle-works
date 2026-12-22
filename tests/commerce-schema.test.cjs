'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {collections,makeTotals}=require('../server/commerce-schema.cjs');
test('one order snapshots totals in paise',()=>{const t=makeTotals([{quantity:2,unitPricePaise:449900}],5000,0);assert.equal(t.subtotalPaise,899800);assert.equal(t.totalPaise,904800);});
test('rejects invalid quantities and amounts',()=>{for(const quantity of [0,1.5,100])assert.throws(()=>makeTotals([{quantity,unitPricePaise:10}],0,0));for(const unitPricePaise of [-1,1.5,NaN])assert.throws(()=>makeTotals([{quantity:1,unitPricePaise}],0,0));assert.throws(()=>makeTotals([{quantity:1,unitPricePaise:1000000000}],1,0));});
test('schema includes unique product and checkout identifiers, draft and unpaid states',()=>{assert.ok(collections.products.indexes.some(i=>i.unique&&i.key.productId));assert.ok(collections.orders.indexes.some(i=>i.unique&&i.key.checkoutKey));assert.ok(collections.orders.validator.$jsonSchema.properties.status.enum.includes('draft'));assert.ok(collections.orders.validator.$jsonSchema.properties.paymentStatus.enum.includes('unpaid'));});
