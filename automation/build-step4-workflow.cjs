'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/^module\.exports=.*;\s*$/m,'');
const code=read('order-notifications.cjs')+'\n'+read('notification-fixtures.cjs')+'\nreturn (await runNotificationFixtures()).map(json=>({json}));';
const nodes=[{id:'manual-test',name:'Manual Test Only',type:'n8n-nodes-base.manualTrigger',typeVersion:1,position:[0,0],parameters:{}},{id:'preview',name:'Verified transaction updates ONLY',type:'n8n-nodes-base.code',typeVersion:2,position:[300,0],parameters:{jsCode:code}}];
fs.writeFileSync(path.join(__dirname,'throttle-works-step4-notifications-private.json'),JSON.stringify({name:'Throttle Works | Step 4 Order Updates (PRIVATE TEST)',active:false,nodes,connections:{'Manual Test Only':{main:[[{node:nodes[1].name,type:'main',index:0}]]}},settings:{executionOrder:'v1'},pinData:{},tags:[]},null,2)+'\n');
