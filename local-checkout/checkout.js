(()=>{'use strict';
const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
if(location.origin!=='http://127.0.0.1:4173'){document.body.textContent='Test checkout is available only on the authorised local staging server.';return;}
const money=n=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});let items=[],sending=false,requestKey='',signature='';
function storedCart(){
 const cart=JSON.parse(localStorage.getItem('tw_preview')||'{}');
 if(!cart||typeof cart!=='object'||Array.isArray(cart))throw Error('Invalid cart. Return to cart and try again.');
 const entries=Object.entries(cart).sort(([a],[b])=>a.localeCompare(b));
 if(!entries.length||entries.length>50||entries.some(([id,qty])=>!/^[1-9]\d{0,8}$/.test(id)||!Number.isSafeInteger(qty)||qty<1||qty>99))throw Error('Select one or more valid products in your cart.');
 return entries.map(([productId,quantity])=>({productId,quantity}));
}
function selectKey(){
 signature=JSON.stringify(items);let existing;try{existing=JSON.parse(sessionStorage.getItem('tw_checkout_test')||'null');}catch{}
 if(existing?.signature===signature&&/^TEST-[a-f0-9-]{36}$/i.test(existing?.requestKey))requestKey=existing.requestKey;
 else{requestKey='TEST-'+crypto.randomUUID();try{sessionStorage.setItem('tw_checkout_test',JSON.stringify({signature,requestKey}));}catch{}}
}
async function load(){
 $('submit').disabled=true;$('checkout-msg').textContent='Loading staging catalogue…';
 try{
  items=storedCart();const res=await fetch('/api/catalogue?demo=1',{cache:'no-store'});if(!res.ok)throw Error('Staging catalogue unavailable. Try again when the local database is connected.');
  const d=await res.json();if(d.ok!==true||d.previewOnly!==true||!Array.isArray(d.products))throw Error('Staging catalogue unavailable.');
  let total=0;$('items').replaceChildren();
  for(const item of items){
   const p=d.products.find(p=>p.id===item.productId&&p.priceConfirmed===false&&p.orderable===false&&p.previewOnly===true);
   if(!p||!Number.isSafeInteger(p.pricePaise)||p.pricePaise<0||p.pricePaise>1000000000)throw Error('A selected demo product is unavailable. Return to cart.');
   const row=el('div');row.className='checkout-item';const img=el('img');img.alt='';if(/^\/images\/[A-Za-z0-9_.-]+$/.test(p.images?.[0]||''))img.src=p.images[0];
   const desc=el('div');desc.append(el('strong',p.name),el('small','Qty '+item.quantity));const line=p.pricePaise*item.quantity;total+=line;row.append(img,desc,el('strong',money(line)));$('items').append(row);
  }
  if(total>1000000000)throw Error('Demo total exceeds the permitted test amount. Reduce quantities.');
  $('subtotal').textContent=money(total);selectKey();$('checkout-msg').textContent='Ready for the fictional checkout.';$('submit').disabled=false;
 }catch(e){$('checkout-msg').textContent=e.message;$('items').replaceChildren();$('subtotal').textContent='—';}
}
$('checkout-form').addEventListener('submit',async e=>{
 e.preventDefault();if(sending||!requestKey||!$('confirm').checked)return;
 sending=true;$('submit').disabled=true;$('checkout-msg').textContent='Creating staging test order…';
 const name='Synthetic checkout buyer';const body={requestKey,items,customer:{name,email:'checkout-smoke@example.invalid'},shippingAddress:{name,line1:'Synthetic checkout address',city:'Test city',state:'Test state',postalCode:'000000',country:'IN'}};
 try{
  const res=await fetch('/api/local-checkout',{method:'POST',headers:{'Content-Type':'application/json','X-TW-Preview':'synthetic_checkout'},body:JSON.stringify(body),cache:'no-store'});
  const d=await res.json();if(!res.ok||!d.ok||d.previewOnly!==true)throw Error(d.error==='demo_product_unavailable'?'A draft is no longer available; revisit your cart.':d.error==='checkout_request_conflict'?'The request conflicts with an existing test. Return to the cart.':'Could not create a test order. Retry uses the same reference.');
  $('receipt-id').textContent=d.orderNumber;$('receipt-total').textContent=money(d.totalPaise);$('receipt-status').textContent=d.paymentStatus;$('receipt').hidden=false;$('checkout-msg').textContent=d.replay?'Existing test order recovered.':'Synthetic order saved.';$('submit').textContent='Test order saved';$('confirm').disabled=true;
 }catch(err){$('checkout-msg').textContent=err.message;$('submit').disabled=false;}finally{sending=false;}
});
load();
})();
