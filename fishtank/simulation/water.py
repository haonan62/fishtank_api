# Compares measured water with what the fish in a tank need
# Temperature, ph and hardness come from the catalogue. Ammonia and nitrite harm fish at any level a test kit shows,
# nitrate builds up slowly, 40 mg/l is the limit most fishkeeping guides give for tropical freshwater fish

# measure: (name, unit, the fish's columns)
RANGES = {
    'temperature': ('temperature', ' °C', 'temperature_min', 'temperature_max'),
    'ph': ('pH', '', 'ph_min', 'ph_max'),
    'hardness': ('hardness', ' dGH', 'water_hardness_min', 'water_hardness_max'),
}
LIMITS = {'ammonia': 0, 'nitrite': 0, 'nitrate': 40}
# a few fish have one number as their whole ph range, e.g. 5.5 for neon tetras, which no tank hits exactly
SINGLE_PH_LEEWAY = 0.5
# how many fish a message names
NAMES_MAX = 3


def fish_name(fish):
    return fish.common_name or fish.scientific_name


def list_names(fish):
    names = [fish_name(one) for one in fish]
    if len(names) > NAMES_MAX:
        return '{} and {} more'.format(', '.join(names[:NAMES_MAX]), len(names) - NAMES_MAX)
    return ' and '.join(filter(None, [', '.join(names[:-1]), names[-1]]))


def fish_range(measure, fish):
    _, _, low, high = RANGES[measure]
    minimum, maximum = getattr(fish, low), getattr(fish, high)
    if measure == 'ph' and minimum == maximum:
        return minimum - SINGLE_PH_LEEWAY, maximum + SINGLE_PH_LEEWAY
    return minimum, maximum


# the hardness a few snails need is not known
def with_known_range(measure, residents):
    return [fish for fish in residents if fish_range(measure, fish)[0] is not None]


# The fish with the shrimp and snails that live with them. Nothing stops people from keeping those in water that does not
# suit them, the ones that share no water with the fish and the others before them are left out then
def all_animals(measure, fish, others):
    together = list(fish)
    for other in others:
        if measure in LIMITS or not with_known_range(measure, [other]) or not together \
                or good_range(measure, together + [other]) is not None:
            together.append(other)
    return together


# The lowest and highest value that is good for all these fish, None when there is no such range: without fish,
# or after an admin changed a fish so it no longer fits in with the others
def good_range(measure, residents):
    if not residents:
        return None
    if measure in LIMITS:
        return 0, LIMITS[measure]
    ranges = [fish_range(measure, fish) for fish in with_known_range(measure, residents)]
    if not ranges:
        return None
    minimum, maximum = max(low for low, _ in ranges), min(high for _, high in ranges)
    return (minimum, maximum) if minimum <= maximum else None


# What is wrong with this value for these fish, None when nothing is
def water_problem(measure, value, residents):
    if not residents:
        return None
    if measure in LIMITS:
        limit = LIMITS[measure]
        if value <= limit:
            return None
        if limit == 0:
            return '{} should be 0, change some of the water and test again tomorrow'.format(measure.capitalize())
        return '{} should be at most {} mg/l, a water change brings it down'.format(measure.capitalize(), limit)
    residents = with_known_range(measure, residents)
    below = [fish for fish in residents if value < fish_range(measure, fish)[0]]
    above = [fish for fish in residents if value > fish_range(measure, fish)[1]]
    if not below and not above:
        return None
    parts = []
    if below:
        parts.append('too low for {}'.format(list_names(below)))
    if above:
        parts.append('too high for {}'.format(list_names(above)))
    name, unit, _, _ = RANGES[measure]
    message = '{} is {}'.format(name if name == 'pH' else name.capitalize(), ' and '.join(parts))
    good = good_range(measure, residents)
    if good is not None:
        minimum, maximum = good
        needed = '{:g}{}'.format(minimum, unit) if minimum == maximum else '{:g} to {:g}{}'.format(minimum, maximum, unit)
        message += ', all your animals are fine at {}'.format(needed)
    return message
