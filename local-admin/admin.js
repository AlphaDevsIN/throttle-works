(()=>{'use strict';const $=id=>document.getElementById(id);
if(location.origin!=='http://127.0.0.1:4173'){document.body.textContent='Admin preview is available only on the authorised local staging server.';return;}
let csrf='',editing=null;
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
function renderProducts(){
 const query=$('search').value.trim().toLocaleLowerCase(),cat=$('filter').value,sort=$('sort').value;
 let rows=products.filter(p=>(!cat||p.category===cat)&&(!query||p.name.toLocaleLowerCase().includes(query)||String(p.id).includes(query)));
 if(sort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name));
 else if(sort==='low')rows.sort((a,b)=>a.pricePaise-b.pricePaise);
 else if(sort==='high')rows.sort((a,b)=>b.pricePaise-a.pricePaise);
 else rows.sort((a,b)=>Number(a.id)-Number(b.id));
 $('body').replaceChildren();$('count').textContent=rows.length+' of '+products.length+' drafts';$('empty').hidden=rows.length!==0;
 for(const p of rows){
  const row=el('tr'),cell=el('td'),box=el('div',undefined,'product'),details=el('div');
  if(p.images?.[0]){const img=el('img');img.src=p.images[0];img.alt='';box.append(img);}
  details.append(el('strong',p.name),el('small','ID '+p.id));box.append(details);cell.append(box);row.append(cell,el('td',p.category),el('td',fmt(p.pricePaise)),el('td','Inactive draft','draft'));
  const action=el('td'),button=el('button','Edit draft');button.type='button';button.addEventListener('click',()=>{editing=p.id;$('name').value=p.name;$('category').value=p.category;$('price').value=(p.pricePaise/100).toFixed(2);$('edit-msg').textContent='';$('editor').showModal();});action.append(button);row.append(action);$('body').append(row);
 }
}
$('search').addEventListener('input',renderProducts);$('filter').addEventListener('change',renderProducts);$('sort').addEventListener('change',renderProducts);
$('reset').addEventListener('click',()=>{$('search').value='';$('filter').value='';$('sort').value='default';renderProducts();});
function renderCategories(target){
 target.replaceChildren();const counts=new Map();
 for(const p of products)counts.set(p.category,(counts.get(p.category)||0)+1);
 for(const [category,count] of [...counts].sort((a,b)=>a[0].localeCompare(b[0]))){const row=el('div',undefined,'category-row');row.append(el('span',category),el('strong',count+' draft'+(count===1?'':'s')));target.append(row);}
 if(!counts.size)target.append(el('p','No demo drafts found.'));
}
function renderInventory(){
 $('inventory-body').replaceChildren();$('inventory-count').textContent=products.length+' demo products';
 for(const p of products){const r=el('tr');r.append(el('td',p.name),el('td',p.category),el('td',p.inventoryMode==='unconfirmed'?'Unconfirmed':p.inventoryMode||'Unconfirmed'),el('td','Not orderable','draft'));$('inventory-body').append(r);}
}
async function refresh(){
 const d=await api('/dashboard');csrf=d.csrf;products=d.products;$('login').hidden=true;$('workspace').hidden=false;
 const values={drafts:d.summary.draftProducts,orders:d.summary.syntheticOrders,paid:d.summary.syntheticPaid,events:d.summary.syntheticEvents,'orders-detail':d.summary.syntheticOrders,'paid-detail':d.summary.syntheticPaid,'payment-captures':d.summary.syntheticPaid,'payment-events':d.summary.syntheticEvents,'report-orders':d.summary.syntheticOrders,'report-paid':d.summary.syntheticPaid,'report-events':d.summary.syntheticEvents};
 for(const [id,value] of Object.entries(values))$(id).textContent=value;
 $('order-state').textContent=d.summary.syntheticOrders?'Test order overview':'No test orders currently saved';
 renderProducts();renderInventory();renderCategories($('category-summary'));renderCategories($('report-categories'));
 $('status').textContent=products.length+' of '+d.summary.draftProducts+' demo drafts loaded from MongoDB · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
 navigate(location.hash.slice(1));
}
$('login-form').addEventListener('submit',async e=>{e.preventDefault();const password=$('code').value;$('code').value='';$('login-msg').textContent='Signing in…';try{csrf=(await api('/login','POST',{password})).csrf;await refresh();$('login-msg').textContent='';}catch(err){$('login-msg').textContent='Could not sign in: '+err.message;}});
$('refresh').addEventListener('click',()=>refresh().catch(e=>{$('status').textContent=e.message;if(e.message==='sign_in_required')showLogin();}));
$('logout').addEventListener('click',async()=>{try{await api('/logout','POST',{});showLogin();}catch(e){$('status').textContent='Sign out failed; close the local server.';}});
$('close').addEventListener('click',()=>$('editor').close());
$('edit-form').addEventListener('submit',async e=>{e.preventDefault();const price=$('price').value;if(!/^\d+(?:\.\d{1,2})?$/.test(price)){$('edit-msg').textContent='Enter a valid demo price.';return;}
 try{await api('/products/'+encodeURIComponent(editing),'PATCH',{name:$('name').value,category:$('category').value,pricePaise:Math.round(Number(price)*100)});$('editor').close();await refresh();$('status').textContent='Inactive demo draft updated.';}catch(err){$('edit-msg').textContent=err.message;}});
refresh().catch(()=>showLogin());
})();