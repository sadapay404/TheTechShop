"""Vercel Python function for the preview API and product permalinks."""
import os
import json
import secrets
from functools import lru_cache
from urllib.parse import parse_qs, urlsplit

import psycopg
from psycopg.conninfo import conninfo_to_dict

from hosted_store import PostgresRepository
from server import Auth, Handler, Problem, ROOT, seed, quote, now


class SetupError(Exception):
    """Only contains a non-sensitive diagnostic code and an actionable message."""


def database_diagnostic(error):
    state = getattr(error, 'sqlstate', None)
    # libpq sometimes omits SQLSTATE on connection failure. Match known phrases,
    # but never send the original diagnostic (it can contain connection details).
    detail = str(error).lower()
    if state == '42501' or 'permission denied' in detail:
        return 'DB_PERMISSIONS', 'PostgreSQL connected, but the role cannot initialize or access the demo table.'
    if state == '3D000' or ('database' in detail and 'does not exist' in detail):
        return 'DB_NAME', 'PostgreSQL could not find the database. Copy a fresh connection URL from Layerbase.'
    if state in ('28000', '28P01') or any(term in detail for term in ('authentication failed', 'password failed', 'wrong password', 'password supplied', 'no pg_hba.conf entry', 'tenant or user not found', 'invalid credentials')):
        return 'DB_AUTH', 'Layerbase rejected the connection. Check the pooled URL and database role, then redeploy.'
    if any(term in detail for term in ('certificate verify failed', 'certificate verification failed', 'does not match host name', 'root certificate file', 'self-signed certificate')):
        return 'DB_TLS_CERT', 'PostgreSQL could not verify the certificate. Use the original Layerbase hostname and TLS settings.'
    if any(term in detail for term in ('server closed the connection unexpectedly', 'closed unexpectedly', 'connection reset', 'unexpected eof', 'timeout expired', 'connection refused')):
        return 'DB_CONNECTION_DROPPED', 'Layerbase closed or did not answer the connection. Check that the database is available and use its pooled URL.'
    if any(term in detail for term in ('ssl', 'certificate', 'tls')):
        return 'DB_TLS', 'The PostgreSQL TLS connection failed. Use the Layerbase URL with its original TLS settings.'
    if isinstance(error, psycopg.OperationalError):
        return 'DB_UNREACHABLE', 'Could not reach Layerbase PostgreSQL. Wake or restore the database and verify the pooled endpoint.'
    return 'DB_INIT', 'PostgreSQL initialization failed. Check the database role and whether the demo table can be created.'


@lru_cache(maxsize=1)
def services():
    if os.environ.get('VERCEL_ENV') not in ('preview', 'production'):
        raise SetupError('PREVIEW_ONLY', 'Open a Vercel Preview deployment and enable automatic exposure of Vercel System Environment Variables.')
    url = os.environ.get('DATABASE_URL', '').strip()
    if not url:
        raise SetupError('DATABASE_URL_MISSING', 'DATABASE_URL is missing from this deployment. Set it for Preview and redeploy.')
    try:
        if not url.startswith(('postgresql://', 'postgres://')) or not conninfo_to_dict(url).get('host'):
            raise ValueError
    except (ValueError, psycopg.Error):
        raise SetupError('DATABASE_URL_INVALID', 'DATABASE_URL must be the full PostgreSQL connection URL from Layerbase.') from None
    password = os.environ.get('DEMO_ADMIN_PASSWORD', '')
    try:
        repository = PostgresRepository(url)
    except psycopg.Error as error:
        raise SetupError(*database_diagnostic(error)) from None
    return repository, Auth(repository, admin_password=password, persistent=True)


class handler(Handler):
    hosted = True

    def showcase(self, method):
        query = parse_qs(urlsplit(self.path).query)
        route = query.get('techshop_route', [''])[0]
        if method == 'POST' and route in ('quote', 'order'):
            try:
                size = int(self.headers.get('Content-Length', 0))
                if not 0 < size <= 65536:
                    raise ValueError
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError
                q = quote(seed(), data.get('lines'), data.get('coupons'), data.get('payment_mode'), data.get('payment_channel'), data.get('emi_months'))
                if route == 'quote':
                    return self.send_json(q)
                if q['payment_channel'] not in ('', 'card'):
                    raise Problem('Use the Pay button for this payment method.', 400)
                if any(q[k] != data.get(k) for k in ('total', 'items', 'payment_label')):
                    raise Problem('Review the updated quote before placing your order.', 409)
                created = now()
                return self.send_json(dict(q, id=secrets.token_hex(5).upper(), created=created, status='Received', payment=q['payment_label'], events=[dict(status='Received', at=created)]))
            except (ValueError, TypeError):
                return self.send_json({'error': 'Invalid checkout request.'}, 400)
            except Problem as error:
                return self.send_json({'error': error.args[0]}, error.args[1])
        if method != 'GET':
            return self.send_json({'error': 'Accounts and orders are unavailable on this storefront.'}, 403)
        if route == 'me':
            return self.send_json({'role': 'showcase'})
        products = seed()['products']
        if route == 'products':
            return self.send_json([p for p in products.values() if p['active']])
        if not products.get(query.get('product_id', [''])[0], {}).get('active'):
            return self.send_error(404)
        body = (ROOT / 'public' / 'index.html').read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def dispatch(self, method):
        if os.environ.get('VERCEL_ENV') == 'production' and not os.environ.get('DATABASE_URL', '').strip():
            return self.showcase(method)
        try:
            self.repo, self.auth = services()
        except SetupError as error:
            code, message = error.args
            print(f'TheTechShop preview startup: {code}', flush=True)
            return self.send_json({'error': f'{code}: {message}'}, 503)
        except Exception:
            print('TheTechShop preview startup: UNEXPECTED_STARTUP', flush=True)
            return self.send_json({'error': 'UNEXPECTED_STARTUP: The hosted demo could not initialize.'}, 503)
        query = parse_qs(urlsplit(self.path).query)
        if method == 'GET' and 'media_id' in query:
            from media_store import read
            try:
                body = read(query['media_id'][0])
            except Problem as error:
                return self.send_json({'error': error.args[0]}, error.args[1])
            self.send_response(200)
            self.send_header('Content-Type', 'image/webp')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Cache-Control', 'private, max-age=3600')
            self.end_headers()
            self.wfile.write(body)
            return
        if method == 'GET' and 'product_id' in query:
            pid = query['product_id'][0]
            try:
                active = self.repo.state['products'].get(pid, {}).get('active')
            except Exception:
                return self.send_json({'error': 'Product catalog is temporarily unavailable.'}, 503)
            if not active:
                return self.send_error(404, 'Product not found')
            body = (ROOT / 'public' / 'index.html').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)
            return
        route = query.get('techshop_route', [''])[0]
        if route:
            self.path = '/api/' + route
        self.api(method)

    def do_GET(self):
        self.dispatch('GET')

    def do_POST(self):
        self.dispatch('POST')
