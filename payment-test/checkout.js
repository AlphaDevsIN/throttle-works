(()=>{'use strict';
const $=id=>document.getElementById(id);let requestKey,orderNumber,busy=false,products=[],terminal=false;
const money=n=>'INR '+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
function status(t){$('status').textContent=t;}
function result(d){$('result').textContent=['Order: '+d.orderNumber,'Order status: '+d.status,'Payment: '+d.paymentStatus,'Total: '+money(d.totalPaise),'Verified captured events: '+d.paymentCount,'Capture audit rows: '+d.auditCount].join('\n');}
async function api(action,body){const res=await fetch('/api/razorpay-test',{method:'POST',headers:{'Content-Type':'application/json','X-TW-Preview':'razorpay_sandbox'},body:JSON.stringify({action,...body}),cache:'no-store'});const d=await res.json();if(!res.ok||d.ok!==true||!d.previewOnly)throw Error(d.error||'test request failed');return d;}
async function check(msg){try{const d=await api('status',{requestKey,orderNumber});result(d);status(msg||'Verified staging admin state.');}catch(e){status('Could not confirm admin state: '+e.message);}}
$('status-check').addEventListener('click',()=>check());
$('pay').addEventListener('click',async()=>{
 if(busy)return;busy=true;$('pay').disabled=true;$('result').textContent='';orderNumber=null;$('status-check').disabled=true;
 requestKey='TEST-'+crypto.randomUUID();terminal=false;
 try{
  const productId=$('product').value;const order=await api('start',{requestKey,productId,quantity:1});orderNumber=order.orderNumber;$('status-check').disabled=false;
  if(!/^rzp_test_[A-Za-z0-9]+$/.test(order.keyId)||!/^order_[A-Za-z0-9]+$/.test(order.providerOrderId))throw Error('Test key or order was not verified.');
  status('Opening a simulated Razorpay checkout for '+money(order.totalPaise)+'.');
  const checkout=new Razorpay({key:order.keyId,amount:order.totalPaise,currency:'INR',name:'Throttle Works - TEST ONLY',description:'Synthetic staging checkout',order_id:order.providerOrderId,retry:{enabled:false},
   handler:async function(response){
    terminal=true;status('Verifying provider capture on server…');
    try{const d=await api('verify',{requestKey,orderNumber,paymentId:response.razorpay_payment_id,signature:response.razorpay_signature});result(d);status(d.paymentStatus==='paid'&&d.paymentCount===1&&d.auditCount===1?'PASS: verified capture and exactly one admin writeback.':'Review required: capture not fully confirmed.');}catch(e){status('Payment not confirmed: '+e.message+'. Check admin status before retry.');}
    busy=false;$('pay').disabled=false;
   },modal:{ondismiss:()=>{if(terminal)return;busy=false;$('pay').disabled=false;check('Checkout dismissed; confirmed staging state below.');}}});
  checkout.on('payment.failed',async (response)=>{
   const failedId=response?.error?.metadata?.payment_id;
   if(failedId){try{const d=await api('failed',{requestKey,orderNumber,paymentId:failedId});result(d);status(d.providerFailureVerified&&d.paymentStatus!=='paid'&&d.paymentCount===0&&d.auditCount===0?'PASS: Razorpay confirmed failure, no capture or paid writeback.':'Review required: unexpected failure state.');terminal=true;}catch(e){status('Failure shown but provider verification unavailable: '+e.message);}}
   else await check('Checkout showed failure; no provider payment reference supplied.');
   busy=false;$('pay').disabled=false;
  });
  checkout.open();
 }catch(e){status('Test checkout unavailable: '+e.message+'. Do not retry an uncertain request. Reconcile this request first.');busy=false;$('pay').disabled=true;}
});
if(location.hostname.endsWith('.vercel.app')||location.origin==='http://127.0.0.1:4174')fetch('/api/catalogue?demo=1',{cache:'no-store'}).then(r=>r.json()).then(d=>{
 if(!d.ok||!d.previewOnly||!Array.isArray(d.products))throw Error('Demo catalogue unavailable');products=d.products.filter(p=>p.previewOnly&&!p.orderable&&p.pricePaise>0);
 if(!products.length)throw Error('No eligible fictional products');for(const p of products){const o=document.createElement('option');o.value=p.id;o.textContent=p.name+' • '+money(p.pricePaise);$('product').append(o);}
 $('product').disabled=false;$('pay').disabled=false;status('Ready. Choose an official Razorpay test payment method.');
}).catch(e=>status(e.message));else status('Available only on the authorised preview.');
})();