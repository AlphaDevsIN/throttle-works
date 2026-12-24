(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TWLiveCheckout=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const int=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
 const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2}).format(n/100);
 function validItems(items){return Array.isArray(items)&&items.length>0&&items.length<=20&&new Set(items.map(i=>i.productId)).size===items.length&&items.every(i=>typeof i.productId==='string'&&/^[1-9]\d{0,8}$/.test(i.productId)&&Number.isSafeInteger(i.quantity)&&i.quantity>0&&i.quantity<=20)}
 function quoteTotal(q){if(!q||q.ok!==true||q.currency!=='INR'||q.taxInclusive!==true||!int(q.subtotalPaise)||!int(q.shippingPaise)||q.shippingPaise!==0||!int(q.taxPaise)||!int(q.totalPaise)||q.taxMode==='no_gst_collected'&&q.taxPaise!==0||q.totalPaise===0||q.taxPaise>q.subtotalPaise||q.totalPaise!==q.subtotalPaise)throw Error('invalid_quote');return q.totalPaise}
 function paymentOptions(data,expected){
  if(!data||data.ok!==true||data.paymentStatus!=='pending'||data.status!=='pending_payment'||data.totalPaise!==expected||!int(expected)||expected<=0||!/^rzp_live_[A-Za-z0-9]+$/.test(data.keyId||'')||!/^order_[A-Za-z0-9]+$/.test(data.providerOrderId||'')||!/^TW-ORDER-[a-f0-9-]{36}$/i.test(data.orderNumber||''))throw Error('invalid_live_order');
  return {key:data.keyId,amount:data.totalPaise,currency:'INR',name:'Throttle Works',order_id:data.providerOrderId,description:'Order '+data.orderNumber,theme:{color:'#d3382e'}};
 }
 function productImage(src,id){
  if(typeof src!=='string')return '';
  if(/^\/images\/[A-Za-z0-9_.-]+$/.test(src)&&!src.startsWith('/images/tw-upload-'))return src;
  try{const u=new URL(src,'https://throttlearts.com');if(u.origin==='https://throttlearts.com'&&u.pathname==='/api/production-payments'&&u.searchParams.get('route')==='image'&&u.searchParams.get('productId')===id&&/^\/images\/tw-upload-[a-f0-9]{32}\.(jpg|png|webp)$/.test(u.searchParams.get('file')||'')&&[...u.searchParams.keys()].length===3)return u.pathname+u.search;}catch{}
  return '';
 }
 function confirmed(data){return data?.ok===true&&data.paymentStatus==='paid'}
 return {validItems,quoteTotal,paymentOptions,productImage,confirmed,money}
});
