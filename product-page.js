(()=>{if(typeof PRODUCTS==='undefined')return;const get=id=>document.getElementById(id),query=new URLSearchParams(location.search),raw=query.get('id'),id=raw===null?1:Number(raw),p=Number.isInteger(id)?product(id):null;
 const shell=get('product-content'),missing=get('product-missing');if(!p){shell.hidden=true;missing.hidden=false;document.title='Build not found | Throttle Works';return}
 document.title=p.name+' | Throttle Works';let quantity=1,index=p.id===1&&p.gallery.length>1?1:0;
 const spec={
  1:[['Core material','Steel clutch pressure plate'],['Finish','Multi-coat gloss racing red / matte black'],['Movement','Silent sweep quartz']],
  2:[['Core material','Clutch pressure plate'],['Finish','Metallic cobalt powder coat / tricolor accents']],
  3:[['Core material','Polished stainless-steel exhaust headers'],['Assembly','TIG-welded antler geometry'],['Mounting','Heavy-duty chain']],
  4:[['Core material','Drive chains, gears, hardened steel'],['Assembly','Hand-welded']],
  5:[['Core material','Clutch pressure plate'],['Finish','Matte obsidian powder coat'],['Accent','Racing red second hand']],
  6:[['Core material','Forged connecting rod, piston base, spark plugs'],['Movement','Quartz dial']],
  7:[['Core material','Machined forged aluminium piston, connecting rod, gear base'],['Light','Warm LED']],
  8:[['Artwork','Technical Formula 1 blueprint print'],['Presentation','Framed art']]
 };
 function mk(tag,txt){const el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;return el}
 get('product-category').textContent='Throttle Works / '+p.category+' / Demo catalogue';get('productTitle').textContent=p.name;get('product-price').textContent=money(p.price);get('product-desc').textContent=p.desc;get('product-spec-id').textContent='BUILD '+String(p.id).padStart(2,'0');
 const specs=[['Category',p.category],...(spec[id]||[]),['Dimensions','To be confirmed'],['Production','To be confirmed · preview catalogue']];
 specs.forEach(([k,v])=>{const row=mk('div');row.append(mk('dt',k),mk('dd',v));get('product-spec-list').append(row)});
 const gallery=get('product-thumbs'),main=get('product-image'),count=get('product-gallery-count');const photos=p.gallery.length?p.gallery:[p.img];
 const select=i=>{index=i;main.src=photos[i];main.alt=p.name+' – image '+(i+1);count.textContent=String(i+1).padStart(2,'0')+' / '+String(photos.length).padStart(2,'0');Array.from(gallery.children).forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)))};
 photos.forEach((src,i)=>{const b=mk('button');b.type='button';b.setAttribute('aria-label','Select product image '+(i+1));const img=mk('img');img.src=src;img.alt='';img.loading='lazy';b.append(img);b.addEventListener('click',()=>select(i));gallery.append(b)});select(index);
 get('product-main').addEventListener('click',()=>{show('<img class="product-zoom-image" id="product-zoom"><span class="product-zoom-hint">Close to return to the gallery</span>');const zoom=get('product-zoom');zoom.src=photos[index];zoom.alt=p.name+' – enlarged image'});
 function update(){get('product-qty').textContent=String(quantity);get('product-total').textContent=money(p.price*quantity);get('product-minus').disabled=quantity<=1;get('product-plus').disabled=quantity>=99}
 get('product-minus').addEventListener('click',()=>{quantity=Math.max(1,quantity-1);update()});get('product-plus').addEventListener('click',()=>{quantity=Math.min(99,quantity+1);update()});get('product-add').addEventListener('click',()=>change(p.id,quantity));update();
 const related=[...PRODUCTS.filter(x=>x.id!==id&&x.category===p.category),...PRODUCTS.filter(x=>x.id!==id&&x.category!==p.category)].slice(0,3);for(const q of related){const a=mk('a');a.href='/product/?id='+q.id;const img=mk('img');img.src=q.img;img.alt=q.name;img.loading='lazy';a.append(img,mk('h3',q.name),mk('p',money(q.price)));get('product-related-grid').append(a)}
})();