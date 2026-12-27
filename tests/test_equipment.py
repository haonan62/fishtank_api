import unittest

from fishtank.models.fish import Fish
from fishtank.simulation.equipment import HEATER_SIZES, assess_equipment, filter_advice, filter_warnings, heater_advice
from tests.api_test_case import ApiTestCase

# Tests for the filter and heater advice
# Run from the project root: python -m unittest tests.test_equipment -v


def fish(low, high):
    return Fish(scientific_name='A', temperature_min=low, temperature_max=high)


class EquipmentTest(unittest.TestCase):

    def test_filter_flow_follows_size_and_crowding(self):
        self.assertEqual(filter_advice(100, 'comfortable', None),
                         {'flow': None, 'times_per_hour': None, 'minimum_flow': 400, 'maximum_flow': 600})
        crowded = filter_advice(100, 'overstocked', 500)
        self.assertEqual((crowded['times_per_hour'], crowded['minimum_flow'], crowded['maximum_flow']), (5, 600, 800))
        self.assertEqual(filter_advice(1, 'empty', None)['minimum_flow'], 10)

    def test_warns_about_weak_and_strong_filters_only(self):
        size = (100, 50, 20)
        for flow, words in ((None, None), (399, 'at least 400'), (400, None), (1000, None), (1001, 'strong current')):
            with self.subTest(flow=flow):
                warnings = filter_warnings(size, assess_equipment(size, [], {'level': 'empty'}, flow))
                self.assertEqual(len(warnings), 0 if words is None else 1)
                if words:
                    self.assertIn(words, warnings[0]['message'])

    def test_heater(self):
        for litres, residents, room, expected in (
                (100, [(fish(24, 26), 1)], 20, (25, 1, 75)), (50, [(fish(24, 26), 1)], 15, (25, 1, 75)),
                (300, [], None, (25, 1, 300)), (400, [], 15, (25, 2, 250)),
                # warm enough for a fish that likes cooler water, although the middle of its range is warmer
                (100, [(fish(18, 24), 1)], 18, (21, 0, 0)), (100, [(fish(10, 20), 1), (fish(18, 26), 1)], 17, (19, 1, 25)),
                # ranges that no longer overlap
                (100, [(fish(10, 15), 1), (fish(24, 26), 1)], 20, (24, 1, 50))):
            with self.subTest(litres=litres, room=room):
                advice = heater_advice(litres, residents, room)
                self.assertEqual((advice['water_temperature'], advice['heaters'], advice['watts']), expected)

    def test_a_heater_is_always_one_that_is_sold(self):
        for litres in range(1, 3000, 7):
            self.assertIn(heater_advice(litres, [], 5)['watts'], HEATER_SIZES)


class EquipmentEndpointTest(ApiTestCase):

    def patch(self, key, json, status=200):
        return self.call('PATCH', '/fishtanks/' + key, json=json, expected_status=status).get_json()

    def test_is_kept_with_the_tank_and_its_own_copies(self):
        key = self.new_tank()
        tank = self.patch(key, {'filter_flow': 500, 'room_temperature': 21})['fishtank']
        self.assertEqual((tank['equipment']['filter']['flow'], tank['equipment']['heater']['room_temperature']), (500, 21))
        self.assertEqual([warning['kind'] for warning in tank['warnings']], ['filter'])
        copy = self.call('POST', '/fishtanks/{}/copy'.format(key), expected_status=201).get_json()['fishtank']
        self.assertEqual(copy['equipment'], tank['equipment'])
        tank = self.patch(key, {'filter_flow': None, 'room_temperature': None})['fishtank']
        self.assertEqual((tank['equipment']['filter']['flow'], tank['equipment']['heater']['room_temperature'], tank['warnings']),
                         (None, 18, []))

    def test_is_not_shared(self):
        key = self.new_tank()
        self.patch(key, {'filter_flow': 5, 'room_temperature': 21})
        token = self.call('POST', '/fishtanks/{}/share'.format(key)).get_json()['fishtank']['share_token']
        shared = self.call('GET', '/shared/' + token).get_json()['fishtank']
        self.assertNotIn('equipment', shared)
        self.assertEqual(shared['warnings'], [])
        copy = self.call('POST', '/shared/{}/copy'.format(token)).get_json()['fishtank']
        self.assertIsNone(copy['equipment']['filter']['flow'])

    def test_refuses_wrong_values(self):
        key = self.new_tank()
        for changes in ({'filter_flow': 0}, {'filter_flow': 'fast'}, {'filter_flow': True}, {'room_temperature': 41}, {'room_temperature': 18.5}):
            with self.subTest(changes=changes):
                self.assertEqual(self.patch(key, changes, 400)['field'], list(changes)[0])


if __name__ == '__main__':
    unittest.main()
