'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), money=n=>'Rs. '+Number(n).toLocaleString('en-PK');
const categories=['All products','Keyboards','Monitors','Controllers','Mice','Webcams','Audio','Accessories'];
const icons=['','<rect x="7" y="20" width="50" height="24" rx="4"/><path d="M13 28h38M13 35h38M23 41h18"/>','<rect x="8" y="11" width="48" height="32" rx="3"/><path d="M32 43v10m-11 0h22"/>','<path d="M20 22h24c9 0 14 16 11 22s-10 2-15-4H24c-5 6-12 10-15 4s2-22 11-22Z M21 27v10m-5-5h10m16-3h1m5 6h1"/>','<rect x="18" y="8" width="28" height="48" rx="14"/><path d="M18 26h28M32 8v18"/>','<rect x="8" y="19" width="48" height="24" rx="8"/><circle cx="32" cy="31" r="8"/><path d="M25 50h14m-7-7v7"/>','<path d="M12 37v-6a20 20 0 0 1 40 0v6"/><rect x="9" y="33" width="13" height="19" rx="4"/><rect x="42" y="33" width="13" height="19" rx="4"/>','<path d="M10 23 32 10l22 13v23L32 57 10 46Z M10 23l22 12 22-12M32 35v22"/>'];
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Keep the current session usable. */}}
function storedBag(){const value=read('tts-bag',[]);return Array.isArray(value)?value.filter(i=>i&&typeof i.id==='string'&&typeof i.sku==='string'&&Number.isInteger(i.qty)&&i.qty>0&&i.qty<=99):[];}
let checkoutBagChanged=null, savedOnly=false;
const savedValue=read('tts-saved',[]), saved=new Set(Array.isArray(savedValue)?savedValue.filter(id=>typeof id==='string'):[]);
let products=[], user=null, category=categories[0], bag=storedBag(), query='';
const motionObserver=typeof IntersectionObserver!=='undefined'&&!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('scroll-in');motionObserver.unobserve(entry.target);}}, {threshold:.08}):null;
function animateVisible(){document.querySelectorAll('.card:not(.scroll-in),.info-panel:not(.scroll-in),.admin-nav-card:not(.scroll-in)').forEach(el=>motionObserver?.observe(el));}
async function api(path,data){const r=await fetch('/api/'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const body=await r.json();if(!r.ok)throw new Error(body.error||'Request failed.');return body}
function show(title,html){if(title!=='Shopping bag')$('#dialog').classList.remove('bag-drawer');$('#dialog-title').textContent=title;$('#content').innerHTML=html;$('#message').textContent='';if(!$('#dialog').open)$('#dialog').showModal()}
const adminPage=!!$('#admin-page');
function error(e){$(adminPage?'#admin-message':'#message').textContent=e.message}
function run(fn){return async e=>{e?.preventDefault();const button=e?.submitter||e?.currentTarget;if(button instanceof HTMLButtonElement)button.disabled=true;$(adminPage?'#admin-message':'#message').textContent='';try{await fn(e)}catch(err){if(!adminPage&&!$('#dialog').open)show('Something went wrong','');error(err)}finally{if(button instanceof HTMLButtonElement)button.disabled=false}}}
function updateBag(persist=true){if(persist)save('tts-bag',bag);$('#count').textContent=bag.reduce((s,i)=>s+i.qty,0);syncBagButtons();checkoutBagChanged?.();}
function options(p){return p.choices.length?p.choices:[{sku:p.sku,label:'Standard',price:p.price,stock:p.stock}]}
const productURL=id=>`/products/${encodeURIComponent(id)}`;
const priceOf=p=>Math.min(...options(p).map(v=>v.price));
const stockOf=p=>options(p).reduce((n,v)=>n+v.stock,0);
function drawCategories(){ $('#categories').innerHTML=categories.map(c=>`<button class="${category===c?'active':''}" aria-pressed="${category===c}">${esc(c)}</button>`).join('');$('#categories').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{category=categories[i];if(!$('#products')){location.assign('/?category='+encodeURIComponent(category));return;}drawCategories();draw();$('#catalog').scrollIntoView({behavior:'smooth'})})}
function artwork(p, photo=p.cover??p.images[0], alt=''){return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[categories.indexOf(p.category)]}</svg>${photo?`<img src="${esc(photo)}" alt="${esc(alt)}" loading="lazy">`:''}`}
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
    e.preventDefault();if(e.key==='ArrowUp'&&i===0)input.focus();else links[i<0?(e.key==='ArrowDown'?0:links.length-1):(i+(e.key==='ArrowDown'?1:-1)+links.length)%links.length].focus();
  });
}
function updateSavedControl(){const button=$('#saved-products');if(button){button.textContent=`Saved (${saved.size})`;button.setAttribute('aria-pressed',String(savedOnly));}}
function draw(){const q=query.toLowerCase().trim(), max=$('#price').value===''?Infinity:Number($('#price').value), rating=Number($('#rating').value), after=$('#date').value, sort=$('#sort').value;const list=products.filter(p=>(!savedOnly||saved.has(p.id))&&(!$('#in-stock').checked||stockOf(p)>0)&&(category===categories[0]||p.category===category)&&priceOf(p)<=max&&p.rating>=rating&&p.launch>=after&&q.split(/\s+/).every(word=>[p.name,p.category,p.brand,p.specs,...options(p).flatMap(v=>[v.sku,v.label]),p.sku].join(' ').toLowerCase().includes(word))).sort((a,b)=>sort==='low'?priceOf(a)-priceOf(b):sort==='high'?priceOf(b)-priceOf(a):sort==='rating'?b.rating-a.rating:b.launch.localeCompare(a.launch));
$('#catalog-title').textContent=savedOnly?'Saved products':query?'Search results':category===categories[0]?'Latest arrivals':category;
$('#result').textContent=`${list.length} ${list.length===1?'product':'products'}`;
let suggestion='';if(!list.length&&!savedOnly&&q.length>2){const words=[...new Set(products.flatMap(p=>p.name.toLowerCase().match(/[\w-]+/g)||[]))];suggestion=q.split(/\s+/).map(w=>words.reduce((best,v)=>distance(w,v)<distance(w,best)&&distance(w,v)<=2?v:best,w+'\u0000\u0000\u0000')).map((w,i)=>w.includes('\u0000')?q.split(/\s+/)[i]:w).join(' ');if(suggestion===q)suggestion=''}
$('#products').innerHTML=list.length?list.map(p=>`<article class="card"><button type="button" class="save-product" data-save="${esc(p.id)}" aria-label="Save ${esc(p.name)}" aria-pressed="${saved.has(p.id)}">${saved.has(p.id)?'♥':'♡'}</button><a class="picture" href="${productURL(p.id)}" aria-label="View ${esc(p.name)}">${artwork(p)}</a><div class="card-body"><div class="row meta"><span>${esc(p.category)}</span><span>${p.reviews?.length?'★ '+p.rating:p.rating?'★ '+p.rating:'Not rated'}</span></div><h3><a href="${productURL(p.id)}">${esc(p.name)}</a></h3><div class="row"><strong>${p.choices.length?'From ':''}${money(priceOf(p))}</strong><small class="${stockOf(p)?'stock':'out'}">${stockOf(p)?'In stock':'Out of stock'}</small></div><button type="button" class="card-add" data-bag="${esc(p.id)}" ${stockOf(p)||inBag(p.id)?'':'disabled'}>${inBag(p.id)?'Remove':'Add To Bag'}</button></div></article>`).join(''):`<div class="panel">${suggestion?`<button id="suggest">Did you mean “${esc(suggestion)}”?</button>`:'No products match. Try a different search or adjust your filters.'}</div>`;
syncBagButtons();animateVisible();
$('#products').querySelectorAll('[data-save]').forEach(button=>button.onclick=()=>{
  const id=button.dataset.save;if(saved.has(id))saved.delete(id);else saved.add(id);
  save('tts-saved',[...saved]);updateSavedControl();
  if(savedOnly){draw();($('#products [data-save]')||$('#saved-products')).focus();}
  else{button.setAttribute('aria-pressed',String(saved.has(id)));button.textContent=saved.has(id)?'♥':'♡';}
});
$('#products').querySelectorAll('[data-bag]').forEach(button=>button.onclick=()=>{
  if(button.dataset.pending)return;
  const p=products.find(item=>item.id===button.dataset.bag);
  if(inBag(p.id)){bagFeedback(button,p.name+' removed from your bag.',true);removeBagItems(p.id);return;}
  if(options(p).length>1){location.assign(productURL(p.id));return;}
  if(addItem(p,options(p)[0]))bagFeedback(button,p.name+' added to your bag.');
});
if($('#suggest'))$('#suggest').onclick=()=>{$('#query').value=query=suggestion;draw()};
}
const specLabels={Keyboards:['Layout','Switches'],Monitors:['Refresh / size','Panel / resolution'],Controllers:['Connection','Platform'],Mice:['Connection','Sensor'],Webcams:['Resolution','Connection']};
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
  const gallery=p.images.length?p.images:(p.cover?[p.cover]:[]);
  const referencePhotos=[p.cover,...gallery].some(url=>url?.startsWith('/catalog/'));
  const variants=options(p), initial=Math.max(0,variants.findIndex(v=>v.stock>0)), reviews=p.reviews||[], demo=demoDetails[p.category]||['Check the connection requirements for your device.','Product\nQuick-start guide'];
  root.innerHTML=`<section class="product-page">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Store</a><span>›</span><a href="/?category=${encodeURIComponent(p.category)}">${esc(p.category)}</a></nav>
    <div class="product-layout"><div class="product-gallery"><div id="product-image" class="picture">${artwork(p,gallery[0]||'',p.name+' — photo 1')}</div>
    ${gallery.length>1?`<div class="gallery gallery-thumbs">${gallery.map((src,i)=>`<button type="button" data-photo="${i}" aria-label="Show photo ${i+1}" aria-pressed="${!i}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>`:''}${referencePhotos?'<small class="catalog-photo-note">Reference product photography.</small>':''}</div>
    <div class="product-buy"><div class="eyebrow">${esc(p.category)} / ${esc(p.brand)}</div><h1>${esc(p.name)}</h1>
    <a href="#reviews" class="review-link">${reviews.length?`★ ${p.rating} · ${reviews.length} ${reviews.length===1?'review':'reviews'}`:'Read or write a review ↘'}</a>
    <strong class="product-price" id="variant-price"></strong><p class="variant-stock" id="availability" role="status"></p>
    <fieldset class="variant-grid"><legend>Configuration</legend>${variants.map((v,i)=>`<label class="variant-option"><input type="radio" name="variant" value="${i}" ${i===initial?'checked':''}><span><strong>${esc(v.label)}</strong>${v.specs?`<small class="specs">${esc(v.specs)}</small>`:''}<small>${money(v.price)}${v.stock?'':' · Sold out'}</small></span></label>`).join('')}</fieldset>
    <button class="primary buy-button" id="add">Add To Bag</button><p id="product-message" role="status"></p>
    <small class="muted">New condition · Prices include tax</small></div></div>
    <div class="product-info"><section class="info-panel"><div class="eyebrow">PRODUCT DETAILS</div><h2>Overview</h2><p class="specs">${esc(p.description||'Verify specifications before purchase.')}</p><h3>Specifications</h3><dl>${p.specs.split('\n').filter(Boolean).map((line,i)=>{const j=line.indexOf(':');return j>0?`<div><dt>${esc(line.slice(0,j))}</dt><dd>${esc(line.slice(j+1).trim())}</dd></div>`:`<div><dt>${esc((specLabels[p.category]||[])[i]||'Detail')}</dt><dd>${esc(line)}</dd></div>`}).join('')}</dl>${p.link?`<a class="button-link" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">Product reference ↗</a>`:''}</section>
    <section class="info-panel"><div class="eyebrow">SETUP</div><h2>Compatibility</h2><p class="specs">${esc(p.compatibility||demo[0])}</p><h3>What's in the box</h3><ul>${(p.box||demo[1]).split('\n').filter(Boolean).map(v=>`<li>${esc(v)}</li>`).join('')}</ul>${!p.compatibility||!p.box?'<small class="muted">Sample details. Verify compatibility before purchase.</small>':''}</section></div>
    <section class="info-panel reviews-panel" id="reviews"><div class="eyebrow">CUSTOMER FEEDBACK</div><h2>Reviews</h2><div class="review-layout"><div id="review-list"></div><div id="review-entry"></div></div></section></section>`;
  const selected=()=>variants[Number($('input[name="variant"]:checked').value)];
  const addButton=$('#add');
  addButton.refreshBagState=()=>{if(addButton.dataset.pending)return;const v=selected(), active=inBag(p.id,v.sku);addButton.textContent=active?'Remove':'Add To Bag';addButton.classList.toggle('remove-state',active);addButton.disabled=!active&&!v.stock;};
  const update=()=>{const v=selected();$('#variant-price').textContent=money(v.price);$('#availability').className=v.stock?'stock':'out';$('#availability').textContent=`${v.stock?'In stock':'Out of stock'} · ${v.sku}`;$('#add').refreshBagState();$('#product-message').textContent='';};
  root.querySelectorAll('input[name="variant"]').forEach(el=>el.onchange=update);update();
  root.querySelectorAll('[data-photo]').forEach(btn=>btn.onclick=()=>{const i=Number(btn.dataset.photo);$('#product-image').innerHTML=`<img src="${esc(gallery[i])}" alt="${esc(p.name)} — photo ${i+1}">`;root.querySelectorAll('[data-photo]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));});
  const thumbnails=[...root.querySelectorAll('[data-photo]')];
  thumbnails.forEach((button,i)=>button.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?thumbnails.length-1:(i+(e.key==='ArrowRight'?1:-1)+thumbnails.length)%thumbnails.length;thumbnails[next].click();thumbnails[next].focus();}));
  addButton.onclick=()=>{if(addButton.dataset.pending)return;const v=selected();if(inBag(p.id,v.sku)){bagFeedback(addButton,'',true);removeBagItems(p.id,v.sku);$('#product-message').textContent='Removed from your bag.';}else if(addItem(p,v)){bagFeedback(addButton,'');$('#product-message').textContent='Added to your bag.';}};
  renderReviews(p);animateVisible();
}
function renderReviews(p){
  const reviews=p.reviews||[], entry=$('#review-entry');
  $('#review-list').innerHTML=reviews.length?reviews.map(r=>`<article class="review"><div class="row"><strong>${esc(r.author)}</strong><span aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span></div><p class="specs">${esc(r.body)}</p></article>`).join(''):'<p class="review-empty">No reviews yet</p>';
  if(!user){entry.innerHTML='<button type="button" id="review-signin">Sign in to write a review</button>';$('#review-signin').onclick=()=>account('login',()=>{$('#dialog').close();renderReviews(p);});return;}
  if(user.role!=='customer')return;
  const own=reviews.find(r=>r.author===user.name);
  entry.innerHTML=`<form id="review-form" class="stack review-form"><h3>${own?'Edit your review':'Write a review'}</h3><label>Rating<select name="rating">${[5,4,3,2,1].map(n=>`<option value="${n}" ${own?.rating===n?'selected':''}>${n} / 5</option>`).join('')}</select></label><label>Your review<textarea name="body" maxlength="500" required>${esc(own?.body)}</textarea></label><button class="primary">${own?'Save review':'Post review'}</button><small id="review-status" role="status"></small></form>`;
  $('#review-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target), button=e.submitter;button.disabled=true;try{await api('review',{id:p.id,rating:Number(f.get('rating')),body:f.get('body')});await refreshProducts();detail(p.id);$('#review-status').textContent='Review saved.';}catch(err){$('#review-status').textContent=err.message;button.disabled=false;}};
}
function account(mode='login',next){if(user){if(user.role==='admin'){location.assign('/admin');return;}return history()}show(mode==='login'?'Sign in':'Create an account',`<div class="auth-intro"><span class="eyebrow">THETECHSHOP ACCOUNT</span><p>${mode==='login'?'Sign in to check out and track orders.':'Create an account to check out and leave product reviews.'}</p></div><form id="identity" class="stack auth-form">${mode==='signup'?'<label>Display name (optional)<input name="display_name" autocomplete="name" maxlength="100"></label><label>Email (optional)<input type="email" name="email" autocomplete="email" maxlength="254"></label>':''}<label>Username<input name="username" autocomplete="username" maxlength="40" required></label><label>Password<input name="password" type="password" ${mode==='signup'?'maxlength="128"':''} autocomplete="${mode==='login'?'current-password':'new-password'}" required></label><button class="primary auth-submit">${mode==='login'?'Sign in':'Sign up'}</button></form><div class="actions"><button id="toggle">${mode==='login'?'Create account':'Already have an account?'}</button></div>`);$('#toggle').onclick=()=>account(mode==='login'?'signup':'login',next);$('#identity').onsubmit=run(async e=>{user=await api(mode,Object.fromEntries(new FormData(e.target)));sessionLabel();if(user.role==='admin'){location.assign('/admin');return;}if(next)return next();location.assign('/')})}
function sessionLabel(){$('#account').textContent=user?.role==='admin'?'Admin':user?'Account':'Sign-in'}
async function logout(){await api('logout',{});user=null;sessionLabel();$('#dialog').close();if(location.pathname.startsWith('/products/'))route()}
function orderCard(o){return `<div class="panel"><div class="row"><strong>#${esc(o.id)}</strong><span>${esc(o.status)}</span></div><p>${o.items.map(i=>`${esc(i.name)} (${esc(i.label)}) × ${i.qty}`).join('<br>')}</p><p>${money(o.total)} · ${esc((o.payment||'').replace(/^Demo(?: · )?/,''))} · ${esc(o.created.slice(0,10))}</p>${o.tracking?`<p>Tracking: ${esc(o.tracking)}</p>`:''}<details><summary>Status history</summary>${o.events.map(e=>`<p>${esc(e.status)} · ${esc(new Date(e.at).toLocaleString())}</p>`).join('')}</details></div>`}
async function history(){if(user?.role==='showcase'){const orders=read('tts-orders',[]);show('Order history',Array.isArray(orders)&&orders.length?orders.map(orderCard).join(''):'<p>No orders yet.</p>');return;}const [orders,profile]=await Promise.all([api('orders'),api('me')]);show('Your account',`<div class="account-summary row"><div><div class="eyebrow">CUSTOMER PROFILE</div><strong>${esc(profile.display_name||user.name)}</strong><div class="meta">@${esc(user.name)}</div>${profile.email?`<small>${esc(profile.email)}</small>`:''}</div><button id="logout">Sign out</button></div><h3>Order history</h3>${orders.length?orders.map(orderCard).join(''):'<p>No orders yet.</p>'}`);$('#logout').onclick=run(logout)}
function inBag(id,sku){return bag.some(i=>i.id===id&&(!sku||i.sku===sku));}
function syncBagButtons(){
  document.querySelectorAll('[data-bag]').forEach(button=>{
    if(button.dataset.pending)return;
    const active=inBag(button.dataset.bag);
    button.textContent=active?'Remove':'Add To Bag';button.classList.toggle('remove-state',active);
    button.disabled=!active&&!stockOf(products.find(p=>p.id===button.dataset.bag));
  });
  const productButton=$('#add');if(productButton?.refreshBagState)productButton.refreshBagState();
}
function removeBagItems(id,sku){bag=bag.filter(i=>i.id!==id||(sku&&i.sku!==sku));updateBag();}
function bagFeedback(button,label,removed=false){
  clearTimeout(button.bagTimer);button.dataset.pending='true';
  button.innerHTML=removed?'<span aria-hidden="true">−</span> Removed':'<svg aria-hidden="true" viewBox="0 0 24 24" class="bag-check"><path d="m5 12 4 4 10-10"/></svg> Added';
  button.classList.remove('bag-confirm','bag-removing');void button.offsetWidth;button.classList.add(removed?'bag-removing':'bag-confirm');
  button.bagTimer=setTimeout(()=>{delete button.dataset.pending;button.classList.remove('bag-confirm','bag-removing');if(button.isConnected)syncBagButtons();},650);
  $('#catalog-feedback')?.replaceChildren(label);
}
function showBag(){
  const subtotal=bag.reduce((sum,i)=>{const p=products.find(p=>p.id===i.id);return sum+(p?options(p).find(v=>v.sku===i.sku)?.price||0:0)*i.qty;},0);
  $('#dialog').classList.add('bag-drawer');
  show('Shopping bag',bag.length?`<div class="bag-items">${bag.map((i,n)=>{
    const p=products.find(p=>p.id===i.id),v=p&&options(p).find(v=>v.sku===i.sku), name=p?.name||'Unavailable item';
    return `<article class="bag-line" data-line="${n}"><a class="picture" href="${p?productURL(p.id):'/'}" aria-label="View ${esc(name)}">${p?artwork(p):''}</a><div class="bag-line-info"><strong>${esc(name)}</strong><small>${v?esc(v.label):'No longer available'}</small><div class="bag-line-actions"><div class="bag-stepper" aria-label="Quantity"><button type="button" data-step="-1" data-index="${n}" aria-label="Decrease ${esc(name)} quantity" ${i.qty<=1?'disabled':''}>−</button><span>${i.qty}</span><button type="button" data-step="1" data-index="${n}" aria-label="Increase ${esc(name)} quantity" ${i.qty>=Math.min(v?.stock||0,99)?'disabled':''}>+</button></div><button type="button" class="bag-remove" data-remove="${n}" aria-label="Remove ${esc(name)}">Remove</button></div></div><strong class="bag-line-price">${v?money(v.price*i.qty):'—'}</strong></article>`;
  }).join('')}</div><div class="bag-summary"><div class="row"><span>Subtotal</span><strong>${money(subtotal)}</strong></div><p>Delivery and discounts are calculated at checkout.</p><button class="primary" id="checkout">${checkoutPath.test(location.pathname)?'Return to checkout':'Go to checkout'} <span aria-hidden="true">→</span></button></div>`:'<div class="bag-empty"><div aria-hidden="true">▱</div><h3>Your bag is empty</h3><p>Items you add will appear here.</p><button type="button" id="continue-shopping" class="button-link">Continue shopping</button></div>');
  $('#content').querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{bag[b.dataset.index].qty+=Number(b.dataset.step);updateBag();const key=`[data-index="${b.dataset.index}"][data-step="${b.dataset.step}"]`;showBag();const next=$(key);if(next?.disabled)next.parentElement.querySelector('button:not(:disabled)')?.focus();else next?.focus();});
  $('#content').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{
    const item=bag[b.dataset.remove], line=b.closest('.bag-line');b.disabled=true;line.querySelectorAll('button').forEach(btn=>btn.disabled=true);line.classList.add('leaving');
    setTimeout(()=>{const n=bag.indexOf(item);if(n>=0)bag.splice(n,1);updateBag();if($('#dialog').open&&$('#dialog').classList.contains('bag-drawer')){showBag();($('#content [data-remove]')||$('#continue-shopping'))?.focus();}},window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?0:180);
  });
  if($('#checkout'))$('#checkout').onclick=checkout;
  if($('#continue-shopping'))$('#continue-shopping').onclick=()=>{$('#dialog').close();if(location.pathname==='/')$('#catalog')?.scrollIntoView();else location.assign('/');};
}
const checkoutPath=/^\/checkout\/?$/;
const providers=[['jazzcash','JazzCash','webp'],['easypaisa','Easypaisa','webp'],['hbl','HBL','webp'],['card','Credit / Debit Card','svg']];
const checkoutModes=[['upfront','Pay upfront','One payment'],['emi','EMI','Pay in installments'],['cod','Cash on delivery','Rs. 250 security fee']];
function checkout(){if(checkoutPath.test(location.pathname)){$('#dialog').close();return;}location.assign('/checkout');}
async function renderCheckout(){
  checkoutBagChanged=null;
  const root=$('main');document.title='Checkout — TheTechShop';
  root.innerHTML=`<section class="checkout-page"><nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Store</a><span>›</span><span>Checkout</span></nav><div class="checkout-heading"><div><div class="eyebrow">ORDER REVIEW</div><h1>Checkout</h1></div><button type="button" id="edit-bag">Edit bag</button></div><div id="checkout-body"></div></section>`;
  $('#edit-bag').onclick=showBag;
  if(!bag.length){$('#checkout-body').innerHTML='<div class="checkout-card"><h2>Your bag is empty</h2><p>Choose something from the catalog to get started.</p><a href="/" class="button-link">Browse products</a></div>';return;}
  if(!['customer','showcase'].includes(user?.role)){
    $('#checkout-body').innerHTML=`<div class="checkout-card"><h2>${user?'Customer account required':'Sign in to continue'}</h2><p>${user?'Admin accounts cannot place customer orders.':'Your bag is saved on this device.'}</p><button type="button" class="primary" id="checkout-signin">${user?'Sign out':'Sign in'}</button></div>`;
    $('#checkout-signin').onclick=run(async()=>{if(user){await logout();await renderCheckout();}else account('login',()=>{$('#dialog').close();return renderCheckout();});});return;
  }
  let q=null,busy=false,coupons=[];
  $('#checkout-body').innerHTML=`<form class="checkout-layout" id="checkout-form"><div class="checkout-steps">
    <section class="checkout-card" aria-labelledby="delivery-title"><div class="step-title"><span>01</span><div><h2 id="delivery-title">Delivery details</h2><p>Delivery is available within Pakistan.</p></div></div>
    <div class="form-grid"><label>Full name<input name="recipient" autocomplete="shipping name" maxlength="100" required placeholder="Recipient name"></label><label>Phone number<input name="phone" type="tel" autocomplete="shipping tel" maxlength="25" required placeholder="03XX XXXXXXX"></label><label>City<input name="city" autocomplete="shipping address-level2" maxlength="80" required placeholder="e.g. Rawalpindi"></label><label>Country<input value="Pakistan" readonly></label><label class="wide">Street address<textarea name="address" autocomplete="shipping street-address" maxlength="250" required placeholder="House, street, and area"></textarea></label></div></section>
    <section class="checkout-card" aria-labelledby="payment-title"><div class="step-title"><span>02</span><div><h2 id="payment-title">Payment</h2><p>Choose how you’d like to pay.</p></div></div>
    <fieldset class="choice-field"><legend class="sr-only">Payment option</legend><div class="payment-modes">${checkoutModes.map(([id,label,sub],i)=>`<label class="payment-choice"><input type="radio" name="payment_mode" value="${id}" ${i?'':'checked'}><span><strong>${label}</strong><small>${sub}</small></span></label>`).join('')}</div></fieldset>
    <fieldset id="provider-field" class="choice-field"><legend>Payment method</legend><div class="providers">${providers.map(([id,label,ext],i)=>`<label class="provider"><input type="radio" name="payment_channel" value="${id}" ${i===3?'checked':''}><img src="/payments/${id}.${ext}" alt=""><span>${label}</span></label>`).join('')}</div></fieldset>
    <fieldset class="choice-field installment-field" id="emi-field" hidden><legend>Installment term</legend><label for="emi-months" class="sr-only">Months</label><select id="emi-months">${[3,6,12,24,36].map(n=>`<option value="${n}">${n} months</option>`).join('')}</select><p id="emi-estimate" aria-live="polite"></p></fieldset><div id="provider-details"></div></section></div>
    <aside class="checkout-card checkout-summary" aria-labelledby="summary-title"><div class="step-title"><span>03</span><div><h2 id="summary-title">Order summary</h2><p>Review your items and total.</p></div></div><div id="checkout-items"></div>
    <div class="promo-block"><label for="checkout-coupon">Coupon code</label><div class="coupon-entry"><input id="checkout-coupon" maxlength="30" placeholder="Enter code"><button type="button" id="apply-coupon">Apply</button></div><small>WELCOME10 and TECH500 can be combined.</small><div id="applied-coupons" class="actions"></div></div>
    <div id="checkout-totals" aria-live="polite"></div><p id="checkout-feedback" role="status"></p><button class="primary place-order" id="place" disabled>Place Order</button></aside></form>`;
  const form=$('#checkout-form'), channelField=$('#provider-field');
  const termField=$('#emi-field'), monthsField=$('#emi-months');
  const payment=()=>{const mode=form.elements.payment_mode.value;return {payment_mode:mode,payment_channel:mode==='cod'?'':form.elements.payment_channel.value,emi_months:mode==='emi'?Number(monthsField.value):null};};
  const wallet=()=>['jazzcash','easypaisa','hbl'].includes(payment().payment_channel);
  function setPaymentUI(){
    const {payment_mode:mode,payment_channel:channel}=payment(), extra=$('#provider-details');
    channelField.hidden=channelField.disabled=mode==='cod';termField.hidden=termField.disabled=mode!=='emi';
    $('#place').hidden=wallet();
    if(wallet()){
      const title=providers.find(p=>p[0]===channel)[1];
      extra.innerHTML=`<div class="provider-detail"><strong>${title} account</strong><div class="account-entry"><label class="sr-only" for="sample-account">${title} mobile number</label><input id="sample-account" autocomplete="off" type="tel" inputmode="numeric" placeholder="03XXXXXXXXX" spellcheck="false"><button type="button" class="primary pay-button" id="wallet-pay" disabled>Pay <span aria-hidden="true">↗</span></button></div></div>`;
      $('#sample-account').oninput=e=>{$('#wallet-pay').disabled=!/^03[0-9]{9}$/.test(e.target.value);};
      $('#wallet-pay').onclick=()=>{if(/^03[0-9]{9}$/.test($('#sample-account').value))location.assign('/payment-info');};
    }else if(channel==='card'){
      extra.innerHTML=`<div class="provider-detail"><strong>Card details</strong><div class="form-grid"><label class="wide">Card number<input value="4242 4242 4242 4242" readonly></label><label>Expiry<input value="12 / 30" readonly></label><label>CVV<input value="123" readonly></label></div></div>`;
    }else extra.innerHTML='';
  }
  function setBusy(next){busy=next;$('#place').disabled=next||!q;$('#apply-coupon').disabled=next;form.querySelectorAll('[data-remove-code]').forEach(b=>b.disabled=next);}
  function draw(){
    if(q.emi){for(const plan of q.emi_plans){const option=[...monthsField.options].find(o=>Number(o.value)===plan.months);option.textContent=`${plan.months} months · ${plan.rate}% annual flat`; }$('#emi-estimate').textContent=`${money(q.emi.installment)} per month${q.emi.final!==q.emi.installment?` · final payment ${money(q.emi.final)}`:''} · delivery separate`; }
    $('#checkout-items').innerHTML=q.items.map(i=>{const p=products.find(p=>p.id===i.id);return `<div class="checkout-item"><div class="picture">${p?artwork(p):''}</div><div><strong>${esc(i.name)}</strong><small>${esc(i.label)} · Qty ${i.qty}</small></div><strong>${money(i.price*i.qty)}</strong></div>`;}).join('');
    $('#checkout-totals').innerHTML=`<div class="receipt-lines"><div><span>Subtotal</span><strong>${money(q.subtotal)}</strong></div>${q.discount?`<div class="stock"><span>Coupon savings</span><strong>−${money(q.discount)}</strong></div>`:''}<div><span>Delivery</span><strong>${money(q.shipping)}</strong></div>${q.emi?`<div><span>Estimated financing cost</span><strong>${money(q.emi.interest)}</strong></div>`:''}${q.cod_fee?`<div><span>COD security fee</span><strong>${money(q.cod_fee)}</strong></div>`:''}<div class="receipt-total"><span>Total <small>PKR · tax included</small></span><strong>${money(q.total)}</strong></div></div>`;
    $('#applied-coupons').innerHTML=q.coupons.map(c=>`<button type="button" data-remove-code="${esc(c)}" aria-label="Remove ${esc(c)}">${esc(c)} ×</button>`).join('');
    form.querySelectorAll('[data-remove-code]').forEach(b=>b.onclick=()=>loadQuote(coupons.filter(c=>c!==b.dataset.removeCode),true));
  }
  let revision=0;
  async function loadQuote(next=coupons,couponAction=false){
    const seq=++revision;setBusy(true);$('#checkout-feedback').textContent='';
    try{const fresh=await api('quote',{lines:bag,coupons:next,...payment()});if(seq!==revision)return false;q=fresh;coupons=fresh.coupons;draw();return true;}
    catch(err){if(seq===revision){if(!couponAction)q=null;$('#checkout-feedback').textContent=err.message;}return false;}
    finally{if(seq===revision)setBusy(false);}
  }
  async function applyCoupon(){const field=$('#checkout-coupon'), value=field.value.trim();if(!value||busy)return;if(await loadQuote([...coupons,value],true))field.value='';}
  $('#apply-coupon').onclick=applyCoupon;$('#checkout-coupon').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyCoupon();}};
  monthsField.onchange=()=>loadQuote();
  form.addEventListener('change',e=>{if(e.target.name.startsWith('payment_')){setPaymentUI();loadQuote();}});
  form.onsubmit=async e=>{
    e.preventDefault();if(busy||!q||wallet())return;
    setBusy(true);$('#checkout-feedback').textContent='';form.querySelectorAll('[name^="payment_"]').forEach(input=>input.disabled=true);
    $('#edit-bag').disabled=$('#cart').disabled=true;
    const keyName='tts-order:'+JSON.stringify([user.name,bag,q.total,q.coupons,q.payment_label]);
    let key=crypto.randomUUID();
    try{key=sessionStorage.getItem(keyName)||key;sessionStorage.setItem(keyName,key);}catch{/* The checkout still works when browser storage is blocked. */}
    try{const order=await api('order',{...(user?.role==='showcase'?{}:Object.fromEntries(new FormData(form))),lines:bag,items:q.items,total:q.total,key,coupons:q.coupons,payment_mode:q.payment_mode,payment_channel:q.payment_channel,payment_label:q.payment_label,emi_months:q.emi?.months??null});if(user?.role==='showcase'){const previous=read('tts-orders',[]);save('tts-orders',[order,...(Array.isArray(previous)?previous:[])].slice(0,30));}try{sessionStorage.removeItem(keyName);}catch{}checkoutBagChanged=null;bag=[];updateBag();$('#checkout-body').innerHTML=`<section class="checkout-card success-card"><span class="success-icon">✓</span><div class="eyebrow">ORDER CONFIRMATION</div><h2>Order placed</h2><p>Your reference is <strong>#${esc(order.id)}</strong>.</p>${orderCard(order)}<div class="actions"><a href="/" class="button-link">Continue shopping</a><button type="button" id="all-orders">Order history</button></div></section>`;$('#edit-bag').hidden=true;$('#all-orders').onclick=run(history);}
    catch(err){form.querySelectorAll('[name^="payment_"]').forEach(input=>input.disabled=false);if(err.message.includes('Review the updated quote'))await loadQuote();$('#checkout-feedback').textContent=err.message;setBusy(false);}
    finally{$('#edit-bag').disabled=$('#cart').disabled=false;}
  };
  checkoutBagChanged=()=>{if(bag.length)loadQuote();else renderCheckout();};
  setPaymentUI();await loadQuote();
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
 animateVisible();
 $('#admin-logout').onclick=run(async()=>{await api('logout',{});user=null;adminLogin()});
 adminView(tab,`<label>Search ${tab===tabs.products?'products':tab===tabs.users?'customers':'orders'} <input type="search" id="admin-search"></label><div id="admin-list"></div>`);
function list(){const q=$('#admin-search').value.toLowerCase(), el=$('#admin-list');if(tab===tabs.users){usersPanel(data.users,q);return;}if(tab===tabs.products){el.innerHTML=`<div class="actions"><button class="primary" id="new-product">Add product</button></div>`+data.products.filter(p=>[p.name,p.sku,...options(p).map(v=>v.sku)].join(' ').toLowerCase().includes(q)).map(p=>`<div class="panel row"><div><strong>${esc(p.name)}</strong><div class="meta">${esc(p.sku)} · ${stockOf(p)} in stock · ${p.active?'Listed':'Archived'} ${stockOf(p)<=3?'· Low stock':''}</div></div><button data-edit="${esc(p.id)}">Edit</button></div>`).join('');$('#new-product').onclick=()=>editor();el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editor(data.products.find(p=>p.id===b.dataset.edit)));return}
const orders=data.orders.filter(o=>(tab===tabs.orders||(tab===tabs.pending?pending(o):tab===tabs.delivered?o.status==='Delivered':o.status==='Cancelled'))&&[o.id,o.customer,o.address.city,o.address.phone,o.tracking,...o.items.map(i=>i.sku)].join(' ').toLowerCase().includes(q));el.innerHTML=orders.length?orders.map(o=>`${orderCard(o)}<details class="panel"><summary>Delivery & order actions</summary><p>${Object.values(o.address).map(esc).join('<br>')}</p>${data.states[o.status].length?`<form class="stack" data-order="${esc(o.id)}"><label>Next status<select name="status">${data.states[o.status].map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label>Tracking reference <input name="tracking" value="${esc(o.tracking)}" maxlength="100"></label><button>Update order</button></form>`:''}</details>`).join(''):'<p>No matching orders.</p>';el.querySelectorAll('[data-order]').forEach(f=>f.onsubmit=run(async e=>{await api('admin/status',{...Object.fromEntries(new FormData(e.target)),id:f.dataset.order});await refreshProducts();await admin(tab)}))}
$('#admin-search').oninput=list;list()}
function usersPanel(users, query=''){
  const list=$('#admin-list'), matching=users.filter(u=>[u.username,u.display_name,u.email].join(' ').toLowerCase().includes(query));
  list.innerHTML=matching.length?matching.map((u,i)=>`<article class="panel user-card"><div class="row"><div><strong>${esc(u.display_name||u.username)}</strong><div class="meta">@${esc(u.username)} · ${u.suspended?'Suspended':'Active'} · ${u.order_count} orders</div></div><button type="button" data-user="${i}">Manage</button></div><p>${esc(u.email||'No email on file')} · ${u.created?'Joined '+esc(u.created.slice(0,10)):'Join date unavailable'}</p></article>`).join(''):'<p>No matching registered customers. </p>';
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
const cleanLines=value=>value.split('\n').map(s=>s.trim()).filter(Boolean);
function editor(p={}){
  const variants=(p.choices||[]).map(v=>({...v}));
  const field=(name,label,{type='text',fallback='',max,required=true}={})=>`<label>${label}<input name="${name}" type="${type}" value="${esc(p[name]??fallback)}" ${max?`maxlength="${max}"`:''} ${type==='number'?`min="${name==='price'?1:0}" step="1"`:''} ${required?'required':''}></label>`;
  const area=(name,label,max,placeholder='')=>`<label>${label}<textarea name="${name}" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(p[name])}</textarea></label>`;
  adminView(p.id?'Edit product':'Add product',`<form id="product-form" class="product-editor">
    <section class="editor-section"><div class="editor-heading"><h2>Basics</h2>${p.id&&p.active?`<a class="button-link" href="${productURL(p.id)}" target="_blank" rel="noopener">View product ↗</a>`:''}</div>
    <div class="form-grid"><div class="wide">${field('name','Product name',{max:120})}</div>${field('brand','Brand',{max:80})}<label>Category<select name="category">${categories.slice(1).map(c=>`<option ${c===p.category?'selected':''}>${esc(c)}</option>`).join('')}</select></label>${field('sku','Base SKU',{max:40})}${field('launch','Launch date',{type:'date',fallback:new Date().toISOString().slice(0,10)})}${field('price','Base price (PKR)',{type:'number'})}${field('stock','Base stock',{type:'number',fallback:0})}</div>
    <label class="editor-checkbox"><input type="checkbox" name="active" ${p.active!==false?'checked':''}> Listed in catalog</label></section>
    <section class="editor-section"><div class="editor-heading"><h2>Images</h2></div><div class="editor-media">
    <div class="media-field"><label for="product-cover">Product Image</label><small>Shown on storefront cards.</small><input id="product-cover" name="cover" maxlength="500" value="${esc(p.cover??p.images?.[0])}" placeholder="HTTPS URL or upload"><div id="cover-preview" class="media-previews"></div><label for="cover-file" class="file-label">Upload product image</label><div class="file-row"><input id="cover-file" type="file" accept="image/jpeg,image/png,image/webp"><button type="button" data-upload="cover">Upload</button></div><small role="status" id="cover-feedback"></small></div>
    <div class="media-field"><label for="product-gallery">Image Gallery</label><small>Shown on the product page. One URL per line, up to eight.</small><textarea id="product-gallery" name="images" placeholder="HTTPS URLs or uploads">${esc(p.images?.join('\n'))}</textarea><div id="gallery-preview" class="media-previews"></div><label for="gallery-file" class="file-label">Upload gallery images</label><div class="file-row"><input id="gallery-file" type="file" accept="image/jpeg,image/png,image/webp" multiple><button type="button" data-upload="gallery">Upload</button></div><small role="status" id="gallery-feedback"></small></div></div><p class="muted editor-hint">JPEG, PNG, or WebP · up to 2 MiB each. Save the product after uploading.</p></section>
    <section class="editor-section"><div class="editor-heading"><div><h2>Variants</h2><p>Each variant has its own price and stock. Save the product to publish changes.</p></div><button type="button" id="new-variant">Add Variants</button></div><div id="variant-list"></div></section>
    <section class="editor-section"><div class="editor-heading"><h2>Product details</h2></div><div class="form-grid"><div class="wide">${area('description','Description',3000,'What should buyers know about this product?')}</div><div class="wide"><label>Specifications<textarea name="specs" maxlength="2000" required placeholder="Layout: 75%&#10;Switches: Mechanical">${esc(p.specs)}</textarea></label></div>${area('compatibility','Compatibility',500,'PC, laptop, PlayStation 5…')}${area('box',"What's in the box",1000,'One item per line')}<div class="wide">${field('link','Product reference URL (optional)',{type:'url',max:500,required:false})}</div></div></section>
    <div class="editor-actions"><button id="admin-back" type="button">Back to products</button><button class="primary" id="save-product">Save product</button></div></form>
    <dialog id="variant-dialog" aria-labelledby="variant-title"><div class="dialog-head"><h2 id="variant-title"></h2><button type="button" id="close-variant" aria-label="Close variant editor">×</button></div><div id="variant-content"></div></dialog>`);
  const form=$('#product-form'), modal=$('#variant-dialog'), saveButton=$('#save-product');let uploads=0;
  function syncMedia(){
    if(!form.isConnected)return;
    const safe=url=>/^https:\/\//i.test(url)||/^\/catalog\/tts-(?:00[1-9]|010)\/(?:cover|gallery-[12])\.webp$/.test(url)||/^\/media\/[a-f0-9]{32}\.webp$/.test(url);
    const preview=(target,urls)=>{$(target).innerHTML=urls.filter(safe).slice(0,8).map((url,i)=>`<img src="${esc(url)}" alt="Preview ${i+1}" loading="lazy">`).join('');};
    preview('#cover-preview',[form.elements.cover.value.trim()]);preview('#gallery-preview',cleanLines(form.elements.images.value));
  }
  form.elements.cover.onchange=syncMedia;form.elements.images.onchange=syncMedia;syncMedia();
  form.querySelectorAll('[data-upload]').forEach(button=>button.onclick=async()=>{
    const target=button.dataset.upload, field=$(`#${target}-file`), feedback=$(`#${target}-feedback`), files=[...field.files];
    if(!files.length){feedback.textContent='Choose a file first.';return;}
    if(files.some(file=>file.size>2*1024*1024)){feedback.textContent='Each image must be 2 MiB or smaller.';return;}
    if(target==='gallery'&&files.length+cleanLines(form.elements.images.value).length>8){feedback.textContent='The gallery holds up to eight images.';return;}
    uploads++;button.disabled=true;field.disabled=true;saveButton.disabled=true;let count=0;
    try{for(const file of files){feedback.textContent=`Uploading ${count+1} of ${files.length}…`;const {url}=await api('admin/upload',{image:await encodeImage(file)});if(target==='cover')form.elements.cover.value=url;else form.elements.images.value=[...cleanLines(form.elements.images.value),url].join('\n');count++;syncMedia();}field.value='';feedback.textContent=`${count===1?'Image uploaded':`${count} images uploaded`}. Save product to publish.`;}
    catch(err){feedback.textContent=(count?`${count} uploaded. `:'')+err.message;}
    finally{uploads--;field.disabled=false;button.disabled=false;saveButton.disabled=uploads>0;}
  });
  function drawVariants(){
    $('#variant-list').innerHTML=variants.length?variants.map((v,i)=>`<div class="editor-variant"><div><strong>${esc(v.label)}</strong><small>${esc(v.sku)} · ${money(v.price)} · ${v.stock} in stock</small></div><div class="actions"><button type="button" data-edit-variant="${i}">Edit</button><button type="button" data-remove-variant="${i}">Remove</button></div></div>`).join(''):'<p class="editor-empty">No variants yet. The base price and stock will be used.</p>';
    $('#new-variant').disabled=variants.length>=20;
    $('#variant-list').querySelectorAll('[data-edit-variant]').forEach(b=>b.onclick=()=>wizard(Number(b.dataset.editVariant)));
    $('#variant-list').querySelectorAll('[data-remove-variant]').forEach(b=>b.onclick=()=>{variants.splice(Number(b.dataset.removeVariant),1);drawVariants();});
  }
  function wizard(index=null){
    const draft=index===null?{label:'',sku:'',price:form.elements.price.value,stock:0,specs:''}:{...variants[index]};
    let step=0;
    const steps=[['label','Configuration name','text','e.g. Black / Brown switches',80],['sku','Variant SKU','text','e.g. KB-BLK-BRN',40],['price','Price (PKR)','number','',100000000],['stock','Stock quantity','number','',100000],['specs','Variant-specific specs (optional)','textarea','e.g. Switches: Brown',1000]];
    function drawStep(){
      const [name,label,type,hint,limit]=steps[step];
      $('#variant-title').textContent=index===null?'Add variant':'Edit variant';
      $('#variant-content').innerHTML=`<form class="stack" id="variant-form"><p class="eyebrow">STEP ${step+1} / ${steps.length}</p><label>${label}${type==='textarea'?`<textarea name="value" maxlength="${limit}" placeholder="${hint}">${esc(draft[name])}</textarea>`:`<input name="value" type="${type}" ${type==='number'?`min="${name==='price'?1:0}" max="${limit}" step="1"`:`maxlength="${limit}"`} placeholder="${hint}" value="${esc(draft[name])}" required>`}</label><p role="status" id="variant-error"></p><div class="editor-actions"><button type="button" id="variant-back">${step?'Previous':'Cancel'}</button><button class="primary">${step===steps.length-1?'Save variant':'Next'}</button></div></form>`;
      const field=$('#variant-form').elements.value;
      $('#variant-back').onclick=()=>{if(!step){modal.close();return;}draft[name]=field.value;step--;drawStep();};
      $('#variant-form').onsubmit=e=>{e.preventDefault();const value=field.value.trim();if(type==='text'&&!value){$('#variant-error').textContent='This field is required.';return;}
        if(name==='sku'&&(value===form.elements.sku.value.trim()||variants.some((v,i)=>i!==index&&v.sku===value))){$('#variant-error').textContent='Use a different SKU from the base product and other variants.';return;}
        draft[name]=type==='number'?Number(value):value;
        if(step<steps.length-1){step++;drawStep();return;}
        if(index===null)variants.push(draft);else variants[index]=draft;
        modal.close();drawVariants();$('#new-variant').focus();};
      if(modal.open)field.focus();
    }
    drawStep();modal.showModal();$('#variant-form').elements.value.focus();
  }
  $('#close-variant').onclick=()=>modal.close();$('#new-variant').onclick=()=>wizard();drawVariants();
  $('#admin-back').onclick=run(()=>admin(tabs.products));
  form.onsubmit=run(async e=>{
    if(uploads)return;
    const f=Object.fromEntries(new FormData(e.target));
    await api('admin/product',{...f,id:p.id||'',price:Number(f.price),stock:Number(f.stock),active:!!f.active,images:cleanLines(f.images),choices:variants});
    await admin(tabs.products);$('#admin-message').textContent='Product saved.';
  });
}
function encodeImage(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Could not read this image.'));reader.readAsDataURL(file);});}
async function refreshProducts(){products=await api('products');if(!adminPage&&$('#products'))draw();if(!adminPage&&$('#dialog').open&&$('#dialog').classList.contains('bag-drawer'))showBag();}
function route(){if(/^\/payment-info\/?$/.test(location.pathname)){document.title='Payment status — TheTechShop';$('main').innerHTML='<section class="payment-status checkout-card"><div class="eyebrow">PAYMENT UNAVAILABLE</div><h1><strong>Chal Bhosdi Kay.<br>Business Register Karna pary ga is ky liye!</strong></h1><a href="/checkout" class="button-link">Back to checkout</a></section>';return;}if(checkoutPath.test(location.pathname))return renderCheckout();const match=location.pathname.match(/^\/products\/([a-f0-9]+)$/);if(match)detail(match[1]);else if(/^#product\/[a-f0-9]+$/.test(location.hash))location.replace(productURL(location.hash.slice(9)));}
if(adminPage){window.addEventListener('hashchange',run(()=>user?.role==='admin'?admin(currentTab()):adminLogin()));api('me').then(v=>{user=v;if(user?.role==='showcase')return adminView('Admin unavailable','');return user?.role==='admin'?admin(currentTab()):adminLogin()}).catch(error)}else{
$('#dialog').addEventListener('close',()=>$('#dialog').classList.remove('bag-drawer'));$('#close').onclick=()=>$('#dialog').close();$('#browse').onclick=()=>$('#catalog').scrollIntoView({behavior:'smooth'});$('#search').onsubmit=e=>{e.preventDefault();$('#suggestions').hidden=true;if(!$('#products')){location.assign('/?q='+encodeURIComponent($('#query').value.trim()));return;}query=$('#query').value.trim();category=categories[0];drawCategories();draw();$('#catalog').scrollIntoView({behavior:'smooth'})};$('#query').oninput=()=>{if($('#products')&&!$('#query').value&&query){query='';draw()}};['#price','#rating','#date','#sort','#in-stock'].forEach(sel=>$(sel).addEventListener('input',draw));$('#account').onclick=run(()=>account());$('#cart').onclick=showBag;window.addEventListener('hashchange',route);const params=new URLSearchParams(location.search);$('#query').value=query=params.get('q')||'';if(categories.includes(params.get('category')))category=params.get('category');wireSearch();const filters=$('.filter-menu');document.addEventListener('click',e=>{if(filters.open&&!filters.contains(e.target))filters.open=false;});filters.addEventListener('keydown',e=>{if(e.key==='Escape'){filters.open=false;filters.querySelector('summary').focus();}});$('#saved-products').onclick=()=>{savedOnly=!savedOnly;updateSavedControl();draw();};updateSavedControl();window.addEventListener('storage',e=>{if(e.key==='tts-bag'||e.key===null){bag=storedBag();updateBag(false);if($('#dialog').open&&$('#dialog').classList.contains('bag-drawer'))showBag();}});$('#clear-filters').onclick=()=>{$('#in-stock').checked=false;for(const [id,value] of Object.entries({price:'',rating:'0',date:'',sort:'new'}))$('#'+id).value=value;draw();};updateBag();drawCategories();Promise.all([refreshProducts(),api('me').then(v=>{user=v;if(user?.role==='showcase'){$('#account').textContent='Orders';$('#account').onclick=run(history);}else sessionLabel()})]).then(route).catch(e=>{$('#result').textContent=e.message});

}
