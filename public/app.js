'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), money=n=>'Rs. '+Number(n).toLocaleString('en-PK');
const categories=['All products','Keyboards','Monitors','Controllers','Mice','Webcams','Audio','Accessories'];
const icons=['','<rect x="7" y="20" width="50" height="24" rx="4"/><path d="M13 28h38M13 35h38M23 41h18"/>','<rect x="8" y="11" width="48" height="32" rx="3"/><path d="M32 43v10m-11 0h22"/>','<path d="M20 22h24c9 0 14 16 11 22s-10 2-15-4H24c-5 6-12 10-15 4s2-22 11-22Z M21 27v10m-5-5h10m16-3h1m5 6h1"/>','<rect x="18" y="8" width="28" height="48" rx="14"/><path d="M18 26h28M32 8v18"/>','<rect x="8" y="19" width="48" height="24" rx="8"/><circle cx="32" cy="31" r="8"/><path d="M25 50h14m-7-7v7"/>','<path d="M12 37v-6a20 20 0 0 1 40 0v6"/><rect x="9" y="33" width="13" height="19" rx="4"/><rect x="42" y="33" width="13" height="19" rx="4"/>','<path d="M10 23 32 10l22 13v23L32 57 10 46Z M10 23l22 12 22-12M32 35v22"/>'];
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
let products=[], user=null, category=categories[0], bag=read('tts-bag',[]), query='';
async function api(path,data){const r=await fetch('/api/'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const body=await r.json();if(!r.ok)throw new Error(body.error||'Request failed.');return body}
function show(title,html){$('#dialog-title').textContent=title;$('#content').innerHTML=html;$('#message').textContent='';if(!$('#dialog').open)$('#dialog').showModal()}
const adminPage=!!$('#admin-page');
function error(e){$(adminPage?'#admin-message':'#message').textContent=e.message}
function run(fn){return async e=>{e?.preventDefault();const button=e?.submitter||e?.currentTarget;if(button instanceof HTMLButtonElement)button.disabled=true;$(adminPage?'#admin-message':'#message').textContent='';try{await fn(e)}catch(err){if(!adminPage&&!$('#dialog').open)show('Something went wrong','');error(err)}finally{if(button instanceof HTMLButtonElement)button.disabled=false}}}
function updateBag(){localStorage.setItem('tts-bag',JSON.stringify(bag));$('#count').textContent=bag.reduce((s,i)=>s+i.qty,0)}
function options(p){return p.choices.length?p.choices:[{sku:p.sku,label:'Standard',price:p.price,stock:p.stock}]}
const productURL=id=>`/products/${encodeURIComponent(id)}`;
const priceOf=p=>Math.min(...options(p).map(v=>v.price));
const stockOf=p=>options(p).reduce((n,v)=>n+v.stock,0);
function drawCategories(){ $('#categories').innerHTML=categories.map(c=>`<button class="${category===c?'active':''}" aria-pressed="${category===c}">${esc(c)}</button>`).join('');$('#categories').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{category=categories[i];if(location.pathname.startsWith('/products/')){location.assign('/?category='+encodeURIComponent(category));return;}drawCategories();draw();$('#catalog').scrollIntoView({behavior:'smooth'})})}
function artwork(p){return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[categories.indexOf(p.category)]}</svg>${p.images[0]?`<img src="${esc(p.images[0])}" alt="" loading="lazy">`:''}`}
function distance(a,b){let row=Array.from({length:b.length+1},(_,i)=>i);for(const [i,c] of [...a].entries()){const next=[i+1];for(const [j,d] of [...b].entries())next.push(Math.min(row[j+1]+1,next[j]+1,row[j]+(c!==d)));row=next}return row[b.length]}
function searchSuggestions(){
  const input=$('#query'), list=$('#suggestions'), value=input.value.trim().toLowerCase();
  const matches=value.length>1?products.filter(p=>value.split(/\s+/).every(word=>[p.name,p.brand,p.category,p.sku,...options(p).map(v=>v.sku)].join(' ').toLowerCase().includes(word))).slice(0,5):[];
  list.hidden=!matches.length;
  list.innerHTML=matches.length?`<div class="eyebrow">PRODUCT SUGGESTIONS</div>${matches.map(p=>`<a href="${productURL(p.id)}"><span>${esc(p.name)}<small>${esc(p.category)}</small></span><strong>${money(priceOf(p))}</strong></a>`).join('')}`:'';
}
function wireSearch(){
  const input=$('#query'), list=$('#suggestions');
  input.addEventListener('input',searchSuggestions);
  input.addEventListener('focus',searchSuggestions);
  $('#search').addEventListener('focusout',e=>{if(!$('#search').contains(e.relatedTarget))list.hidden=true;});
  $('#search').addEventListener('keydown',e=>{
    if(e.key==='Escape'){input.focus();list.hidden=true;return;}
    if(list.hidden||!['ArrowDown','ArrowUp'].includes(e.key))return;
    const links=[...list.querySelectorAll('a')], i=links.indexOf(document.activeElement);
    if(!links.length)return;
    e.preventDefault();if(e.key==='ArrowUp'&&i===0)input.focus();else links[(i+(e.key==='ArrowDown'?1:-1)+links.length)%links.length].focus();
  });
}
function draw(){const q=query.toLowerCase().trim(), max=Number($('#price').value)||Infinity, rating=Number($('#rating').value), after=$('#date').value, sort=$('#sort').value;const list=products.filter(p=>(category===categories[0]||p.category===category)&&priceOf(p)<=max&&p.rating>=rating&&p.launch>=after&&q.split(/\s+/).every(word=>[p.name,p.category,p.brand,p.specs,...options(p).flatMap(v=>[v.sku,v.label]),p.sku].join(' ').toLowerCase().includes(word))).sort((a,b)=>sort==='low'?priceOf(a)-priceOf(b):sort==='high'?priceOf(b)-priceOf(a):sort==='rating'?b.rating-a.rating:b.launch.localeCompare(a.launch));
$('#catalog-title').textContent=query?'Search results':category===categories[0]?'Latest arrivals':category;
$('#result').textContent=`${list.length} ${list.length===1?'product':'products'}`;
let suggestion='';if(!list.length&&q.length>2){const words=[...new Set(products.flatMap(p=>p.name.toLowerCase().match(/[\w-]+/g)||[]))];suggestion=q.split(/\s+/).map(w=>words.reduce((best,v)=>distance(w,v)<distance(w,best)&&distance(w,v)<=2?v:best,w+'\u0000\u0000\u0000')).map((w,i)=>w.includes('\u0000')?q.split(/\s+/)[i]:w).join(' ');if(suggestion===q)suggestion=''}
$('#products').innerHTML=list.length?list.map(p=>`<article class="card"><a class="picture" href="${productURL(p.id)}" aria-label="View ${esc(p.name)}">${artwork(p)}</a><div class="card-body"><div class="row meta"><span>${esc(p.category)}</span><span>${p.reviews?.length?'★ '+p.rating:p.rating?'★ '+p.rating+' demo':'Not rated'}</span></div><h3><a href="${productURL(p.id)}">${esc(p.name)}</a></h3><div class="row"><strong>${p.choices.length?'From ':''}${money(priceOf(p))}</strong><small class="${stockOf(p)?'stock':'out'}">${stockOf(p)?'In stock':'Out of stock'}</small></div><button type="button" class="card-add" data-bag="${esc(p.id)}" ${stockOf(p)?'':'disabled'}>Add To Bag</button></div></article>`).join(''):`<div class="panel">${suggestion?`<button id="suggest">Did you mean “${esc(suggestion)}”?</button>`:'No products match. Try a different search or adjust your filters.'}</div>`;
$('#products').querySelectorAll('[data-bag]').forEach(button=>button.onclick=()=>{const p=products.find(item=>item.id===button.dataset.bag), available=options(p).filter(v=>v.stock);if(options(p).length>1){location.assign(productURL(p.id));return;}if(addItem(p,available[0])){button.textContent='Added ✓';$('#catalog-feedback').textContent=p.name+' added to your bag.';setTimeout(()=>{button.textContent='Add To Bag'},1200);}else $('#catalog-feedback').textContent='The available quantity is already in your bag.';});
if($('#suggest'))$('#suggest').onclick=()=>{$('#query').value=query=suggestion;draw()};
}
const demoDetails={
  Controllers:['PlayStation 5, PC, laptop, and compatible mobile devices (varies by model).','Controller\nQuick-start guide'],
  Keyboards:['PC and laptop with a compatible USB port.','Keyboard\nUSB cable\nQuick-start guide'],
  Mice:['PC and laptop with a compatible USB port.','Mouse\nQuick-start guide'],
  Monitors:['PC, laptop, and consoles with a compatible display output.','Monitor\nStand\nPower cable'],
  Webcams:['PC and laptop with a compatible USB port.','Webcam\nMount\nQuick-start guide']
};
function addItem(p,variant){
  const found=bag.find(i=>i.id===p.id&&i.sku===variant.sku);
  if((found?.qty||0)>=Math.min(variant.stock,99))return false;
  if(found)found.qty++;else bag.push({id:p.id,sku:variant.sku,qty:1});
  updateBag();return true;
}
function detail(id){
  const p=products.find(p=>p.id===id), root=$('main');
  document.title=(p?.name||'Product unavailable')+' — TheTechShop';
  if(!p){root.innerHTML='<section class="product-page"><a href="/">← Back to catalog</a><h1>Product unavailable</h1><p>This product is no longer listed.</p></section>';return;}
  const variants=options(p), initial=Math.max(0,variants.findIndex(v=>v.stock>0)), reviews=p.reviews||[], demo=demoDetails[p.category]||['Check the connection requirements for your device.','Product\nQuick-start guide'];
  root.innerHTML=`<section class="product-page">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Store</a><span>›</span><a href="/?category=${encodeURIComponent(p.category)}">${esc(p.category)}</a></nav>
    <div class="product-layout"><div class="product-gallery"><div id="product-image" class="picture">${artwork(p)}</div>
    ${p.images.length>1?`<div class="gallery gallery-thumbs">${p.images.map((src,i)=>`<button type="button" data-photo="${i}" aria-label="Show photo ${i+1}" aria-pressed="${!i}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>`:''}</div>
    <div class="product-buy"><div class="eyebrow">${esc(p.category)} / ${esc(p.brand)}</div><h1>${esc(p.name)}</h1>
    <a href="#reviews" class="review-link">${reviews.length?`★ ${p.rating} · ${reviews.length} ${reviews.length===1?'review':'reviews'}`:'Read or write a review ↘'}</a>
    <strong class="product-price" id="variant-price"></strong><p class="variant-stock" id="availability" role="status"></p>
    <fieldset class="variant-grid"><legend>Configuration</legend>${variants.map((v,i)=>`<label class="variant-option"><input type="radio" name="variant" value="${i}" ${i===initial?'checked':''}><span><strong>${esc(v.label)}</strong><small>${money(v.price)}${v.stock?'':' · Sold out'}</small></span></label>`).join('')}</fieldset>
    <button class="primary buy-button" id="add">Add To Bag</button><p id="product-message" role="status"></p>
    <small class="muted">New condition · Prices include tax · Demo checkout</small></div></div>
    <div class="product-info"><section class="info-panel"><div class="eyebrow">PRODUCT DETAILS</div><h2>Overview</h2><p class="specs">${esc(p.description||`${p.name} is listed in our ${p.category.toLowerCase()} catalog. Specifications shown here are for demo purposes.`)}</p><h3>Specifications</h3><dl>${p.specs.split('\n').filter(Boolean).map((line,i)=>{const j=line.indexOf(':');return j>0?`<div><dt>${esc(line.slice(0,j))}</dt><dd>${esc(line.slice(j+1).trim())}</dd></div>`:`<div><dt>Feature ${i+1}</dt><dd>${esc(line)}</dd></div>`}).join('')}</dl>${p.link?`<a class="button-link" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">Product reference ↗</a>`:''}</section>
    <section class="info-panel"><div class="eyebrow">SETUP</div><h2>Compatibility</h2><p class="specs">${esc(p.compatibility||demo[0])}</p><h3>What's in the box</h3><ul>${(p.box||demo[1]).split('\n').filter(Boolean).map(v=>`<li>${esc(v)}</li>`).join('')}</ul>${!p.compatibility||!p.box?'<small class="muted">Sample details. Verify compatibility before purchase.</small>':''}</section></div>
    <section class="info-panel reviews-panel" id="reviews"><div class="eyebrow">CUSTOMER FEEDBACK</div><h2>Reviews</h2><div id="review-list"></div><div id="review-entry"></div></section></section>`;
  const selected=()=>variants[Number($('input[name="variant"]:checked').value)];
  const update=()=>{const v=selected();$('#variant-price').textContent=money(v.price);$('#availability').className=v.stock?'stock':'out';$('#availability').textContent=`${v.stock?'In stock':'Out of stock'} · ${v.sku}`;$('#add').disabled=!v.stock;$('#product-message').textContent='';};
  root.querySelectorAll('input[name="variant"]').forEach(el=>el.onchange=update);update();
  root.querySelectorAll('[data-photo]').forEach(btn=>btn.onclick=()=>{const i=Number(btn.dataset.photo);$('#product-image').innerHTML=`<img src="${esc(p.images[i])}" alt="${esc(p.name)} — photo ${i+1}">`;root.querySelectorAll('[data-photo]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));});
  $('#add').onclick=()=>{$('#product-message').textContent=addItem(p,selected())?'Added to your bag.':'The available quantity is already in your bag.';};
  renderReviews(p);
}
function renderReviews(p){
  const reviews=p.reviews||[], entry=$('#review-entry');
  $('#review-list').innerHTML=reviews.length?reviews.map(r=>`<article class="review"><div class="row"><strong>${esc(r.author)}</strong><span aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span></div><p class="specs">${esc(r.body)}</p></article>`).join(''):'<p>No Reviews So Far</p>';
  if(!user){entry.innerHTML='<button type="button" id="review-signin">Sign in to write a review</button>';$('#review-signin').onclick=()=>account('login',()=>{$('#dialog').close();renderReviews(p);});return;}
  if(user.role!=='customer')return;
  const own=reviews.find(r=>r.author===user.name);
  entry.innerHTML=`<form id="review-form" class="stack review-form"><h3>${own?'Edit your review':'Write a review'}</h3><label>Rating<select name="rating">${[5,4,3,2,1].map(n=>`<option value="${n}" ${own?.rating===n?'selected':''}>${n} / 5</option>`).join('')}</select></label><label>Your review<textarea name="body" maxlength="500" required>${esc(own?.body)}</textarea></label><button class="primary">${own?'Save review':'Post review'}</button><small id="review-status" role="status"></small></form>`;
  $('#review-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target), button=e.submitter;button.disabled=true;try{await api('review',{id:p.id,rating:Number(f.get('rating')),body:f.get('body')});await refreshProducts();detail(p.id);$('#review-status').textContent='Review saved.';}catch(err){$('#review-status').textContent=err.message;button.disabled=false;}};
}
function account(mode='login',next){if(user){if(user.role==='admin'){location.assign('/admin');return;}return history()}show(mode==='login'?'Sign in':'Create an account',`<div class="auth-intro"><span class="eyebrow">THETECHSHOP ACCOUNT</span><p>${mode==='login'?'Sign in to check out and track orders.':'Create an account to check out and leave product reviews.'}</p></div><form id="identity" class="stack auth-form">${mode==='signup'?'<label>Display name (optional)<input name="display_name" autocomplete="name" maxlength="100"></label><label>Email (optional)<input type="email" name="email" autocomplete="email" maxlength="254"></label>':''}<label>Username<input name="username" autocomplete="username" maxlength="40" required></label><label>Password<input name="password" type="password" ${mode==='signup'?'maxlength="128"':''} autocomplete="${mode==='login'?'current-password':'new-password'}" required></label><button class="primary auth-submit">${mode==='login'?'Sign in':'Sign up'}</button></form><div class="actions"><button id="toggle">${mode==='login'?'Create account':'Already have an account?'}</button></div><p>Demo customer access: user / user. Do not enter real personal information.</p>`);$('#toggle').onclick=()=>account(mode==='login'?'signup':'login',next);$('#identity').onsubmit=run(async e=>{user=await api(mode,Object.fromEntries(new FormData(e.target)));sessionLabel();if(user.role==='admin'){location.assign('/admin');return;}if(next)return next();location.assign('/')})}
function sessionLabel(){$('#account').textContent=user?.role==='admin'?'Admin':user?'Account':'Sign-in'}
async function logout(){await api('logout',{});user=null;sessionLabel();$('#dialog').close();if(location.pathname.startsWith('/products/'))route()}
function orderCard(o){return `<div class="panel"><div class="row"><strong>#${esc(o.id)}</strong><span>${esc(o.status)}</span></div><p>${o.items.map(i=>`${esc(i.name)} (${esc(i.label)}) × ${i.qty}`).join('<br>')}</p><p>${money(o.total)} · ${esc(o.payment)} · ${esc(o.created.slice(0,10))}</p>${o.tracking?`<p>Tracking: ${esc(o.tracking)}</p>`:''}<details><summary>Status history</summary>${o.events.map(e=>`<p>${esc(e.status)} · ${esc(new Date(e.at).toLocaleString())}</p>`).join('')}</details></div>`}
async function history(){const [orders,profile]=await Promise.all([api('orders'),api('me')]);show('Your account',`<div class="account-summary row"><div><div class="eyebrow">CUSTOMER PROFILE</div><strong>${esc(profile.display_name||user.name)}</strong><div class="meta">@${esc(user.name)}</div>${profile.email?`<small>${esc(profile.email)}</small>`:''}</div><button id="logout">Sign out</button></div><h3>Order history</h3>${orders.length?orders.map(orderCard).join(''):'<p>No orders yet.</p>'}`);$('#logout').onclick=run(logout)}
function showBag(){show('Shopping bag',bag.length?`${bag.map((i,n)=>{const p=products.find(p=>p.id===i.id),v=p&&options(p).find(v=>v.sku===i.sku);return `<div class="panel row"><div><strong>${esc(p?.name||'Unavailable item')}</strong><p>${v?`${esc(v.label)} · ${money(v.price)}`:'Remove this item before checkout.'}</p></div><label>Qty <input class="qty" data-qty="${n}" type="number" aria-label="Quantity for ${esc(p?.name||i.sku)}" min="1" max="99" value="${i.qty}"></label><button data-remove="${n}">Remove</button></div>`}).join('')}<p>Delivery and current totals are confirmed at checkout.</p><button class="primary" id="checkout">Review checkout</button>`:'<p>Your bag is empty.</p>');$('#content').querySelectorAll('[data-qty]').forEach(i=>i.onchange=()=>{bag[i.dataset.qty].qty=Math.max(1,Math.min(99,Math.trunc(Number(i.value))||1));updateBag();showBag()});$('#content').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{bag.splice(b.dataset.remove,1);updateBag();showBag()});if($('#checkout'))$('#checkout').onclick=run(()=>user?.role==='customer'?checkout():user?error(new Error('Sign in as a customer to check out.')):account('login',checkout))}
async function checkout(){
  let q=await api('quote',{lines:bag}), key=crypto.randomUUID();
  show('Review checkout',`<p>Pakistan delivery · Demo cash on delivery · Do not use real contact details.</p>
    <div class="panel" id="checkout-total"></div>
    <form id="coupon-form" class="stack"><label>Coupon code<input name="coupon" placeholder="Enter a code" required maxlength="30"></label><button type="submit">Apply coupon</button></form><div id="applied-coupons" class="actions"></div><p id="coupon-feedback" role="status">Demo codes: WELCOME10 and TECH500. Both can be used together.</p>
    <form class="stack" id="orderform"><label>Recipient<input name="recipient" maxlength="100" required></label><label>Phone<input name="phone" type="tel" maxlength="25" required></label><label>City<input name="city" maxlength="80" required></label><label>Street address<textarea name="address" maxlength="250" required></textarea></label><div class="actions"><button type="button" id="back">Back to bag</button><button class="primary" id="place">Place demo order</button></div></form>`);
  const drawTotal=()=>{
    $('#checkout-total').innerHTML=`${q.items.map(i=>`<div class="row"><span>${esc(i.name)} × ${i.qty}</span><span>${money(i.price*i.qty)}</span></div>`).join('')}<hr><div class="row"><span>Subtotal (tax included)</span><span>${money(q.subtotal)}</span></div>${q.discount?`<div class="row stock"><span>Coupon savings</span><span>−${money(q.discount)}</span></div>`:''}<div class="row"><span>Delivery</span><span>${money(q.shipping)}</span></div><div class="row"><strong>Total</strong><strong>${money(q.total)}</strong></div>`;
    $('#applied-coupons').innerHTML=q.coupons.map(c=>`<button data-coupon="${esc(c)}" aria-label="Remove ${esc(c)}">${esc(c)} ×</button>`).join('');
    $('#applied-coupons').querySelectorAll('button').forEach(b=>b.onclick=run(()=>updateCoupons(q.coupons.filter(c=>c!==b.dataset.coupon))));
  };
  async function updateCoupons(codes){const place=$('#place');place.disabled=true;try{q=await api('quote',{lines:bag,coupons:codes});drawTotal();}finally{place.disabled=false;}}
  drawTotal();
  $('#coupon-form').onsubmit=run(async e=>{const field=e.target.elements.coupon;await updateCoupons([...q.coupons,field.value]);field.value='';});
  $('#back').onclick=showBag;
  $('#orderform').onsubmit=run(async e=>{
    const payload={...Object.fromEntries(new FormData(e.target)),lines:bag,items:q.items,total:q.total,key,coupons:q.coupons};
    try{const order=await api('order',payload);bag=[];updateBag();show('Order placed',`${orderCard(order)}<button id="all-orders">View order history</button>`);$('#all-orders').onclick=run(history);refreshProducts().catch(console.error);}
    catch(err){if(!err.message.includes('Review the updated quote'))throw err;q=await api('quote',{lines:bag,coupons:q.coupons});drawTotal();error(err);}
  });
}
const tabs={orders:'All Orders',pending:'Pending Orders',delivered:'Delivered Orders',cancelled:'Cancelled Orders',products:'Products',users:'Users'};
function currentTab(){return tabs[location.hash.slice(1)]||tabs.orders}
function adminView(title, html){$('#admin-title').textContent=title;$('#admin-content').innerHTML=html;$('#admin-message').textContent=''}
function adminLogin(){
  $('#admin-nav').hidden=true;
  adminView('Admin sign in', `<p>Sign in with an administrator account to manage the store.</p><form id="admin-login" class="stack admin-form"><label>Username<input name="username" autocomplete="username" maxlength="40" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="primary">Sign in</button></form>`);
  $('#admin-login').onsubmit=run(async e=>{
    user=await api('login',Object.fromEntries(new FormData(e.target)));
    if(user.role!=='admin')throw new Error('This account does not have admin access.');
    await admin(currentTab());
  });
}
async function admin(tab=currentTab()){
 const data=await api('admin');
 const nav=$('#admin-nav');nav.hidden=false;
 const navLink=(key,label,count)=>`<a href="#${key}" ${label===tab?'aria-current="page"':''}>${label}${count===undefined?'':`<span>${count}</span>`}</a>`;
 const pending=o=>['Incoming','Pending','Dispatched','Delivery failed'].includes(o.status);
 nav.innerHTML=`<section class="admin-nav-card"><p class="eyebrow">ORDERS</p>${navLink('orders',tabs.orders,data.orders.length)}${navLink('pending',tabs.pending,data.orders.filter(pending).length)}${navLink('delivered',tabs.delivered,data.orders.filter(o=>o.status==='Delivered').length)}${navLink('cancelled',tabs.cancelled,data.orders.filter(o=>o.status==='Cancelled').length)}</section><section class="admin-nav-card"><p class="eyebrow">CATALOG</p>${navLink('products',tabs.products,data.products.length)}</section><section class="admin-nav-card"><p class="eyebrow">CUSTOMERS</p>${navLink('users',tabs.users,data.users.length)}</section><button id="admin-logout">Sign out</button>`;
 $('#admin-logout').onclick=run(async()=>{await api('logout',{});user=null;adminLogin()});
 adminView(tab,`<label>Search ${tab===tabs.products?'products':tab===tabs.users?'customers':'orders'} <input type="search" id="admin-search"></label><div id="admin-list"></div>`);
function list(){const q=$('#admin-search').value.toLowerCase(), el=$('#admin-list');if(tab===tabs.users){usersPanel(data.users,q);return;}if(tab===tabs.products){el.innerHTML=`<div class="actions"><button class="primary" id="new-product">Add product</button></div>`+data.products.filter(p=>[p.name,p.sku,...options(p).map(v=>v.sku)].join(' ').toLowerCase().includes(q)).map(p=>`<div class="panel row"><div><strong>${esc(p.name)}</strong><div class="meta">${esc(p.sku)} · ${stockOf(p)} in stock · ${p.active?'Listed':'Archived'} ${stockOf(p)<=3?'· Low stock':''}</div></div><button data-edit="${esc(p.id)}">Edit</button></div>`).join('');$('#new-product').onclick=()=>editor();el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editor(data.products.find(p=>p.id===b.dataset.edit)));return}
const orders=data.orders.filter(o=>(tab===tabs.orders||(tab===tabs.pending?pending(o):tab===tabs.delivered?o.status==='Delivered':o.status==='Cancelled'))&&[o.id,o.customer,o.address.city,o.address.phone,o.tracking,...o.items.map(i=>i.sku)].join(' ').toLowerCase().includes(q));el.innerHTML=orders.length?orders.map(o=>`${orderCard(o)}<details class="panel"><summary>Delivery & order actions</summary><p>${Object.values(o.address).map(esc).join('<br>')}</p>${data.states[o.status].length?`<form class="stack" data-order="${esc(o.id)}"><label>Next status<select name="status">${data.states[o.status].map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label>Tracking reference <input name="tracking" value="${esc(o.tracking)}" maxlength="100"></label><button>Update order</button></form>`:''}</details>`).join(''):'<p>No matching orders.</p>';el.querySelectorAll('[data-order]').forEach(f=>f.onsubmit=run(async e=>{await api('admin/status',{...Object.fromEntries(new FormData(e.target)),id:f.dataset.order});await refreshProducts();await admin(tab)}))}
$('#admin-search').oninput=list;list()}
function usersPanel(users, query=''){
  const list=$('#admin-list'), matching=users.filter(u=>[u.username,u.display_name,u.email].join(' ').toLowerCase().includes(query));
  list.innerHTML=matching.length?matching.map((u,i)=>`<article class="panel user-card"><div class="row"><div><strong>${esc(u.display_name||u.username)}</strong><div class="meta">@${esc(u.username)} · ${u.suspended?'Suspended':'Active'} · ${u.order_count} orders</div></div><button type="button" data-user="${i}">Manage</button></div><p>${esc(u.email||'No email on file')} · ${u.created?'Joined '+esc(u.created.slice(0,10)):'Join date unavailable'}</p></article>`).join(''):'<p>No matching registered customers. Demo accounts are not editable here.</p>';
  list.querySelectorAll('[data-user]').forEach(b=>b.onclick=()=>userEditor(matching[b.dataset.user]));
}
function userEditor(u){
  adminView('Manage customer',`<form class="stack admin-form" id="user-form"><div class="meta">@${esc(u.username)} · ${u.suspended?'Suspended':'Active'} · ${u.order_count} orders</div><label>Display name<input name="display_name" value="${esc(u.display_name)}" maxlength="100"></label><label>Email<input type="email" name="email" value="${esc(u.email)}" maxlength="254"></label><label>Set a new password<input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="Leave blank to keep unchanged"></label><small>Existing passwords cannot be viewed. Resetting a password signs the customer out.</small><button class="primary">Save customer</button></form><div class="actions"><button id="toggle-customer">${u.suspended?'Restore':'Suspend'} account</button><button id="delete-customer">Delete account</button><button id="back-users">Back to users</button></div>`);
  const save=async(action,fields={})=>{await api('admin/user',{...fields,username:u.username,action});await admin(tabs.users);$('#admin-message').textContent='Customer account updated.';};
  $('#user-form').onsubmit=run(e=>save('edit',Object.fromEntries(new FormData(e.target))));
  $('#toggle-customer').onclick=run(()=>save(u.suspended?'restore':'suspend'));
  $('#delete-customer').onclick=run(()=>{if(confirm(`Delete @${u.username}? Order records will be retained.`))return save('delete');});
  $('#back-users').onclick=run(()=>admin(tabs.users));
}
function editor(p={}){const field=(k,label,type='text',fallback='')=>`<label>${label}<input name="${k}" type="${type}" value="${esc(p[k]??fallback)}" ${type==='number'?'min="0" step="1"':''} required></label>`;adminView(p.id?'Edit product':'Add product',`<form id="product-form" class="stack admin-form">${field('name','Product name')}${field('brand','Brand')}${field('sku','Base SKU')}<label>Category<select name="category">${categories.slice(1).map(c=>`<option ${c===p.category?'selected':''}>${esc(c)}</option>`).join('')}</select></label>${field('price','Base price (PKR)','number')}${field('stock','Base stock','number',0)}${field('launch','Launch date','date',new Date().toISOString().slice(0,10))}<label>Description<textarea name="description" maxlength="3000">${esc(p.description)}</textarea></label><label>Compatibility<textarea name="compatibility" maxlength="500" placeholder="PlayStation 5, PC, laptop, mobile">${esc(p.compatibility)}</textarea></label><label>What's in the box (one item per line)<textarea name="box" maxlength="1000">${esc(p.box)}</textarea></label><label>Specifications<textarea name="specs" maxlength="2000" required>${esc(p.specs)}</textarea></label><label>Product reference URL (optional)<input type="url" name="link" maxlength="500" value="${esc(p.link)}" placeholder="https://"></label>${p.id&&p.active?`<p>Storefront link: <a href="${productURL(p.id)}" target="_blank" rel="noopener">${productURL(p.id)} ↗</a></p>`:''}<label>Gallery (one uploaded image path or HTTPS URL per line)<textarea name="images">${esc(p.images?.join('\n'))}</textarea></label><div class="actions"><label>Product photo (JPEG, PNG, WebP; max 2 MiB)<input type="file" id="product-photo" accept="image/jpeg,image/png,image/webp"></label><button type="button" id="upload-photo">Upload photo</button></div><label>Variants, one per line: SKU | label | PKR | stock<textarea name="choices">${esc(p.choices?.map(v=>[v.sku,v.label,v.price,v.stock].join(' | ')).join('\n'))}</textarea></label><label><span><input type="checkbox" name="active" ${p.active!==false?'checked':''}> Listed in catalog</span></label><div class="actions"><button id="admin-back" type="button">Back</button><button class="primary">Save product</button></div></form>`);$('#admin-back').onclick=run(()=>admin('Products'));$('#upload-photo').onclick=run(uploadPhoto);$('#product-form').onsubmit=run(async e=>{const f=Object.fromEntries(new FormData(e.target));const lines=v=>v.split('\n').map(s=>s.trim()).filter(Boolean);f.choices=lines(f.choices).map(line=>{const parts=line.split('|').map(s=>s.trim());if(parts.length!==4||parts.some(s=>!s))throw new Error('Each variant needs SKU, label, price, and stock.');const [sku,label,price,stock]=parts;return {sku,label,price:Number(price),stock:Number(stock)}});await api('admin/product',{...f,id:p.id||'',price:Number(f.price),stock:Number(f.stock),active:!!f.active,images:lines(f.images)});await refreshProducts();await admin('Products');$('#admin-message').textContent='Product saved.'})}
async function uploadPhoto(){
  const file=$('#product-photo').files[0], gallery=$('#product-form').elements.images;
  if(!file||file.size>2*1024*1024)throw new Error('Choose a JPEG, PNG, or WebP file up to 2 MiB.');
  if(gallery.value.split('\n').filter(line=>line.trim()).length>=8)throw new Error('A product can have at most eight images.');
  const data=await new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(new Error('Could not read the image.'));reader.readAsDataURL(file);
  });
  const {url}=await api('admin/upload',{image:data});
  gallery.value=[gallery.value.trim(),url].filter(Boolean).join('\n');
  $('#product-photo').value='';
  $('#admin-message').textContent='Photo uploaded. Save the product to publish it in the gallery.';
}
async function refreshProducts(){products=await api('products');if(!adminPage&&$('#products'))draw()}
function route(){const match=location.pathname.match(/^\/products\/([a-f0-9]+)$/);if(match)detail(match[1]);else if(/^#product\/[a-f0-9]+$/.test(location.hash))location.replace(productURL(location.hash.slice(9)));}
if(adminPage){window.addEventListener('hashchange',run(()=>user?.role==='admin'?admin(currentTab()):adminLogin()));api('me').then(v=>{user=v;return user?.role==='admin'?admin(currentTab()):adminLogin()}).catch(error)}else{
$('#close').onclick=()=>$('#dialog').close();$('#browse').onclick=()=>$('#catalog').scrollIntoView({behavior:'smooth'});$('#search').onsubmit=e=>{e.preventDefault();$('#suggestions').hidden=true;if(location.pathname.startsWith('/products/')){location.assign('/?q='+encodeURIComponent($('#query').value.trim()));return;}query=$('#query').value.trim();category=categories[0];drawCategories();draw();$('#catalog').scrollIntoView({behavior:'smooth'})};$('#query').oninput=()=>{if($('#products')&&!$('#query').value&&query){query='';draw()}};['#price','#rating','#date','#sort'].forEach(sel=>$(sel).addEventListener('input',draw));$('#account').onclick=run(()=>account());$('#cart').onclick=showBag;window.addEventListener('hashchange',route);const params=new URLSearchParams(location.search);$('#query').value=query=params.get('q')||'';if(categories.includes(params.get('category')))category=params.get('category');wireSearch();$('#clear-filters').onclick=()=>{for(const [id,value] of Object.entries({price:'',rating:'0',date:'',sort:'new'}))$('#'+id).value=value;draw();};updateBag();drawCategories();Promise.all([refreshProducts(),api('me').then(v=>{user=v;sessionLabel()})]).then(route).catch(e=>{$('#result').textContent=e.message});

}
