(()=>{'use strict';
const $=id=>document.getElementById(id),C=window.TWLiveCheckout,S=window.TWStore,fromCart=new URLSearchParams(location.search).get('cart')==='1';
const endpoint='/api/production-payments?route=';
let catalogue=[],selection=new Map(),reviewed=null;
const status=t=>{$('status').textContent=t};
function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
function stored(){try{return JSON.parse(sessionStorage.getItem('tw_live_attempt')||'null')}catch{return null}}
if(!fromCart){const back=document.querySelector('.back');back.href='/shop/';back.textContent='← Back to collection'}
if(location.origin!=='https://throttlearts.com'){status('Checkout is unavailable on this domain.');return}
async function api(route,body){
 const r=await fetch(endpoint+route,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'same-origin'});
 let json;try{json=await r.json()}catch{throw Error('Collection service unavailable.')}
 if(!r.ok||json.ok!==true)throw Error('Service temporarily unavailable. Please try again.');
 return json;
}
function items(){return [...selection].filter(([,quantity])=>quantity>0).map(([productId,quantity])=>({productId,quantity})).sort((a,b)=>a.productId.localeCompare(b.productId))}
function totals(){const total=items().reduce((sum,i)=>sum+(catalogue.find(p=>p.productId===i.productId)?.pricePaise||0)*i.quantity,0);for(const id of ['subtotal','total'])$(id).textContent=total?C.money(total):'—'}
function invalidate(){reviewed=null;$('pay').disabled=true;$('message-preview').hidden=true;$('draft').value='';totals()}
function details(){return Object.fromEntries(['name','email','phone','address','city','state','pin'].map(id=>[id,$(id).value]))}
function render(products){
 $('products').replaceChildren();
 for(const p of products){
  const row=el('div');row.className='checkout-item';
  const img=el('img');img.alt='';img.src=p.img;
  const info=el('div');info.append(el('strong',p.name),el('small',C.money(p.pricePaise)+' each'),el('small',p.desc));
  const qty=el('input');qty.type='number';qty.min='0';qty.max=String(p.availableQuantity);qty.value=String(selection.get(p.productId)||0);qty.inputMode='numeric';qty.setAttribute('aria-label','Quantity for '+p.name);qty.addEventListener('input',()=>{const v=Number(qty.value);if(qty.value!==''&&Number.isSafeInteger(v)&&v>=0&&v<=Number(qty.max))selection.set(p.productId,v);else selection.delete(p.productId);if(fromCart){const updated=Object.create(null);for(const [id,q] of selection)if(q>0)updated[id]=q;S.write(localStorage,updated)}invalidate()});
  row.append(img,info,qty);$('products').append(row);
 }
 totals();
}
function recoverView(order){$('checkout-grid').hidden=true;$('recovery').hidden=false;$('existing').textContent=order.orderNumber||'Order reference not yet available. Please contact Throttle Arts before sending another enquiry.';$('recover').disabled=!order.orderNumber}
async function recovery(){const pending=stored();if(!pending?.orderNumber)return;try{const r=await api('status',{requestKey:pending.requestKey,orderNumber:pending.orderNumber});if(C.confirmed(r)){$('existing').textContent='Verified payment received for '+r.orderNumber+'. Save your order reference.';status('Previous payment verified.');}else status('Previous payment not confirmed. Contact Throttle Arts before submitting another order.')}catch(e){status(e.message)}}
$('checkout-form').addEventListener('input',invalidate);
$('checkout-form').addEventListener('submit',e=>{
 e.preventDefault();if(stored())return;
 try{if([...$('products').querySelectorAll('input')].some(i=>i.value===''||!i.validity.valid))throw Error('Please enter a valid quantity for each item.');
  const draft=C.enquiry({items:items(),products:catalogue,details:details()});
  reviewed=draft;$('draft').value=draft.message;$('message-preview').hidden=false;$('pay').disabled=false;status('Review your WhatsApp draft before continuing. No payment will be taken.');
 }catch(e){invalidate();status(e.message)}
});
$('pay').addEventListener('click',()=>{
 if(!reviewed||stored())return;
 // The customer explicitly opens the draft; WhatsApp never sends it automatically.
 location.assign(reviewed.url);
});
$('recover').addEventListener('click',recovery);
(async()=>{try{
 const prior=stored();if(prior){recoverView(prior);status('Check your existing payment before submitting another order enquiry.');return}
 const v=await api('catalogue');catalogue=S.normalize(v);
 if(!catalogue.length)throw Error('No products are currently available.');
 if(fromCart){const cart=S.read(localStorage),selected=S.reconcile(cart,catalogue);S.write(localStorage,selected);catalogue=catalogue.filter(p=>selected[p.productId]);for(const p of catalogue)selection.set(p.productId,selected[p.productId]);if(!catalogue.length)throw Error('Your cart is empty or the selected pieces are no longer available. Return to the shop.');}
 render(catalogue);$('checkout-grid').hidden=false;status(fromCart?'Enter delivery details, then review the WhatsApp draft.':'Choose your products and enter delivery details.');
}catch(e){status(e.message)}})();
})();
