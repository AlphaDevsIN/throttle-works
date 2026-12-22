'use strict';
const source=require('./demo-catalogue.json');
const pathOk=p=>typeof p==='string'&&/^\/images\/[a-zA-Z0-9_.-]+$/.test(p);
function buildDemo(p,now=new Date()){
 if(!Number.isSafeInteger(p.id)||p.id<1||typeof p.name!=='string'||!p.name||typeof p.category!=='string'||!p.category||
    !Number.isSafeInteger(p.price)||p.price<0||p.price>10000000||!Array.isArray(p.gallery)||!p.gallery.length||
    p.gallery.length>12||!p.gallery.every(pathOk)||!pathOk(p.img))throw Error('invalid demo fixture');
 return {productId:String(p.id),name:p.name,category:p.category,description:p.desc||'',pricePaise:p.price*100,currency:'INR',
  images:[...new Set([p.img,...p.gallery])],active:false,synthetic:true,catalogueState:'demo',
  priceConfirmed:false,inventoryMode:'unconfirmed',schemaVersion:1,createdAt:now,updatedAt:now};
}
// Approved products require concrete client data. Variants can be absent ([]) only with explicit confirmation.
function validateApproved(p){
 if(typeof p.sku!=='string'||!p.sku.trim()||p.sku.length>64)throw Error('SKU required');
 if(!Array.isArray(p.variants)||p.variants.length>50)throw Error('variants must be confirmed');
 const keys=new Set([p.sku]);
 for(const v of p.variants){
  if(!v||typeof v.sku!=='string'||!v.sku.trim()||v.sku.length>64||keys.has(v.sku)||
    typeof v.label!=='string'||!v.label.trim()||!Number.isSafeInteger(v.pricePaise)||v.pricePaise<0||v.pricePaise>1000000000)throw Error('invalid variant');
  if(p.inventoryMode==='stocked'&&(!Number.isSafeInteger(v.stockQuantity)||v.stockQuantity<0))throw Error('variant stock required');
  keys.add(v.sku);
 }
 if(!Number.isSafeInteger(p.pricePaise)||p.pricePaise<0||p.pricePaise>1000000000||p.priceConfirmed!==true)throw Error('confirmed price required');
 if(!['stocked','made_to_order'].includes(p.inventoryMode))throw Error('stock mode required');
 if(p.inventoryMode==='stocked'&&(!Number.isSafeInteger(p.stockQuantity)||p.stockQuantity<0))throw Error('stock required');
 if(!Number.isSafeInteger(p.leadTimeDays)||p.leadTimeDays<0||p.leadTimeDays>365)throw Error('lead time required');
 return p;
}
function publicProduct(p,demo=false){
 const images=Array.isArray(p.images)?p.images.filter(pathOk).slice(0,12):[];
 return {id:p.productId,name:p.name,category:p.category,description:p.description||'',images,
  currency:'INR',pricePaise:p.pricePaise,priceConfirmed:!demo&&p.priceConfirmed===true,orderable:!demo&&p.active===true&&p.priceConfirmed===true,
  previewOnly:demo};
}
module.exports={source,buildDemo,validateApproved,publicProduct};
