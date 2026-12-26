(()=>{'use strict';
const hud=document.querySelector('.lap-hud'),dial=hud?.querySelector('.lap-dial'),mobile=document.querySelector('.lap-mobile'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
const center=64,radians=n=>(140+2.6*n)*Math.PI/180;
const point=(radius,n)=>[center+Math.cos(radians(n))*radius,center+Math.sin(radians(n))*radius].map(x=>x.toFixed(2));
const arc=(radius,a,b)=>'M '+point(radius,a).join(' ')+' A '+radius+' '+radius+' 0 '+(b-a>180/2.6?1:0)+' 1 '+point(radius,b).join(' ');
let needle,value,frame=0;
if(dial){
 const segments=[[0,55,'#38d981'],[55,78,'#ffc344'],[78,100,'#ff493f']];
 const ticks=Array.from({length:21},(_,i)=>{const n=i*5,major=i%2===0,[x1,y1]=point(major?43:47,n),[x2,y2]=point(50,n);return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+(major?'#e7e7e7':'#7e8791')+'" stroke-width="'+(major?1.4:.65)+'"/>'}).join('');
 const numbers=Array.from({length:11},(_,i)=>{const n=i*10,[x,y]=point(34,n);return '<text x="'+x+'" y="'+y+'" text-anchor="middle" dominant-baseline="central" fill="#d1d5d9" font-family="Arial,sans-serif" font-size="7.4" font-weight="700">'+n+'</text>'}).join('');
 dial.innerHTML='<svg viewBox="0 0 128 128" class="lap-speedometer" aria-hidden="true" focusable="false"><defs><radialGradient id="lap-face"><stop offset="0" stop-color="#252b33"/><stop offset="1" stop-color="#0c1016"/></radialGradient><linearGradient id="lap-rim" x2="1" y2="1"><stop stop-color="#747d88"/><stop offset=".45" stop-color="#20252d"/><stop offset="1" stop-color="#59616a"/></linearGradient></defs><circle cx="64" cy="64" r="61" fill="#0a0c0f" stroke="#08090b" stroke-width="3"/><circle cx="64" cy="64" r="58" fill="url(#lap-face)" stroke="url(#lap-rim)" stroke-width="2.5"/><path d="'+arc(54,0,100)+'" fill="none" stroke="#333942" stroke-width="6"/>'+segments.map(([a,b,c])=>'<path d="'+arc(54,a+.6,b-.6)+'" fill="none" stroke="'+c+'" stroke-width="4" stroke-linecap="round"/>').join('')+ticks+numbers+'<text x="64" y="49" text-anchor="middle" fill="#aab1ba" font-family="Arial,sans-serif" font-size="6" font-weight="700" letter-spacing="1.3">LAP</text><g class="lap-needle" transform="rotate(140 64 64)"><path d="M 53 63 L 108 64 L 53 65 Z" fill="#ff5547"/><path d="M 60 64 L 99 64" stroke="#ffd7cc" stroke-width=".75"/></g><circle cx="64" cy="64" r="5" fill="#141920" stroke="#a5a9ad" stroke-width="1.2"/><circle cx="64" cy="64" r="2.2" fill="#e5e8eb"/><rect x="38" y="92" width="52" height="20" rx="4" fill="#070b10" stroke="#303740"/><text class="lap-value" x="64" y="101.5" dy=".33em" text-anchor="middle" fill="#f4f6f9" font-family="Arial,sans-serif" font-size="13" font-weight="800">0%</text><path d="M 42 117 H 86" stroke="#414950" stroke-width=".9"/><path d="M 53 117 H 75" stroke="#d7352b" stroke-width="1.8"/></svg>';
 needle=dial.querySelector('.lap-needle');value=dial.querySelector('.lap-value');
}
function draw(){frame=0;const span=Math.max(1,document.documentElement.scrollHeight-innerHeight),p=Math.max(0,Math.min(100,Math.round(scrollY/span*100)));if(needle)needle.setAttribute('transform','rotate('+(140+2.6*p)+' 64 64)');if(value)value.textContent=p+'%';if(mobile)mobile.style.setProperty('--lap-mobile',p/100)}
function schedule(){if(!frame)frame=requestAnimationFrame(draw)}addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule);if('ResizeObserver'in window){const resize=new ResizeObserver(schedule);resize.observe(document.body)}schedule();
const sections=document.querySelectorAll('[data-track-transition]');if(!reduce.matches&&'IntersectionObserver'in window){document.documentElement.classList.add('race-motion');const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){e.target.classList.add('track-inview');observer.unobserve(e.target)}},{threshold:.15});sections.forEach(el=>observer.observe(el))}})();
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