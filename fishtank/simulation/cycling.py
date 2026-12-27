from collections import namedtuple
from datetime import timedelta

# Follows a new tank without fish while it grows the bacteria that turn ammonia into nitrite and nitrite into nitrate
# ("fishless cycling"), from the water tests in its diary. The method is the common one: bring ammonia to about 2 mg/l,
# wait until ammonia and nitrite are both gone, then prove it: a new dose of 2 mg/l has to be gone within a day

# add the first ammonia
STEP_DOSE = 'dose'
# ammonia is in, the first bacteria grow until nitrite shows
STEP_AMMONIA = 'ammonia'
# nitrite shows, the second kind of bacteria grows until ammonia and nitrite are both 0
STEP_NITRITE = 'nitrite'
# both are 0, add ammonia once more and test a day later
STEP_PROOF = 'proof'
# the dose was gone within a day
STEP_READY = 'ready'

# A test that shows this much counts as taken right after a dose, test kits show 2 mg/l as anything close to it
DOSE_MIN = 1.5
# a day, with some room for when people get to test
DOSE_TIME = timedelta(hours=36)
# more than this holds the bacteria back
AMMONIA_MAX = 5
# the bacteria slow down in acid water
PH_MIN = 6.5
NITRATE_MAX = 40
TEST_EVERY = timedelta(days=4)

Progress = namedtuple('Progress', ['step', 'dosed_at', 'tips'])


# tests are diary entries (logged_at, ammonia, nitrite, nitrate, ph, water_change), oldest first
def follow_cycle(tests, now):
    step = STEP_DOSE
    dosed_at = None
    # what the last test of each said, and when ammonia was last there
    latest = {}
    ammonia_at = None
    converted = False
    for test in tests:
        for measure in ('ammonia', 'nitrite', 'nitrate', 'ph'):
            value = getattr(test, measure)
            if value is not None:
                latest[measure] = (value, test.logged_at)
        # fresh water takes ammonia out too, what is gone after it was not the bacteria's work
        if test.water_change:
            dosed_at = None
        if test.ammonia:
            ammonia_at = test.logged_at
            if test.ammonia >= DOSE_MIN:
                dosed_at = test.logged_at
        # nitrate alone counts too, the days with nitrite can pass between two tests
        converted = converted or bool(test.nitrite) or bool(test.nitrate)
        if step == STEP_READY:
            continue
        if ammonia_at is None:
            continue
        if is_clear(latest, ammonia_at) and converted:
            cleared_at = max(latest['ammonia'][1], latest['nitrite'][1])
            proven = dosed_at is not None and cleared_at - dosed_at <= DOSE_TIME
            step = STEP_READY if proven else STEP_PROOF
            # it took too long, or this was the end of the first doses: the proof needs a new one
            dosed_at = None
        elif step != STEP_PROOF:
            step = STEP_NITRITE if converted else STEP_AMMONIA
    waiting = step == STEP_PROOF and dosed_at is not None and now - dosed_at <= DOSE_TIME
    return Progress(step, dosed_at if waiting else None, tips(step, latest, now))


# ammonia and nitrite are both 0, in tests made after the last time there was ammonia
def is_clear(latest, ammonia_at):
    return all(measure in latest and latest[measure][0] == 0 and latest[measure][1] > ammonia_at
               for measure in ('ammonia', 'nitrite'))


def tips(step, latest, now):
    found = []
    ammonia, nitrate, ph = (latest[name][0] if name in latest else None for name in ('ammonia', 'nitrate', 'ph'))
    if step == STEP_READY:
        if nitrate is not None and nitrate > NITRATE_MAX:
            found.append('Nitrate is {:g} mg/l, change enough water to bring it to at most {} before the fish arrive'.format(
                nitrate, NITRATE_MAX))
        return found
    if ammonia is not None and ammonia > AMMONIA_MAX:
        found.append('More than {} mg/l of ammonia holds the bacteria back, change part of the water and test again'.format(
            AMMONIA_MAX))
    if ph is not None and ph < PH_MIN:
        found.append('The bacteria grow slowly in water below pH {:g}, a water change often brings the pH back up'.format(PH_MIN))
    tested = [latest[name][1] for name in ('ammonia', 'nitrite') if name in latest]
    if tested and now - max(tested) > TEST_EVERY:
        found.append('Your last test was {} days ago, test ammonia and nitrite again'.format((now - max(tested)).days))
    return found
