import gzip
import json
from unittest import mock

from fishtank.api import fish as fish_api
from fishtank.models.fish import Fish
from tests.api_test_case import PREFIX, ApiTestCase

# Tests for fishtank/api/catalogue_cache.py: the kept catalogue is quick and never out of date


class CatalogueCacheTest(ApiTestCase):

    def names(self, token=None):
        return {fish['id']: fish['common_name'] for fish in
                self.call('GET', '/fish', token=token, expected_status=200).get_json()['fish']}

    def test_the_catalogue_is_made_once(self):
        with mock.patch.object(fish_api, 'catalogue_answer', wraps=fish_api.catalogue_answer) as made:
            first = self.names()
            self.assertEqual(self.names(self.register()), first)
            self.assertEqual(made.call_count, 1)
            self.call('GET', '/fish?group_by=family', expected_status=200)
            self.assertEqual(made.call_count, 2)

    def test_every_kind_of_change_shows_at_once(self):
        admin = self.register_admin()
        self.names()
        self.call('PATCH', '/fish/1', {'common_name': 'Changed'}, token=admin, expected_status=200)
        self.assertEqual(self.names()[1], 'Changed')
        self.call('POST', '/fish/1/retire', token=admin, expected_status=200)
        self.assertNotIn(1, self.names())
        self.call('POST', '/fish/1/restore', token=admin, expected_status=200)
        self.assertIn(1, self.names())
        self.call('POST', '/fish/1/pictures', {'url': 'https://example.org/a.jpg', 'source_url': 'https://example.org',
                                             'licence': 'CC0', 'source': 'Elsewhere'}, token=admin, expected_status=201)
        pictures = self.call('GET', '/fish').get_json()['fish'][0]['pictures']
        self.assertIn('https://example.org/a.jpg', [picture['url'] for picture in pictures])
        # not through the api either
        Fish.update(common_name='Directly').where(Fish.id == 1).execute()
        self.assertEqual(self.names()[1], 'Directly')

    def test_admins_get_their_own_answer(self):
        admin = self.register_admin()
        self.names()
        response = self.call('GET', '/fish', token=admin)
        self.assertIn('fishtank_count', response.get_json()['fish'][0])
        self.assertNotIn('ETag', response.headers)
        self.assertNotIn('fishtank_count', self.call('GET', '/fish').get_json()['fish'][0])

    def test_compressed_and_plain_answers_are_the_same(self):
        packed = self.client.get(PREFIX + '/fish', headers={'Accept-Encoding': 'gzip'})
        plain = self.client.get(PREFIX + '/fish')
        self.assertEqual(packed.headers['Content-Encoding'], 'gzip')
        self.assertNotIn('Content-Encoding', plain.headers)
        self.assertEqual(json.loads(gzip.decompress(packed.data)), plain.get_json())
        self.assertEqual(packed.headers['ETag'], plain.headers['ETag'])
        self.assertIn('Accept-Encoding', packed.headers['Vary'])

    def test_a_browser_that_has_the_catalogue_gets_an_empty_answer(self):
        tag = self.client.get(PREFIX + '/fish').headers['ETag']
        again = self.client.get(PREFIX + '/fish', headers={'If-None-Match': tag, 'Accept-Encoding': 'gzip'})
        self.assertEqual((again.status_code, again.data), (304, b''))
        Fish.update(common_name='Changed').where(Fish.id == 1).execute()
        self.assertEqual(self.client.get(PREFIX + '/fish', headers={'If-None-Match': tag}).status_code, 200)
