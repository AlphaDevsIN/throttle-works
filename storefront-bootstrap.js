(()=>{'use strict';const tag=document.currentScript, scripts=(tag?.dataset.scripts||'').split(',').filter(Boolean);
const status=document.getElementById('catalogue-status');const say=t=>{if(status)status.textContent=t};
async function load(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.body.append(s)})}
(async()=>{window.TW_REMOTE_CATALOGUE=[];window.TW_CATALOGUE_READY=false;window.TW_CATALOGUE_ERROR=false;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
try{say('Loading collection…');const res=await fetch('/api/production-payments?route=catalogue',{cache:'no-store',signal:controller.signal});if(!res.ok)throw Error('unavailable');window.TW_REMOTE_CATALOGUE=TWStore.normalize(await res.json());window.TW_CATALOGUE_READY=true;say(window.TW_REMOTE_CATALOGUE.length?'Available for enquiry':'No products currently available.');}
catch{window.TW_CATALOGUE_ERROR=true;say('The collection is temporarily unavailable. Please refresh to try again.')}finally{clearTimeout(timer)}
try{for(const src of scripts)await load(src)}catch{say('Could not load the store. Please refresh.')}
})()
})();