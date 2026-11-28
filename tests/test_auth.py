from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from server import Auth, Problem, Repository


class PersistentAuthTest(TestCase):
    def test_custom_admin_and_persistent_session(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / 'store.json'
            password = 'a-test-only-custom-password'
            auth = Auth(Repository(path), admin_password=password, persistent=True)
            with self.assertRaises(Problem):
                auth.login('admin', 'admin')
            identity = {'name': 'admin', 'role': auth.login('admin', password)}
            token = auth.issue(identity)
            self.assertNotIn(token, path.read_text())
            another_instance = Auth(Repository(path), admin_password=password, persistent=True)
            self.assertEqual(another_instance.lookup(token), identity)
            another_instance.revoke(token)
            self.assertIsNone(Auth(Repository(path), persistent=True).lookup(token))

    def test_short_exact_admin_password_and_unset_password(self):
        with TemporaryDirectory() as directory:
            repo = Repository(Path(directory) / 'store.json')
            self.assertEqual(Auth(repo, admin_password=' x ').login('admin', ' x '), 'admin')
            self.assertEqual(Auth(repo, admin_password='x').login('admin', 'x'), 'admin')
            with self.assertRaises(Problem):
                Auth(repo, admin_password='').login('admin', '')
