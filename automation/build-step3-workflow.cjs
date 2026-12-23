'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/^module\.exports=.*;\s*$/m,'');
const code=read('order-status.cjs').replace("require('node:crypto')","require('crypto')")+'\n'+read('order-status-fixtures.cjs')+'\nconst {results}=await runPrivateOrderFixtures();return results.map(json=>({json}));';
const nodes=[{id:'manual-test',name:'Manual Test Only',type:'n8n-nodes-base.manualTrigger',typeVersion:1,position:[0,0],parameters:{}},{id:'secure-order-preview',name:'Verify synthetic ownership and preview status',type:'n8n-nodes-base.code',typeVersion:2,position:[300,0],parameters:{jsCode:code}}];
const connections={'Manual Test Only':{main:[[{node:nodes[1].name,type:'main',index:0}]]}};
fs.writeFileSync(path.join(__dirname,'throttle-works-step3-order-status-private.json'),JSON.stringify({name:'Throttle Works | Step 3 Secure Order Status (PRIVATE TEST)',active:false,nodes,connections,settings:{executionOrder:'v1'},pinData:{},tags:[]},null,2)+'\n');
