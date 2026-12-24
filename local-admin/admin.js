(()=>{'use strict';const $=id=>document.getElementById(id);
if(location.origin!=='http://127.0.0.1:4173'){document.body.textContent='Admin preview is available only on the authorised local staging server.';return;}
let csrf='',editing=null,pendingState=null,orderPage=1,orderTotal=0,orderSequence=0,orderDetailSequence=0,accountRole='',loginMode='unknown';
const fmt=n=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
async function api(path,method='GET',body){
 const headers=body?{'Content-Type':'application/json'}:{};if(method!=='GET'&&csrf)headers['X-CSRF-Token']=csrf;
 const res=await fetch('/api/local-admin'+path,{method,headers,body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'same-origin'});
 const v=await res.json();if(!res.ok)throw Error(v.error||'request_failed');return v;
}
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
let products=[];
const baseCategories=['Clocks','Sculptures','Lighting','Art','3D Arts'];
const otherCategory='__other__';
function categoryChoices(){
 const custom=[...new Set(products.map(p=>p.category).filter(c=>typeof c==='string'&&c&&!baseCategories.includes(c)&&c!==otherCategory&&c.toLowerCase()!=='others'))].sort((a,b)=>a.localeCompare(b));
 return [...baseCategories,...custom];
}
function categoryOption(label,value=label){const option=el('option',label);option.value=value;return option;}
function refreshCategoryFilter(){const filter=$('filter'),selected=filter.value,choices=categoryChoices();filter.replaceChildren(categoryOption('All categories',''),...choices.map(c=>categoryOption(c)));filter.value=choices.includes(selected)?selected:'';}
function toggleCustomCategory(){const custom=$('category').value===otherCategory;$('custom-category-field').hidden=!custom;$('custom-category').disabled=!custom;$('custom-category').required=custom;}
function openCategoryEditor(current){const select=$('category'),choices=categoryChoices();select.replaceChildren(...choices.map(c=>categoryOption(c)),categoryOption('Others',otherCategory));select.value=current&&choices.includes(current)?current:current?otherCategory:baseCategories[0];$('custom-category').value=select.value===otherCategory?current||'':'';toggleCustomCategory();}
function selectedCategory(){const selected=$('category').value;return selected===otherCategory?$('custom-category').value.trim():selected;}
$('category').addEventListener('change',()=>{toggleCustomCategory();if($('category').value===otherCategory)$('custom-category').focus();});
const views=new Map([...document.querySelectorAll('[data-view]')].map(b=>[b.dataset.view,b]));
function navigate(id){
 if(!views.has(id))id='overview';
 for(const [key,b] of views){b.setAttribute('aria-current',key===id?'page':'false');$(key).hidden=key!==id;}
 $('crumb').textContent=views.get(id).textContent.trim().replace(/^[^\p{L}]+/u,'');
 if(id==='orders-view'&&csrf)loadOrders();
 $('sidebar').classList.remove('open');$('menu').setAttribute('aria-expanded','false');
}
for(const [id,button] of views)button.addEventListener('click',()=>{location.hash=id;navigate(id);});
for(const button of document.querySelectorAll('[data-go]'))button.addEventListener('click',()=>{location.hash=button.dataset.go;navigate(button.dataset.go);});
window.addEventListener('hashchange',()=>navigate(location.hash.slice(1)));
$('menu').addEventListener('click',()=>{$('menu').setAttribute('aria-expanded',String($('sidebar').classList.toggle('open')));});
async function checkLoginMode(){
 $('login-button').disabled=true;
 try{const result=await api('/login-mode');loginMode=result.mode;const named=loginMode==='named_staging';if(!named&&loginMode!=='temporary_test_code')throw Error('unknown_mode');$('username-field').hidden=!named;$('username').required=named;$('code-label').textContent=named?'Password':'Temporary access code';$('code').autocomplete=named?'current-password':'off';$('login-info').textContent=named?'Use your assigned staging username and password.':'Use the temporary test-only access code from your local terminal.';$('login-button').disabled=false;}
 catch{$('login-info').textContent='Cannot confirm staging sign-in mode. Refresh to try again.';}
}
function showLogin(){csrf='';accountRole='';products=[];editing=null;pendingState=null;orderSequence++;orderDetailSequence++;for(const id of ['body','order-body','order-items','order-audit','inventory-body','gallery','audit-history','fulfilment-contact-fields'])$(id).replaceChildren();for(const id of ['order-dialog','editor','confirm-state'])if($(id).open)$(id).close();$('workspace').hidden=true;$('login').hidden=false;checkLoginMode();}
function openEditor(p){
 if(accountRole!=='owner')return;
 editing=p||null;$('editor-title').textContent=p?'Edit product':'Add product';$('name').value=p?.name||'';openCategoryEditor(p?.category);$('price').value=p?(p.pricePaise/100).toFixed(2):'';$('sku').value=p?.sku||'';$('description').value=p?.description||'';$('inventory-mode').value=p?.inventoryMode||'unconfirmed';$('stock').value=p?.stockQuantity??'';$('lead').value=p?.leadTimeDays??'';$('upload').value='';$('upload').required=!p;$('edit-msg').textContent='';$('gallery').replaceChildren();$('audit-history').replaceChildren();
 for(const src of p?.images||[]){const img=el('img');img.src=src;img.alt='Product photo';$('gallery').append(img);}
 if(p?.history?.length){$('audit-history').append(el('h3','Change history'));for(const event of [...p.history].reverse().slice(0,10))$('audit-history').append(el('p',new Date(event.at).toLocaleString()+' · '+event.action+' · '+event.changed.join(', ')+(event.actorId?' / '+event.actorId:'')));}
 $('held-note').textContent=p?.reservedQuantity?'Reserved: '+p.reservedQuantity+' · Available: '+p.availableQuantity+'. Cannot reduce stock below reserved units.':'';
 inventoryMode();$('editor').showModal();
}
function inventoryMode(){const stocked=$('inventory-mode').value==='stocked';$('stock').disabled=!stocked;$('stock').required=stocked;$('stock').min=stocked?String(editing?.reservedQuantity??0):'0';}
$('inventory-mode').addEventListener('change',inventoryMode);
$('add-product').addEventListener('click',()=>openEditor(null));
function stateDialog(p,action){if(accountRole!=='owner')return;pendingState={...p,action:action||(p.archived?'restore':'archive')};if(action==='publish'||action==='unpublish'){$('confirm-title').textContent=action==='publish'?'Publish approved product?':'Unpublish product?';$('confirm-text').textContent=action==='publish'?'Mark '+p.name+' ready for online sale. It will be orderable only after checkout is enabled. Confirm its price, image and inventory are final.':'Remove '+p.name+' from the purchasable catalogue. Existing paid orders remain unchanged.';$('state-msg').textContent='';$('confirm-state').showModal();return;}$('confirm-title').textContent=p.archived?'Restore draft?':'Archive draft?';$('confirm-text').textContent=p.archived?'Restore '+p.name+' as an inactive demo draft.':'Archive '+p.name+' and hide it from the staging Shop. You can restore it later.';$('state-msg').textContent='';$('confirm-state').showModal();}
$('cancel-state').addEventListener('click',()=>$('confirm-state').close());
$('apply-state').addEventListener('click',async()=>{const p=pendingState;if(!p)return;const b=$('apply-state');b.disabled=true;try{await api('/products/'+encodeURIComponent(p.id)+'/'+p.action,'PATCH',{revision:p.revision,inventoryVersion:p.inventoryVersion});$('confirm-state').close();await refresh();$('status').textContent=p.action==='publish'?'Product marked ready for sale.':p.action==='unpublish'?'Product returned to draft.':p.archived?'Draft restored.':'Draft archived.';}catch(e){$('state-msg').textContent=e.message;}finally{b.disabled=false;}});
function renderProducts(){
 const query=$('search').value.trim().toLocaleLowerCase(),cat=$('filter').value,sort=$('sort').value,state=$('state-filter').value;
 let rows=products.filter(p=>(!state||(state==='published'?p.published:state==='archived'?p.archived:!p.archived&&!p.published))&&(!cat||p.category===cat)&&(!query||p.name.toLocaleLowerCase().includes(query)||String(p.id).includes(query)));
 if(sort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name));
 else if(sort==='low')rows.sort((a,b)=>a.pricePaise-b.pricePaise);
 else if(sort==='high')rows.sort((a,b)=>b.pricePaise-a.pricePaise);
 else rows.sort((a,b)=>Number(a.id)-Number(b.id));
 $('body').replaceChildren();$('count').textContent=rows.length+' of '+products.length+' drafts';$('empty').hidden=rows.length!==0;
 for(const p of rows){
  const row=el('tr'),cell=el('td'),box=el('div',undefined,'product'),details=el('div');
  if(p.images?.[0]){const img=el('img');img.src=p.images[0];img.alt='';box.append(img);}
  details.append(el('strong',p.name),el('small','ID '+p.id));box.append(details);cell.append(box);row.append(cell,el('td',p.category),el('td',fmt(p.pricePaise)),el('td',p.archived?'Archived':p.published?'Ready for sale':p.canPublish?'Approved draft':'Inactive draft','draft'));
  const action=el('td'),actions=el('div',undefined,'row-actions');
  if(accountRole==='owner'&&!p.archived&&!p.published){const button=el('button','Edit');button.type='button';button.addEventListener('click',()=>openEditor(p));actions.append(button);}
  if(accountRole==='owner'&&p.published){const b=el('button','Unpublish');b.type='button';b.disabled=p.reservedQuantity>0;b.addEventListener('click',()=>stateDialog(p,'unpublish'));actions.append(b);}else if(accountRole==='owner'){if(p.canPublish){const b=el('button','Publish');b.type='button';b.addEventListener('click',()=>stateDialog(p,'publish'));actions.append(b);}const stateButton=el('button',p.archived?'Restore':'Archive');stateButton.type='button';stateButton.disabled=!p.archived&&p.reservedQuantity>0;stateButton.addEventListener('click',()=>stateDialog(p));actions.append(stateButton);}else actions.append(el('span','View only'));action.append(actions);row.append(action);$('body').append(row);
 }
}
$('search').addEventListener('input',renderProducts);$('filter').addEventListener('change',renderProducts);$('sort').addEventListener('change',renderProducts);$('state-filter').addEventListener('change',renderProducts);
$('reset').addEventListener('click',()=>{$('search').value='';$('filter').value='';$('sort').value='default';$('state-filter').value='demo';renderProducts();});
function renderCategories(target){
 target.replaceChildren();const counts=new Map();
 for(const p of products.filter(p=>!p.archived))counts.set(p.category,(counts.get(p.category)||0)+1);
 for(const [category,count] of [...counts].sort((a,b)=>a[0].localeCompare(b[0]))){const row=el('div',undefined,'category-row');row.append(el('span',category),el('strong',count+' draft'+(count===1?'':'s')));target.append(row);}
 if(!counts.size)target.append(el('p','No demo drafts found.'));
}
function renderInventory(){
 $('inventory-body').replaceChildren();$('inventory-count').textContent=products.filter(p=>!p.archived).length+' demo products';
 for(const p of products.filter(p=>!p.archived)){const r=el('tr');r.append(el('td',p.name),el('td',p.category),el('td',p.inventoryMode==='stocked'?'Stocked (draft): '+p.stockQuantity+' total / '+p.reservedQuantity+' reserved / '+p.availableQuantity+' available':p.inventoryMode==='made_to_order'?'Made to order (draft)':'Unconfirmed'),el('td','Not orderable','draft'));$('inventory-body').append(r);}
}

const humanStatus=s=>s==='processing'?'Processing / packing':String(s).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const timeText=d=>new Date(d).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
async function loadOrders(){
 const seq=++orderSequence;
 $('order-msg').textContent='Loading test orders…';$('order-body').replaceChildren();$('order-empty').hidden=true;
 $('order-prev').disabled=true;$('order-next').disabled=true;
 const p=new URLSearchParams({page:String(orderPage),limit:'20'});
 for(const [key,id] of [['q','order-query'],['status','order-status'],['payment','order-payment'],['from','order-from'],['to','order-to']])if($(id).value.trim())p.set(key,$(id).value.trim());
 try{
  const d=await api('/orders?'+p);if(seq!==orderSequence)return;
  orderTotal=d.total;
  if(orderPage>1&&(orderPage-1)*20>=orderTotal){orderPage=Math.max(1,Math.ceil(orderTotal/20));return loadOrders();}
  $('order-msg').textContent='';$('order-count').textContent=orderTotal+' matching test order'+(orderTotal===1?'':'s');
  $('order-page').textContent='Page '+d.page+' of '+Math.max(1,Math.ceil(orderTotal/20));
  $('order-prev').disabled=d.page<=1;$('order-next').disabled=d.page*20>=orderTotal;$('order-empty').hidden=d.orders.length>0;
  for(const o of d.orders){
   const row=el('tr'),n=el('td',o.orderNumber,'order-number'),action=el('td'),b=el('button','View details');b.type='button';b.addEventListener('click',()=>openOrder(o.orderNumber));
   action.append(b);row.append(n,el('td',timeText(o.createdAt)),el('td',fmt(o.totalPaise)),el('td',humanStatus(o.status)),el('td',humanStatus(o.paymentStatus)),action);$('order-body').append(row);
  }
 }catch(e){if(seq!==orderSequence)return;$('order-msg').textContent='Could not load orders: '+e.message;$('order-count').textContent='Unavailable';if(e.message==='sign_in_required')showLogin();}
}
$('order-filters').addEventListener('submit',e=>{e.preventDefault();orderPage=1;loadOrders();});
$('order-clear').addEventListener('click',()=>{$('order-filters').reset();orderPage=1;loadOrders();});
$('order-prev').addEventListener('click',()=>{if(orderPage>1){orderPage--;loadOrders();}});
$('order-next').addEventListener('click',()=>{if(orderPage*20<orderTotal){orderPage++;loadOrders();}});
$('order-close').addEventListener('click',()=>{$('order-dialog').close();$('fulfilment-contact-fields').replaceChildren();$('fulfilment-contact').hidden=true;orderDetailSequence++;});
function renderOrder(o){
 $('order-dialog-title').textContent=o.orderNumber;$('order-detail-status').textContent=humanStatus(o.status)+' · Payment: '+humanStatus(o.paymentStatus)+' · '+timeText(o.createdAt);
 $('order-reservation').textContent=o.inventoryReservation?'Inventory reservation: '+humanStatus(o.inventoryReservation):'';
 $('fulfilment-contact-fields').replaceChildren();$('fulfilment-contact').hidden=!o.fulfilment;
 if(o.fulfilment){for(const [label,val] of [['Name',o.fulfilment.name],['Phone',o.fulfilment.phone],['Email',o.fulfilment.email],['Address',[o.fulfilment.line1,o.fulfilment.city,o.fulfilment.state,o.fulfilment.postalCode].filter(Boolean).join(', ')]]){const div=el('div');div.append(el('dt',label),el('dd',val||'-'));$('fulfilment-contact-fields').append(div);}}
 $('order-detail-totals').replaceChildren();for(const [label,value] of [['Subtotal',o.subtotalPaise],['Shipping',o.shippingPaise],...(o.taxMode==='no_gst_collected'?[]:[['Tax',o.taxPaise]]),['Total',o.totalPaise]]){const div=el('div');div.append(el('dt',label),el('dd',fmt(value)));$('order-detail-totals').append(div);}
 $('order-items').replaceChildren();for(const item of o.items){const tr=el('tr');tr.append(el('td',item.name),el('td',item.quantity),el('td',fmt(item.unitPricePaise)),el('td',fmt(item.lineTotalPaise)));$('order-items').append(tr);}
 $('order-transitions').replaceChildren();$('order-detail-msg').textContent='';
 const allowed=o.allowedNext.filter(target=>accountRole==='owner'||['processing','shipped','delivered'].includes(target));
 if(!allowed.length)$('order-transitions').append(el('p','No permitted next fulfilment action.'));
 for(const target of allowed){const button=el('button','Mark '+humanStatus(target),'accent');button.type='button';button.addEventListener('click',async()=>{
  if(!confirm('Change this order from '+humanStatus(o.status)+' to '+humanStatus(target)+'?'))return;
  const seq=++orderDetailSequence;button.disabled=true;
  try{const d=await api('/orders/'+encodeURIComponent(o.orderNumber)+'/status','PATCH',{fromStatus:o.status,toStatus:target});if(seq!==orderDetailSequence)return;renderOrder(d.order);$('order-detail-msg').textContent='Test status updated and audited.';await refresh();}
  catch(e){if(seq!==orderDetailSequence)return;$('order-detail-msg').textContent=e.message==='refresh_required'?'Order changed. Close and reopen the details.':e.message;if(e.message==='sign_in_required')showLogin();}finally{button.disabled=false;}
 });$('order-transitions').append(button);}
 $('order-audit').replaceChildren();if(!o.audit.length)$('order-audit').append(el('p','No audit events yet.'));
 for(const event of o.audit){const row=el('div',undefined,'order-audit-row');row.append(el('strong',humanStatus(event.action)),el('p',humanStatus(event.fromStatus)+' → '+humanStatus(event.toStatus)+' · '+humanStatus(event.fromPaymentStatus)+' → '+humanStatus(event.toPaymentStatus)),el('small',timeText(event.createdAt)+' · '+(event.actorId||humanStatus(event.actor))));$('order-audit').append(row);}
}
async function openOrder(id){
 const seq=++orderDetailSequence;
 $('order-dialog-title').textContent='Loading order…';$('order-detail-status').textContent='';$('order-reservation').textContent='';for(const key of ['order-detail-totals','order-items','order-transitions','order-audit','fulfilment-contact-fields'])$(key).replaceChildren();$('order-detail-msg').textContent='';if(!$('order-dialog').open)$('order-dialog').showModal();
 try{const d=await api('/orders/'+encodeURIComponent(id));if(seq!==orderDetailSequence)return;renderOrder(d.order);}
 catch(e){if(seq!==orderDetailSequence)return;$('order-detail-msg').textContent=e.message;if(e.message==='sign_in_required')showLogin();}
}

async function refresh(){
 const d=await api('/dashboard');csrf=d.csrf;products=d.products;accountRole=d.account.role;$('add-product').hidden=accountRole!=='owner';$('auth-mode').textContent=d.account.mode==='named_staging'?'Named staging account':'Temporary test-only code';$('account-name').textContent=d.account.username;$('account-role').textContent=accountRole==='owner'?'Owner: products and fulfilment':'Staff: read and fulfilment only';$('login').hidden=true;$('workspace').hidden=false;
 const values={drafts:d.summary.draftProducts,orders:d.summary.syntheticOrders,paid:d.summary.syntheticPaid,events:d.summary.syntheticEvents,'orders-detail':d.summary.syntheticOrders,'paid-detail':d.summary.syntheticPaid,'payment-captures':d.summary.syntheticPaid,'payment-events':d.summary.syntheticEvents,'report-orders':d.summary.syntheticOrders,'report-paid':d.summary.syntheticPaid,'report-events':d.summary.syntheticEvents};
 for(const [id,value] of Object.entries(values))$(id).textContent=value;
 $('order-state').textContent=d.summary.syntheticOrders?'Test order overview':'No test orders currently saved';
 refreshCategoryFilter();renderProducts();renderInventory();renderCategories($('category-summary'));renderCategories($('report-categories'));
 $('status').textContent=d.summary.draftProducts+' inactive drafts · '+products.filter(p=>p.archived).length+' archived · MongoDB · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
 navigate(location.hash.slice(1));
}
$('login-form').addEventListener('submit',async e=>{e.preventDefault();const password=$('code').value;$('code').value='';$('login-msg').textContent='Signing in.';$('login-button').disabled=true;try{const payload=loginMode==='named_staging'?{username:$('username').value.trim(),password}:{password};csrf=(await api('/login','POST',payload)).csrf;await refresh();$('login-msg').textContent='';}catch(err){$('login-msg').textContent='Could not sign in: '+err.message;}finally{$('login-button').disabled=false;}});
$('refresh').addEventListener('click',()=>refresh().catch(e=>{$('status').textContent=e.message;if(e.message==='sign_in_required')showLogin();}));
$('logout').addEventListener('click',async()=>{try{await api('/logout','POST',{});showLogin();}catch(e){$('status').textContent='Sign out failed; close the local server.';}});
$('close').addEventListener('click',()=>$('editor').close());
async function uploadFile(){const f=$('upload').files[0];if(!f)return null;if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>500000)throw Error('Use a JPG, PNG or WebP image under 500 KB.');return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({mime:f.type,data:String(reader.result).split(',')[1]});reader.onerror=()=>reject(Error('Image could not be read.'));reader.readAsDataURL(f);});}
$('edit-form').addEventListener('submit',async e=>{e.preventDefault();const price=$('price').value;if(!/^\d+(?:\.\d{1,2})?$/.test(price)){$('edit-msg').textContent='Enter a valid demo price.';return;}const b=$('save-product');b.disabled=true;
 try{const payload={name:$('name').value,category:selectedCategory(),pricePaise:Math.round(Number(price)*100),sku:$('sku').value,description:$('description').value,inventoryMode:$('inventory-mode').value,stockQuantity:$('stock').disabled?null:Number($('stock').value),leadTimeDays:$('lead').value===''?null:Number($('lead').value),upload:await uploadFile(),revision:editing?.revision??0,inventoryVersion:editing?.inventoryVersion??0};if(!editing&&!payload.upload)throw Error('Add one product image.');const wasEditing=!!editing;await api(wasEditing?'/products/'+encodeURIComponent(editing.id):'/products',wasEditing?'PATCH':'POST',payload);$('editor').close();await refresh();$('status').textContent=wasEditing?'Inactive draft updated.':'Inactive draft created.';}catch(err){$('edit-msg').textContent=err.message;}finally{b.disabled=false;}});
refresh().catch(()=>showLogin());
})();