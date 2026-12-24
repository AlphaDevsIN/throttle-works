'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'dist','admin');
fs.mkdirSync(out,{recursive:true});
const read=f=>fs.readFileSync(path.join(root,'local-admin',f),'utf8');
let html=read('index.html'),js=read('admin.js');
const replace=(s,a,b)=>{if(!s.includes(a))throw Error('Admin template changed: '+a);return s.replaceAll(a,b);};
const taxFields='<fieldset class="commerce-review"><legend>Online sale preparation</legend><p>Only confirm after reviewing the client-approved final price including GST, GST classification, inventory, images and lead time. This saves an inactive draft and does not publish or enable payments.</p><label for="hsn">HSN code (confirmed)</label><input id="hsn" inputmode="numeric" maxlength="8"><label for="gst-rate">GST rate % (confirmed by accountant)</label><input id="gst-rate" type="number" min="0" max="100" step=".01"><label><input type="checkbox" id="no-variants"> Client confirms no variants for this item</label><label><input type="checkbox" id="commerce-approved"> Client approved final GST-inclusive price, tax and inventory details</label></fieldset>';
html=replace(html,'Demo price (₹)','Final price including GST (₹)');
html=replace(html,'<label for="upload">',taxFields+'<label for="upload">');
js=replace(js,'editing=p||null;','editing=p||null;$("hsn").value=p?.hsn||"";$("gst-rate").value=p?.gstRateBps==null?"":String(p.gstRateBps/100);$("no-variants").checked=!!p?.variantsConfirmedNone;$("commerce-approved").checked=false;');
js=replace(js,'const wasEditing=!!editing;', 'payload.commerce={priceBasis:"gst_inclusive",hsn:$("hsn").value,gstRateBps:$("gst-rate").value===""?null:Math.round(Number($("gst-rate").value)*100),noVariants:$("no-variants").checked,approved:$("commerce-approved").checked};const wasEditing=!!editing;');
const hr=[
 ['/local-admin/','/admin/'],['LOCAL STAGING / OPERATIONS','PRODUCTION / OPERATIONS'],
 ['Checking local staging sign-in mode.','Checking secure owner access.'],
 ['No real customer records or payments.','Authorized staff only. No live customer payments.'],
 ['Staging environment','Production environment'],['Local access · demo data','Authorized access · private drafts'],
 [' STAGING</span>',' PRODUCTION</span>'],['Monitor your catalogue and test commerce operations.','Manage private product drafts and inventory. Commerce remains disabled.'],
 ['Inactive demo listings','Inactive catalogue drafts'],['Test orders','Orders (disabled)'],['Synthetic checkout only','Online checkout not enabled'],
 ['Test captures','Payments (disabled)'],['Staging catalogue connected','Production catalogue connected'],['Demo records can be edited safely.','Private drafts can be edited without publishing.'],
 ['Configure production access','Complete commerce setup'],['Hosted client access and payment gateway pending.','Payment gateway and live checkout pending.'],
 ['Demo price','Draft price'],['Review demo product inventory status.','Review private draft inventory status.'],['Monitor staging checkout activity.','Online checkout is disabled. This view is not accepting orders.'],
 ['Synthetic checkout records','No live checkout'],['Staging payment captures','No live gateway'],['STAGING ONLY','COMMERCE DISABLED'],
 ['Test order overview','Orders not enabled'],['Fictional orders only. No customer contact details or actual shipping/payment actions.','No live orders or customer data are available until commerce is activated.'],
 ['TEST-ORDER-.','Order number'],['Test total','Total'],['No synthetic orders match these filters.','Online orders are not enabled.'],
 ['Inspect test payment counts without exposing customer data.','Live payments remain disabled.'],['Captured test orders','Captured payments'],['Test payment events','Payment events'],
 ['Synthetic only','Disabled'],['Real staging counts, not sales projections.','Private draft catalogue counts; no sales data.'],['Local staging','Production'],['throttleworks_staging','throttleworks_production'],
 ['<dt>Production</dt><dd>Not connected</dd>','<dt>Commerce</dt><dd>Not enabled</dd>'],['SYNTHETIC ORDER','ORDER'],['Changing a test status does not send messages, charge money or dispatch anything.','Fulfilment actions are not enabled.']
];
for(const [a,b] of hr){if(html.includes(a))html=html.replaceAll(a,b);}
const jr=[
 ["if(location.origin!=='http://127.0.0.1:4173'){document.body.textContent='Admin preview is available only on the authorised local staging server.';return;}","if(location.origin!=='https://throttlearts.com'){document.body.textContent='Admin access is available only at throttlearts.com.';return;}"],
 ["fetch('/api/local-admin'+path,","fetch('/api/production-admin?'+new URLSearchParams({route:path.split('?')[0].slice(1)}).toString()+(path.includes('?')?'&'+path.split('?')[1]:''),"],
 ["const named=loginMode==='named_staging';if(!named&&loginMode!=='temporary_test_code')throw Error('unknown_mode');","const named=loginMode==='production';if(!named)throw Error('unknown_mode');"],
 ["Use your assigned staging username and password.","Use your assigned owner or staff username and password."],
 ["Cannot confirm staging sign-in mode. Refresh to try again.","Secure admin access is not configured yet. Contact your administrator."],
 ["as an inactive demo draft.","as an inactive catalogue draft."],
 ["and hide it from the staging Shop.","and keep it hidden from the public Shop."],
 ["No demo drafts found.","No private drafts found."],[" demo products"," private drafts"],
 ["Loading test orders","Checking order availability"],[" matching test order"," order"],
 ["d.account.mode==='named_staging'?'Named staging account':'Temporary test-only code'","'Secure production account'"],
 ["loginMode==='named_staging'?{username:$('username').value.trim(),password}:{password}","{username:$('username').value.trim(),password}"],
 ["'Test order overview':'No test orders currently saved'","'Orders':'Orders not enabled'"],
 ["Sign out failed; close the local server.","Sign out failed. Try again."],
 ["Enter a valid demo price.","Enter a valid draft price."]
];
for(const [a,b] of jr)js=js.includes(a)?replace(js,a,b):js;
if(/\/api\/local-admin|127\.0\.0\.1|named_staging/.test(js))throw Error('staging path in production JS');
fs.writeFileSync(path.join(out,'index.html'),html);
fs.writeFileSync(path.join(out,'admin.js'),js);
fs.writeFileSync(path.join(out,'admin.css'),read('admin.css'));
console.log('Production admin assets prepared; API remains gated to configured production.');
