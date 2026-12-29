'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'dist');
const seo=require('./storefront-seo.cjs'),canIndex=seo.enabled();
const pages=['index.html','about/index.html','works/index.html','shop/index.html','product/index.html','cart/index.html','blog/index.html'];
const assets=['store.css','store.js','race-experience.js','biker-light.js','commerce-core.js','storefront-bootstrap.js','storefront-ui.js'];
function read(p){return fs.readFileSync(path.join(root,p),'utf8');}
function write(p,text){const dest=path.join(out,p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,text);}
function replaceRequired(s,old,val){if(!s.includes(old))throw Error('Expected source changed: '+old.slice(0,70));return s.replace(old,val)}
for(const p of pages){
 let s=seo.head(read(p),p,canIndex).replaceAll('href="/store.css"','href="/store.css?v=3"');
 for(const name of ['biker-garage-hero','ada22540','952e88d2'])s=s.replaceAll('/images/'+name+'.png','/images/'+name+'-optimized.webp');
 s=s.replace(/<section id="testimonials"[^>]*>[\s\S]*?<\/section>/g,'').replace(/<a href="\/#testimonials">Testimonials<\/a>/g,'');
 s=s.replace(/<section id="faq"[^>]*>[\s\S]*?<\/section>/g,'<section id="faq"><div class="tag">Throttle Arts / Orders</div><h2>Made for your space.</h2><p>Explore available pieces in the shop. Online payments are currently unavailable. Submit an order enquiry through WhatsApp to confirm availability, delivery and payment arrangements.</p><a class="cta" href="/shop/">Explore collection</a></section>');
 s=s.replace('SELECT A BUILD &nbsp; 01 - 08','SELECT A BUILD'); s=s.replace(/Loading staging catalogue[.\u2026]/g,'Loading collection…').replace(/Store preview[^<]*Hyderabad, India/g,'Hyderabad, India').replace(/Store preview[^<]*No payment or order is submitted\./g,'Shipping included. Confirm availability and delivery through WhatsApp.');
 s=s.replace(/<script src="\/catalogue-bootstrap\.js"[^>]*><\/script>/g,'').replace(/<script src="\/(store|race-experience|biker-light)\.js"><\/script>/g,'');
 const scripts=p==='index.html'?'/store.js,/race-experience.js?v=2,/biker-light.js,/storefront-ui.js?v=4':p==='works/index.html'?'/store.js,/race-experience.js?v=2,/storefront-ui.js?v=4':'/race-experience.js?v=2,/storefront-ui.js?v=4';
 if(p==='product/index.html')s=replaceRequired(s,'<div id="product-content">','<div id="product-content" hidden>');
 if(p==='shop/index.html'){s=s.replace('<section id="roomShowcase"','<section hidden id="roomShowcase"').replace('Redline Clutch Pressure Plate Clock</div><button','</div><button').replace('Styling inspiration — check product details for the actual piece.','Explore available pieces from the collection.');}
 s=s.replaceAll('aria-label="View cart"','title="View cart"').replaceAll('<span>Cart</span><b id="count"','<span class="cart-label">Cart</span> <b id="count"').replaceAll('aria-label="Enlarge product image"','aria-label="Expand product image"');
 s=replaceRequired(s,'</body>','<script src="/commerce-core.js?v=2"></script><script src="/storefront-bootstrap.js" data-scripts="'+scripts+'"></script></body>');
 write(p,s);
}
for(const p of assets){
 let s=read(p);
 if(p==='store.js'){
  // Keep the original homepage animation and carousel layout; production data only.
  s=replaceRequired(s,'const PRODUCTS=Array.isArray(window.TW_REMOTE_CATALOGUE)?window.TW_REMOTE_CATALOGUE:DEMO_PRODUCTS;','const PRODUCTS=window.TW_REMOTE_CATALOGUE||[];');
  s=s.replace(/^const DEMO_PRODUCTS = \[[\s\S]*?\];\s*/,'');
  s=replaceRequired(s,"const cover=p=>p.id===1?'/images/ada22540.png':p.img;","const cover=p=>p.img;");
  s=replaceRequired(s,' const n=list.length;',' const n=list.length;if(!n){$(\'specCopy\').textContent=window.TW_CATALOGUE_READY?\'No pieces currently available.\':\'Collection temporarily unavailable.\';$(\'inspect\').disabled=true;$(\'quickAdd\').disabled=true;$(\'position\').textContent=\'00 / 00\';return;}$(\'inspect\').disabled=false;$(\'quickAdd\').disabled=false;');
  s=replaceRequired(s,'summaries[p.id-1]','escapeHTML(p.desc)');
  s=replaceRequired(s,"$('backCard').hidden=$('nextCard').hidden=list.length===1;","$('backCard').hidden=$('nextCard').hidden=list.length<=1;");
  s=s.replaceAll('Preview catalogue','Collection');
  s=replaceRequired(s,"$('inspect').onclick=()=>detail(list[selected].id);","$('inspect').onclick=()=>{if(list[selected])detail(list[selected].id)};");
  s=replaceRequired(s,"$('quickAdd').onclick=()=>change(list[selected].id,1);","$('quickAdd').onclick=()=>{if(list[selected])change(list[selected].id,1)};");
  // replace original demo cart path
  const start=s.indexOf('function detail(id){'),end=s.indexOf('function fitTitle(){');
  if(start<0||end<start)throw Error('cart method boundary not found');
  s=s.slice(0,start)+`function detail(id){
 const p=product(id);if(!p)return;
 show('<div class="detail"><div><img id="mainPic" alt=""><div class="thumbs" id="liveThumbs"></div></div><div><small id="liveCategory"></small><h3 id="liveName"></h3><strong id="livePrice"></strong><p id="liveDesc"></p><button class="cta" id="liveAdd">Add to cart +</button><a class="cartLink" id="liveDetails">Full product details ↗</a></div></div>');
 const main=$('mainPic');main.src=p.img;main.alt=p.name;$('liveCategory').textContent=p.category;$('liveName').textContent=p.name;$('livePrice').textContent=TWStore.money(p.pricePaise);$('liveDesc').textContent=p.desc;$('liveAdd').onclick=()=>{panel.close();change(id,1)};$('liveDetails').href='/product/?id='+p.id;
 for(const src of p.gallery){const b=document.createElement('button'),img=document.createElement('img');img.src=src;img.alt=p.name;b.append(img);b.onclick=()=>main.src=src;$('liveThumbs').append(b)}
}
function countCart(){if($('count')){const count=TWStore.count(TWStore.read(localStorage));$('count').textContent=count}}
function change(id,d){if(window.TWStorefrontAdd)window.TWStorefrontAdd(id,d)}
function renderCartPage(){}
`+s.slice(end);
  s=s.replace(/const money=n=>[^\n]+/,'const money=n=>TWStore.money(Math.round(n*100));');
  s=s.replace(/let cart=\{\};\s*try\{const saved=JSON\.parse\(localStorage\.getItem\('tw_preview'\)[^\n]+\n/,'');
 }
 if(p==='store.css')s+='\n/* Live storefront */\nbody[data-page=Shop]>header.nav-hidden,body[data-page=Product]>header.nav-hidden,body[data-page=Cart]>header.nav-hidden{transform:none!important;pointer-events:auto!important}\n.quick-card-actions .live-add{background:#c92b22;color:#fff!important;border-color:#c92b22}.quick-card-actions .live-add:hover{background:#a81e18;color:#fff!important}.cart-feedback{position:fixed;bottom:18px;right:18px;z-index:90;display:flex;gap:18px;align-items:center;background:#181818;color:#fff;border:1px solid #434343;border-radius:9px;padding:14px 18px;box-shadow:0 7px 28px #0007;font:600 13px Arial}.cart-feedback[hidden]{display:none}.cart-feedback a{color:#ff6b5f;white-space:nowrap}.product-shell [hidden],.room-showcase[hidden]{display:none!important}.cartRow>a{display:block}.room-tabs button{overflow-wrap:anywhere}.quick-meta #catalogue-status{display:block}@media(max-width:760px){.cart-feedback{bottom:24px;right:12px;left:12px;justify-content:space-between}.quick-meta #catalogue-status{max-width:68%;text-align:right}}\n';
 write(p,s);
}
fs.cpSync(path.join(root,'images'),path.join(out,'images'),{recursive:true,filter:p=>!path.basename(p).startsWith('tw-upload-')});
for(const p of ['index.html','checkout-core.js','checkout.js','checkout.css'])write('live-checkout/'+p,read('live-checkout/'+p));
write('robots.txt',seo.robots(canIndex));
if(canIndex)write('sitemap.xml',seo.sitemap());
else if(fs.existsSync(path.join(out,'sitemap.xml')))fs.unlinkSync(path.join(out,'sitemap.xml'));
write('404.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Throttle Arts</title><body style="background:#121212;color:white;font:18px system-ui;padding:40px"><h1>Page not found.</h1><a style="color:#ffcd57" href="/">Back to Throttle Arts</a></body></html>');
for(const p of ['payment-test','local-admin','local-checkout','automation','server','scripts','docs','tests','package.json','.git'])if(fs.existsSync(path.join(out,p)))throw Error('Private route accidentally included: '+p);
for(const p of pages){const s=fs.readFileSync(path.join(out,p),'utf8');if(/Online orders coming soon|No payments accepted|Pending verified feedback|staging catalogue|launch-notice/i.test(s)||!s.includes('/storefront-bootstrap.js'))throw Error('Public storefront guard incomplete: '+p);}
if(fs.readFileSync(path.join(out,'store.js'),'utf8').includes('DEMO_PRODUCTS'))throw Error('Demo fallback in public store');
console.log('PUBLIC_STOREFRONT_BUILD_PASS: live catalogue only; no private/test files');
require('./build-admin.cjs');
