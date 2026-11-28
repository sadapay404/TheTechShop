"""Vercel Python function for the preview API and product permalinks."""
import os
from functools import lru_cache
from urllib.parse import parse_qs, urlsplit

from hosted_store import PostgresRepository
from server import Auth, Handler, Problem, ROOT


@lru_cache(maxsize=1)
def services():
    if os.environ.get('VERCEL_ENV') != 'preview':
        raise ValueError('Hosted demo only runs in Preview.')
    url = os.environ.get('DATABASE_URL', '')
    password = os.environ.get('DEMO_ADMIN_PASSWORD', '')
    if not url or not 16 <= len(password) <= 128 or password != password.strip():
        raise ValueError('Preview configuration missing or invalid.')
    repository = PostgresRepository(url)
    return repository, Auth(repository, admin_password=password, persistent=True)


class handler(Handler):
    hosted = True

    def dispatch(self, method):
        try:
            self.repo, self.auth = services()
        except Exception:
            # Do not reveal provider details or credentials in responses or logs.
            return self.send_json({'error': 'Hosted demo storage or configuration is unavailable.'}, 503)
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
