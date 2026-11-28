"""Transactional PostgreSQL repository for the protected demo."""
import psycopg
from psycopg.conninfo import conninfo_to_dict
from psycopg.types.json import Jsonb

from server import add_catalog_images, seed


class PostgresRepository:
    def __init__(self, url):
        self.url = url
        self.sslmode = conninfo_to_dict(url).get('sslmode', 'require')
        if self.sslmode not in ('require', 'verify-ca', 'verify-full'):
            self.sslmode = 'require'
        with self.connect() as conn:
            # Serialize bootstrap across cold function instances.
            conn.execute('SELECT pg_advisory_xact_lock(641929803)')
            conn.execute('''CREATE TABLE IF NOT EXISTS techshop_demo_state (
                id integer PRIMARY KEY CHECK (id = 1), payload jsonb NOT NULL
            )''')
            conn.execute('INSERT INTO techshop_demo_state VALUES (1, %s) ON CONFLICT DO NOTHING', (Jsonb(seed()),))
            legacy = conn.execute("SELECT payload FROM techshop_demo_state WHERE id = 1 AND payload->>'catalog_images_version' IS NULL FOR UPDATE").fetchone()
            if legacy:
                state = legacy[0]
                add_catalog_images(state)
                conn.execute('UPDATE techshop_demo_state SET payload = %s WHERE id = 1', (Jsonb(state),))

    def connect(self):
        # A provider-supplied pooler can route each transaction to a different backend.
        return psycopg.connect(self.url, sslmode=self.sslmode, connect_timeout=15, prepare_threshold=None)

    @property
    def state(self):
        with self.connect() as conn:
            return conn.execute('SELECT payload FROM techshop_demo_state WHERE id = 1').fetchone()[0]

    def transaction(self, operation):
        with self.connect() as conn:
            draft = conn.execute('SELECT payload FROM techshop_demo_state WHERE id = 1 FOR UPDATE').fetchone()[0]
            result = operation(draft)
            conn.execute('UPDATE techshop_demo_state SET payload = %s WHERE id = 1', (Jsonb(draft),))
            return result
