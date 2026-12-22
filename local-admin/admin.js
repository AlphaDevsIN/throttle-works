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
function showLogin(){csrf='';$('workspace').hidden=true;$('logout').hidden=true;$('login').hidden=false;}
async function refresh(){
 const d=await api('/dashboard');csrf=d.csrf;$('login').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;
 $('drafts').textContent=d.summary.draftProducts;$('orders').textContent=d.summary.syntheticOrders;$('paid').textContent=d.summary.syntheticPaid;$('events').textContent=d.summary.syntheticEvents;
 $('body').replaceChildren();
 for(const p of d.products){
  const row=el('tr'),cell=el('td'),box=el('div',undefined,'product');
  if(p.images?.[0]){const img=el('img');img.src=p.images[0];img.alt='';box.append(img);}
  box.append(el('strong',p.name));cell.append(box);row.append(cell,el('td',p.category),el('td',fmt(p.pricePaise)),el('td','Inactive draft','draft'));
  const action=el('td'),button=el('button','Edit draft');button.type='button';button.addEventListener('click',()=>{editing=p.id;$('name').value=p.name;$('category').value=p.category;$('price').value=(p.pricePaise/100).toFixed(2);$('edit-msg').textContent='';$('editor').showModal();});action.append(button);row.append(action);$('body').append(row);
 }
 $('status').textContent=d.products.length+' demo drafts loaded from MongoDB.';
}
$('login-form').addEventListener('submit',async e=>{e.preventDefault();const password=$('code').value;$('code').value='';$('login-msg').textContent='Signing in…';try{csrf=(await api('/login','POST',{password})).csrf;await refresh();$('login-msg').textContent='';}catch(err){$('login-msg').textContent='Could not sign in: '+err.message;}});
$('refresh').addEventListener('click',()=>refresh().catch(e=>{$('status').textContent=e.message;if(e.message==='sign_in_required')showLogin();}));
$('logout').addEventListener('click',async()=>{try{await api('/logout','POST',{});showLogin();}catch(e){$('status').textContent='Sign out failed; close the local server.';}});
$('close').addEventListener('click',()=>$('editor').close());
$('edit-form').addEventListener('submit',async e=>{e.preventDefault();const price=$('price').value;if(!/^\d+(?:\.\d{1,2})?$/.test(price)){$('edit-msg').textContent='Enter a valid demo price.';return;}
 try{await api('/products/'+encodeURIComponent(editing),'PATCH',{name:$('name').value,category:$('category').value,pricePaise:Math.round(Number(price)*100)});$('editor').close();await refresh();$('status').textContent='Inactive demo draft updated.';}catch(err){$('edit-msg').textContent=err.message;}});
refresh().catch(()=>showLogin());
})();