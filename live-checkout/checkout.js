(()=>{'use strict';
const $=id=>document.getElementById(id),C=window.TWLiveCheckout,S=window.TWStore,fromCart=new URLSearchParams(location.search).get("cart")==="1";
const endpoint='/api/production-payments?route=';
let catalogue=[],selection=new Map(),reviewed=null,busy=false,taxMode=null;
const status=t=>{$('status').textContent=t};
function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
function persist(v){sessionStorage.setItem('tw_live_attempt',JSON.stringify(v))}
function stored(){try{return JSON.parse(sessionStorage.getItem('tw_live_attempt')||'null')}catch{return null}}
function clean(){sessionStorage.removeItem('tw_live_attempt')}
function makeKey(){return [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('')}
const originOK=location.origin==='https://throttlearts.com'; if(fromCart){const back=document.querySelector('.back');back.href='/cart/';back.textContent='Back to your cart';}
if(!originOK){status('Checkout is unavailable on this domain.');return}
async function api(route,body){
 const r=await fetch(endpoint+route,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'same-origin'});
 let json;try{json=await r.json()}catch{throw Error('Checkout service unavailable.')}
 if(!r.ok||json.ok!==true)throw Error(r.status===409?'Your order needs review. Do not pay again until confirmed.':r.status===429?'Please wait before trying again.':r.status===404?'Online ordering is not open yet.':'Checkout is temporarily unavailable.');
 return json;
}
function invalidate(){reviewed=null;$('pay').disabled=true;for(const id of ['subtotal','tax','total'])$(id).textContent='—'}
function items(){return [...selection].filter(([,quantity])=>quantity>0).map(([productId,quantity])=>({productId,quantity})).sort((a,b)=>a.productId.localeCompare(b.productId))}
function customerBody(key){
 const name=$('name').value.trim(),phone=$('phone').value.trim().replace(/\s+/g,'');
 return {requestKey:key,items:items(),customer:{name,email:$('email').value.trim(),phone:/^[6-9]\d{9}$/.test(phone)?'+91'+phone:phone},shippingAddress:{name,line1:$('address').value.trim(),city:$('city').value.trim(),state:$('state').value.trim(),postalCode:$('pin').value.trim(),country:'IN'}}
}
function render(products){
 $('products').replaceChildren();
 for(const p of products){
  const row=el('div');row.className='checkout-item';
  const img=el('img');img.alt='';const src=C.productImage(p.images?.[0],p.id);if(src)img.src=src;
  const info=el('div');info.append(el('strong',p.name),el('small',C.money(p.pricePaise)+(taxMode==='inclusive_gst'?' (includes GST)':'')),el('small',p.inventoryMode==='made_to_order'?'Made to order · '+p.leadTimeDays+' days':'In stock'));
  const qty=el('input');qty.type='number';qty.min='0';qty.max=String(Math.min(20,p.availableQuantity??20));qty.value=String(selection.get(p.id)||0);qty.inputMode='numeric';qty.setAttribute('aria-label','Quantity for '+p.name);qty.addEventListener('input',()=>{const v=Number(qty.value);if(Number.isSafeInteger(v)&&v>=0&&v<=Number(qty.max))selection.set(p.id,v);else selection.delete(p.id);if(fromCart){const updated=Object.create(null);for(const [id,q] of selection)if(q>0)updated[id]=q;S.write(localStorage,updated)}invalidate()});
  row.append(img,info,qty);$('products').append(row);
 }
}
function receipt(order){if(fromCart)S.write(localStorage,{});$('recovery').hidden=true;$('checkout-grid').hidden=false;$('receipt').hidden=false;$('order-ref').textContent=order.orderNumber;status('Verified payment received.');$('pay').disabled=true;$('review').disabled=true;clean()}
function recoverView(order){$('checkout-grid').hidden=true;$('recovery').hidden=false;$('existing').textContent=order.orderNumber||'Order reference not yet available. Please contact support before any new payment.';$('recover').disabled=!order.orderNumber}
async function recovery(){const pending=stored();if(!pending?.orderNumber)return;try{const r=await api('status',{requestKey:pending.requestKey,orderNumber:pending.orderNumber});if(C.confirmed(r))receipt(r);else status('Payment has not been confirmed. Do not make a second payment.')}catch(e){status(e.message)}}
function loadRazorpay(){
 if(typeof window.Razorpay==='function')return Promise.resolve();
 return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://checkout.razorpay.com/v1/checkout.js';s.onload=()=>typeof window.Razorpay==='function'?resolve():reject(Error('Secure checkout failed to load.'));s.onerror=()=>reject(Error('Secure checkout failed to load.'));document.head.append(s)})
}
$('checkout-form').addEventListener('input',invalidate);
$('checkout-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||stored())return;if(!C.validItems(items())){status('Select one or more available products.');return}
 busy=true;$('review').disabled=true;invalidate();
 try{const request=customerBody(makeKey()),q=await api('quote',request);C.quoteTotal(q);reviewed={request,q};$('subtotal').textContent=C.money(q.subtotalPaise);$('tax').textContent=C.money(q.taxPaise);$('total').textContent=C.money(q.totalPaise);$('pay').disabled=false;status('Review the exact total, then choose Pay securely.')}
 catch(e){status(e.message)}finally{busy=false;$('review').disabled=false}
});
$('pay').addEventListener('click',async()=>{
 if(busy||!reviewed||stored())return;const current=reviewed;busy=true;$('pay').disabled=true;$('review').disabled=true;
 let order,attempt={requestKey:current.request.requestKey};
 try{
  // Load payment SDK before creating an order so a blocked script never holds stock.
  await loadRazorpay();persist(attempt);
  order=await api('start',{...current.request,expectedTotalPaise:current.q.totalPaise});
  if(C.confirmed(order)){receipt(order);return}
  const opts=C.paymentOptions(order,current.q.totalPaise);
  attempt={...attempt,orderNumber:order.orderNumber};persist(attempt);
  opts.handler=async result=>{status('Verifying payment with the server…');try{if(result.razorpay_order_id!==order.providerOrderId)throw Error('Payment reference mismatch');const verified=await api('verify',{requestKey:attempt.requestKey,orderNumber:attempt.orderNumber,paymentId:result.razorpay_payment_id,signature:result.razorpay_signature});if(!C.confirmed(verified))throw Error('Payment not confirmed');receipt(order)}catch(e){status('Payment status is uncertain. Check your existing order; do not pay again.');recoverView(attempt)}};
  opts.modal={ondismiss:()=>{status('Checkout closed. Payment not confirmed. Check your existing order.');recoverView(attempt)}};
  const rzp=new window.Razorpay(opts);rzp.on('payment.failed',()=>{status('Payment was not confirmed. Check your existing order before retrying.');recoverView(attempt)});rzp.open();
 }catch(e){status(e.message);if(stored())recoverView(attempt);else{$('review').disabled=false;$('pay').disabled=false}}
 finally{busy=false}
});
$('recover').addEventListener('click',recovery);
(async()=>{try{const prior=stored();if(prior){recoverView(prior);status('Check existing payment before placing another order.');return}
 const v=await api('catalogue');if(!Array.isArray(v.products)||!v.products.length)throw Error('No products are available for online orders yet.');
 if(!['inclusive_gst','no_gst_collected'].includes(v.taxMode)||v.taxMode==='no_gst_collected'&&(v.deliveryScope!=='state_only'||v.sellerState!=='Telangana'))throw Error('Checkout configuration unavailable.');
 taxMode=v.taxMode;$('tax-row').hidden=taxMode!=='inclusive_gst';$('subtotal-label').textContent=taxMode==='inclusive_gst'?'Subtotal (includes GST)':'Subtotal';$('delivery-note').textContent=v.deliveryScope==='state_only'?'Delivery within Telangana only, subject to PIN code eligibility. Shipping included.':'Shipping across India is included.';if(v.deliveryScope==='state_only'){$('state').value=v.sellerState;$('state').readOnly=true;}
 catalogue=v.products;if(fromCart){const selected=S.reconcile(S.read(localStorage),S.normalize(v));S.write(localStorage,selected);catalogue=catalogue.filter(p=>selected[p.id]);for(const p of catalogue)selection.set(p.id,selected[p.id]);if(!catalogue.length)throw Error('Your cart is empty or the selected pieces are no longer available. Return to the shop.');}render(catalogue);$('checkout-grid').hidden=false;status(fromCart?'Enter delivery details and review your total before paying.':'Choose your products and review your total before paying.');
}catch(e){status(e.message)}})();
})();
