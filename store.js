const DEMO_PRODUCTS = [
      {
        id: 1,
        name: "Redline Clutch Pressure Plate Clock",
        category: "Clocks",
        price: 4499,
        img: "/images/IMG_4157.JPG",
        gallery: ["/images/IMG_4157.JPG", "/images/ada22540.png", "/images/952e88d2.png", "/images/662fea8a.png"],
        desc: "Authentic steel clutch pressure plate finished in multi-coat gloss racing red with matte black diaphragm fingers, silver nuts, CNC 12/3/6/9 indices, and silent sweep quartz movement."
      },
      {
        id: 2,
        name: "M-Spec Blue Clutch Wall Clock",
        category: "Clocks",
        price: 4999,
        img: "/images/IMG_4158.JPG",
        gallery: ["/images/IMG_4158.JPG"],
        desc: "Metallic cobalt blue powder-coated clutch wall clock featuring motorsport tricolor accents on the diaphragm spring fingers."
      },
      {
        id: 3,
        name: "Header Manifold Stag Trophy",
        category: "Sculptures",
        price: 14999,
        img: "/images/IMG_4159.JPG",
        gallery: ["/images/IMG_4159.JPG"],
        desc: "Statement wall trophy crafted from polished stainless steel exhaust headers TIG-welded into antler geometry with heavy-duty mounting chain."
      },
      {
        id: 4,
        name: "Apex Mechanical Stag Sculpture",
        category: "Sculptures",
        price: 18499,
        img: "/images/product_5.webp",
        gallery: ["/images/product_5.webp"],
        desc: "Hand-welded mechanical stag sculpture built from drive chains, gears, and hardened steel components."
      },
      {
        id: 5,
        name: "Obsidian Matte Clutch Clock",
        category: "Clocks",
        price: 3999,
        img: "/images/product1.avif",
        gallery: ["/images/product1.avif"],
        desc: "Stealth matte obsidian powder-coated clutch pressure plate clock with contrasting racing red second hand."
      },
      {
        id: 6,
        name: "Spark Plug & Piston Desk Clock",
        category: "Clocks",
        price: 5499,
        img: "/images/product2.avif",
        gallery: ["/images/product2.avif"],
        desc: "Forged connecting rod and piston base paired with real spark plug radial markers and a quartz dial."
      },
      {
        id: 7,
        name: "Forged Piston Desk Lamp",
        category: "Lighting",
        price: 6999,
        img: "/images/product3.jpg",
        gallery: ["/images/product3.jpg"],
        desc: "Warm LED architectural desk lamp constructed from a machined forged aluminum piston, connecting rod, and heavy gear base."
      },
      {
        id: 8,
        name: "Vintage F1 Blueprint Framed Art",
        category: "Art",
        price: 2999,
        img: "/images/product3.webp",
        gallery: ["/images/product3.webp"],
        desc: "High-contrast technical Formula 1 blueprint print framed for minimalist garages and design studios."
      }
    ];

const PRODUCTS=Array.isArray(window.TW_REMOTE_CATALOGUE)?window.TW_REMOTE_CATALOGUE:DEMO_PRODUCTS;
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const $=id=>document.getElementById(id),panel=$('panel'),product=id=>PRODUCTS.find(p=>p.id===id);
const money=n=>'₹'+n.toLocaleString('en-IN');
let cart={};
try{const saved=JSON.parse(localStorage.getItem('tw_preview')||'{}');for(const p of PRODUCTS)if(Number.isSafeInteger(saved[p.id])&&saved[p.id]>0&&saved[p.id]<=99)cart[p.id]=saved[p.id]}catch{}
function menu(open){$('nav').classList.toggle('open',open);$('menu').setAttribute('aria-expanded',open)}
$('menu').onclick=()=>menu(!$('nav').classList.contains('open'));$('nav').onclick=()=>menu(false);
const categories=['All',...new Set(PRODUCTS.map(p=>p.category))];
const deck=$('deck'),rail=$('rail'),shop=$('shop'),motion=matchMedia('(prefers-reduced-motion: reduce)');
const cover=p=>p.id===1?'/images/ada22540.png':p.img;
const number=n=>String(n).padStart(2,'0');
let list=[],selected=0,down=null,swiped=false;
const summaries=[
'Gloss red steel, exposed diaphragm springs and a silent sweep movement. The clutch plate keeps its original hardware.',
'A cobalt blue clutch plate with racing stripes on the springs and a quartz movement at its centre.',
'Stainless steel exhaust headers curve into a pair of antlers. A heavy steel chain holds the trophy on the wall.',
'Welded chain, gears and steel parts form the sweeping antlers of a mechanical stag.',
'A matte black clutch plate frames a single red seconds hand. The exposed centre reveals the spring geometry.',
'Spark plugs mark the hours around a quartz dial. A forged connecting rod and piston form the base.',
'A machined aluminium piston shades a warm LED. The connecting rod stands on a heavy gear base.',
'A framed Formula 1 technical drawing brings the lines of a race car into the studio.'
];
function choose(idx,dir=1){
 const n=list.length;
 selected=(idx%n+n)%n;
 const p=list[selected];
 Array.from(deck.children).forEach((b,i)=>{
 let d=(i-selected+n)%n;if(d>n/2||(n===2&&selected===1&&d))d-=n;
 const a=Math.abs(d),side=Math.sign(d);
 b.style.cssText='--x:'+side*(a===1?42:62)+'%;--y:'+(a?4:0)+'%;--turn:'+(-side*17)+'deg;--roll:'+side*8+'deg;--zoom:'+(a===0?1:a===1?.84:.68)+';--show:'+(a<2?1:0)+';z-index:'+(10-a)+';pointer-events:'+(a<2?'auto':'none');
 b.dataset.front=a===0;b.inert=a>1;
 b.setAttribute('aria-label',(a?'Select ':'View details for ')+list[i].name);
 rail.children[i].setAttribute('aria-pressed',i===selected);
 });
 const thumb=rail.children[selected];
 rail.scrollTo({left:rail.scrollLeft+thumb.getBoundingClientRect().left-rail.getBoundingClientRect().left+(thumb.offsetWidth-rail.clientWidth)/2,behavior:motion.matches?'instant':'smooth'});
 $('specCopy').innerHTML='<div class="tag">'+escapeHTML(p.category)+' / Preview catalogue</div><h3>'+escapeHTML(p.name)+'</h3><p>'+summaries[p.id-1]+'</p><strong>'+money(p.price)+'</strong>';
 $('position').innerHTML=number(selected+1)+' <b>/ '+number(n)+'</b>';
 if(!motion.matches)$('specCopy').animate([{opacity:.15,transform:'translateX('+dir*18+'px)'},{opacity:1,transform:'none'}],{duration:360,easing:'ease-out'});
}
function filter(category){
 const keep=list[selected]?.id;
 Array.from($('filters').children).forEach(b=>b.setAttribute('aria-pressed',b.textContent===category));
 list=PRODUCTS.filter(p=>category==='All'||p.category===category);
 deck.replaceChildren();rail.replaceChildren();
 list.forEach((p,i)=>{
 const card=document.createElement('button'),thumb=document.createElement('button');
 card.className='piece';card.innerHTML='<img draggable="false" src="'+cover(p)+'" alt=""><span>↗</span>';
 thumb.innerHTML='<img draggable="false" src="'+cover(p)+'" alt="">';thumb.setAttribute('aria-label','Show '+p.name);thumb.title=p.name+' · '+money(p.price);
 card.onclick=e=>{if(swiped&&e.detail)return;if(selected===i)detail(p.id);else choose(i,i>selected?1:-1)};
 thumb.onclick=()=>choose(i,i>selected?1:-1);
 deck.append(card);rail.append(thumb);
 });
 $('backCard').hidden=$('nextCard').hidden=list.length===1;
 choose(Math.max(0,list.findIndex(p=>p.id===keep)));
 if(!motion.matches)deck.animate([{opacity:.3,transform:'translateY(12px) scale(.96)'},{opacity:1,transform:'none'}],{duration:420,easing:'ease-out'});
}
if(shop){
categories.forEach(cat=>{const b=document.createElement('button');b.textContent=cat;b.onclick=()=>filter(cat);$('filters').append(b)});
$('inspect').onclick=()=>detail(list[selected].id);
$('quickAdd').onclick=()=>change(list[selected].id,1);
$('backCard').onclick=()=>choose(selected-1,-1);
$('nextCard').onclick=()=>choose(selected+1);
deck.onpointerdown=e=>{swiped=false;down=[e.clientX,e.clientY]};
deck.onpointercancel=()=>down=null;
deck.onpointerup=e=>{
 if(!down)return;
 let dx=e.clientX-down[0],dy=e.clientY-down[1];down=null;
 if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)&&list.length>1){swiped=true;choose(selected-Math.sign(dx),-Math.sign(dx))}
};
shop.addEventListener('keydown',e=>{
 if(!['ArrowLeft','ArrowRight'].includes(e.key)||list.length===1)return;
 e.preventDefault();const d=e.key==='ArrowRight'?1:-1;choose(selected+d,d);
 if(rail.contains(e.target)||deck.contains(e.target))rail.children[selected].focus({preventScroll:true});
});
if(!motion.matches&&'IntersectionObserver' in window){
 const appear=new IntersectionObserver(entries=>{if(!entries[0].isIntersecting)return;
 appear.disconnect();Array.from(deck.children).filter(b=>!b.inert).forEach((b,i)=>b.animate([{translate:'0 36px',rotate:(i===1?-10:10)+'deg',opacity:0},{translate:'0 0',rotate:'0deg',opacity:1}],{duration:650,delay:i*80,easing:'cubic-bezier(.2,.7,.25,1)',fill:'backwards'}));
 },{threshold:.22});appear.observe(deck)
}
}
function show(html){$('inside').innerHTML=html;if(!panel.open)panel.showModal();panel.scrollTop=0}
panel.onclick=e=>{if(e.target===panel&& !panel.matches(':hover'))panel.close()};
function detail(id){
 const p=product(id);if(!p){location.href='/shop/';return;}
 show(`<div class="detail"><div><img id="mainPic" src="${p.gallery[0]}" alt="${escapeHTML(p.name)}"><div class="thumbs">${p.gallery.length>1?p.gallery.map((src,i)=>`<button aria-label="View photo ${i+1}" onclick="$('mainPic').src='${src}'"><img src="${src}" alt=""></button>`).join(''):''}</div></div><div><small>${escapeHTML(p.category)} / Preview catalogue</small><h3>${escapeHTML(p.name)}</h3><strong>${money(p.price)}</strong><p>${escapeHTML(p.desc)}</p><button class="cta" onclick="change(${id},1)">Add to cart +</button><a class="cartLink" href="/product/?id=${id}">Full product details ↗</a></div></div>`);
}
function countCart(){$('count').textContent=Object.values(cart).reduce((a,b)=>a+b,0)}
function change(id,d){
 if(!product(id)||!Number.isInteger(d))return;cart[id]=Math.max(0,Math.min(99,(cart[id]||0)+d));if(!cart[id])delete cart[id];
 try{localStorage.setItem('tw_preview',JSON.stringify(cart))}catch{}
 countCart();if($('cartPage'))renderCartPage();else cartView();
}
function cartView(review=false){
 if($('cartPage')){renderCartPage(review);return;}
 const items=PRODUCTS.filter(p=>cart[p.id]);
 const total=items.reduce((n,p)=>n+p.price*cart[p.id],0);
 show(`<h3>${review?'Review pre-order':'Your cart'}</h3>`+(items.length?items.map(p=>`<div class="row item"><img src="${p.img}" alt=""><strong>${escapeHTML(p.name)}<br>${money(p.price*cart[p.id])}</strong><div>${review?'Qty '+cart[p.id]:`<button aria-label="Decrease quantity" onclick="change(${p.id},-1)">−</button> ${cart[p.id]} <button aria-label="Increase quantity" onclick="change(${p.id},1)">+</button>`}</div></div>`).join('')+`<p class="row">Subtotal <strong>${money(total)}</strong></p>`+(review?'<p>Preview only. No order has been submitted and no payment has been taken. Live orders will require shipping details and verified UPI payment.</p><button class="cta" onclick="cartView()">Back to cart</button>':'<button class="cta" onclick="cartView(true)">Preview checkout →</button><a class="cartLink" href="/cart/">Open full cart ↗</a>'):'<p>Your cart is empty.</p><a href="/shop/" class="cta" onclick="panel.close()">Browse collection</a>'));
}
function renderCartPage(review=false){
 const items=PRODUCTS.filter(p=>cart[p.id]),total=items.reduce((n,p)=>n+p.price*cart[p.id],0);
 $('cartPage').innerHTML=items.length?`<div class="cartLayout"><div class="cartItems">`+items.map(p=>`<article class="cartRow"><img src="${p.img}" alt="${escapeHTML(p.name)}"><div><small>${escapeHTML(p.category)}</small><h3>${escapeHTML(p.name)}</h3><p>${money(p.price)} each</p><div class="qty"><button aria-label="Decrease ${escapeHTML(p.name)}" onclick="change(${p.id},-1)">−</button><span>${cart[p.id]}</span><button aria-label="Increase ${escapeHTML(p.name)}" onclick="change(${p.id},1)">+</button></div></div><strong>${money(p.price*cart[p.id])}</strong></article>`).join('')+`</div><aside class="cartSummary"><small>ORDER SUMMARY</small><h2>Subtotal</h2><strong>${money(total)}</strong><p>Shipping is not calculated in this preview. Real orders and payments are disabled.</p>${location.origin==='http://127.0.0.1:4173'&&Array.isArray(window.TW_REMOTE_CATALOGUE)?'<a class="cta" href="/checkout-test/">Test checkout ↗</a>':'<button class="cta" onclick="renderCartPage(true)">Review pre-order ↗</button>'}${review?'<p class="previewNotice" role="status">Preview only. Your cart is retained; real checkout and verified payment will be enabled after integration.</p>':''}<a class="cartLink" href="/shop/">Continue shopping ↗</a></aside></div>`:`<div class="emptyCart"><h2>Your cart is empty.</h2><p>Find something built for your space.</p><a class="cta" href="/shop/">Explore the collection ↗</a></div>`;
}
function fitTitle(){
 const h=document.querySelector('h1');
 h.style.fontSize='';
 const ratio=(innerWidth*(innerWidth<=760?.86:.43))/h.offsetWidth;
 if(ratio<1)h.style.fontSize=parseFloat(getComputedStyle(h).fontSize)*ratio+'px';
}
if($('build')){fitTitle();addEventListener('resize',fitTitle);}
if(shop)filter('All');countCart();
if($('cartPage'))renderCartPage();
if($('build')){

const build=$('build'),rig=$('rig'),canvas=$('metal'),ctx=canvas.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
const stages=['Salvage','Restore','Paint','Assemble','Redline'];
const captions=['A worn clutch pressure plate comes off the car. Its next job is keeping time.','Strip the old finish. Clean the steel and bring the diaphragm springs back into view.','A coat of racing red brings the steel housing back to life.','Bolt on the markers, seat the movement and fit the hands.','The Redline clutch clock. Built in Hyderabad from real automotive hardware.'];
const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>(x=clamp(x),x*x*(3-2*x)),tau=Math.PI*2;
const go=p=>window.scrollBy({top:build.getBoundingClientRect().top+p*(build.offsetHeight-rig.parentElement.offsetHeight),behavior:'smooth'});
const steps=stages.map((label,i)=>{let b=document.createElement('button');b.innerHTML='<i></i><b>0'+(i+1)+'</b>'+label;b.onclick=()=>go([0,.29,.52,.8,1][i]);$('steps').append(b);return b});
let seed=43;function rand(){seed=seed*16807%2147483647;return seed/2147483647}
const dust=Array.from({length:7600},()=>[rand()*tau,141+rand()*94,rand()**3*2.1+.35,rand()]);
let c=ctx;const patina=document.createElement('canvas');patina.width=patina.height=1000;
c=patina.getContext('2d');c.setTransform(2,0,0,2,500,500);
ring(222,125,'#523316a1');for(let [a,r,s,t] of dust)disc(Math.cos(a)*r,Math.sin(a)*r,s,t<.45?'#140f0b99':t<.8?'#a4502177':'#ffb77044');c=ctx;
function fill(color){c.fillStyle=color;c.fill()}
function disc(x,y,r,color){c.beginPath();c.arc(x,y,r,0,tau);fill(color)}
function ring(r,h,color){c.beginPath();c.arc(0,0,r,0,tau);c.arc(0,0,h,0,tau,true);fill(color)}
function around(n,fn){for(let i=0;i<n;i++){c.save();c.rotate(i*tau/n);fn(i);c.restore()}}
function path(pts,color){c.beginPath();for(let j=0;j<pts.length;j+=2)c.lineTo(pts[j],pts[j+1]);c.closePath();fill(color)}
function gradient(g,colors){colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g}
function draw(p){
 const scale=canvas.width/610;
 c.setTransform(scale,0,0,scale,canvas.width/2,canvas.height/2);c.clearRect(-305,-305,610,610);
 let clean=ease((p-.07)/.27),paint=ease((p-.35)/.24),fit=ease((p-.59)/.2),spin=-.68*(1-ease(p/.68));
 const tilt=.62*(1-ease(p/.44))+.17*ease((p-.76)/.16);
 c.save();c.translate(0,254);c.scale(1,.09);disc(0,0,245,gradient(c.createRadialGradient(0,0,0,0,0,245),['#000','#0009','#0000']));c.restore();
 c.save();c.scale(Math.cos(tilt),1);c.rotate(spin);
 const chrome=gradient(c.createConicGradient(-spin,0,0),['#353536','#c0bfc2','#48474c','#17171a','#dad9d6','#5c5b5c','#242326','#f3f3f3','#353536']);
 const steel=gradient(c.createLinearGradient(-10,-9,8,11),['#28272b','#e7e6e5','#79797e','#303032','#bdbdbf']);
 for(let z=68;z>=0;z-=4){c.save();c.translate(-z*Math.sin(tilt)*Math.cos(spin),z*Math.sin(tilt)*Math.sin(spin));ring(223,118,z%16?'#161517':chrome);c.restore()}
 disc(0,0,165,'#050507');
 around(20,()=>{path([-23,-152,22,-152,5,-46,-5,-46],gradient(c.createLinearGradient(0,-137,0,-46),['#202126','#85868c','#36373d','#151519','#696a70']));path([-23,-152,-20,-152,-4,-46,-6,-46],'#ffffff4a')});
 function shell(red){
 const gloss=red?gradient(c.createConicGradient(-spin,0,0),['#9c0706','#fb3b31','#7d0000','#ce1814','#510101','#e9271d','#ff5547','#9a0301','#9c0706']):chrome;
 around(12,()=>{path([-53,-206,-46,-237,-29,-249,29,-249,46,-237,53,-206],gloss);path([-29,-249,29,-249,30,-246,-30,-246],'#ffffff66');disc(0,-233,12,'#ffffff66');disc(0,-234,10,'#08080a')});
 ring(222,123,gloss);ring(219,125,gradient(c.createRadialGradient(0,0,125,0,0,219),['#000b','#fff6','#0002','#0001','#fff1','#fff2','#fff8','#0002','#0007','#0002']));
 ring(135,131,'#0005');ring(205,203,'#fff4');
 }
 shell(false);
 if(clean<1){c.save();c.globalAlpha=1-clean;c.drawImage(patina,-250,-250,500,500);c.restore()}
 if(paint){c.save();c.beginPath();c.rect(-280,-265,560,530*paint);c.clip();shell(true);c.restore()}
 around(8,i=>{c.rotate(Math.PI/8);c.translate(0,-184);disc(-2,4,14,'#0009');disc(0,0,12,steel);disc(0,0,7,'#262527');disc(0,0,5,'#080808')});
 if(clean>0&&clean<1){c.save();c.rotate(clean*tau);c.translate(0,-202);c.globalCompositeOperation='lighter';disc(0,0,45,gradient(c.createRadialGradient(0,0,0,0,0,45),['#fff','#ff842066','#fc530000']));for(let i=0;i<45;i++){let u=(clean*8+i*.137)%1,x=-u*(40+i*2),y=u*(i%9-3)*11;path([x,y,x+10,y*.9,x+2,y+1],'#ffb64e')}c.restore()}
 if(paint>0&&paint<1){c.save();c.translate(0,-265+530*paint);for(let [a,r,s,t] of dust.slice(0,600)){let x=Math.cos(a)*r; if(Math.hypot(x,-265+530*paint)>115)disc(x,(t-.5)*45,s*.65,'#ff382b88')}c.restore()}
 if(fit){c.save();c.globalAlpha=fit;disc(0,0,47*fit,chrome);disc(0,0,40*fit,'#25262a');c.restore()}
 around(4,i=>{let f=ease((p-.575-i*.036)/.115);if(!f)return;c.globalAlpha=f;c.translate(0,-174-112*(1-f));c.rotate(-i*tau/4);c.font='bold 69px Arial';c.textAlign='center';c.textBaseline='middle';c.scale(1.1,1);c.shadowColor='#000';c.shadowBlur=9;c.fillStyle='#333';c.fillText(['12','3','6','9'][i],-3,7);c.shadowBlur=0;c.fillStyle=gradient(c.createLinearGradient(0,-34,0,31),['#fff','#abaeb6','#fff']);c.fillText(['12','3','6','9'][i],0,1)});
 function hand(start,angle,length,w,color){let f=ease((p-start)/.126);if(!f)return;c.save();c.globalAlpha=f;c.rotate(angle*f);c.translate(0,-90*(1-f));c.shadowColor='#000';c.shadowBlur=7;path([-w,23,-w*.65,-length,0,-length-10,w*.65,-length,w,23],color);c.restore()}
 hand(.703,-2.23,163,7,'#eee');hand(.742,.06,132,5,'#c7c9cd');hand(.773,-1.15,198,2,'#fff');if(p>.76)disc(0,0,11*ease((p-.76)/.12),steel);c.restore()
}
let scheduled=false,last=-1;
function renderBuild(){
 scheduled=false;const h=rig.parentElement.offsetHeight,p=build.classList.contains("short")?1:clamp(-build.getBoundingClientRect().top/Math.max(1,build.offsetHeight-h));
 const size=Math.min(1550,Math.round(rig.clientWidth*Math.min(2,devicePixelRatio||1)));
 $('steps').style.bottom=Math.max(h*.025,build.getBoundingClientRect().top+1)+'px';if(p===last&&canvas.width===size)return;last=p;if(canvas.width!==size)canvas.width=canvas.height=size;
 const active=p<.15?0:p<.35?1:p<.58?2:p<.9?3:4;
 $('caption').textContent=captions[active];$('phase').textContent='0'+(active+1)+' / 05   —   '+stages[active];
 steps.forEach((b,i)=>{b.setAttribute('aria-current',i===active);b.style.setProperty('--fill',100*clamp((p-[0,.15,.35,.58,.9][i])/[.15,.2,.23,.32,.1][i])+'%')});
 const finish=ease((p-.895)/.084);canvas.style.opacity=1-finish;$('scene').style.opacity=finish;
 $('hint').innerHTML=active===4?'Next: desk lamp ↓':'<span>↓</span>Scroll to build';
 
 if(finish<1)draw(p)
}
function queueBuild(){if(!scheduled){scheduled=true;requestAnimationFrame(renderBuild)}}
function setupBuild(){build.classList.toggle('short',reduce.matches||!ctx||!ctx.createConicGradient);last=-1;queueBuild()}
addEventListener('scroll',queueBuild,{passive:true});addEventListener('resize',queueBuild);reduce.addEventListener('change',setupBuild);setupBuild();

;(()=>{
const root=$('lampBuild'),stage=root.firstElementChild,cv=$('forge'),g=cv.getContext('2d');
const labels=['Spanner','Anchor','Piston','Wire','Ignite'],copy=[
'A steel spanner takes on a second shift. Scroll to turn it into a desk lamp.',
'The ring end locks onto a toothed gear. The handle becomes the upright.',
'A hollow piston pivots into the open jaw, ready to hold the light.',
'The cable runs up the spine. A recessed LED slips into the piston.',
'The workshop goes quiet. One last light stays on.'];
const stops=[0,.19,.41,.63,.82,1],keys=labels.map((name,i)=>{
let b=document.createElement('button');b.innerHTML='<b>0'+(i+1)+'</b>'+name;
b.onclick=()=>window.scrollBy({top:root.getBoundingClientRect().top+[0,.35,.59,.795,1][i]*(root.offsetHeight-stage.offsetHeight),behavior:'smooth'});
$('lampSteps').append(b);return b});
const grad=(x,y,X,Y,list)=>gradient(g.createLinearGradient(x,y,X,Y),list);
const metal=['#212833','#b4c3cc','#f8f5e9','#9eacb5','#58626b','#232933','#99a8b1','#f9fbff','#626972','#121621'];
const steel=(x,w)=>grad(x,0,x+w,0,metal);
function paint(col){g.fillStyle=col;g.fill()}
function oval(x,y,w,h,col){g.beginPath();g.ellipse(x,y,w,h,0,0,tau);paint(col)}
function rect(x,y,w,h,r,col){g.beginPath();g.roundRect(x,y,w,h,r);paint(col)}
function bolt(x,y,r){oval(x,y,r+2,r+2,'#090b0e');oval(x,y,r,r,steel(x-r,2*r));g.beginPath();for(let i=0;i<6;i++)g.lineTo(x+.54*r*Math.cos(i*tau/6),y+.54*r*Math.sin(i*tau/6));paint('#141619')}
function halo(x,y,r,colors){oval(x,y,r,r,gradient(g.createRadialGradient(x,y,0,x,y,r),colors))}
const body=new Path2D('M -21 118 Q -21 100 -17 84 L -17 -103 Q -17 -122 -34 -137 C -62 -158 -62 -207 -24 -227 L -24 -174 L 0 -158 L 24 -174 L 24 -227 C 62 -207 62 -160 34 -137 Q 17 -123 17 -103 L 17 84 Q 17 100 21 118 C 84 145 57 228 0 228 C -57 228 -84 145 -21 118 Z');
for(let i=0;i<24;i++){let a=i*tau/24,r=i%2?28:34;body[i?'lineTo':'moveTo'](r*Math.cos(a),171+r*Math.sin(a))}body.closePath();
function drawLamp(p){
const mount=ease((p-.1)/.29),head=ease((p-.39)/.23),wire=ease((p-.59)/.2),led=ease((p-.67)/.14),on=ease((p-.81)/.15);
const S=cv.width/640;g.setTransform(S,0,0,S,cv.width/2,cv.height/2);g.clearRect(-320,-320,640,640);
stage.style.setProperty('--lit',on);
g.save();g.globalAlpha=.55*(1-on);
for(let i=0;i<120;i++){g.rotate(tau/120);g.fillStyle=i%10?'#c2d7ea55':'#ffbd6ccc';g.fillRect(-.6,-285,1.2,i%10?4:13)}
g.strokeStyle='#c9ddff20';g.lineWidth=1;g.beginPath();g.arc(0,0,261,.1,6.18);g.stroke();g.restore();
g.save();g.translate(-30,252);g.scale(1,.15);halo(0,0,206,['#000','#0009','#0000']);g.restore();
g.translate(-48*mount,-10*mount);
if(mount){
g.save();g.globalAlpha=mount;g.translate(0,224+108*(1-mount));
for(let j=26;j>=0;j-=2){
g.save();g.translate(0,j);g.scale(1,.29);g.rotate(mount*1.5);
g.beginPath();for(let i=0;i<128;i++){let a=i*tau/128,r=i%4<2?126:115;g.lineTo(r*Math.cos(a),r*Math.sin(a))}g.closePath();paint(j?steel(-127,254):grad(-80,-90,100,120,['#15171a','#979797','#393d42','#15171a']));
g.restore()}
oval(0,0,96,27,'#101218');oval(0,-2,92,26,steel(-92,184));oval(0,-4,84,24,'#242932');for(let x of [-73,73])bolt(x,8,6);
g.restore()}
g.save();g.rotate(-.72*(1-mount));g.scale(1.09-.09*mount,1.09-.09*mount);
for(let i=9;i>=0;i--){g.save();g.translate(-i,i*.36);g.fillStyle=i?grad(0,-227,0,228,metal):grad(-54,0,56,0,['#303843','#aebcc5','#f2f4f2','#8b979e','#535e66','#dae0de','#575f66']);g.fill(body,'evenodd');g.restore()}
g.strokeStyle='#ffffff88';g.lineWidth=1.4;g.stroke(body);
rect(-12,-115,24,222,11,'#d0d7d9');rect(-12,-117,24,222,11,grad(-12,0,12,0,['#252d34','#64717a','#a1abb1','#606974']));
g.save();g.rotate(-Math.PI/2);g.textAlign='center';g.font='bold 12px monospace';g.fillStyle='#333942';g.fillText('THROTTLE  //  24',6,4);g.restore();
if(mount){g.globalAlpha=mount;bolt(0,171,31*mount)}g.restore();
if(wire){g.save();g.beginPath();g.moveTo(-118,249);g.bezierCurveTo(-270,240,-89,165,-50,116);g.bezierCurveTo(-12,68,-81,-114,14,-165);g.setLineDash([680*wire,900]);g.lineWidth=9;g.strokeStyle='#08090c';g.stroke();g.translate(-2,0);g.lineWidth=1.4;g.strokeStyle='#818a94';g.stroke();g.restore()}
if(!head)return;
g.save();g.globalAlpha=head;g.translate(0,-166);g.rotate(.38*head);g.translate(82+228*(1-head),-13-98*(1-head));
if(on){
g.save();g.translate(0,50);g.beginPath();g.moveTo(-60,0);g.lineTo(-153,400);g.lineTo(221,400);g.lineTo(60,0);g.closePath();g.clip();g.globalAlpha=on*.35;halo(0,0,385,['#fff9d9','#ffbb5766','#ffad3700']);g.restore()}
rect(-85,-71,170,136,13,steel(-85,170));
oval(0,-70,84,23,grad(-84,0,84,0,['#20252a','#d2d6d8','#43464b']));oval(0,-71,72,17,'#373d42');
for(let y of [-65,-52,-39]){g.beginPath();g.ellipse(0,y,84,20,0,0,Math.PI);g.strokeStyle='#080a0c';g.lineWidth=7;g.stroke();g.lineWidth=1.2;g.strokeStyle='#dde0e0';g.stroke()}
for(let j=0;j<64;j++)rect(-84,-10+j,168,.45,0,'#00000022');
bolt(45,14,14);oval(0,61,85,29,steel(-85,170));oval(0,62,77,24,'#08090b');oval(0,64,69,20,'#363330');
if(led){g.save();g.globalAlpha=led;g.translate(0,115*(1-led));oval(0,63,62,17,'#131414');oval(0,67,58,16,'#c7c2aa');g.restore()}
if(on){g.globalAlpha=on;g.globalCompositeOperation='lighter';halo(0,68,153,['#ffcf7a','#fa821055','#ef720000']);oval(0,67,58,16,'#fff6cf')}
g.restore();
if(head>.8)bolt(-3,-165,19*ease((head-.8)/.2));
if(on){g.save();g.globalAlpha=on;g.globalCompositeOperation='lighter';g.translate(-50,242);g.scale(1,.2);halo(0,0,212,['#ffb95188','#fc851500']);g.restore()}
}
let queued=false,prev=-1,phase=-1;
function frame(){
queued=false;let p=reduce.matches?1:clamp(-root.getBoundingClientRect().top/Math.max(1,root.offsetHeight-stage.offsetHeight));
let width=Math.round(Math.min(1550,cv.clientWidth*Math.min(devicePixelRatio||1,2)));if(p===prev&&width===cv.width)return;prev=p;
if(cv.width!==width)cv.height=cv.width=width;
let i=stops.slice(1,5).filter(v=>v<=p).length;
if(i!==phase){phase=i;$('lampPhase').textContent='0'+(i+1)+' / 05  —  '+labels[i];$('lampCaption').textContent=copy[i]}
keys.forEach((b,k)=>{b.setAttribute('aria-current',k===i);b.style.setProperty('--progress',clamp((p-stops[k])/(stops[k+1]-stops[k]))*100+'%')});
drawLamp(p)}
function next(){if(!queued){queued=true;requestAnimationFrame(frame)}}
function start(){root.classList.toggle('still',reduce.matches);prev=-1;next()}
addEventListener('scroll',next,{passive:true});addEventListener('resize',next);reduce.addEventListener('change',start);start()
})();
}
