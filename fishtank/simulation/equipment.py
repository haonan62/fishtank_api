# Which filter and heater suit a fishtank, rules of thumb like those in stocking.py: they advise, they never stop anything
# Filters are sold by their flow in litres per hour. Most guides ask for 4 to 6 times the tank an hour in a community tank,
# and more in a crowded one. A heater has to make up for what the tank loses to a colder room
import math

from fishtank.simulation.stocking import LEVEL_NEARLY_FULL, LEVEL_OVERSTOCKED

FLOW_TIMES = (4, 6)
CROWDED_FLOW_TIMES = (6, 8)
# above this many times the tank an hour the current wears many fish out
STRONG_FLOW_TIMES = 10

# half a watt per litre keeps a tank 4 degrees above its room
HEATER_WATTS_PER_LITRE_DEGREE = 0.125
HEATER_SIZES = (25, 50, 75, 100, 150, 200, 250, 300)
# the coldest a heated room usually gets
DEFAULT_ROOM_TEMPERATURE = 18
# for a tank without fish, what suits most tropical fish
DEFAULT_WATER_TEMPERATURE = 25


def filter_advice(litres, level, flow):
    low, high = CROWDED_FLOW_TIMES if level in (LEVEL_NEARLY_FULL, LEVEL_OVERSTOCKED) else FLOW_TIMES
    # rounded up to 10 l/h, the least it advises is never below what it warns about
    minimum, maximum = (max(10, math.ceil(litres * times / 10) * 10) for times in (low, high))
    times = None if flow is None else round(flow / litres, 1)
    return {'flow': flow, 'times_per_hour': times, 'minimum_flow': minimum, 'maximum_flow': maximum}


# The water temperature to aim for: the middle of what all the fish are happy in
def water_temperature(residents):
    if not residents:
        return DEFAULT_WATER_TEMPERATURE, DEFAULT_WATER_TEMPERATURE
    lowest = max(fish.temperature_min for fish, _ in residents)
    highest = min(fish.temperature_max for fish, _ in residents)
    # an admin can change a fish so that it no longer fits in, the warmest need is met then
    return lowest, max(lowest, (lowest + highest) // 2)


# heaters is how many of watts each to buy, 0 when the room is warm enough on its own
def heater_advice(litres, residents, room_temperature):
    room = DEFAULT_ROOM_TEMPERATURE if room_temperature is None else room_temperature
    lowest, target = water_temperature(residents)
    if room >= lowest:
        return {'room_temperature': room, 'water_temperature': target, 'heaters': 0, 'watts': 0}
    needed = litres * (target - room) * HEATER_WATTS_PER_LITRE_DEGREE
    heaters = max(1, math.ceil(needed / HEATER_SIZES[-1]))
    watts = next(size for size in HEATER_SIZES if size >= needed / heaters)
    return {'room_temperature': room, 'water_temperature': target, 'heaters': heaters, 'watts': watts}


def assess_equipment(size, residents, stocking, filter_flow=None, room_temperature=None):
    litres = size[0] * size[1] * size[2] / 1000
    return {
        'filter': filter_advice(litres, stocking['level'], filter_flow),
        'heater': heater_advice(litres, residents, room_temperature),
    }


def filter_warnings(size, equipment):
    advice = equipment['filter']
    flow = advice['flow']
    if flow is None:
        return []
    if flow < advice['minimum_flow']:
        return [{'kind': 'filter', 'message': 'The filter moves {} litres an hour, this tank needs one of at least {}'.format(
            flow, advice['minimum_flow'])}]
    if flow * 1000 > STRONG_FLOW_TIMES * size[0] * size[1] * size[2] and flow > advice['maximum_flow']:
        return [{'kind': 'filter', 'message': 'The filter moves {} litres an hour, a strong current for this tank. '
                                             'Point its outlet at the glass so the fish find calm water'.format(flow)}]
    return []
