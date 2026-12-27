# Whether plants, shrimp and snails do well in a fishtank. Unlike the rules between fish these only advise: whether a fish
# eats a shrimp depends on the fish, the hiding places and luck, and people keep cheap plants with fish that nibble them
# Who eats what comes from what fishkeeping guides agree on, by genus where the catalogue has no such fact
from fishtank.models.other_species import PLANT, SHRIMP, SNAIL
from fishtank.simulation.conflicts import NEEDS, range_text
from fishtank.simulation.stocking import display_name
from fishtank.simulation.water import RANGES, fish_range, list_names

KIND_WATER = 'water'
KIND_EATEN = 'eaten'
KIND_DUG_UP = 'dug up'

# loaches that live on snails and take shrimp as well
SNAIL_LOACHES = {'Ambastaia', 'Botia', 'Chromobotia', 'Sinibotia', 'Syncrossus', 'Yasuhikotakia'}
PUFFERS = 'Tetraodontidae'
CICHLIDS = 'Cichlidae'
# suckermouth catfish graze algae, also the large ones
GRAZERS = 'Loricariidae'
# a cichlid of this size (cm) cracks a snail
SNAIL_CICHLID_SIZE = 20
# hunts shrimp although it is peaceful with other fish
SHRIMP_HUNTERS = {'Betta'}
# a peaceful fish takes a shrimp for food as well when it is this many times as long, and not a small fish itself (cm)
SHRIMP_EATER_TIMES = 3
SHRIMP_EATER_SIZE = 12
# The catalogue has one number as the ph range of a few fish, 5.5 for neon tetras. They live well with shrimp and snails
# in water that is not far from it, so advice gives them more room than the diary does
SINGLE_PH_ROOM = 1
# an assassin snail hunts snails up to this size (cm)
ASSASSIN_PREY_SIZE = 5

PLANT_EATERS = {'Abramites', 'Barbonymus', 'Carassius', 'Colossoma', 'Distichodus', 'Heros', 'Leporinus', 'Metynnis',
                'Myleus', 'Myloplus', 'Mylossoma', 'Osphronemus', 'Piaractus', 'Vieja'}
PLANT_EATING_SPECIES = {'Hyphessobrycon anisitsi'}
DIGGERS = {'Amphilophus', 'Archocentrus', 'Astronotus', 'Cichlasoma', 'Geophagus', 'Herichthys', 'Nandopsis',
           'Parachromis', 'Satanoperca', 'Thorichthys'}
# plants without roots in the ground
ROOTLESS = ('attached', 'floating')


def genus(fish):
    return fish.scientific_name.split(' ')[0]


def eats_shrimp(fish, shrimp):
    if fish.family_name == GRAZERS:
        return False
    hunts = (fish.family_name in (PUFFERS, CICHLIDS) or genus(fish) in SNAIL_LOACHES | SHRIMP_HUNTERS
             or fish.cross_species_temperament.startswith('aggressive'))
    if fish.size_max is None:
        return hunts
    return fish.size_max >= (shrimp.size if hunts else max(SHRIMP_EATER_SIZE, SHRIMP_EATER_TIMES * shrimp.size))


def eats_snail(fish):
    return (fish.family_name == PUFFERS or genus(fish) in SNAIL_LOACHES
            or (fish.family_name == CICHLIDS and (fish.size_max or 0) >= SNAIL_CICHLID_SIZE))


def eats_plant(fish, plant):
    return not plant.tough and (genus(fish) in PLANT_EATERS or fish.scientific_name in PLANT_EATING_SPECIES)


def water_range(measure, one):
    if measure == 'ph' and one.ph_min == one.ph_max:
        return one.ph_min - SINGLE_PH_ROOM, one.ph_max + SINGLE_PH_ROOM
    return fish_range(measure, one)


def shares_water(measure, one, other):
    (low, high), (other_low, other_high) = water_range(measure, one), water_range(measure, other)
    return None in (low, other_low) or (low <= other_high and other_low <= high)


def water_warnings(species, neighbours):
    warnings = []
    for measure in RANGES:
        unsuited = [one for one in neighbours if not shares_water(measure, species, one)]
        if unsuited:
            text = 'Needs {} {}, '.format(NEEDS[measure], range_text(measure, species))
            if len(unsuited) == 1:
                text += '{} needs {}'.format(display_name(unsuited[0]), range_text(measure, unsuited[0]))
            else:
                text += 'which does not suit {}'.format(list_names(unsuited))
            warnings.append({'kind': KIND_WATER, 'message': text})
    return warnings


# What a species would suffer from in a tank with these fish and other species, an empty list when it fits in well
def species_warnings(species, fish, others):
    neighbours = [other for other in others if other.key != species.key]
    warnings = water_warnings(species, list(fish) + neighbours)
    if species.kind == SHRIMP:
        eaters = [one for one in fish if eats_shrimp(one, species)]
    elif species.kind == SNAIL:
        eaters = [one for one in fish if eats_snail(one)]
        eaters += [other for other in neighbours if other.eats_snails and species.size <= ASSASSIN_PREY_SIZE]
    else:
        eaters = [one for one in fish if eats_plant(one, species)]
    if eaters:
        warnings.append({'kind': KIND_EATEN, 'message': 'May be eaten by {}'.format(list_names(eaters))})
    if species.kind == PLANT and species.position not in ROOTLESS:
        diggers = [one for one in fish if genus(one) in DIGGERS and one not in eaters]
        if diggers:
            warnings.append({'kind': KIND_DUG_UP, 'message': 'May be dug up by {}'.format(list_names(diggers))})
    return warnings
