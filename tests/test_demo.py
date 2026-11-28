import http.cookiejar
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, HTTPCookieProcessor, Request
import socket


class DemoTest(unittest.TestCase):
    def test_store_and_admin(self):
        with tempfile.TemporaryDirectory() as folder:
            with socket.socket() as sock:
                sock.bind(('127.0.0.1', 0))
                port = sock.getsockname()[1]
            base = f'http://127.0.0.1:{port}'
            with subprocess.Popen([sys.executable, 'server.py'], cwd=Path(__file__).resolve().parents[1], env={**os.environ, 'PORT':str(port),'TECHSHOP_MODE':'demo','TECHSHOP_PREVIEW_ORIGIN':'https://preview.example','TECHSHOP_DATA':f'{folder}/data.json'}, stderr=subprocess.DEVNULL) as process:
                def client():
                    opener = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
                    def call(path, data=None):
                        request = Request(base+'/api/'+path, data=json.dumps(data).encode() if data is not None else None, headers={'Content-Type':'application/json','Origin':base})
                        try:
                            with opener.open(request,timeout=3) as r:
                                return r.status,json.load(r)
                        except HTTPError as error:
                            return error.code,json.load(error)
                    return call
                try:
                    buyer, admin, anonymous = client(), client(), client()
                    for _ in range(40):
                        try:
                            _, products = anonymous('products')
                            break
                        except URLError:
                            time.sleep(.05)
                    else:
                        self.fail('Demo server did not start')
                    self.assertEqual(len(products),10)
                    with build_opener().open(base+products[0]['cover'], timeout=3) as response:
                        self.assertEqual(response.headers.get_content_type(), 'image/webp')
                        self.assertEqual(response.read(4), b'RIFF')
                    p = products[0]
                    lines = [{'id':p['id'],'sku':p['sku'],'qty':1}]
                    self.assertEqual(anonymous('quote',{'lines':lines})[0],401)
                    self.assertEqual(buyer('signup',{'username':'test-buyer','password':'testpass123'})[0],200)
                    self.assertEqual(buyer('admin')[0],404)
                    self.assertEqual(admin('login',{'username':'admin','password':'admin'})[0],200)
                    preview_login = Request(base+'/api/login', data=b'{"username":"admin","password":"admin"}', headers={'Content-Type':'application/json','Origin':'https://preview.example'})
                    with build_opener().open(preview_login, timeout=3) as response:
                        header = response.headers['Set-Cookie']
                        self.assertIn('HttpOnly; SameSite=None; Secure; Partitioned', header)
                        cookie = header.split(';',1)[0]
                    request = Request(base+'/api/admin', headers={'Cookie':cookie})
                    with build_opener().open(request, timeout=3) as response:
                        self.assertEqual(response.status,200)
                    preview_login.add_header('Origin','https://unrelated.example')
                    with self.assertRaises(HTTPError) as rejection:
                        build_opener().open(preview_login,timeout=3)
                    self.assertEqual(rejection.exception.code,403)
                    rejection.exception.close()
                    self.assertEqual(buyer('admin/product',{})[0],403)
                    self.assertEqual(anonymous('review',{'id':p['id'],'rating':5,'body':'Nice'})[0],401)
                    self.assertEqual(buyer('review',{'id':p['id'],'rating':5,'body':'Nice'})[0],201)
                    self.assertEqual(buyer('review',{'id':p['id'],'rating':4,'body':'Updated'})[0],201)
                    reviewed = anonymous('products')[1][0]
                    self.assertEqual(reviewed['rating'],4)
                    self.assertEqual([r['body'] for r in reviewed['reviews']],['Updated'])
                    self.assertEqual(buyer('quote',{'lines':lines,'coupons':['WELCOME10','welcome10']})[0],400)
                    _, discounted = buyer('quote',{'lines':lines,'coupons':['welcome10','TECH500']})
                    self.assertEqual(discounted['discount'],p['price']//10 + 500)
                    self.assertEqual(discounted['total'],p['price']-discounted['discount']+500)
                    self.assertEqual(discounted['cod_fee'],250)
                    for mode in ('upfront','emi'):
                        for provider in ('jazzcash','easypaisa','hbl','card'):
                            code, prepaid = buyer('quote',{'lines':lines,'payment_mode':mode,'payment_channel':provider,'emi_months':12 if mode=='emi' else None})
                            self.assertEqual(code,200)
                            self.assertEqual(prepaid['cod_fee'],0)
                            interest = (p['price'] * 20 + 50) // 100 if mode == 'emi' else 0
                            self.assertEqual(prepaid['total'],p['price']+250+interest)
                            if mode == 'emi':
                                self.assertEqual([plan['months'] for plan in prepaid['emi_plans']],[3,6,12,24,36])
                                self.assertEqual(prepaid['emi']['installment']*11+prepaid['emi']['final'],p['price']+interest)
                    self.assertEqual(buyer('quote',{'lines':lines,'payment_mode':'emi','payment_channel':''})[0],400)
                    self.assertEqual(buyer('quote',{'lines':lines,'payment_mode':'cod','payment_channel':'hbl'})[0],400)
                    _, quote = buyer('quote',{'lines':lines})
                    payload = {**quote,'lines':lines,'key':'test-order','recipient':'Test','phone':'03001234567','city':'Lahore','address':'Test street'}
                    self.assertEqual(buyer('order',{**payload,'total':1})[0],409)
                    status, order = buyer('order',payload)
                    self.assertEqual(status,201)
                    self.assertEqual(buyer('order',payload)[1]['id'],order['id'])
                    self.assertEqual(anonymous('products')[1][0]['stock'],p['stock']-1)
                    self.assertEqual(admin('admin/status',{'id':order['id'],'status':'Delivered'})[0],409)
                    for state in ('Pending','Dispatched','Delivered'):
                        self.assertEqual(admin('admin/status',{'id':order['id'],'status':state,'tracking':'DEMO-1'})[0],200)
                    self.assertEqual(buyer('orders')[1][0]['status'],'Delivered')
                    second = buyer('order',{**payload,'key':'test-cancellation'})[1]
                    self.assertEqual(admin('admin/status',{'id':second['id'],'status':'Cancelled'})[0],200)
                    self.assertEqual(anonymous('products')[1][0]['stock'],p['stock']-1)
                    for route, marker in (('/admin', b'id="admin-page"'), ('/checkout', b'id="catalog"'), (f'/products/{p["id"]}', b'id="catalog"')):
                        with build_opener().open(base+route, timeout=3) as response:
                            self.assertIn(marker, response.read())
                    reference = 'https://example.com/specifications'
                    gallery = ['https://example.com/photo.jpg']
                    self.assertEqual(admin('admin/product',{**p,'link':'http://example.com'})[0],400)
                    self.assertEqual(admin('admin/product',{**p,'link':reference,'images':gallery,'description':'Demo description','compatibility':'PC and laptop','box':'Keyboard','cover':'https://example.com/cover.jpg','choices':[{'sku':'TEST-V1','label':'Black','price':13000,'stock':3,'specs':'Finish: Matte'}]})[0],200)
                    saved = anonymous('products')[1][0]
                    self.assertEqual((saved['link'],saved['images']),(reference,gallery))
                    self.assertEqual(saved['cover'],'https://example.com/cover.jpg')
                    self.assertEqual(saved['choices'][0]['specs'],'Finish: Matte')
                    self.assertEqual(saved['description'],'Demo description')
                    self.assertEqual(saved['compatibility'],'PC and laptop')
                    self.assertEqual(saved['box'],'Keyboard')
                    self.assertEqual(len(saved['reviews']),1)
                    listed_user = admin('admin')[1]['users'][0]
                    self.assertEqual(listed_user['username'],'test-buyer')
                    self.assertFalse({'digest','salt','password'} & listed_user.keys())
                    self.assertEqual(buyer('admin/user',{'username':'test-buyer','action':'suspend'})[0],403)
                    self.assertEqual(admin('admin/user',{'username':'test-buyer','action':'suspend'})[0],200)
                    self.assertIsNone(buyer('me')[1])
                    self.assertEqual(buyer('login',{'username':'test-buyer','password':'testpass123'})[0],401)
                    self.assertEqual(admin('admin/user',{'username':'test-buyer','action':'restore'})[0],200)
                    self.assertEqual(admin('admin/user',{'username':'test-buyer','action':'edit','display_name':'Test Name','email':'test@example.com','password':'newpass123'})[0],200)
                    self.assertEqual(buyer('login',{'username':'test-buyer','password':'testpass123'})[0],401)
                    self.assertEqual(buyer('login',{'username':'test-buyer','password':'newpass123'})[0],200)
                    self.assertEqual(buyer('me')[1]['display_name'],'Test Name')
                    self.assertEqual(admin('admin/user',{'username':'test-buyer','action':'delete'})[0],200)
                    self.assertIsNone(buyer('me')[1])
                    self.assertEqual(buyer('signup',{'username':'test-buyer','password':'testpass123'})[0],409)
                    persisted = json.loads(Path(folder, 'data.json').read_text())['products'][p['id']]
                    self.assertEqual((persisted['link'],persisted['images']),(reference,gallery))
                    self.assertEqual(admin('admin/product',{**p,'active':False})[0],200)
                    self.assertNotIn(p['id'],[x['id'] for x in anonymous('products')[1]])
                    with self.assertRaises(HTTPError) as archived:
                        build_opener().open(base+f'/products/{p["id"]}', timeout=3)
                    self.assertEqual(archived.exception.code,404)
                    archived.exception.close()
                finally:
                    process.terminate()
                    process.wait(timeout=5)
