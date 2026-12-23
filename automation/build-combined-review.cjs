'use strict';
const fs=require('node:fs'),path=require('node:path');
const load=name=>require('./'+name);
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/^module\.exports=.*;\s*$/m,'');
const catalogue={ok:true,previewOnly:true,products:require('../server/demo-catalogue.json').map(p=>({id:String(p.id),name:p.name,category:p.category,previewOnly:true,priceConfirmed:false,orderable:false}))};
const product=read('product-enquiry.cjs');
const ai=product+'\n'+read('ai-intent.cjs').replace(/^const \{answerProductEnquiry\}=require\(.*\);\s*$/m,'');
const code=(name,x,y,jsCode)=>({id:name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),name,type:'n8n-nodes-base.code',typeVersion:2,position:[x,y],parameters:{jsCode}});
const trigger={id:'private-review-manual',name:'Manual review ONLY',type:'n8n-nodes-base.manualTrigger',typeVersion:1,position:[0,360],parameters:{}};
const stages=[
 ['01 Fictional catalogue messages','01 Catalogue-grounded recommendations',0,"return [{json:{messages:['Suggest a wall clock','Show me a lamp','What is price?','STOP'],catalogue:"+JSON.stringify(catalogue)+"}}];",product+"\nconst x=$input.first().json;return x.messages.map(message=>({json:{message,...answerProductEnquiry(message,x.catalogue)}}));"],
 ['02 Replay approved Gemini intent','02 Validate AI and ground response',180,"return [{json:{message:"+JSON.stringify(require('./ai-intent.cjs').SYNTHETIC_MESSAGE)+",catalogue:"+JSON.stringify(catalogue)+",response:{status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'{\"intent\":\"lighting\"}'}]}]}}}];",ai+"\nconst x=$input.first().json;return [{json:{...applyIntent(x.message,x.response,x.catalogue),modelCall:false}}];"],
 ['03 Signed fictional order fixtures','03 Verify ownership and order status',360,"return [{json:{mode:'synthetic_signed_fixture',sendAllowed:false}}];",load('throttle-works-step3-order-status-private.json').nodes[1].parameters.jsCode],
 ['04 Fictional order audit and payment events','04 Verify consent and preview updates',540,"return [{json:{mode:'synthetic_verified_events',sendAllowed:false}}];",load('throttle-works-step4-notifications-private.json').nodes[1].parameters.jsCode],
 ['05 Fictional support enquiries','05 Route and queue human handover',720,"return [{json:{mode:'synthetic_support_requests',sendAllowed:false}}];",load('throttle-works-step5-support-private.json').nodes[1].parameters.jsCode]
];
const nodes=[trigger],connections={[trigger.name]:{main:[[]]}};
for(const [a,b,y,first,second] of stages){nodes.push(code(a,290,y,first),code(b,610,y,second));connections[trigger.name].main[0].push({node:a,type:'main',index:0});connections[a]={main:[[{node:b,type:'main',index:0}]]};}
const note={id:'private-note',name:'Review boundaries',type:'n8n-nodes-base.stickyNote',typeVersion:1,position:[-40,-230],parameters:{content:'## Throttle Works | PRIVATE REVIEW\nFive previously tested modules. All branches use fictional fixtures and never send WhatsApp messages. Gemini response is replayed; no API call. Existing client workflows are unchanged. Do **not publish**.',height:200,width:870,color:5}};
nodes.push(note);
const wf={name:'Throttle Works | 5-Step Automation (PRIVATE REVIEW)',nodes,connections,active:false,settings:{executionOrder:'v1'},pinData:{},tags:[]};
fs.writeFileSync(path.join(__dirname,'throttle-works-combined-private-review.json'),JSON.stringify(wf,null,2)+'\n');
console.log('COMBINED_REVIEW_READY nodes='+nodes.length+' branches='+connections[trigger.name].main[0].length);
