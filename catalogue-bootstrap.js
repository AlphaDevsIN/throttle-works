(function(){
 'use strict';
 const imageOK=s=>typeof s==='string'&&/^\/images\/[A-Za-z0-9_.-]+$/.test(s);
 function normalize(payload){
  if(!payload||payload.ok!==true||payload.previewOnly!==true||!Array.isArray(payload.products)||!payload.products.length||payload.products.length>100)throw Error('invalid preview catalogue');
  const ids=new Set();
  return payload.products.map(p=>{
   if(!p||p.previewOnly!==true||p.orderable!==false||p.priceConfirmed!==false||p.currency!=='INR'||!/^\d{1,9}$/.test(p.id)||
     !Number.isSafeInteger(p.pricePaise)||p.pricePaise<0||p.pricePaise>1000000000||
     typeof p.name!=='string'||!p.name.trim()||p.name.length>180||typeof p.category!=='string'||!p.category.trim()||p.category.length>80||
     typeof p.description!=='string'||p.description.length>4000||!Array.isArray(p.images)||!p.images.length||p.images.length>12||!p.images.every(imageOK))throw Error('invalid product');
   const id=Number(p.id);if(id<1||ids.has(id))throw Error('invalid or duplicate id');ids.add(id);
   return {id,name:p.name,category:p.category,price:p.pricePaise/100,img:p.images[0],gallery:p.images.slice(),desc:p.description,previewOnly:true,orderable:false};
  });
 }
 if(typeof module==='object'&&module.exports){module.exports={normalize};return;}
 const tag=document.currentScript, scripts=(tag?.dataset.scripts||'').split(',').filter(Boolean);
 const status=document.getElementById('catalogue-status');
 function setStatus(text){if(status)status.textContent=text;}
 async function loadScript(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.body.append(s);});}
 async function start(){
  setStatus('Loading staging catalogue…');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
  try{
   const res=await fetch('/api/catalogue?demo=1',{cache:'no-store',signal:controller.signal});
   if(!res.ok)throw Error('unavailable');
   window.TW_REMOTE_CATALOGUE=normalize(await res.json());
   setStatus('Database demo catalogue · prices unconfirmed · checkout disabled');
  }catch{
   setStatus('Offline demo catalogue · prices unconfirmed · checkout disabled');
  }finally{clearTimeout(timer);}
  try{for(const src of scripts)await loadScript(src);}
  catch{setStatus('Store preview could not load. Refresh to try again.');}
 }
 start();
})();