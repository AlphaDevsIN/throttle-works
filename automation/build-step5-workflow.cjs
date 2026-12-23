'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/^module\.exports=.*;\s*$/m,'');
const code=read('support-handover.cjs')+'\n'+read('support-fixtures.cjs')+'\nconst {results,inboxes}=await runSupportFixtures(); return [...results.map(json=>({json})),{json:{scenario:"queue summary",outcome:"summary",tickets:inboxes.flatMap(i=>i.tickets).length,optedOut:inboxes.filter(i=>i.optedOut).length,previewOnly:true,sendAllowed:false}}];';
const nodes=[{id:'manual-test',name:'Manual Test Only',type:'n8n-nodes-base.manualTrigger',typeVersion:1,position:[0,0],parameters:{}},{id:'handover',name:'Private support ticket queue ONLY',type:'n8n-nodes-base.code',typeVersion:2,position:[300,0],parameters:{jsCode:code}}];
fs.writeFileSync(path.join(__dirname,'throttle-works-step5-support-private.json'),JSON.stringify({name:'Throttle Works | Step 5 Human Handover (PRIVATE TEST)',active:false,nodes,connections:{'Manual Test Only':{main:[[{node:nodes[1].name,type:'main',index:0}]]}},settings:{executionOrder:'v1'},pinData:{},tags:[]},null,2)+'\n');
