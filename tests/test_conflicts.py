import unittest

from fishtank.models.fish import Fish
from fishtank.simulation.conflicts import explain_conflicts, pair_reasons
from fishtank.simulation.errors import FishError
from tests.api_test_case import ApiTestCase

# Tests for "Why not this fish?", what keeps a fish out of a fishtank
# Run from the project root: python -m unittest tests.test_conflicts -v


def fish(name, **changes):
    values = dict(id=1, scientific_name=name, size_min=4, size_max=6, ph_min=6, ph_max=7.5, water_hardness_min=5,
                  water_hardness_max=15, temperature_min=22, temperature_max=26, in_species_temperament='peaceful',
                  cross_species_temperament='peaceful')
    return Fish(**{**values, **changes})


class PairReasonsTest(unittest.TestCase):

    def reasons(self, resident, other):
        return [(reason['kind'], reason['message']) for reason in pair_reasons(resident, other)]

    def test_names_every_reason_not_only_the_first(self):
        cold = fish('Cold', temperature_min=10, temperature_max=18, ph_min=8, ph_max=8, water_hardness_min=20, water_hardness_max=30)
        self.assertEqual(self.reasons(fish('Warm'), cold), [
            ('temperature', 'Cold needs water of 10 to 18 °C, Warm needs 22 to 26 °C'),
            ('ph', 'Cold needs pH 8, Warm needs 6 to 7.5'),
            ('hardness', 'Cold needs a hardness of 20 to 30 dGH, Warm needs 5 to 15 dGH')])

    def test_temperaments(self):
        calm, fierce = fish('Calm'), fish('Fierce', cross_species_temperament='aggressive/territorial')
        hunter = fish('Hunter', cross_species_temperament='aggressive to smaller', size_max=30)
        unknown = fish('Unknown', cross_species_temperament='unknown', in_species_temperament='unknown', size_min=None, size_max=None)
        loner = fish('Loner', in_species_temperament='aggressive/territorial')
        for resident, other, kind, text in (
                (calm, fierce, 'territorial', 'Fierce keeps other species'), (fierce, calm, 'territorial', 'Fierce keeps other species'),
                (calm, hunter, 'attacks smaller', 'Hunter grows to 30 cm and may attack Calm'),
                (hunter, calm, 'attacks smaller', 'Hunter grows to 30 cm and may attack Calm'),
                (calm, unknown, 'unknown temperament', 'how Unknown behaves with other fish'),
                (unknown, unknown, 'unknown temperament', 'with its own kind'), (loner, loner, 'own kind', 'keep one')):
            with self.subTest(resident=resident.scientific_name, other=other.scientific_name):
                [(found, message)] = self.reasons(resident, other)
                self.assertEqual(found, kind)
                self.assertIn(text, message)

    def test_only_names_the_fish_in_the_way(self):
        residents = [(fish('Calm', id=1), 3), (fish('Fierce', id=2, cross_species_temperament='aggressive/territorial'), 2)]
        [conflict] = explain_conflicts(fish('New', id=3), residents)
        self.assertEqual((conflict['fish_id'], conflict['count']), (2, 2))


class ConflictsEndpointTest(ApiTestCase):

    # an explanation that disagrees with the refusal would be worse than none
    def test_agrees_with_the_refusal_for_the_whole_catalogue(self):
        catalogue = list(Fish.select())
        for resident in catalogue[::40]:
            for other in catalogue:
                try:
                    resident.coexist_together(other)
                    refused = False
                except FishError:
                    refused = True
                self.assertEqual(bool(pair_reasons(resident, other)), refused, (resident.id, other.id))

    def test_taking_out_the_conflicts_lets_the_fish_in(self):
        key = self.new_tank()
        self.operate('add', key, [84])
        blocked = self.call('GET', '/fishtanks/{}/compatible'.format(key)).get_json()['incompatible'][0]['id']
        path = '/fishtanks/{}/conflicts/{}'.format(key, blocked)
        [conflict] = self.call('GET', path, expected_status=200).get_json()['conflicts']
        self.assertEqual((conflict['fish_id'], conflict['count']), (84, 1))
        self.assertTrue(conflict['reasons'])
        self.operate('remove', key, [84])
        self.assertEqual(self.call('GET', path).get_json()['conflicts'], [])
        self.assertEqual(self.operate('add', key, [blocked]).status_code, 200)

    def test_refuses_what_it_cannot_explain(self):
        key = self.new_tank()
        self.call('GET', '/fishtanks/{}/conflicts/999999'.format(key), expected_status=404)
        self.call('GET', '/fishtanks/nope/conflicts/84', expected_status=404)
        Fish.update(retired_at='2026-01-01 00:00:00').where(Fish.id == 84).execute()
        self.call('GET', '/fishtanks/{}/conflicts/84'.format(key), expected_status=409)


if __name__ == '__main__':
    unittest.main()
