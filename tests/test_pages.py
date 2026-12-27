import os
import re
import shutil
import tempfile
import unittest
from unittest import mock

from fishtank import app as app_module
from fishtank.models.fish import Fish, FishPicture
from tests.api_test_case import ApiTestCase

# Tests for the titles, previews and sitemap that chat apps and search engines read
# Run from the project root: python -m unittest tests.test_pages -v

INDEX = '''<!doctype html>
<html><head>
    <meta name="description" content="Built" />
    <title>Built</title>
  </head><body><div id="root"></div></body></html>'''


class PagesTest(ApiTestCase):

    def setUp(self):
        super().setUp()
        dist = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, dist)
        with open(os.path.join(dist, 'index.html'), 'w') as index:
            index.write(INDEX)
        patches = (mock.patch.object(app_module, 'FRONTEND_DIST', dist),
                   mock.patch.dict(os.environ, {'FISHTANK_URL': 'https://fish.test/'}))
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)

    def page(self, path, status=200):
        response = self.client.get(path)
        self.assertEqual(response.status_code, status)
        html = response.get_data(as_text=True)
        self.assertEqual((html.count('<title>'), html.count('name="description"'), html.count('id="root"')), (1, 1, 1))
        self.assertNotIn('Built', html)
        return html

    def test_public_pages_can_be_listed(self):
        for path in ('/', '/fish', '/guide', '/privacy', '/terms'):
            with self.subTest(path=path):
                html = self.page(path)
                self.assertNotIn('noindex', html)
                self.assertIn('<link rel="canonical" href="https://fish.test{}" />'.format(path), html)
                self.assertIn('content="https://fish.test/icons/icon-512.png"', html)

    def test_private_pages_are_not_listed(self):
        for path in ('/tanks/abc', '/my-tanks', '/admin/fish/12', '/nope'):
            with self.subTest(path=path):
                html = self.page(path)
                self.assertIn('noindex', html)
                self.assertNotIn('canonical', html)

    def test_fish_page_shows_the_fish_and_credits_its_photo(self):
        fish = Fish.get(Fish.scientific_name == 'Paracheirodon innesi')
        picture = fish.pictures.first()
        html = self.page('/fish/{}'.format(fish.id))
        self.assertIn('<title>{} (Paracheirodon innesi) · Fishtank</title>'.format(fish.common_name), html)
        self.assertIn('og:image" content="{}"'.format(picture.url.replace('&', '&amp;')), html)
        self.assertIn('Photo: ', html)
        FishPicture.delete().where(FishPicture.fish == fish).execute()
        self.assertIn('icon-512.png', self.page('/fish/{}'.format(fish.id)))

    def test_fish_that_are_gone(self):
        for path in ('/fish/999999', '/fish/nope', '/fish/99999999999999999999', '/fish/²'):
            with self.subTest(path=path):
                self.assertIn('noindex', self.page(path, 404))
        Fish.update(retired_at='2026-01-01 00:00:00').where(Fish.id == 84).execute()
        self.assertIn('noindex', self.page('/fish/84'))

    def test_shared_tank_names_its_fish_but_is_not_listed(self):
        token = self.register('alice')
        key = self.new_tank(token, json={'name': '"><script>alert(1)</script>'})
        self.operate('add', key, [Fish.get(Fish.scientific_name == 'Paracheirodon innesi').id] * 6, token=token)
        shared = self.call('POST', '/fishtanks/{}/share'.format(key), token=token).get_json()['fishtank']['share_token']
        html = self.page('/shared/' + shared)
        self.assertNotIn('<script>', html)
        self.assertIn('&lt;script&gt;', html)
        self.assertRegex(html, 'A tank by alice: 300 litres, 6 ')
        self.assertIn('noindex', html)
        self.assertNotIn(key, html)
        self.call('DELETE', '/fishtanks/{}/share'.format(key), token=token)
        self.assertNotIn('alice', self.page('/shared/' + shared, 404))

    def test_robots_and_sitemap(self):
        robots = self.client.get('/robots.txt')
        self.assertEqual(robots.mimetype, 'text/plain')
        self.assertIn('Sitemap: https://fish.test/sitemap.xml', robots.get_data(as_text=True))
        Fish.update(retired_at='2026-01-01 00:00:00').where(Fish.id == 84).execute()
        sitemap = self.client.get('/sitemap.xml')
        self.assertEqual(sitemap.mimetype, 'application/xml')
        addresses = re.findall('<loc>(.*?)</loc>', sitemap.get_data(as_text=True))
        self.assertEqual(len(addresses), 8 + Fish.select().where(Fish.retired_at.is_null()).count())
        self.assertIn('https://fish.test/', addresses)
        self.assertNotIn('https://fish.test/fish/84', addresses)


if __name__ == '__main__':
    unittest.main()
