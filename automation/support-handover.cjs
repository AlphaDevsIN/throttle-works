'use strict';
const EVENT=/^FIXTURE-SUPPORT-[a-z0-9-]{1,100}$/;
const SENDER=/^fictional-[a-z0-9-]{1,80}$/;
function routeSupport(text){
 if(typeof text!=='string'||!text.trim()||text.length>500)return 'invalid';
 const q=text.toLowerCase();
 // Explicit opt-out has precedence; never request additional contact details.
 if(/\b(stop|unsubscribe|opt out|do not message|don't message|band karo|message mat)\b/.test(q))return 'opt_out';
 if(/\b(refund|chargeback|money back|paise wapas|payment issue|double charged|payment failed)\b/.test(q))return 'payment_refund';
 if(/\b(cancel|cancellation|return|exchange)\b/.test(q))return 'cancellation_return';
 if(/\b(damaged|broken|wrong item|complaint|defective|missing item)\b/.test(q))return 'complaint';
 if(/\b(human|agent|support|team|manager|person|help)\b/.test(q))return 'human_requested';
 if(/\b(track|tracking|order status|where is my order)\b/.test(q))return 'order_support';
 if(/\b(price|prices|cost|shipping|delivery|stock|available|availability|policy|warranty|discount)\b/.test(q))return 'unconfirmed_details';
 if(/\b(clock|lamp|light|lighting|sculpture|art|frame|catalogue|collection|products)\b/.test(q)||/^(hi|hello|hey|namaste)[!. ]*$/.test(q))return 'catalogue';
 return 'unclear';
}
const output=(outcome,reason,extra={})=>({outcome,reason,previewOnly:true,sendAllowed:false,optionalFollowupsAllowed:false,...extra});
function emptySupportInbox(){return {revision:0,optedOut:false,processed:[],tickets:[]};}
function reduceSupport(state,{eventId,category}){
 if(state.processed.includes(eventId))return {state,result:output('duplicate','replay')};
 if(state.processed.length>=1000||state.tickets.length>=100)return {state,result:output('unavailable','private_capacity_limit')};
 const next={...state,revision:state.revision+1,processed:[...state.processed,eventId],tickets:[...state.tickets]};
 if(category==='opt_out'){next.optedOut=true;return {state:next,result:output('opted_out','opt_out_saved',{reply:'Private preview: optional follow-ups disabled.'})};}
 if(category==='invalid'||category==='catalogue')return {state:next,result:output('not_queued',category)};
 if(next.optedOut&&category==='unclear')return {state:next,result:output('not_queued','opted_out')};
 const existing=next.tickets.find(t=>t.category===category&&t.status==='open');
 if(existing)return {state:next,result:output('existing_ticket',category,{ticketId:existing.ticketId,reply:'Private preview: an open support request already exists.'})};
 const ticket={ticketId:eventId,category,status:'open',priority:['payment_refund','complaint'].includes(category)?'high':'normal',assignedTo:'unassigned'};
 next.tickets.push(ticket);
 return {state:next,result:output('queued',category,{ticketId:ticket.ticketId,reply:'Private preview: support request recorded for human review. No refund, cancellation or delivery promise has been made.'})};
}
function makePrivateSupport({lookup,apply}){
 if(typeof lookup!=='function'||typeof apply!=='function')throw Error('private support configuration missing');
 return async eventId=>{
  try{
   if(typeof eventId!=='string'||!EVENT.test(eventId))return output('rejected','invalid_event');
   const e=await lookup(eventId);
   // Only private trusted test adapter can supply a verified fictional identity.
   if(!e||e.eventId!==eventId||e.synthetic!==true||e.senderVerified!==true||typeof e.senderId!=='string'||!SENDER.test(e.senderId))return output('rejected','unverified_sender');
   return await apply(e.senderId,{eventId,category:routeSupport(e.message)});
  }catch{return output('unavailable','private_queue_unavailable');}
 };
}
module.exports={routeSupport,emptySupportInbox,reduceSupport,makePrivateSupport};
