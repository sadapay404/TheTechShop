"""Local demo storefront. No external services or database required."""
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from datetime import date, datetime, timezone
from functools import partial
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
STATES = {'Incoming': ['Pending', 'Cancelled'], 'Pending': ['Dispatched', 'Cancelled'], 'Dispatched': ['Delivered', 'Delivery failed'], 'Delivery failed': ['Dispatched', 'Cancelled'], 'Delivered': [], 'Cancelled': []}
PREVIEW_ORIGIN = os.environ.get('TECHSHOP_PREVIEW_ORIGIN', '')
COUPONS = {'WELCOME10': ('percent', 10), 'TECH500': ('fixed', 500)}
CATEGORIES = ['Keyboards', 'Monitors', 'Controllers', 'Mice', 'Webcams', 'Audio', 'Accessories']
SEED = [
('Cosmic Byte 75% Mechanical Keyboard','Keyboards',11900,'75% layout | Mechanical switches'),('240Hz Gaming Monitor','Monitors',68900,'240 Hz | Full HD'),('DualSense Wireless Controller','Controllers',21900,'Wireless | PS5'),('Razer DeathAdder Essential','Mice',6990,'Wired USB | Optical sensor'),('1080p USB Webcam','Webcams',6500,'1080p | USB'),('Compact 65% Keyboard','Keyboards',9700,'65% layout | USB'),('Full-size Gaming Keyboard','Keyboards',8400,'Full size | USB'),('Tenkeyless Mechanical Keyboard','Keyboards',12500,'TKL layout | Mechanical switches'),('27-inch QHD Monitor','Monitors',82500,'27 inches | 2560 × 1440'),('24-inch IPS Monitor','Monitors',32500,'24 inches | IPS')]

CATALOG_ASSET = re.compile(r'/catalog/tts-(?:00[1-9]|010)/(?:cover|gallery-[12])\.webp')


def add_catalog_images(state):
    """Backfill the demo catalog once; never overwrite a saved photograph."""
    if state.get('catalog_images_version', 0) >= 1:
        return
    for i, (name, *_rest) in enumerate(SEED, 1):
        p = state['products'].get(str(i))
        sku = f'TTS-{i:03}'
        if not p or p['sku'] != sku or p['name'] != name:
            continue
        folder = '/catalog/' + sku.lower()
        if not p.get('cover'):
            p['cover'] = folder + '/cover.webp'
        gallery = p.setdefault('images', [])
        for shot in ('gallery-1', 'gallery-2'):
            url = f'{folder}/{shot}.webp'
            if len(gallery) < 2 and url not in gallery and url != p['cover']:
                gallery.append(url)
    state['catalog_images_version'] = 1


def seed():
    state = {'users': {}, 'orders': {}, 'products': {str(i): dict(id=str(i), name=n, category=c, price=p, specs=s.replace(' | ', '\n'), brand=n.split()[0] if i in (1,3,4) else 'Generic', launch=f'2026-11-{28-i:02}', sku=f'TTS-{i:03}', stock=0 if i == 5 else (i*3)%15+2, rating=round(4.1+(i%9)*.1,1), active=True, images=[], choices=[]) for i,(n,c,p,s) in enumerate(SEED,1)}}
    add_catalog_images(state)
    return state


class Repository:
    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.state = json.loads(path.read_text()) if path.exists() else seed()
        if self.state.get('catalog_images_version', 0) < 1:
            self.transaction(add_catalog_images)

    def transaction(self, operation):
        with self.lock:
            draft = json.loads(json.dumps(self.state))
            result = operation(draft)
            tmp = self.path.with_suffix('.tmp')
            with tmp.open('w') as f:
                json.dump(draft, f)
                f.flush()
                os.fsync(f.fileno())
            tmp.replace(self.path)
            self.state = draft
            return result

class Problem(Exception):
    pass

class Auth:
    def __init__(self, repository, admin_password='admin', persistent=False):
        self.repo = repository
        self.admin_password = admin_password
        self.persistent = persistent
        self.sessions = {}
        self.lock = threading.Lock()

    @staticmethod
    def digest(password, salt):
        return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()

    def login(self, username, password):
        if username == 'admin' and self.admin_password and hmac.compare_digest(password.encode(), self.admin_password.encode()):
            return 'admin'
        if username == 'user' and hmac.compare_digest(password.encode(), b'user'):
            return 'customer'
        record = self.repo.state['users'].get(username)
        if record and not (record.get('suspended') or record.get('deleted')) and hmac.compare_digest(record['digest'], self.digest(password, record['salt'])):
            return 'customer'
        raise Problem('Incorrect username or password.', 401)

    @staticmethod
    def key(token):
        return hashlib.sha256(token.encode()).hexdigest()

    def issue(self, user):
        token = secrets.token_urlsafe(32)
        if self.persistent:
            def save(state):
                now = time.time()
                sessions = state.get('sessions', {})
                state['sessions'] = {k:v for k,v in sessions.items() if v[1] > now}
                state['sessions'][self.key(token)] = (user, now + 28800)
            self.repo.transaction(save)
            return token
        with self.lock:
            now = time.time()
            self.sessions = {k:v for k,v in self.sessions.items() if v[1] > now}
            self.sessions[token] = (user, now + 28800)
        return token

    def lookup(self, token):
        if not token:
            return None
        if self.persistent:
            entry = self.repo.state.get('sessions', {}).get(self.key(token))
            return entry[0] if entry and entry[1] > time.time() else None
        with self.lock:
            entry = self.sessions.get(token)
            return entry[0] if entry and entry[1] > time.time() else None

    def revoke_customer(self, name):
        if not self.persistent:
            with self.lock:
                self.sessions = {k:v for k,v in self.sessions.items() if v[0]['name'] != name}

    def revoke(self, token):
        if not token:
            return
        if self.persistent:
            self.repo.transaction(lambda state: state.get('sessions', {}).pop(self.key(token), None))
        else:
            with self.lock:
                self.sessions.pop(token, None)


def text(data, key, limit, required=True):
    val = data.get(key, '')
    if not isinstance(val, str) or len(val.strip()) > limit or (required and not val.strip()):
        raise Problem(f'Check the {key} field.', 400)
    return val.strip()


def integer(data, key, minimum, maximum):
    val = data.get(key)
    if type(val) is not int or not minimum <= val <= maximum:
        raise Problem(f'Check the {key} field.', 400)
    return val


def now():
    return datetime.now(timezone.utc).isoformat()


def options(product):
    return product['choices'] or [{k:product[k] for k in ('sku','price','stock')} | {'label':'Standard'}]


def order_items(state, lines):
    if not isinstance(lines,list) or not 1 <= len(lines) <= 50:
        raise Problem('Add between 1 and 50 items to your bag.',400)
    items, seen = [], set()
    for line in lines:
        if not isinstance(line,dict):
            raise Problem('Invalid bag item.',400)
        pid, sku = text(line,'id',40), text(line,'sku',40)
        qty = integer(line,'qty',1,99)
        p = state['products'].get(pid)
        opt = next((v for v in options(p) if v['sku']==sku),None) if p and p['active'] else None
        if (pid,sku) in seen or not opt or qty > opt['stock']:
            raise Problem(f'Check the availability of {p["name"] if p else sku}.',409)
        seen.add((pid,sku))
        items.append(dict(id=pid,sku=sku,name=p['name'],label=opt['label'],price=opt['price'],qty=qty))
    return items


PAYMENT_MODES = {'upfront': 'Upfront', 'emi': 'EMI', 'cod': 'Cash on delivery'}
PAYMENT_CHANNELS = {'jazzcash':'JazzCash', 'easypaisa':'Easypaisa', 'hbl':'HBL', 'card':'Credit / Debit Card'}


def payment_choice(mode, channel):
    if not isinstance(mode, str) or mode not in PAYMENT_MODES:
        raise Problem('Select a valid payment option.', 400)
    if not isinstance(channel, str) or (mode == 'cod' and channel) or (mode != 'cod' and channel not in PAYMENT_CHANNELS):
        raise Problem('Choose a payment provider for the selected option.', 400)
    return PAYMENT_MODES[mode] + (f' · {PAYMENT_CHANNELS[channel]}' if channel else '')


EMI_RATES = {3: 18, 6: 18, 12: 20, 24: 22, 36: 24}


def quote(state, lines, codes=None, mode='cod', channel='', months=None):
    payment = payment_choice(mode, channel)
    items = order_items(state, lines)
    subtotal = sum(i['qty'] * i['price'] for i in items)
    if codes is None:
        codes = []
    if not isinstance(codes, list) or len(codes) > len(COUPONS) or any(not isinstance(c, str) for c in codes):
        raise Problem('Check the coupon codes.', 400)
    codes = sorted(c.strip().upper() for c in codes)
    if len(set(codes)) != len(codes):
        raise Problem('Each coupon can only be applied once.', 400)
    if any(c not in COUPONS for c in codes):
        raise Problem('One or more coupon codes are invalid.', 400)
    discount = min(subtotal, sum(subtotal * val // 100 if kind == 'percent' else val for kind, val in (COUPONS[c] for c in codes)))
    shipping = 250
    cod_fee = 250 if mode == 'cod' else 0
    principal = subtotal - discount
    plans = []
    if mode == 'emi':
        if type(months) is not int or months not in EMI_RATES:
            raise Problem('Select a valid installment term.', 400)
        for term, rate in EMI_RATES.items():
            interest = (principal * rate * term + 600) // 1200
            payment_amount, remainder = divmod(principal + interest, term)
            plans.append(dict(months=term, rate=rate, interest=interest, installment=payment_amount, final=payment_amount+remainder))
        plan = next(p for p in plans if p['months'] == months)
        payment += f' · {months} months'
    else:
        if months is not None:
            raise Problem('Installments require EMI.', 400)
        plan = None
    return dict(items=items, subtotal=subtotal, shipping=shipping, cod_fee=cod_fee, total=principal+shipping+cod_fee+(plan['interest'] if plan else 0), emi=plan, emi_plans=plans,
                coupons=codes, discount=discount, payment_mode=mode, payment_channel=channel, payment_label=payment)


def profile(data):
    email = text(data, 'email', 254, False)
    if email and not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email):
        raise Problem('Enter a valid email address.', 400)
    return dict(display_name=text(data, 'display_name', 100, False), email=email)


def user_details(state):
    counts = {}
    for order in state['orders'].values():
        name = order['customer']
        counts[name] = counts.get(name, 0) + 1
    return [dict(username=name, display_name=u.get('display_name', ''), email=u.get('email', ''),
                 created=u.get('created', ''), suspended=bool(u.get('suspended')), order_count=counts.get(name, 0))
            for name, u in state['users'].items() if not u.get('deleted')]


def manage_user(state, data):
    name = text(data, 'username', 40)
    action = text(data, 'action', 20)
    record = state['users'].get(name)
    if not record or record.get('deleted'):
        raise Problem('Account not found.', 404)
    if action == 'delete':
        state['users'][name] = {'deleted': True}
    elif action in ('suspend', 'restore'):
        record['suspended'] = action == 'suspend'
    elif action == 'edit':
        record.update(profile(data))
        password = data.get('password', '')
        if password:
            if not isinstance(password, str) or not 8 <= len(password.strip()) <= 128:
                raise Problem('New passwords must contain 8–128 characters.', 400)
            salt = secrets.token_hex(16)
            record.update(salt=salt, digest=Auth.digest(password.strip(), salt))
    else:
        raise Problem('Unknown account action.', 400)
    if action in ('delete', 'suspend') or (action == 'edit' and data.get('password')):
        sessions = state.get('sessions', {})
        state['sessions'] = {k:v for k,v in sessions.items() if v[0]['name'] != name}
    return {'username': name}


def write_review(state, user, data):
    pid = text(data, 'id', 40)
    product = state['products'].get(pid)
    if not product or not product['active']:
        raise Problem('Product is not available.', 404)
    reviews = product.setdefault('reviews', [])
    previous = next((r for r in reviews if r['author'] == user['name']), None)
    record = dict(author=user['name'], rating=integer(data, 'rating', 1, 5), body=text(data, 'body', 500), created=now())
    if previous is not None:
        previous.update(record)
    else:
        reviews.append(record)
    product['rating'] = round(sum(r['rating'] for r in reviews)/len(reviews), 1)
    return record


class Handler(SimpleHTTPRequestHandler):
    hosted = False

    def send_json(self, value, status=200, cookie=None):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        if cookie is not None:
            embedded = PREVIEW_ORIGIN and self.headers.get('Origin') == PREVIEW_ORIGIN
            policy = 'SameSite=None; Secure; Partitioned' if embedded else 'SameSite=Strict' + ('; Secure' if self.hosted else '')
            self.send_header('Set-Cookie', f'tts={cookie}; Path=/; HttpOnly; {policy}; Max-Age={28800 if cookie else 0}')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith('/api/'):
            self.api('GET')
        else:
            path = urlsplit(self.path).path
            if path in ('/checkout', '/checkout/', '/payment-info', '/payment-info/'):
                self.path = '/index.html'
            elif path in ('/admin', '/admin/'):
                self.path = '/admin.html'
            elif re.fullmatch(r'/media/[0-9a-f]{32}\.webp', path):
                image = self.repo.path.with_suffix('.media') / path.rsplit('/', 1)[-1]
                if not image.is_file():
                    return self.send_error(404, 'Image not found')
                body = image.read_bytes()
                self.send_response(200)
                self.send_header('Content-Type', 'image/webp')
                self.send_header('Content-Length', str(len(body)))
                self.send_header('X-Content-Type-Options', 'nosniff')
                self.end_headers()
                self.wfile.write(body)
                return
            elif re.fullmatch(r'/products/[a-f0-9]+', path):
                pid = path.rsplit('/', 1)[-1]
                if not self.repo.state['products'].get(pid, {}).get('active'):
                    return self.send_error(404, 'Product not found')
                self.path = '/index.html'
            elif not CATALOG_ASSET.fullmatch(path) and path not in ('/','/index.html','/style.css','/app.js','/hero.jpg','/favicon.svg','/payments/jazzcash.webp','/payments/easypaisa.webp','/payments/hbl.webp','/payments/card.svg'):
                return self.send_error(404)
            super().do_GET()

    def do_POST(self):
        self.api('POST')

    def api(self, method):
        try:
            path = urlsplit(self.path).path
            cookies = SimpleCookie(self.headers.get('Cookie',''))
            token = cookies['tts'].value if 'tts' in cookies else ''
            user = self.auth.lookup(token)
            if method == 'GET':
                if path == '/api/products':
                    return self.send_json([p for p in self.repo.state['products'].values() if p['active']])
                if path == '/api/me':
                    if user and user['role'] == 'customer':
                        record = self.repo.state['users'].get(user['name'], {})
                        user = dict(user, display_name=record.get('display_name',''), email=record.get('email',''))
                    return self.send_json(user)
                if path == '/api/orders' and user:
                    return self.send_json([o for o in reversed(list(self.repo.state['orders'].values())) if o['customer']==user['name']])
                if path == '/api/admin' and user and user['role']=='admin':
                    snapshot = self.repo.state
                    return self.send_json(dict(orders=list(reversed(snapshot['orders'].values())),products=list(snapshot['products'].values()),states=STATES, users=user_details(snapshot)))
                raise Problem('Not found or not authorized.',404)
            origin = self.headers.get('Origin')
            if origin and origin != PREVIEW_ORIGIN and urlsplit(origin).netloc != self.headers.get('Host'):
                raise Problem('Request origin not allowed.',403)
            length = int(self.headers.get('Content-Length','0'))
            if not 0 < length <= (2_800_000 if path == '/api/admin/upload' else 64000) or self.headers.get_content_type() != 'application/json':
                raise Problem('Expected a JSON request.',400)
            if path == '/api/admin/upload' and (not user or user['role'] != 'admin'):
                raise Problem('Admin access required.',403)
            data = json.loads(self.rfile.read(length))
            if not isinstance(data,dict):
                raise Problem('Invalid request.',400)
            if path in ('/api/login','/api/signup'):
                name = text(data,'username',40).lower()
                if path == '/api/login' and name == 'admin':
                    if self.hosted and not self.auth.admin_password:
                        raise Problem('Admin sign-in is not configured. Set DEMO_ADMIN_PASSWORD for Preview and redeploy.', 503)
                    password = data.get('password')
                    if not isinstance(password, str) or not password:
                        raise Problem('Enter your admin password.', 400)
                else:
                    password = text(data,'password',128)
                if path.endswith('signup'):
                    if not re.fullmatch(r'[a-z0-9_.-]{3,40}',name) or len(password)<8:
                        raise Problem('Use a 3–40 character username and a password of at least 8 characters.',400)
                    salt = secrets.token_hex(16)
                    digest = self.auth.digest(password,salt)
                    def create(s):
                        if name in ('admin','user') or name in s['users']:
                            raise Problem('Username is already taken.',409)
                        s['users'][name] = dict(salt=salt,digest=digest,created=now(),**profile(data))
                    self.repo.transaction(create)
                    role = 'customer'
                else:
                    role = self.auth.login(name,password)
                identity = dict(name=name,role=role)
                return self.send_json(identity,cookie=self.auth.issue(identity))
            if path == '/api/logout':
                self.auth.revoke(token)
                return self.send_json({},cookie='')
            if not user:
                raise Problem('Sign in to continue.',401)
            if path == '/api/review' and user['role']=='customer':
                return self.send_json(self.repo.transaction(lambda s: write_review(s,user,data)),201)
            if path in ('/api/quote','/api/order') and user['role']=='customer':
                lines = data.get('lines')
                if path.endswith('quote'):
                    return self.send_json(quote(self.repo.state,lines,data.get('coupons'),data.get('payment_mode','cod'),data.get('payment_channel',''),data.get('emi_months')))
                address = {k:text(data,k,n) for k,n in [('recipient',100),('phone',25),('city',80),('address',250)]}
                if not re.fullmatch(r'\+?[0-9 ()-]{7,25}',address['phone']) or len(re.sub(r'\D','',address['phone']))<7:
                    raise Problem('Enter a valid phone number.',400)
                key = text(data,'key',80)
                def place(s):
                    for o in s['orders'].values():
                        if o['customer']==user['name'] and o['key']==key:
                            return o
                    q = quote(s,lines,data.get('coupons'),data.get('payment_mode','cod'),data.get('payment_channel',''),data.get('emi_months'))
                    if q['total'] != data.get('total') or q['items'] != data.get('items') or (data.get('payment_label') is not None and q['payment_label'] != data['payment_label']):
                        raise Problem('Bag prices or details changed. Review the updated quote.',409)
                    for i in q['items']:
                        product = s['products'][i['id']]
                        variant = next((v for v in product['choices'] if v['sku']==i['sku']),None)
                        (variant if variant else product)['stock'] -= i['qty']
                    oid = secrets.token_hex(5).upper()
                    order = dict(q,id=oid,key=key,customer=user['name'],address=address,status='Incoming',created=now(),payment=q['payment_label'],tracking='',events=[dict(status='Incoming',at=now())])
                    s['orders'][oid]=order
                    return order
                return self.send_json(self.repo.transaction(place),201)
            if user['role']!='admin':
                raise Problem('Admin access required.',403)
            if path == '/api/admin/user':
                result = self.repo.transaction(lambda s: manage_user(s, data))
                if data['action'] in ('delete', 'suspend') or (data['action'] == 'edit' and data.get('password')):
                    self.auth.revoke_customer(result['username'])
                return self.send_json(result)
            if path == '/api/admin/status':
                oid, status = text(data,'id',40), text(data,'status',40)
                tracking = text(data,'tracking',100,False)
                def transition(s):
                    o = s['orders'].get(oid)
                    if not o or status not in STATES[o['status']]:
                        raise Problem('This order transition is not available.',409)
                    if status=='Cancelled':
                        for i in o['items']:
                            p = s['products'].get(i['id'])
                            if p:
                                target = next((v for v in p['choices'] if v['sku']==i['sku']),None) if p['choices'] else (p if p['sku']==i['sku'] else None)
                                if target is not None:
                                    target['stock'] += i['qty']
                    o.update(status=status,tracking=tracking or o['tracking'])
                    o['events'].append(dict(status=status,at=now()))
                    return o
                return self.send_json(self.repo.transaction(transition))
            if path == '/api/admin/upload':
                if self.hosted:
                    from media_store import upload
                    url = upload(data.get('image'))
                else:
                    try:
                        from media_store import normalize
                    except ImportError:
                        raise Problem('Install requirements.txt to enable local image uploads.', 503) from None
                    body = normalize(data.get('image'))
                    folder = self.repo.path.with_suffix('.media')
                    folder.mkdir(parents=True, exist_ok=True)
                    name = secrets.token_hex(16) + '.webp'
                    (folder / name).write_bytes(body)
                    url = '/media/' + name
                return self.send_json({'url': url},201)
            if path == '/api/admin/product':
                return self.send_json(self.repo.transaction(lambda s: save_product(s,data)))
            raise Problem('Not found.',404)
        except Problem as e:
            self.send_json({'error':e.args[0]},e.args[1])
        except (ValueError, TypeError):
            self.send_json({'error':'Invalid request data.'},400)
        except Exception:
            import traceback
            if not self.hosted:
                traceback.print_exc()
            self.send_json({'error':'The request could not be completed.'},500)


def valid_image(value):
    if not isinstance(value,str) or len(value)>500:
        return False
    if CATALOG_ASSET.fullmatch(value) or re.fullmatch(r'/media/[0-9a-f]{32}\.webp', value):
        return True
    parts = urlsplit(value)
    return parts.scheme == 'https' and bool(parts.hostname)


def save_product(s,d):
    pid = text(d,'id',40,False)
    old = s['products'].get(pid)
    if pid and not old:
        raise Problem('Product not found.',404)
    pid = pid or secrets.token_hex(8)
    p = {k:text(d,k,n) for k,n in [('name',120),('sku',40),('brand',80),('specs',2000),('category',80),('launch',10)]}
    if p['category'] not in CATEGORIES:
        raise Problem('Choose a category.',400)
    date.fromisoformat(p['launch'])
    p.update(id=pid,price=integer(d,'price',1,100000000),stock=integer(d,'stock',0,100000),rating=old['rating'] if old else 0,active=d.get('active') is True)
    link = text(d, 'link', 500, False)
    if link and (urlsplit(link).scheme != 'https' or not urlsplit(link).hostname):
        raise Problem('Use an HTTPS product reference URL.', 400)
    p['link'] = link
    p.update(description=text(d,'description',3000,False), compatibility=text(d,'compatibility',500,False), box=text(d,'box',1000,False), reviews=old.get('reviews',[]) if old else [])
    cover = text(d,'cover',500,False) if 'cover' in d else (old or {}).get('cover','')
    if cover and not valid_image(cover):
        raise Problem('Product image must be an uploaded image or HTTPS URL.',400)
    images = d.get('images',[])
    if not isinstance(images,list) or len(images)>8 or any(not valid_image(i) for i in images):
        raise Problem('Use up to eight uploaded images or HTTPS image URLs.',400)
    choices = d.get('choices',[])
    if not isinstance(choices,list) or len(choices)>20 or any(not isinstance(v,dict) for v in choices):
        raise Problem('Invalid variants.',400)
    p.update(cover=cover, images=images, choices=[dict(sku=text(v,'sku',40),label=text(v,'label',80),price=integer(v,'price',1,100000000),stock=integer(v,'stock',0,100000),specs=text(v,'specs',1000,False)) for v in choices])
    skus = [p['sku'],*(v['sku'] for v in p['choices'])]
    other = {sku for x in s['products'].values() if x['id']!=pid for sku in [x['sku'],*(v['sku'] for v in x['choices'])]}
    if len(set(skus))!=len(skus) or set(skus)&other:
        raise Problem('SKU codes must be unique.',409)
    open_skus = {i['sku'] for o in s['orders'].values() if STATES[o['status']] for i in o['items'] if i['id']==pid}
    if not open_skus.issubset({v['sku'] for v in options(p)}):
        raise Problem('Keep the SKUs referenced by open orders.',409)
    s['products'][pid]=p
    return p

if __name__ == '__main__':
    if os.environ.get('TECHSHOP_MODE') != 'demo':
        raise SystemExit('This build is demo-only. Set TECHSHOP_MODE=demo to run it.')
    Handler.repo = Repository(Path(os.environ.get('TECHSHOP_DATA',ROOT/'.demo-data.json')))
    Handler.auth = Auth(Handler.repo)
    ThreadingHTTPServer((os.environ.get('TECHSHOP_HOST', '127.0.0.1'),int(os.environ.get('PORT',8000))),partial(Handler,directory=str(ROOT/'public'))).serve_forever()
