'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {answerProductEnquiry}=require('./product-enquiry.cjs');
const {applyIntent,SYNTHETIC_MESSAGE}=require('./ai-intent.cjs');
const raw=require('../server/demo-catalogue.json');
const catalogue={ok:true,previewOnly:true,products:raw.map(p=>({id:String(p.id),name:p.name,category:p.category,previewOnly:true,priceConfirmed:false,orderable:false}))};
const cached=(intent)=>({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify({intent})}]}]});
const p=(scenario,result)=>({scenario,...result});
async function fixture(file,context={}){
 const workflow=require('./'+file);
 const out=await vm.runInNewContext('(async()=>{'+workflow.nodes.find(n=>n.type==='n8n-nodes-base.code').parameters.jsCode+'})()',context);
 return out.map(x=>x.json);
}
async function build(){
 const stages=[
 {name:'Product Enquiry',tag:'CATALOGUE',subtitle:'Grounded product recommendations',file:'throttle-works-step1-product-enquiry.json',proof:'8 scenarios passed in isolated n8n',nodes:['Customer message','Catalogue lookup','Grounded reply'],rows:['Suggest a wall clock','Do you have a lamp?','Show me sculpture','What is the price?','Track my order','STOP','Do you sell helmets?','Hello'].map(q=>p(q,answerProductEnquiry(q,catalogue)))},
 {name:'Gemini Intent',tag:'AI CLASSIFIER',subtitle:'Understand multilingual enquiries',file:'throttle-works-step2-gemini-private.json',proof:'Real private Gemini model request passed earlier',nodes:['Fictional message','Gemini intent','Verified catalogue reply'],rows:[p(SYNTHETIC_MESSAGE,applyIntent(SYNTHETIC_MESSAGE,cached('lighting'),catalogue)),p('STOP',applyIntent('STOP',cached('lighting'),catalogue)),p('What is price?',applyIntent('What is price?',cached('lighting'),catalogue))],note:'This review replays a fixture response; no model call or credits are used.'},
 {name:'Order Tracking',tag:'AUTHENTICATION',subtitle:'Check ownership before showing status',file:'throttle-works-step3-order-status-private.json',proof:'8 private n8n scenarios and Atlas read-only smoke passed',nodes:['Order lookup request','Verify signed claim','Minimal status'],rows:await fixture('throttle-works-step3-order-status-private.json',{require:()=>crypto,Buffer})},
 {name:'Order Updates',tag:'TRANSACTIONS',subtitle:'Confirm, ship and deliver safely',file:'throttle-works-step4-notifications-private.json',proof:'3 permitted previews; 10 suppressed in n8n',nodes:['Verified order event','Consent + dedupe','Notification preview'],rows:await fixture('throttle-works-step4-notifications-private.json')},
 {name:'Human Handover',tag:'SUPPORT',subtitle:'Queue refunds, complaints and support',file:'throttle-works-step5-support-private.json',proof:'7 test tickets; Atlas persistence and cleanup passed',nodes:['Support enquiry','Route and verify','Queue for staff'],rows:await fixture('throttle-works-step5-support-private.json')}
 ];
 const html=fs.readFileSync(path.join(__dirname,'review-template.html'),'utf8').replace('/*__DATA__*/',JSON.stringify(stages).replace(/</g,'\\u003c'));
 fs.writeFileSync(path.join(__dirname,'throttle-works-automation-review.html'),html);
 console.log('AUTOMATION_REVIEW_READY stages='+stages.length+' cases='+stages.reduce((n,s)=>n+s.rows.length,0));
}
build().catch(e=>{console.error(e.message);process.exitCode=1});
