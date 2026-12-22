(()=>{
 const host=document.getElementById('bikeJourney');if(!host)return;
 const stage=host.querySelector('.biker-intro'),backdrop=host.querySelector('.biker-backdrop'),camera=host.querySelector('.wheel-camera'),img=camera.querySelector('img'),spin=camera.querySelector('canvas'),handoff=host.querySelector('.wheel-handoff'),copy=host.querySelector('.biker-copy'),bottom=host.querySelector('.biker-bottom'),status=host.querySelector('.journey-status'),clock=document.getElementById('metal'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const c=spin.getContext('2d'),h=handoff.getContext('2d');if(!c||!h)return;
 const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x)},lerp=(a,b,t)=>a+(b-a)*t,tau=Math.PI*2;
 const src={x:1473,y:593,rx:139,ry:199,w:1672,h:941};let raf=0,ready=false;
 function size(canvas,w,height){const d=Math.min(2,devicePixelRatio||1);const W=Math.round(w*d),H=Math.round(height*d);if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}return d}
 function setup(){if(reduce.matches){host.classList.remove('journey-enabled');host.style.removeProperty('--journey-height');camera.style.transform='';camera.style.opacity='';copy.style.opacity='';copy.style.transform='';bottom.style.opacity='';c.clearRect(0,0,spin.width,spin.height);h.clearRect(0,0,handoff.width,handoff.height);return}
  host.classList.add('journey-enabled');host.style.setProperty('--journey-height',Math.round(stage.offsetHeight+innerHeight*1.12)+'px');schedule()}
 function draw(){raf=0;if(!ready||reduce.matches)return;const w=backdrop.clientWidth,H=backdrop.clientHeight;if(!w||!H)return;
  const max=Math.max(1,host.offsetHeight-stage.offsetHeight),p=clamp(-host.getBoundingClientRect().top/max),mobile=innerWidth<=760,iw=img.naturalWidth||src.w,ih=img.naturalHeight||src.h,sx=iw/src.w,sy=ih/src.h;
  const scale=Math.max(w/iw,H/ih),px=mobile?.74:.63,ox=(w-iw*scale)*px,oy=(H-ih*scale)*.5;
  const x=ox+src.x*sx*scale,y=oy+src.y*sy*scale,rx=src.rx*sx*scale,ry=src.ry*sy*scale;
  const t=ease((p-.03)/.54),tx=w*(mobile?.5:.72),ty=H*(mobile?.50:.45);
  const targetR=Math.min(mobile?w*.43:w*.22,H*.44),z=Math.max(1,Math.min(3.4,targetR/Math.max(1,ry))),zoom=lerp(1,z,t);
  const dx=lerp(x,tx,t)-x*zoom,dy=lerp(y,ty,t)-y*zoom;
  camera.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')';
  const morph=ease((p-.53)/.31);camera.style.opacity=String(1-morph);
  const textFade=ease((p-.05)/.32);copy.style.opacity=String(1-textFade);copy.style.transform='translateY('+(-22*textFade)+'px)';bottom.style.opacity=String(1-textFade);
  host.style.setProperty('--journey-progress',(p*100).toFixed(1)+'%');host.style.setProperty('--journey-status-opacity',String(ease((p-.10)/.16)*(1-ease((p-.86)/.14))));
  const step=p<.38?0:p<.68?1:2,labels=['THE MACHINE','REAR WHEEL / ROTATION','THE REDLINE BUILD'];
  status.querySelector('span').textContent='0'+(step+1)+' / 03';status.querySelector('b').textContent=labels[step];
  const d=size(spin,w,H);c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,H);
  const a=ease(p/.18)*(1-morph),rotation=p*tau*2.4;
  if(a>.001){
   c.save();c.translate(x,y);c.scale(rx,ry);c.beginPath();c.arc(0,0,.91,0,tau);c.clip();
   // A rotating crop of the tyre and spokes, progressively blended only inside its oval.
   c.globalAlpha=a*.82;c.rotate(rotation);
   c.drawImage(img,(src.x-src.rx)*sx,(src.y-src.ry)*sy,src.rx*2*sx,src.ry*2*sy,-1,-1,2,2);
   c.globalAlpha=a*.55;
   for(let i=0;i<36;i++){c.save();c.rotate(i*tau/36);c.strokeStyle=i%3===0?'#9f9fa188':'#38383d90';c.lineWidth=.017;c.beginPath();c.moveTo(.77,0);c.lineTo(.89,.03);c.stroke();c.restore()}
   c.restore();
  }
  const dh=size(handoff,w,H);h.setTransform(dh,0,0,dh,0,0);h.clearRect(0,0,w,H);
  if(morph>.001){
   const centerX=lerp(x*zoom+dx,tx,morph),centerY=lerp(y*zoom+dy,ty,morph),r=lerp(Math.max(rx,ry)*zoom,targetR,morph);
   // Preserve the circular silhouette during the transfer, then use the actual first clutch canvas frame.
   h.save();h.globalAlpha=morph;h.translate(centerX,centerY);
   const grad=h.createRadialGradient(0,0,r*.1,0,0,r);grad.addColorStop(0,'#43474a');grad.addColorStop(.65,'#121418');grad.addColorStop(.88,'#a3a5a5');grad.addColorStop(1,'#111214');
   h.beginPath();h.arc(0,0,r,0,tau);h.fillStyle=grad;h.fill();
   h.globalAlpha=morph*(1-ease((p-.64)/.20));h.rotate(rotation);
   for(let i=0;i<14;i++){h.rotate(tau/14);h.strokeStyle='#8d9398';h.lineWidth=Math.max(1,r*.012);h.beginPath();h.moveTo(r*.52,0);h.lineTo(r*.83,0);h.stroke()}
   h.restore();
   if(clock&&clock.width>0&&clock.height>0){const blend=ease((p-.62)/.28);h.save();h.globalAlpha=blend;const dim=r*2.55;h.drawImage(clock,tx-dim/2,ty-dim/2,dim,dim);h.restore()}
  }
 }
 function schedule(){if(!raf)raf=requestAnimationFrame(draw)}
 function boot(){ready=true;setup();schedule()}
 if(img.complete&&img.naturalWidth)boot();else img.addEventListener('load',boot,{once:true});
 addEventListener('scroll',schedule,{passive:true});addEventListener('resize',setup);reduce.addEventListener('change',setup)
})();