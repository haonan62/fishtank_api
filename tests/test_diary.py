from datetime import timedelta
from unittest import mock

from fishtank.api import diary
from fishtank.db import to_iso, utcnow
from fishtank.models.diary import DiaryEntry
from fishtank.models.fish import Fish
from tests.api_test_case import ApiTestCase

# Tests for fishtank/api/diary.py and fishtank/simulation/water.py


class DiaryTest(ApiTestCase):

    def setUp(self):
        super().setUp()
        self.token = self.register()
        self.key = self.new_tank(self.token)
        self.path = '/fishtanks/{}/diary'.format(self.key)
        self.fish = Fish.get(Fish.scientific_name == 'Paracheirodon innesi')

    def add(self, status=201, **entry):
        return self.call('POST', self.path, entry, token=self.token, expected_status=status).get_json()

    def problems(self, **entry):
        return {row['measure']: row['problem'] for row in self.add(**entry)['water']}

    def test_keeps_tests_water_changes_and_notes_newest_first(self):
        self.assertEqual(self.call('GET', self.path, token=self.token, expected_status=200).get_json()['entries'], [])
        self.add(note='  Moved in  ', logged_at='2026-01-02T10:00:00+02:00')
        self.add(ph=7, nitrate=12.5, logged_at='2026-01-05T10:00:00Z')
        entries = self.add(water_change=30, logged_at='2026-01-03T10:00:00.123Z')['entries']
        self.assertEqual([entry['logged_at'] for entry in entries],
                         ['2026-01-05T10:00:00Z', '2026-01-03T10:00:00Z', '2026-01-02T08:00:00Z'])
        self.assertEqual((entries[0]['ph'], entries[0]['nitrate'], entries[0]['note']), (7.0, 12.5, None))
        self.assertEqual((entries[1]['water_change'], entries[2]['note']), (30, 'Moved in'))

    def test_logged_at_is_now_when_left_out(self):
        moment = self.add(note='now')['entries'][0]['logged_at']
        self.assertGreaterEqual(moment, to_iso(utcnow() - timedelta(minutes=1)))

    def test_refuses_what_makes_no_sense(self):
        for field, value in [('ph', 15), ('ph', -1), ('ph', '7'), ('ph', True), ('temperature', 78), ('ph', float('nan')),
                             ('water_change', 0), ('water_change', 101), ('water_change', 12.5), ('note', 5),
                             ('note', 'x' * 1001), ('logged_at', '2026-01-01T10:00:00'), ('logged_at', 'yesterday'),
                             ('logged_at', None), ('logged_at', 5), ('logged_at', '1900-01-01T00:00:00Z'),
                             ('logged_at', to_iso(utcnow() + timedelta(days=1))), ('salt', 1)]:
            with self.subTest(field=field, value=value):
                self.assertEqual(self.add(400, **{'nitrite': 0, field: value})['field'], field)
        self.add(400)
        self.add(400, note='  ')
        self.assertEqual(DiaryEntry.select().count(), 0)

    def test_an_entry_can_be_changed_and_removed(self):
        entry_id = self.add(ph=7, note='typo')['entries'][0]['id']
        path = '{}/{}'.format(self.path, entry_id)
        entry = self.call('PATCH', path, {'ph': 6.5, 'note': None}, token=self.token, expected_status=200).get_json()['entries'][0]
        self.assertEqual((entry['ph'], entry['note']), (6.5, None))
        self.call('PATCH', path, {'ph': None}, token=self.token, expected_status=400)
        self.assertEqual(DiaryEntry.get_by_id(entry_id).ph, 6.5)
        answer = self.call('DELETE', path, token=self.token, expected_status=200).get_json()
        self.assertEqual((answer['entries'], answer['water']), ([], []))
        self.call('DELETE', path, token=self.token, expected_status=404)

    def test_only_the_owner_reads_and_changes_a_diary(self):
        entry_id = self.add(note='private')['entries'][0]['id']
        other = self.register('bob')
        entry_path = '{}/{}'.format(self.path, entry_id)
        for method, path, body in [('GET', self.path, None), ('POST', self.path, {'ph': 7}),
                                   ('PATCH', entry_path, {'ph': 7}), ('DELETE', entry_path, None)]:
            self.call(method, path, body, expected_status=401)
            self.call(method, path, body, token=other, expected_status=404)
        # nor through a fishtank of their own
        own = self.new_tank(other)
        self.call('DELETE', '/fishtanks/{}/diary/{}'.format(own, entry_id), token=other, expected_status=404)
        self.assertEqual(DiaryEntry.select().count(), 1)

    def test_a_visitors_tank_has_no_diary_until_it_is_saved(self):
        key = self.new_tank()
        self.call('GET', '/fishtanks/{}/diary'.format(key), token=self.token, expected_status=409)
        self.call('POST', '/fishtanks/{}/save'.format(key), token=self.token, expected_status=200)
        self.call('GET', '/fishtanks/{}/diary'.format(key), token=self.token, expected_status=200)

    def test_a_diary_is_not_shared_or_copied_and_goes_with_its_tank(self):
        self.add(note='private')
        share = self.call('POST', '/fishtanks/{}/share'.format(self.key), token=self.token).get_json()['fishtank']['share_token']
        self.assertNotIn('private', self.call('GET', '/shared/' + share).get_data(as_text=True))
        copy = self.call('POST', '/fishtanks/{}/copy'.format(self.key), token=self.token).get_json()['fishtank']['key']
        self.assertEqual(self.call('GET', '/fishtanks/{}/diary'.format(copy), token=self.token).get_json()['entries'], [])
        self.call('DELETE', '/fishtanks/' + self.key, token=self.token, expected_status=200)
        self.assertEqual(DiaryEntry.select().count(), 0)

    def test_a_diary_has_an_end(self):
        with mock.patch.object(diary, 'ENTRIES_MAX', 1):
            self.add(ph=7)
            self.add(409, ph=7)

    def test_nothing_is_wrong_with_the_water_of_an_empty_tank(self):
        self.assertEqual(self.problems(ammonia=2, temperature=10), {'ammonia': None, 'temperature': None})

    def test_says_what_is_wrong_for_the_fish_in_the_tank(self):
        self.operate('add', self.key, [self.fish.id], token=self.token)
        good = {'temperature': self.fish.temperature_min, 'ph': self.fish.ph_max, 'hardness': self.fish.water_hardness_min,
                'ammonia': 0, 'nitrite': 0, 'nitrate': 40}
        self.assertEqual(self.problems(**good), dict.fromkeys(good))
        bad = self.problems(temperature=self.fish.temperature_min - 1, ph=self.fish.ph_max + 0.6, ammonia=0.25, nitrite=0.1,
                            nitrate=41)
        name = self.fish.common_name
        self.assertIn('Temperature is too low for {}'.format(name), bad['temperature'])
        self.assertIn('pH is too high for {}'.format(name), bad['ph'])
        self.assertIn('Ammonia should be 0', bad['ammonia'])
        self.assertIn('Nitrite should be 0', bad['nitrite'])
        self.assertIn('at most 40', bad['nitrate'])
        # hardness was not in the latest test, its last value still counts
        self.assertIsNone(bad['hardness'])

    def test_answers_the_range_that_is_good_for_every_fish(self):
        self.assertIsNone(self.add(temperature=20)['water'][0]['good'])
        self.operate('add', self.key, [self.fish.id], token=self.token)
        good = {row['measure']: row['good'] for row in self.add(ph=6, nitrate=1, nitrite=0)['water']}
        self.assertEqual(good['temperature'], {'min': self.fish.temperature_min, 'max': self.fish.temperature_max})
        # neon tetras have the single value 5.5
        self.assertEqual(good['ph'], {'min': 5.0, 'max': 6.0})
        self.assertEqual((good['nitrite'], good['nitrate']), ({'min': 0, 'max': 0}, {'min': 0, 'max': 40}))
        # an admin changes one of the fish, so nothing suits both any more
        other = next(fish for fish in list(Fish.select().where(Fish.cross_species_temperament == 'peaceful'))
                     if self.operate('add', self.key, [fish.id], token=self.token).status_code == 200 and fish.id != self.fish.id)
        Fish.update(temperature_min=40, temperature_max=42).where(Fish.id == other.id).execute()
        water = self.add(temperature=30)['water'][0]
        self.assertIsNone(water['good'])
        self.assertIn('too low for', water['problem'])
        self.assertIn('too high for', water['problem'])

    def test_the_latest_value_counts_not_the_last_one_written_down(self):
        self.operate('add', self.key, [self.fish.id], token=self.token)
        self.add(ammonia=0)
        self.assertEqual(self.problems(ammonia=1, logged_at='2026-01-01T00:00:00Z'), {'ammonia': None})
