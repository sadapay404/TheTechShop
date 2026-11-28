import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from server import ROOT, Repository, seed, valid_image


class CatalogImagesTest(TestCase):
    def test_seed_has_distinct_served_webp_assets(self):
        assets = set()
        for product in seed()['products'].values():
            self.assertEqual(len(product['images']), 2)
            for url in [product['cover'], *product['images']]:
                self.assertTrue(valid_image(url))
                data = (ROOT / 'public' / url.lstrip('/')).read_bytes()
                self.assertEqual((data[:4], data[8:12]), (b'RIFF', b'WEBP'))
                assets.add(hashlib.sha256(data).hexdigest())
        self.assertEqual(len(assets), 30)
        self.assertFalse(valid_image('/catalog/tts-011/cover.webp'))

    def test_existing_media_and_product_edits_survive_backfill(self):
        state = seed()
        del state['catalog_images_version']
        first, second, third = (state['products'][i] for i in ('1', '2', '3'))
        first.update(cover='https://example.com/cover.jpg', images=['https://example.com/angle.jpg'])
        second.update(name='Custom monitor', cover='', images=[])
        third.update(cover='', images=[])
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'catalog.json'
            path.write_text(json.dumps(state))
            repository = Repository(path)
            products = repository.state['products']
            self.assertEqual(products['1']['cover'], first['cover'])
            self.assertEqual(products['1']['images'], [first['images'][0], '/catalog/tts-001/gallery-1.webp'])
            self.assertEqual(products['2'], second)
            self.assertEqual(products['3']['cover'], '/catalog/tts-003/cover.webp')
            self.assertEqual(len(products['3']['images']), 2)
            repository.transaction(lambda s: s['products']['3'].update(cover='', images=[]))
            self.assertEqual(Repository(path).state['products']['3']['images'], [])
