(()=>{'use strict';const $=id=>document.getElementById(id);
if(location.origin!=='http://127.0.0.1:4173'){document.body.textContent='Admin preview is available only on the authorised local staging server.';return;}
let csrf='',editing=null,pendingState=null;
const fmt=n=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
async function api(path,method='GET',body){
 const headers=body?{'Content-Type':'application/json'}:{};if(method!=='GET'&&csrf)headers['X-CSRF-Token']=csrf;
 const res=await fetch('/api/local-admin'+path,{method,headers,body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'same-origin'});
 const v=await res.json();if(!res.ok)throw Error(v.error||'request_failed');return v;
}
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
let products=[];
const views=new Map([...document.querySelectorAll('[data-view]')].map(b=>[b.dataset.view,b]));
function navigate(id){
 if(!views.has(id))id='overview';
 for(const [key,b] of views){b.setAttribute('aria-current',key===id?'page':'false');$(key).hidden=key!==id;}
 $('crumb').textContent=views.get(id).textContent.trim().replace(/^[^\p{L}]+/u,'');
 $('sidebar').classList.remove('open');$('menu').setAttribute('aria-expanded','false');
}
for(const [id,button] of views)button.addEventListener('click',()=>{location.hash=id;navigate(id);});
for(const button of document.querySelectorAll('[data-go]'))button.addEventListener('click',()=>{location.hash=button.dataset.go;navigate(button.dataset.go);});
window.addEventListener('hashchange',()=>navigate(location.hash.slice(1)));
$('menu').addEventListener('click',()=>{$('menu').setAttribute('aria-expanded',String($('sidebar').classList.toggle('open')));});
function showLogin(){csrf='';products=[];$('workspace').hidden=true;$('login').hidden=false;}
function openEditor(p){
 editing=p||null;$('editor-title').textContent=p?'Edit product':'Add product';$('name').value=p?.name||'';$('category').value=p?.category||'Clocks';$('price').value=p?(p.pricePaise/100).toFixed(2):'';$('sku').value=p?.sku||'';$('description').value=p?.description||'';$('inventory-mode').value=p?.inventoryMode||'unconfirmed';$('stock').value=p?.stockQuantity??'';$('lead').value=p?.leadTimeDays??'';$('upload').value='';$('upload').required=!p;$('edit-msg').textContent='';$('gallery').replaceChildren();$('audit-history').replaceChildren();
 for(const src of p?.images||[]){const img=el('img');img.src=src;img.alt='Product photo';$('gallery').append(img);}
 if(p?.history?.length){$('audit-history').append(el('h3','Change history'));for(const event of [...p.history].reverse().slice(0,10))$('audit-history').append(el('p',new Date(event.at).toLocaleString()+' · '+event.action+' · '+event.changed.join(', ')));}
 inventoryMode();$('editor').showModal();
}
function inventoryMode(){const stocked=$('inventory-mode').value==='stocked';$('stock').disabled=!stocked;$('stock').required=stocked;}
$('inventory-mode').addEventListener('change',inventoryMode);
$('add-product').addEventListener('click',()=>openEditor(null));
function stateDialog(p){pendingState=p;$('confirm-title').textContent=p.archived?'Restore draft?':'Archive draft?';$('confirm-text').textContent=p.archived?'Restore '+p.name+' as an inactive demo draft.':'Archive '+p.name+' and hide it from the staging Shop. You can restore it later.';$('state-msg').textContent='';$('confirm-state').showModal();}
$('cancel-state').addEventListener('click',()=>$('confirm-state').close());
$('apply-state').addEventListener('click',async()=>{const p=pendingState;if(!p)return;const b=$('apply-state');b.disabled=true;try{await api('/products/'+encodeURIComponent(p.id)+'/'+(p.archived?'restore':'archive'),'PATCH',{revision:p.revision});$('confirm-state').close();await refresh();$('status').textContent=p.archived?'Draft restored.':'Draft archived.';}catch(e){$('state-msg').textContent=e.message;}finally{b.disabled=false;}});
function renderProducts(){
 const query=$('search').value.trim().toLocaleLowerCase(),cat=$('filter').value,sort=$('sort').value,state=$('state-filter').value;
 let rows=products.filter(p=>(!state||(state==='archived')===p.archived)&&(!cat||p.category===cat)&&(!query||p.name.toLocaleLowerCase().includes(query)||String(p.id).includes(query)));
 if(sort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name));
 else if(sort==='low')rows.sort((a,b)=>a.pricePaise-b.pricePaise);
 else if(sort==='high')rows.sort((a,b)=>b.pricePaise-a.pricePaise);
 else rows.sort((a,b)=>Number(a.id)-Number(b.id));
 $('body').replaceChildren();$('count').textContent=rows.length+' of '+products.length+' drafts';$('empty').hidden=rows.length!==0;
 for(const p of rows){
  const row=el('tr'),cell=el('td'),box=el('div',undefined,'product'),details=el('div');
  if(p.images?.[0]){const img=el('img');img.src=p.images[0];img.alt='';box.append(img);}
  details.append(el('strong',p.name),el('small','ID '+p.id));box.append(details);cell.append(box);row.append(cell,el('td',p.category),el('td',fmt(p.pricePaise)),el('td',p.archived?'Archived':'Inactive draft','draft'));
  const action=el('td'),actions=el('div',undefined,'row-actions');
  if(!p.archived){const button=el('button','Edit');button.type='button';button.addEventListener('click',()=>openEditor(p));actions.append(button);}
  const stateButton=el('button',p.archived?'Restore':'Archive');stateButton.type='button';stateButton.addEventListener('click',()=>stateDialog(p));actions.append(stateButton);action.append(actions);row.append(action);$('body').append(row);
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
 for(const p of products.filter(p=>!p.archived)){const r=el('tr');r.append(el('td',p.name),el('td',p.category),el('td',p.inventoryMode==='stocked'?'Stocked (draft): '+p.stockQuantity:p.inventoryMode==='made_to_order'?'Made to order (draft)':'Unconfirmed'),el('td','Not orderable','draft'));$('inventory-body').append(r);}
}
async function refresh(){
 const d=await api('/dashboard');csrf=d.csrf;products=d.products;$('login').hidden=true;$('workspace').hidden=false;
 const values={drafts:d.summary.draftProducts,orders:d.summary.syntheticOrders,paid:d.summary.syntheticPaid,events:d.summary.syntheticEvents,'orders-detail':d.summary.syntheticOrders,'paid-detail':d.summary.syntheticPaid,'payment-captures':d.summary.syntheticPaid,'payment-events':d.summary.syntheticEvents,'report-orders':d.summary.syntheticOrders,'report-paid':d.summary.syntheticPaid,'report-events':d.summary.syntheticEvents};
 for(const [id,value] of Object.entries(values))$(id).textContent=value;
 $('order-state').textContent=d.summary.syntheticOrders?'Test order overview':'No test orders currently saved';
 renderProducts();renderInventory();renderCategories($('category-summary'));renderCategories($('report-categories'));
 $('status').textContent=d.summary.draftProducts+' inactive drafts · '+products.filter(p=>p.archived).length+' archived · MongoDB · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
 navigate(location.hash.slice(1));
}
$('login-form').addEventListener('submit',async e=>{e.preventDefault();const password=$('code').value;$('code').value='';$('login-msg').textContent='Signing in…';try{csrf=(await api('/login','POST',{password})).csrf;await refresh();$('login-msg').textContent='';}catch(err){$('login-msg').textContent='Could not sign in: '+err.message;}});
$('refresh').addEventListener('click',()=>refresh().catch(e=>{$('status').textContent=e.message;if(e.message==='sign_in_required')showLogin();}));
$('logout').addEventListener('click',async()=>{try{await api('/logout','POST',{});showLogin();}catch(e){$('status').textContent='Sign out failed; close the local server.';}});
$('close').addEventListener('click',()=>$('editor').close());
async function uploadFile(){const f=$('upload').files[0];if(!f)return null;if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>500000)throw Error('Use a JPG, PNG or WebP image under 500 KB.');return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({mime:f.type,data:String(reader.result).split(',')[1]});reader.onerror=()=>reject(Error('Image could not be read.'));reader.readAsDataURL(f);});}
$('edit-form').addEventListener('submit',async e=>{e.preventDefault();const price=$('price').value;if(!/^\d+(?:\.\d{1,2})?$/.test(price)){$('edit-msg').textContent='Enter a valid demo price.';return;}const b=$('save-product');b.disabled=true;
 try{const payload={name:$('name').value,category:$('category').value,pricePaise:Math.round(Number(price)*100),sku:$('sku').value,description:$('description').value,inventoryMode:$('inventory-mode').value,stockQuantity:$('stock').disabled?null:Number($('stock').value),leadTimeDays:$('lead').value===''?null:Number($('lead').value),upload:await uploadFile(),revision:editing?.revision??0};if(!editing&&!payload.upload)throw Error('Add one product image.');const wasEditing=!!editing;await api(wasEditing?'/products/'+encodeURIComponent(editing.id):'/products',wasEditing?'PATCH':'POST',payload);$('editor').close();await refresh();$('status').textContent=wasEditing?'Inactive draft updated.':'Inactive draft created.';}catch(err){$('edit-msg').textContent=err.message;}finally{b.disabled=false;}});
refresh().catch(()=>showLogin());
})();