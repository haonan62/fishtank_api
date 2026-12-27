from datetime import datetime, timedelta
import unittest

from fishtank.db import to_iso, utcnow
from fishtank.models.diary import DiaryEntry
from fishtank.models.fish import Fish
from fishtank.simulation.cycling import follow_cycle
from tests.api_test_case import ApiTestCase

# Tests for the new tank guide: fishtank/simulation/cycling.py and its endpoints in fishtank/api/diary.py

START = datetime(2026, 1, 1)


def follow(*tests, now=None):
    entries = [DiaryEntry(logged_at=START + timedelta(days=day), **values) for day, values in tests]
    return follow_cycle(entries, now or (entries[-1].logged_at if entries else START))


# a whole cycle, day by day
CYCLE = [(1, {'ammonia': 2, 'nitrite': 0}), (8, {'ammonia': 1, 'nitrite': 0.5}), (20, {'ammonia': 0, 'nitrite': 5, 'nitrate': 20}),
         (30, {'ammonia': 0, 'nitrite': 0, 'nitrate': 60}), (31, {'ammonia': 2}), (32, {'ammonia': 0, 'nitrite': 0})]


class CyclingTest(unittest.TestCase):

    def test_follows_a_tank_from_the_first_dose_to_the_first_fish(self):
        self.assertEqual(follow().step, 'dose')
        steps = [follow(*CYCLE[:count]).step for count in range(1, len(CYCLE) + 1)]
        self.assertEqual(steps, ['ammonia', 'nitrite', 'nitrite', 'proof', 'proof', 'ready'])
        self.assertIsNone(follow(*CYCLE[:4]).dosed_at)
        self.assertEqual(follow(*CYCLE[:5]).dosed_at, START + timedelta(days=31))

    def test_tests_without_ammonia_do_not_start_anything(self):
        self.assertEqual(follow((1, {'ammonia': 0, 'nitrite': 0, 'nitrate': 10}), (2, {'ph': 7})).step, 'dose')

    def test_a_dose_that_takes_longer_than_a_day_is_no_proof(self):
        slow = follow(*CYCLE[:5], (34, {'ammonia': 0, 'nitrite': 0}))
        self.assertEqual((slow.step, slow.dosed_at), ('proof', None))
        left = follow(*CYCLE[:5], (32, {'ammonia': 0, 'nitrite': 0.25}))
        self.assertEqual(left.step, 'proof')
        self.assertEqual(follow(*CYCLE[:5], (32, {'ammonia': 0, 'nitrite': 0.25}), (33, {'ammonia': 2}),
                                (34, {'ammonia': 0, 'nitrite': 0})).step, 'ready')

    def test_an_old_nitrite_test_does_not_count(self):
        self.assertEqual(follow(*CYCLE[:5], (32, {'ammonia': 0})).step, 'proof')
        self.assertEqual(follow(*CYCLE[:5], (32, {'ammonia': 0}), (32.2, {'nitrite': 0})).step, 'ready')

    def test_ammonia_gone_without_a_trace_is_not_the_bacteria(self):
        # e.g. a water conditioner took it, or all the water was changed
        self.assertEqual(follow((1, {'ammonia': 2}), (2, {'ammonia': 0, 'nitrite': 0})).step, 'ammonia')

    def test_a_water_change_after_the_dose_is_no_proof(self):
        self.assertEqual(follow(*CYCLE[:5], (31.5, {'water_change': 80}), CYCLE[5]).step, 'proof')
        # changed first, then dosed
        self.assertEqual(follow(*CYCLE[:4], (31, {'water_change': 50, 'ammonia': 2}), CYCLE[5]).step, 'ready')

    def test_stops_waiting_for_the_test_after_a_dose(self):
        self.assertIsNone(follow(*CYCLE[:5], now=START + timedelta(days=33)).dosed_at)

    def test_ready_stays_ready(self):
        self.assertEqual(follow(*CYCLE, (33, {'ammonia': 2})).step, 'ready')

    def test_tips(self):
        self.assertIn('More than 5', follow((1, {'ammonia': 8})).tips[0])
        self.assertIn('below pH 6.5', follow((1, {'ammonia': 2, 'ph': 6})).tips[0])
        self.assertEqual(follow((1, {'ammonia': 2, 'ph': 7})).tips, [])
        self.assertIn('9 days ago', follow((1, {'ammonia': 2}), now=START + timedelta(days=10)).tips[0])
        self.assertIn('Nitrate is 60 mg/l', follow(*CYCLE).tips[0])
        self.assertEqual(follow(*CYCLE, (33, {'nitrate': 10})).tips, [])


class GuideTest(ApiTestCase):

    def setUp(self):
        super().setUp()
        self.token = self.register()
        self.key = self.new_tank(self.token)
        self.path = '/fishtanks/{}/diary'.format(self.key)

    def ask(self, method, path='', json=None, status=200):
        return self.call(method, self.path + path, json, token=self.token, expected_status=status).get_json()

    def test_starts_and_stops(self):
        self.assertIsNone(self.ask('GET')['guide'])
        guide = self.ask('POST', '/guide')['guide']
        self.assertEqual((guide['step'], guide['dosed_at'], guide['tips']), ('dose', None, []))
        self.assertEqual(self.ask('POST', json={'ammonia': 2}, status=201)['guide']['step'], 'ammonia')
        tank = self.call('GET', '/fishtanks/' + self.key, token=self.token).get_json()['fishtank']
        self.assertEqual(tank['cycling_since'], guide['since'])
        answer = self.ask('DELETE', '/guide')
        self.assertIsNone(answer['guide'])
        self.assertEqual(len(answer['entries']), 1)

    def test_only_tests_since_the_start_count(self):
        ago = {days: to_iso(utcnow() - timedelta(days=days)) for days in (3, 10, 20)}
        self.ask('POST', json={'ammonia': 2, 'logged_at': ago[10]}, status=201)
        self.assertEqual(self.ask('POST', '/guide', {'since': ago[3]})['guide']['step'], 'dose')
        self.assertEqual(self.ask('POST', '/guide', {'since': ago[20]})['guide']['step'], 'ammonia')

    def test_refuses_a_wrong_start(self):
        for since in (None, 'today', to_iso(utcnow() + timedelta(days=1))):
            self.assertEqual(self.ask('POST', '/guide', {'since': since}, 400)['field'], 'since')
        self.ask('POST', '/guide', {'from': 1}, 400)

    def test_warnings_wait_until_there_can_be_fish(self):
        fish = Fish.get(Fish.scientific_name == 'Paracheirodon innesi')
        self.operate('add', self.key, [fish.id], token=self.token)
        self.ask('POST', '/guide')
        answer = self.ask('POST', json={'ammonia': 2, 'temperature': 35}, status=201)
        problems = {row['measure']: row['problem'] for row in answer['water']}
        self.assertEqual(problems, {'ammonia': None, 'temperature': None})
        self.assertEqual([row['good'] is None for row in answer['water']], [False, True])
        for days, test in ((40, {'ammonia': 2}), (39, {'ammonia': 0, 'nitrite': 0, 'nitrate': 50})):
            self.ask('POST', json={'logged_at': to_iso(utcnow() - timedelta(days=days)), **test}, status=201)
        answer = self.ask('POST', '/guide', {'since': to_iso(utcnow() - timedelta(days=41))})
        self.assertEqual(answer['guide']['step'], 'ready')
        problems = {row['measure']: row['problem'] for row in answer['water']}
        self.assertIn('too high', problems['temperature'])
        self.assertIsNone(problems['ammonia'])
        problems = {row['measure']: row['problem'] for row in self.ask('DELETE', '/guide')['water']}
        self.assertIn('should be 0', problems['ammonia'])

    def test_only_the_owner_uses_it_and_a_copy_starts_without(self):
        self.ask('POST', '/guide')
        other = self.register('bob')
        for method in ('POST', 'DELETE'):
            self.call(method, self.path + '/guide', expected_status=401)
            self.call(method, self.path + '/guide', token=other, expected_status=404)
        copy = self.call('POST', '/fishtanks/{}/copy'.format(self.key), token=self.token).get_json()['fishtank']
        self.assertIsNone(copy['cycling_since'])
        share = self.call('POST', '/fishtanks/{}/share'.format(self.key), token=self.token).get_json()['fishtank']['share_token']
        self.assertNotIn('cycling_since', self.call('GET', '/shared/' + share).get_json()['fishtank'])
        self.call('POST', '/fishtanks/{}/diary/guide'.format(self.new_tank()), token=self.token, expected_status=409)
