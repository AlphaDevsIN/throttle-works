'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {productionDraft}=require('../server/production-catalogue-draft.cjs');
const skeleton={name:'Fictional product',category:'Clocks',pricePaise:10000,sku:'F-1',description:'Fixture',inventoryMode:'stocked',stockQuantity:2,leadTimeDays:3,revision:0,inventoryVersion:0};
const commerce={hsn:'1234',gstRateBps:1800,noVariants:true,approved:true,priceBasis:'gst_inclusive'}; // Mock only; no actual tax rate recommendation.
test('draft can be saved without confirmed commerce information, never price-confirmed or active',()=>{const d=productionDraft(skeleton);assert.equal(d.commerce.commerceApproved,false);assert.equal(d.commerce.gstConfirmed,false);assert.equal(d.values.active,undefined)});
test('owner confirmation records per-product GST and no-variant data but leaves publish state unchanged',()=>{const d=productionDraft({...skeleton,commerce});assert.equal(d.commerce.commerceApproved,true);assert.equal(d.commerce.gstConfirmed,true);assert.equal(d.commerce.gstRateBps,1800);assert.deepEqual(d.commerce.variants,[]);assert.equal(d.values.active,undefined);assert.equal(d.values.priceConfirmed,undefined)});
test('unverified rate, variants, price, SKU, stock or lead time block owner approval',()=>{for(const b of [{...skeleton,pricePaise:0,commerce},{...skeleton,sku:'',commerce},{...skeleton,inventoryMode:'unconfirmed',commerce},{...skeleton,leadTimeDays:null,commerce},{...skeleton,commerce:{...commerce,hsn:''}},{...skeleton,commerce:{...commerce,gstRateBps:null}},{...skeleton,commerce:{...commerce,noVariants:false}},{...skeleton,commerce:{...commerce,approved:true,gstRateBps:1.5}}])assert.throws(()=>productionDraft(b))});
test('unchecking confirmation removes the readiness flags and no published state is accepted',()=>{const d=productionDraft({...skeleton,commerce:{...commerce,approved:false}});assert.equal(d.commerce.commerceApproved,false);assert.equal(d.commerce.gstConfirmed,false);assert.throws(()=>productionDraft({...skeleton,active:true,commerce}))});

test('old price basis cannot silently be approved as inclusive',()=>{const {priceBasis,...old}=commerce;assert.throws(()=>productionDraft({...skeleton,commerce:old}));assert.throws(()=>productionDraft({...skeleton,commerce:{...commerce,priceBasis:'gst_exclusive'}}));assert.equal(productionDraft({...skeleton,commerce}).commerce.priceBasis,'gst_inclusive')});

test('unregistered seller draft approval does not imply GST exemption or collect GST',()=>{
 const c={priceBasis:'no_gst_collected',hsn:'',gstRateBps:null,noVariants:true,approved:true};
 const d=productionDraft({...skeleton,commerce:c});assert.equal(d.commerce.commerceApproved,true);assert.equal(d.commerce.gstConfirmed,false);assert.equal(d.commerce.gstRateBps,null);assert.equal(d.values.active,undefined);
 for(const commerce of [{...c,hsn:'1234'},{...c,gstRateBps:0},{...c,gstRateBps:1800}])assert.throws(()=>productionDraft({...skeleton,commerce}));
});
