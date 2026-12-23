'use strict';
async function runSupportFixtures(){
 const sender='fictional-user-one',other='fictional-user-two',inboxes=new Map(),events=new Map();
 const add=(key,message,senderId=sender,verified=true)=>{const eventId='FIXTURE-SUPPORT-'+key;events.set(eventId,{eventId,message,senderId,senderVerified:verified,synthetic:true});return eventId;};
 const sequence=[
 ['refund request',add('refund','refund my order please')],['same message replay','FIXTURE-SUPPORT-refund'],
 ['same open category',add('refund-followup','payment issue again')],['cancel request',add('cancel','cancel my order')],
 ['complaint',add('damage','My item arrived damaged')],['human requested',add('human','I need an agent')],
 ['unconfirmed pricing',add('price','How much is the price?')],['product enquiry',add('lamp','show me a lamp')],
 ['unknown',add('unknown','I have a special question')],['opt-out first',add('stop','STOP and refund')],
 ['unclear after opt-out',add('post-stop','another question')],['explicit support after opt-out',add('return','return it please')],
 ['separate verified customer',add('other-refund','refund please',other)],['unverified',add('unverified','refund please',other,false)],
 ['unknown event','FIXTURE-SUPPORT-missing'],['invalid envelope',{}]
 ];
 const service=makePrivateSupport({lookup:async id=>events.get(id),apply:async(id,input)=>{const {state,result}=reduceSupport(inboxes.get(id)||emptySupportInbox(),input);inboxes.set(id,state);return result;}});
 const results=[];for(const [scenario,id] of sequence)results.push({scenario,...await service(id)});
 return {results,inboxes:Array.from(inboxes.values())};
}
module.exports={runSupportFixtures};
