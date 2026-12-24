/* Production catalogue/cart: never falls back to staging or local demo products. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TWStore=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const KEY='tw_live_cart_v1',limit=20,idOK=id=>typeof id==='string'&&/^[1-9]\d{0,8}$/.test(id);
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n/100);
function image(src,id){
 if(typeof src!=='string')return '';
 if(/^\/images\/[A-Za-z0-9_.-]+$/.test(src)&&!src.startsWith('/images/tw-upload-'))return src;
 try{const u=new URL(src,'https://throttlearts.com');if(u.origin==='https://throttlearts.com'&&u.pathname==='/api/production-payments'&&u.searchParams.get('route')==='image'&&u.searchParams.get('productId')===id&&/^\/images\/tw-upload-[a-f0-9]{32}\.(jpg|png|webp)$/.test(u.searchParams.get('file')||'')&&[...u.searchParams.keys()].length===3)return u.pathname+u.search;}catch{}
 return '';
}
function leadLabel(p){return p.inventoryMode==='made_to_order'?(p.leadTimeDays===0?'Made to order':'Made to order \u00b7 '+p.leadTimeDays+' '+(p.leadTimeDays===1?'day':'days')):'In stock'}
function normalize(data){
 if(data?.ok!==true||!Array.isArray(data.products)||data.products.length>100)throw Error('Invalid catalogue');
 const seen=new Set();
 return data.products.map(p=>{
  if(!idOK(p?.id)||seen.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>180||typeof p.category!=='string'||!p.category.trim()||p.category.length>80||!Number.isSafeInteger(p.pricePaise)||p.pricePaise<=0||p.pricePaise>1e9||!Number.isSafeInteger(p.availableQuantity)||p.availableQuantity<1||p.availableQuantity>limit||!['made_to_order','stocked'].includes(p.inventoryMode)||p.inventoryMode==='made_to_order'&&(!Number.isSafeInteger(p.leadTimeDays)||p.leadTimeDays<0||p.leadTimeDays>365)||!Array.isArray(p.images)||!p.images.length||p.images.length>12||!p.images.every(s=>image(s,p.id)))throw Error('Invalid catalogue product');
  seen.add(p.id);const gallery=p.images.map(s=>image(s,p.id));
  const desc=leadLabel(p);
  return {id:Number(p.id),productId:p.id,name:p.name,category:p.category,pricePaise:p.pricePaise,price:p.pricePaise/100,img:gallery[0],gallery,desc,inventoryMode:p.inventoryMode,leadTimeDays:p.leadTimeDays,availableQuantity:p.availableQuantity};
 });
}
function read(storage){try{const raw=JSON.parse(storage.getItem(KEY)||'{}'),cart=Object.create(null);if(!raw||typeof raw!=='object'||Array.isArray(raw))return cart;for(const [id,q] of Object.entries(raw))if(idOK(id)&&Number.isSafeInteger(q)&&q>0&&q<=limit&&Object.keys(cart).length<limit)cart[id]=q;return cart}catch{return Object.create(null)}}
function write(storage,cart){try{storage.setItem(KEY,JSON.stringify(cart));return true}catch{return false}}
function reconcile(cart,products){const out=Object.create(null);for(const p of products){const q=cart[p.productId];if(Number.isSafeInteger(q)&&q>0&&Object.keys(out).length<limit)out[p.productId]=Math.min(q,p.availableQuantity,limit)}return out}
function change(cart,products,id,delta){const out=reconcile(cart,products),p=products.find(x=>x.productId===String(id));if(!p||!Number.isSafeInteger(delta))return out;if(!out[p.productId]&&Object.keys(out).length>=limit)return out;const q=Math.max(0,Math.min(p.availableQuantity,limit,(out[p.productId]||0)+delta));if(q)out[p.productId]=q;else delete out[p.productId];return out}
function count(cart){return Object.values(cart).reduce((a,b)=>a+b,0)}
return {KEY,normalize,read,write,reconcile,change,count,money,image,leadLabel};
});
