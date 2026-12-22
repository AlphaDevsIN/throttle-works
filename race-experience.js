(()=>{const hud=document.querySelector('.lap-hud'),value=hud?.querySelector('.lap-value'),mobile=document.querySelector('.lap-mobile'),reduce=matchMedia('(prefers-reduced-motion: reduce)');let frame=0;function draw(){frame=0;const span=Math.max(1,document.documentElement.scrollHeight-innerHeight),p=Math.max(0,Math.min(100,Math.round(scrollY/span*100)));if(hud)hud.style.setProperty('--lap',p);if(value)value.textContent=p;if(mobile)mobile.style.setProperty('--lap-mobile',p/100)}function schedule(){if(!frame)frame=requestAnimationFrame(draw)}addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule);schedule();const sections=document.querySelectorAll('[data-track-transition]');if(!reduce.matches&&'IntersectionObserver'in window){document.documentElement.classList.add('race-motion');const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){e.target.classList.add('track-inview');observer.unobserve(e.target)}},{threshold:.15});sections.forEach(el=>observer.observe(el))}})();
;(()=>{const header=document.querySelector('body > header');if(!header)return;
 let last=Math.max(0,scrollY),acc=0,queued=false;
 function show(){header.classList.remove('nav-hidden')}
 function frame(){queued=false;const y=Math.max(0,scrollY),delta=y-last;last=y;header.classList.toggle('nav-scrolled',y>35);
  if(y<75||header.querySelector('nav.open')||header.contains(document.activeElement)){acc=0;show();return}
  if(!delta)return;if(Math.sign(delta)!==Math.sign(acc))acc=0;acc+=delta;
  if(acc>18){header.classList.add('nav-hidden');acc=0}
  else if(acc< -10){show();acc=0}
 }
 function handle(){if(!queued){queued=true;requestAnimationFrame(frame)}}
 header.addEventListener('focusin',show);addEventListener('scroll',handle,{passive:true});frame()
})();