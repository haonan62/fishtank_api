# The plants, shrimp and snails people keep with their fish. They are a list written by hand, data/other_species.json,
# no open dataset has the water they need. The app reads it once, so a change to the file arrives with the next start
# A tank stores the key of a species, so a key in the file must stay the same once it has been released
import json
import os

DATA_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/other_species.json')

PLANT = 'plant'
SHRIMP = 'shrimp'
SNAIL = 'snail'
KINDS = (PLANT, SHRIMP, SNAIL)


# It has the names of the Fish model for what it needs of the water, so the rules in simulation/water.py work for both
class OtherSpecies:
    def __init__(self, facts):
        self.facts = facts
        self.key = facts['key']
        self.kind = facts['kind']
        self.common_name = facts['common_name']
        self.scientific_name = facts['scientific_name']
        self.family_name = facts['family_name']
        # cm, the length of an animal and the height of a plant
        self.size = facts['size']
        self.temperature_min = facts['minimum_temperature']
        self.temperature_max = facts['maximum_temperature']
        self.ph_min = facts['minimum_ph']
        self.ph_max = facts['maximum_ph']
        # None when it is not known, or does not matter much as for plants
        self.water_hardness_min = facts['minimum_hardness']
        self.water_hardness_max = facts['maximum_hardness']
        # only plants: attached to wood or stone, floating, or where in the tank it is planted
        self.position = facts.get('position')
        # only plants: leaves that plant eaters leave alone
        self.tough = facts.get('tough', False)
        self.eats_snails = facts.get('eats_snails', False)

    def is_animal(self):
        return self.kind != PLANT

    def to_dic(self):
        picture = self.facts['picture']
        return {
            'key': self.key,
            'kind': self.kind,
            'common_name': self.common_name,
            'scientific_name': self.scientific_name,
            'family_name': self.family_name,
            'size': self.size,
            'minimum_temperature': self.temperature_min,
            'maximum_temperature': self.temperature_max,
            'minimum_ph': self.ph_min,
            'maximum_ph': self.ph_max,
            'minimum_water_hardness': self.water_hardness_min,
            'maximum_water_hardness': self.water_hardness_max,
            'difficulty': self.facts['difficulty'],
            'light': self.facts.get('light'),
            'growth': self.facts.get('growth'),
            'position': self.position,
            'note': self.facts.get('note'),
            'reference_url': self.facts['reference_url'],
            'picture': {**picture, 'credit': '{}, {}, via {}'.format(picture['author'] or 'Unknown author',
                                                                    picture['licence'], picture['source'])},
        }


def read_species(path=DATA_PATH):
    with open(path, encoding='utf-8') as file:
        return {facts['key']: OtherSpecies(facts) for facts in json.load(file)}


# by key, in the order of the file
ALL_SPECIES = read_species()
