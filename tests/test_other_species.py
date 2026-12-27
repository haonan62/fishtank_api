import unittest

from fishtank.models.fish import Fish
from fishtank.models.other_species import ALL_SPECIES, KINDS
from fishtank.pages import find_page
from fishtank.simulation.other_species import KIND_DUG_UP, KIND_EATEN, KIND_WATER, species_warnings
from tests.api_test_case import ApiTestCase


# Tests for the plants, shrimp and snails: the list in data/other_species.json, the advice and the api

class SpeciesListTest(unittest.TestCase):

    def test_every_species_is_complete(self):
        self.assertGreater(len(ALL_SPECIES), 50)
        names = [species.scientific_name for species in ALL_SPECIES.values()]
        self.assertEqual(len(names), len(set(names)))
        for key, species in ALL_SPECIES.items():
            with self.subTest(species=key):
                facts = species.to_dic()
                self.assertRegex(key, r'^[a-z-]{1,50}$')
                self.assertIn(species.kind, KINDS)
                self.assertGreater(species.size, 0)
                self.assertTrue(4 <= species.temperature_min < species.temperature_max <= 35)
                self.assertTrue(4 <= species.ph_min < species.ph_max <= 9)
                self.assertEqual(species.water_hardness_min is None, species.water_hardness_max is None)
                if species.water_hardness_min is not None:
                    self.assertLess(species.water_hardness_min, species.water_hardness_max)
                self.assertIn(facts['difficulty'], ('easy', 'medium', 'hard'))
                self.assertTrue(facts['reference_url'].startswith('https://'))
                # the licences ask for a credit and a link
                self.assertTrue(facts['picture']['url'].startswith('https://'))
                self.assertTrue(facts['picture']['source_url'].startswith('https://'))
                self.assertIn(facts['picture']['licence'], facts['picture']['credit'])
                if species.is_animal():
                    self.assertIsNone(species.position)
                else:
                    self.assertIn(facts['light'], ('low', 'medium', 'high'))
                    self.assertIn(facts['growth'], ('slow', 'medium', 'fast'))
                    self.assertIn(species.position, ('foreground', 'midground', 'background', 'attached', 'floating'))


class SpeciesAdviceTest(ApiTestCase):

    def fish(self, name):
        return Fish.get(Fish.scientific_name == name)

    def kinds(self, key, fish=(), others=()):
        return [warning['kind'] for warning in species_warnings(
            ALL_SPECIES[key], [self.fish(name) for name in fish], [ALL_SPECIES[other] for other in others])]

    def test_who_eats_whom(self):
        cases = (
            # peaceful fish that hunt what fits their mouth, and one that only grazes
            ('cherry-shrimp', 'Chromobotia macracanthus', True),
            ('cherry-shrimp', 'Pterophyllum scalare', True),
            ('cherry-shrimp', 'Otocinclus vittatus', False),
            ('cherry-shrimp', 'Betta splendens', True),
            ('cherry-shrimp', 'Corydoras aeneus', False),
            # a small barb with a temper, and a shrimp twice its size
            ('cherry-shrimp', 'Puntius tetrazona', True),
            ('vampire-shrimp', 'Puntius tetrazona', False),
            ('ramshorn-snail', 'Carinotetraodon travancoricus', True),
            ('ramshorn-snail', 'Chromobotia macracanthus', True),
            ('ramshorn-snail', 'Otocinclus vittatus', False),
            ('hygrophila-polysperma', 'Carassius auratus auratus', True),
            ('hygrophila-polysperma', 'Hyphessobrycon anisitsi', True),
            # plant eaters leave tough leaves alone
            ('java-fern', 'Carassius auratus auratus', False),
            ('hygrophila-polysperma', 'Otocinclus vittatus', False),
        )
        for species, fish, eaten in cases:
            with self.subTest(species=species, fish=fish):
                self.assertEqual(KIND_EATEN in self.kinds(species, [fish]), eaten)

    def test_cichlids_dig_up_what_has_roots(self):
        for species, dug_up in (('amazon-sword', True), ('java-moss', False), ('frogbit', False)):
            with self.subTest(species=species):
                self.assertEqual(KIND_DUG_UP in self.kinds(species, ['Astronotus ocellatus']), dug_up)

    def test_assassin_snails_hunt_other_snails(self):
        self.assertEqual(self.kinds('ramshorn-snail', others=['ramshorn-snail', 'assassin-snail']), [KIND_EATEN])
        self.assertEqual(self.kinds('assassin-snail', others=['ramshorn-snail', 'assassin-snail']), [])
        # too large for it
        self.assertEqual(self.kinds('rabbit-snail', others=['assassin-snail']), [])

    def test_water(self):
        self.assertIn(KIND_WATER, self.kinds('cardinal-shrimp', others=['bee-shrimp']))
        [warning] = species_warnings(ALL_SPECIES['cardinal-shrimp'], [], [ALL_SPECIES['marimo']])
        self.assertEqual(warning, {'kind': KIND_WATER, 'message': 'Needs water of 27 to 30 °C, Marimo moss ball needs 10 to 25 °C'})
        # neon tetras have 5.5 as their whole ph range
        self.assertEqual(self.kinds('cherry-shrimp', ['Paracheirodon innesi']), [])
        self.assertEqual(self.kinds('rabbit-snail', ['Paracheirodon innesi']), [KIND_WATER])
        # the hardness a species needs is not always known
        self.assertEqual(self.kinds('zebra-apple-snail', others=['mystery-snail', 'java-fern']), [])


class SpeciesApiTest(ApiTestCase):

    def put(self, key, species, count, expected_status=200, token=None):
        return self.call('PUT', '/fishtanks/{}/species/{}'.format(key, species), {'count': count}, token=token,
                         expected_status=expected_status).get_json()

    def fish_id(self, name):
        return Fish.get(Fish.scientific_name == name).id

    def test_list(self):
        response = self.call('GET', '/species', expected_status=200)
        self.assertEqual([species['key'] for species in response.get_json()['species']], list(ALL_SPECIES))
        again = self.client.get('/fishtank_api/species', headers={'If-None-Match': response.headers['ETag']})
        self.assertEqual(again.status_code, 304)

    def test_add_change_and_take_out(self):
        key = self.new_tank()
        tank = self.put(key, 'cherry-shrimp', 10)['fishtank']
        self.assertEqual(tank['species'], [{'key': 'cherry-shrimp', 'kind': 'shrimp', 'common_name': 'Cherry shrimp',
                                            'count': 10, 'warnings': []}])
        self.assertEqual(self.put(key, 'cherry-shrimp', 4)['fishtank']['species'][0]['count'], 4)
        self.assertEqual(self.put(key, 'cherry-shrimp', 0)['fishtank']['species'], [])

    def test_fish_that_eat_them_only_bring_a_warning(self):
        key = self.new_tank()
        self.put(key, 'cherry-shrimp', 10)
        tank = self.operate('add', key, [self.fish_id('Chromobotia macracanthus')]).get_json()['fishtank']
        self.assertEqual([warning['message'] for warning in tank['species'][0]['warnings']], ['May be eaten by Clown loach'])
        fits = {entry['key']: entry['warnings'] for entry in
                self.call('GET', '/fishtanks/{}/species'.format(key), expected_status=200).get_json()['species']}
        self.assertEqual(list(fits), list(ALL_SPECIES))
        self.assertEqual(fits['java-fern'], [])
        self.assertEqual(fits['ramshorn-snail'][0]['kind'], 'eaten')

    def test_refuses_wrong_requests(self):
        key = self.new_tank()
        for count in (-1, 501, 1.5, True, 'two', None):
            with self.subTest(count=count):
                self.assertEqual(self.put(key, 'java-fern', count, 400)['field'], 'count')
        self.put(key, 'plastic-castle', 1, 404)
        self.put('wrong', 'java-fern', 1, 404)
        saved = self.new_tank(self.register())
        self.put(saved, 'java-fern', 1, 404)
        self.call('GET', '/fishtanks/{}/species'.format(saved), expected_status=404)

    def test_is_shared_and_copied(self):
        key = self.new_tank()
        self.put(key, 'java-fern', 3)
        self.put(key, 'zebra-nerite', 2)
        copy = self.call('POST', '/fishtanks/{}/copy'.format(key), expected_status=201).get_json()['fishtank']
        self.assertEqual([(one['key'], one['count']) for one in copy['species']], [('java-fern', 3), ('zebra-nerite', 2)])
        token = self.call('POST', '/fishtanks/{}/share'.format(key)).get_json()['fishtank']['share_token']
        shared = self.call('GET', '/shared/' + token).get_json()['fishtank']
        self.assertEqual(shared['species'], copy['species'])
        with self.app.test_request_context():
            self.assertIn('plants, snails', find_page('shared/' + token).description)
        self.call('DELETE', '/fishtanks/' + key, expected_status=200)
        self.assertEqual(self.call('GET', '/shared/' + token).status_code, 404)

    def test_diary_and_heater_mind_the_animals(self):
        token = self.register()
        key = self.new_tank(token)
        self.call('PATCH', '/fishtanks/' + key, {'room_temperature': 20}, token=token)
        self.put(key, 'marimo', 1, token=token)
        self.put(key, 'cardinal-shrimp', 10, token=token)
        tank = self.call('GET', '/fishtanks/' + key, token=token).get_json()['fishtank']
        self.assertEqual(tank['equipment']['heater']['water_temperature'], 28)
        water = {entry['measure']: entry for entry in self.call(
            'POST', '/fishtanks/{}/diary'.format(key), {'temperature': 22, 'ph': 8}, token=token).get_json()['water']}
        self.assertEqual(water['temperature']['good'], {'min': 27, 'max': 30})
        self.assertIn('too low for Sulawesi cardinal shrimp', water['temperature']['problem'])
        self.assertIsNone(water['ph']['problem'])
        # goldfish and these shrimp share no water, the shrimp are left out
        self.call('POST', '/fishtanks/{}/add'.format(key), {'fish': [self.fish_id('Carassius auratus auratus')]}, token=token, expected_status=200)
        water = self.call('GET', '/fishtanks/{}/diary'.format(key), token=token).get_json()['water']
        goldfish = Fish.get(Fish.scientific_name == 'Carassius auratus auratus')
        self.assertEqual(water[0]['good'], {'min': goldfish.temperature_min, 'max': goldfish.temperature_max})

    def test_unknown_hardness_is_no_problem(self):
        token = self.register()
        key = self.new_tank(token)
        self.put(key, 'zebra-apple-snail', 1, token=token)
        [water] = self.call('POST', '/fishtanks/{}/diary'.format(key), {'hardness': 40}, token=token).get_json()['water']
        self.assertEqual((water['good'], water['problem']), (None, None))


if __name__ == '__main__':
    unittest.main()
