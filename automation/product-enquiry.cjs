'use strict';
// Private deterministic grounding layer; AI language model/provider can be added later.
function answerProductEnquiry(message,catalogue){
 const out=(intent,reply,productIds=[],handoff=false)=>({previewOnly:true,sendAllowed:false,intent,reply,productIds,handoff});
 if(typeof message!=='string'||!message.trim()||message.length>500)return out('invalid','Please enter a short product enquiry.');
 const q=message.trim().toLowerCase();
 if(/\b(stop|unsubscribe|opt out|do not message|don't message)\b/.test(q))return out('opt_out','Understood. No optional follow-ups.');
 if(/\b(order status|track|tracking|refund|cancel order|payment issue|human|agent|support)\b/.test(q))return out('handoff','This enquiry needs support. Order lookup and live support are not connected in this private test.',[],true);
 if(/\b(price|prices|cost|how much|delivery|shipping|stock|available|availability|discount|return policy|warranty)\b/.test(q))return out('unconfirmed','Pricing, availability and delivery details have not been confirmed yet. Please browse the collection at https://throttlearts.com/shop/; no online orders are being accepted.',[],true);
 if(!catalogue||catalogue.ok!==true||catalogue.previewOnly!==true||!Array.isArray(catalogue.products)||catalogue.products.length>100||catalogue.products.some(p=>!p||p.previewOnly!==true||p.priceConfirmed!==false||p.orderable!==false||typeof p.name!=='string'||p.name.length>180||/[\r\n]/.test(p.name)||typeof p.id!=='string'||!/^\d{1,9}$/.test(p.id)||!['Clocks','Sculptures','Lighting','Art'].includes(p.category)))return out('unavailable','I could not verify the collection right now. Browse https://throttlearts.com/shop/ or ask for human support.',[],true);
 let categories=[];
 if(/\b(clock|clocks|wall clock|timepiece|ghadi)\b/.test(q))categories.push('Clocks');
 if(/\b(lamp|lamps|light|lights|lighting)\b/.test(q))categories.push('Lighting');
 if(/\b(sculpture|sculptures|trophy|trophies|stag)\b/.test(q))categories.push('Sculptures');
 if(/\b(art|frame|framed|blueprint|poster|wall art)\b/.test(q))categories.push('Art');
 const names=catalogue.products.filter(p=>p.name.trim().split(/\s+/).length>1&&q.includes(p.name.toLowerCase()));
 const matches=(names.length?names:catalogue.products.filter(p=>categories.includes(p.category))).slice(0,3);
 if(matches.length)return out('recommendation','Here are a few designs from our staging collection:\n'+matches.map(p=>'• '+p.name).join('\n')+'\nThese are preview listings; final pricing and availability are unconfirmed. Explore the public showcase: https://throttlearts.com/shop/',matches.map(p=>p.id));
 if(/^(hi|hello|hey|namaste)[!. ]*$/.test(q)||/\b(catalogue|collection|products|recommend|gift|garage|office)\b/.test(q))return out('browse','Welcome to Throttle Works! Which kind of motorsport art are you looking for: clocks, lamps, sculptures or framed art? Browse https://throttlearts.com/shop/.');
 return out('clarify','Could you tell me the product name or whether you want a clock, lamp, sculpture or framed art?');
}
module.exports={answerProductEnquiry};