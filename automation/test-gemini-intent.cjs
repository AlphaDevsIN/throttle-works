'use strict';
const {SYNTHETIC_MESSAGE,GEMINI_URL,MODEL,buildIntentRequest,parseIntentResponse,applyIntent}=require('./ai-intent.cjs');
async function main(){
 if(process.argv[2]!=='--confirm-synthetic-free-tier'||process.env.VERCEL_ENV==='production'||!process.env.TW_GEMINI_TEST_KEY)throw Error('private staging confirmation and key required');
 const cat=await fetch('http://127.0.0.1:4173/api/catalogue?demo=1',{signal:AbortSignal.timeout(12000),redirect:'error'});if(!cat.ok)throw Error('catalogue unavailable');const catalogue=await cat.json();
 if(catalogue.previewOnly!==true||catalogue.ok!==true)throw Error('staging catalogue required');
 const result=await fetch(GEMINI_URL,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.TW_GEMINI_TEST_KEY,'Api-Revision':'2026-05-20'},body:JSON.stringify(buildIntentRequest(SYNTHETIC_MESSAGE)),signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!result.ok){console.log('GEMINI_TEST_FAILED HTTP_'+result.status);process.exitCode=1;return;}
 const data=await result.json(),intent=parseIntentResponse(data);
 const reply=applyIntent(SYNTHETIC_MESSAGE,data,catalogue);if(intent!=='lighting'||!reply.modelUsed||reply.sendAllowed!==false||reply.previewOnly!==true||reply.intent!=='recommendation')throw Error('intent validation failed');
 console.log('GEMINI_INTENT_TEST_PASS model='+MODEL+' intent='+intent+' previewOnly=true sendAllowed=false');console.log(reply.reply);
}
main().catch(()=>{console.log('GEMINI_INTENT_TEST_FAILED: safe local/provider validation failed; no secrets shown');process.exitCode=1});