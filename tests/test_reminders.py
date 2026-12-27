from datetime import timedelta
import unittest

from fishtank.db import to_iso, utcnow
from fishtank.models.fishtank_record import FishtankRecord
from tests.api_test_case import ApiTestCase

# Tests for the water change schedule in fishtank/api/diary.py


class RemindersTest(ApiTestCase):

    def setUp(self):
        super().setUp()
        self.token = self.register()
        self.key = self.new_tank(self.token, {'name': 'Living room'})
        self.path = '/fishtanks/{}/diary'.format(self.key)
        self.now = utcnow().replace(microsecond=0)

    def ago(self, days):
        return to_iso(self.now - timedelta(days=days))

    def schedule(self, days, status=200):
        return self.call('PUT', self.path + '/schedule', {'days': days}, token=self.token, expected_status=status).get_json()

    def change_water(self, days_ago):
        return self.call('POST', self.path, {'water_change': 25, 'logged_at': self.ago(days_ago)}, token=self.token,
                         expected_status=201).get_json()

    def reminders(self):
        return self.call('GET', '/reminders', token=self.token, expected_status=200).get_json()['reminders']

    def test_counts_from_the_last_water_change(self):
        self.assertEqual(self.reminders(), [])
        self.change_water(10)
        self.assertEqual(self.schedule(7)['water_change_schedule'], {'days': 7, 'due_at': self.ago(3)})
        self.assertEqual(self.reminders(), [{'key': self.key, 'name': 'Living room', 'days': 7, 'due_at': self.ago(3)}])
        entry_id = self.change_water(1)['entries'][0]['id']
        self.assertEqual(self.reminders()[0]['due_at'], self.ago(-6))
        # an older one that is written down later, or a water test, moves nothing
        self.change_water(5)
        self.call('POST', self.path, {'ph': 7}, token=self.token, expected_status=201)
        self.assertEqual(self.reminders()[0]['due_at'], self.ago(-6))
        self.call('DELETE', '{}/{}'.format(self.path, entry_id), token=self.token, expected_status=200)
        self.assertEqual(self.reminders()[0]['due_at'], self.ago(-2))

    def test_counts_from_its_start_without_a_water_change(self):
        self.schedule(7)
        FishtankRecord.update(water_change_since=self.now - timedelta(days=5)).execute()
        # another number of days does not start it again
        self.assertEqual(self.schedule(14)['water_change_schedule'], {'days': 14, 'due_at': self.ago(-9)})
        tank = self.call('GET', '/fishtanks/' + self.key, token=self.token).get_json()['fishtank']
        self.assertEqual(tank['water_change_schedule'], {'days': 14, 'due_at': self.ago(-9)})

    def test_can_be_stopped(self):
        self.schedule(7)
        answer = self.call('DELETE', self.path + '/schedule', token=self.token, expected_status=200).get_json()
        self.assertIsNone(answer['water_change_schedule'])
        self.assertEqual(self.reminders(), [])

    def test_waits_for_the_new_tank_guide(self):
        self.schedule(7)
        self.call('POST', self.path + '/guide', token=self.token, expected_status=200)
        self.assertEqual(self.call('GET', self.path, token=self.token).get_json()['water_change_schedule'], {'days': 7, 'due_at': None})
        self.assertEqual(self.reminders(), [])

    def test_soonest_first_and_only_ones_own(self):
        self.schedule(14)
        second = self.new_tank(self.token)
        self.call('PUT', '/fishtanks/{}/diary/schedule'.format(second), {'days': 3}, token=self.token, expected_status=200)
        self.assertEqual([reminder['key'] for reminder in self.reminders()], [second, self.key])
        other = self.register('bob')
        self.assertEqual(self.call('GET', '/reminders', token=other).get_json()['reminders'], [])
        self.call('PUT', self.path + '/schedule', {'days': 3}, token=other, expected_status=404)
        self.call('GET', '/reminders', expected_status=401)

    def test_is_not_shared_or_copied(self):
        self.schedule(7)
        copy = self.call('POST', '/fishtanks/{}/copy'.format(self.key), token=self.token).get_json()['fishtank']
        self.assertIsNone(copy['water_change_schedule'])
        token = self.call('POST', '/fishtanks/{}/share'.format(self.key), token=self.token).get_json()['fishtank']['share_token']
        self.assertNotIn('water_change_schedule', self.call('GET', '/shared/' + token).get_json()['fishtank'])

    def test_refuses_what_makes_no_sense(self):
        for days in (0, 91, 7.5, True, '7', None):
            with self.subTest(days=days):
                self.assertEqual(self.schedule(days, 400)['field'], 'days')


if __name__ == '__main__':
    unittest.main()
