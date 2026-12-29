(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TWLiveCheckout=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const int=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
 const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2}).format(n/100);
 function validItems(items){return Array.isArray(items)&&items.length>0&&items.length<=20&&new Set(items.map(i=>i.productId)).size===items.length&&items.every(i=>typeof i.productId==='string'&&/^[1-9]\d{0,8}$/.test(i.productId)&&Number.isSafeInteger(i.quantity)&&i.quantity>0&&i.quantity<=20)}
 function quoteTotal(q){if(!q||q.ok!==true||q.currency!=='INR'||q.taxInclusive!==true||!int(q.subtotalPaise)||!int(q.shippingPaise)||q.shippingPaise!==0||!int(q.taxPaise)||!int(q.totalPaise)||q.taxMode==='no_gst_collected'&&q.taxPaise!==0||q.totalPaise===0||q.taxPaise>q.subtotalPaise||q.totalPaise!==q.subtotalPaise)throw Error('invalid_quote');return q.totalPaise}
 function paymentOptions(data,expected){
  if(!data||data.ok!==true||data.paymentStatus!=='pending'||data.status!=='pending_payment'||data.totalPaise!==expected||!int(expected)||expected<=0||!/^rzp_live_[A-Za-z0-9]+$/.test(data.keyId||'')||!/^order_[A-Za-z0-9]+$/.test(data.providerOrderId||'')||!/^TW-ORDER-[a-f0-9-]{36}$/i.test(data.orderNumber||''))throw Error('invalid_live_order');
  return {key:data.keyId,amount:data.totalPaise,currency:'INR',name:'Throttle Arts',order_id:data.providerOrderId,description:'Order '+data.orderNumber,theme:{color:'#d3382e'}};
 }
 function productImage(src,id){
  if(typeof src!=='string')return '';
  if(/^\/images\/[A-Za-z0-9_.-]+$/.test(src)&&!src.startsWith('/images/tw-upload-'))return src;
  try{const u=new URL(src,'https://throttlearts.com');if(u.origin==='https://throttlearts.com'&&u.pathname==='/api/production-payments'&&u.searchParams.get('route')==='image'&&u.searchParams.get('productId')===id&&/^\/images\/tw-upload-[a-f0-9]{32}\.(jpg|png|webp)$/.test(u.searchParams.get('file')||'')&&[...u.searchParams.keys()].length===3)return u.pathname+u.search;}catch{}
  return '';
 }
 function confirmed(data){return data?.ok===true&&data.paymentStatus==='paid'}

 // This is an enquiry, not a transaction or reservation. No data is sent until the customer opens WhatsApp.
 const OWNER_WHATSAPP='917288953413';
 const cleanText=(v,max)=>{if(typeof v!=='string')throw Error('Please complete your contact and delivery details.');const t=v.trim().replace(/[\r\n\t]+/g,' ');if(!t||t.length>max)throw Error('Please complete your contact and delivery details.');return t};
 function enquiry({items,products,details,date=new Date()}){
  if(!validItems(items))throw Error('Select at least one available product.');
  const d={name:cleanText(details.name,120),email:cleanText(details.email,254),phone:cleanText(details.phone,20).replace(/\s+/g,''),address:cleanText(details.address,200),city:cleanText(details.city,100),state:cleanText(details.state,100),pin:cleanText(details.pin,6)};
  if(/^[6-9]\d{9}$/.test(d.phone))d.phone='+91'+d.phone;
  if(!/^\+91[6-9]\d{9}$/.test(d.phone)||!/^\S+@[^\s@]+\.[^\s@]+$/.test(d.email)||!(/^[1-9][0-9]{5}$/.test(d.pin)))throw Error('Please enter a valid Indian mobile number, email and PIN code.');
  const rows=items.map(i=>{
   const p=products.find(p=>p.productId===i.productId);
   if(!p||!Number.isSafeInteger(p.pricePaise)||p.pricePaise<=0||i.quantity>p.availableQuantity)throw Error('An item is no longer available in the selected quantity. Please update your cart.');
   return {id:i.productId,name:cleanText(p.name,180),quantity:i.quantity,unit:p.pricePaise,total:p.pricePaise*i.quantity,availability:p.desc};
  });
  const total=rows.reduce((sum,r)=>sum+r.total,0);
  if(!Number.isSafeInteger(total)||total<=0)throw Error('Invalid order total.');
  const stamp=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(date)+' IST';
  const message=['Hello Throttle Arts! I would like to enquire about the following order.','Date: '+stamp,'','ITEMS',...rows.map((r,i)=> (i+1)+'. '+r.name+' (Build '+r.id+') × '+r.quantity+' — '+money(r.unit)+' each = '+money(r.total)+(r.availability?' | '+r.availability:'')),'','Estimated total: '+money(total),'Shipping: Included (delivery to be confirmed)','Payment: Not made; online payments currently unavailable.','','CUSTOMER & DELIVERY','Name: '+d.name,'Mobile: '+d.phone,'Email: '+d.email,'Address: '+d.address+', '+d.city+', '+d.state+' - '+d.pin+', India','','Please confirm availability, delivery timeline and payment arrangements.'].join('\n');
  return {message,total,url:'https://wa.me/'+OWNER_WHATSAPP+'?text='+encodeURIComponent(message)};
 }
 return {validItems,quoteTotal,paymentOptions,productImage,confirmed,money,enquiry,OWNER_WHATSAPP}
});
