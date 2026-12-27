# Explains why a fish cannot join a fishtank: every reason with every fish in it, where adding the fish stops at the first
# The checks are the ones Fish.coexist_together makes, in the same direction, so an explanation always agrees with a refusal
from fishtank.models.fish import UNKNOWN_TEMPERAMENT
from fishtank.simulation.errors import FishError
from fishtank.simulation.stocking import display_name
from fishtank.simulation.water import RANGES

KIND_OWN_KIND = 'own kind'
KIND_UNKNOWN = 'unknown temperament'
KIND_TERRITORIAL = 'territorial'
KIND_EATS_SMALLER = 'attacks smaller'


NEEDS = {'temperature': 'water of', 'ph': 'pH', 'hardness': 'a hardness of'}


def range_text(measure, fish):
    _, unit, low, high = RANGES[measure]
    minimum, maximum = getattr(fish, low), getattr(fish, high)
    text = '{:g}'.format(minimum) if minimum == maximum else '{:g} to {:g}'.format(minimum, maximum)
    return text + unit


def water_reason(measure, resident, fish):
    return {'kind': measure, 'message': '{} needs {} {}, {} needs {}'.format(
        display_name(fish), NEEDS[measure], range_text(measure, fish), display_name(resident), range_text(measure, resident))}


def temperament_reason(resident, fish):
    if resident.scientific_name == fish.scientific_name:
        if fish.in_species_temperament == UNKNOWN_TEMPERAMENT:
            return {'kind': KIND_UNKNOWN, 'message': 'It is not known yet how {} behaves with its own kind'.format(display_name(fish))}
        return {'kind': KIND_OWN_KIND, 'message': '{} does not get along with its own kind, keep one'.format(display_name(fish))}
    pair = (fish, resident)
    unknown = [display_name(one) for one in pair if one.cross_species_temperament == UNKNOWN_TEMPERAMENT]
    if unknown:
        return {'kind': KIND_UNKNOWN,
                'message': 'It is not known yet how {} {} with other fish'.format(' and '.join(unknown), 'behaves' if len(unknown) == 1 else 'behave')}
    territorial = [display_name(one) for one in pair if one.cross_species_temperament == 'aggressive/territorial']
    if territorial:
        return {'kind': KIND_TERRITORIAL, 'message': '{} {} other species out of {} territory'.format(
            ' and '.join(territorial), 'keeps' if len(territorial) == 1 else 'keep', 'its' if len(territorial) == 1 else 'their')}
    # the same order as live_peacefully_with: the fish in the tank is the attacker when both attack smaller fish
    attacker, attacked = (resident, fish) if resident.cross_species_temperament == 'aggressive to smaller' else (fish, resident)
    return {'kind': KIND_EATS_SMALLER, 'message': '{} grows to {} cm and may attack {}, which can be as small as {} cm'.format(
        display_name(attacker), attacker.size_max, display_name(attacked), attacked.size_min)}


# Every reason these two cannot share a tank, resident is the fish that lives in it, an empty list when they can
def pair_reasons(resident, fish):
    checks = (
        (resident.share_common_temperature_zone, lambda: water_reason('temperature', resident, fish)),
        (resident.share_common_ph_zone, lambda: water_reason('ph', resident, fish)),
        (resident.share_common_water_hardness_zone, lambda: water_reason('hardness', resident, fish)),
        (resident.live_peacefully_with, lambda: temperament_reason(resident, fish)),
    )
    reasons = []
    for check, explain in checks:
        try:
            check(fish)
        except FishError:
            reasons.append(explain())
    return reasons


# residents is a list of (fish, count), the answer names only those the fish conflicts with
def explain_conflicts(fish, residents):
    conflicts = []
    for resident, count in residents:
        reasons = pair_reasons(resident, fish)
        if reasons:
            conflicts.append({'fish_id': resident.id, 'count': count, 'reasons': reasons})
    return conflicts
