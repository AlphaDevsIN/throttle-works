'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'dist');
const pages=['index.html','about/index.html','works/index.html','shop/index.html','product/index.html','cart/index.html','blog/index.html'];
const assets=['store.css','store.js','race-experience.js','quick-shop.js','product-page.js','room-showcase.js','catalogue-bootstrap.js','biker-light.js'];
function read(p){return fs.readFileSync(path.join(root,p),'utf8');}
function write(p,text){const dest=path.join(out,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,text);}
function replaceRequired(s,old,value){if(!s.includes(old))throw new Error('Expected source changed: '+old.slice(0,70));return s.replace(old,value);}
for(const p of pages){
 let s=read(p);
 s=s.replace(/<section id="testimonials"[^>]*>[\s\S]*?<\/section>/g,'').replace(/<a href="\/#testimonials">Testimonials<\/a>/g,'');
 s=s.replace(/<section id="faq"[^>]*>[\s\S]*?<\/section>/g,'<section id="faq"><div class="tag">Throttle Works / Collection launch</div><h2>Online ordering coming soon.</h2><p>Pricing, availability, shipping and return details will be published when the store opens. No orders or payments are accepted on this collection preview.</p></section>');
 s=s.replace(/Loading staging catalogue\./g,'Collection preview. Online orders coming soon.').replace(/Store preview[^<]*Hyderabad, India/g,'Collection preview · Hyderabad, India').replace(/Store preview[^<]*No payment or order is submitted\./g,'Online ordering will open soon. No payment or order is accepted.');
 s=s.replace(/<main(?:\s[^>]*)?>/,m=>m+'<aside class="launch-notice" role="status">COLLECTION PREVIEW <span>Online orders coming soon. No payments accepted.</span></aside>');
 s=s.replace(/<a href="\/cart\/">Cart<\/a>/g,'');
 if(p==='shop/index.html')s=replaceRequired(s,'</body>','<script src="/checkout-availability.js"></script></body>');
 write(p,s);
}
for(const p of assets){
 let s=read(p);
 if(p==='catalogue-bootstrap.js'){
  s=s.replace(/  const controller=new AbortController\(\),timer=setTimeout\(\(\)=>controller.abort\(\),4500\);[\s\S]*?\}finally\{clearTimeout\(timer\);\}/,'  setStatus("Collection preview. Online orders coming soon.");');
  s=s.replace("setStatus('Loading staging catalogue…');","setStatus('Collection preview. Online orders coming soon.');");
 }
 if(p==='store.js'){
  s=s.replace(/price:\s*\d+/g,'price: 0');
  s=replaceRequired(s,"const money=n=>", "const unusedMoney=n=>");
  const marker="let cart={};";s=replaceRequired(s,marker,"const money=()=> 'Price to be announced';\n"+marker);
  s=replaceRequired(s,"function change(id,d){","function change(id,d){ return; ");
  s=replaceRequired(s,"function cartView(review=false){","function cartView(review=false){ show('<h3>Online orders coming soon.</h3><p>No orders or payments are accepted.</p><a class=\"cta\" href=\"/shop/\">Browse collection</a>');return; ");
  s=replaceRequired(s,"function renderCartPage(review=false){","function renderCartPage(review=false){ $('cartPage').innerHTML='<div class=\"emptyCart\"><h2>Online orders coming soon.</h2><p>No orders or payments are accepted on the collection preview.</p><a class=\"cta\" href=\"/shop/\">Explore the collection</a></div>';return; ");
  s=s.replace(/<button class="cta" onclick="change\(\$\{id\},1\)">Add to cart \+<\/button>/g,'').replaceAll('Preview catalogue','Collection preview');
 }
 if(p==='quick-shop.js'){
  s=s.replace("actions.append(view,add);","actions.append(view);").replace("p.category+' / Demo price'","p.category+' / Collection preview'").replace("mk('strong','',money(p.price)),actions","actions");
 }
 if(p==='product-page.js'){
  s=s.replace(" / Demo catalogue"," / Collection preview").replace("get('product-price').textContent=money(p.price);","get('product-price').textContent='Pricing to be announced';").replace("mk('p',money(q.price))","mk('p','Collection preview')");
 }
 if(p==='store.css')s+='\n/* Public collection preview: purchasing is intentionally unavailable. */\n.cartNav,#quickAdd,#product-add,.product-qty-row,.quick-card-actions button{display:none!important}.launch-notice{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);width:min(92vw,580px);z-index:50;background:#141414ed;border:1px solid #f1bd43;color:#f1bd43;border-radius:9px;box-shadow:0 6px 26px #0008;text-align:center;padding:10px 12px;font:700 11px/1.4 system-ui;letter-spacing:.09em}.launch-notice span{display:block;color:#f4f4f4;font-weight:400;font-size:13px;letter-spacing:normal}.lap-mobile{bottom:80px!important}\n';
 write(p,s);
}
fs.cpSync(path.join(root,'images'),path.join(out,'images'),{recursive:true,filter:p=>!path.basename(p).startsWith('tw-upload-')});
for(const p of ['index.html','checkout-core.js','checkout.js','checkout.css'])write('live-checkout/'+p,read('live-checkout/'+p));
write('checkout-availability.js',read('checkout-availability.js'));
write('robots.txt','User-agent: *\nDisallow: /\n');
write('404.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Throttle Works</title><body style="background:#121212;color:white;font:18px system-ui;padding:40px"><h1>Page not found.</h1><p>The collection preview is available now. Online ordering is coming soon.</p><a style="color:#ffcd57" href="/">Back to Throttle Works</a></body></html>');
for(const p of ['payment-test','local-admin','local-checkout','automation','server','scripts','docs','tests','package.json','.git'])if(fs.existsSync(path.join(out,p)))throw Error('Private route accidentally included: '+p);
for(const p of pages){const s=fs.readFileSync(path.join(out,p),'utf8');if(!s.includes('Online orders coming soon')||s.includes('Pending verified feedback')||s.includes('verifying your prepaid UPI payment'))throw Error('Public guard incomplete: '+p);}
if(!fs.readFileSync(path.join(out,'store.js'),'utf8').includes("const money=()=> 'Price to be announced'"))throw Error('Prices not suppressed');
console.log('PUBLIC_SHOWCASE_BUILD_PASS: 7 pages; no private/test files; checkout disabled');
require('./build-admin.cjs');
