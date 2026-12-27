from datetime import datetime, timedelta, timezone
import math

from flask import Blueprint, g

from fishtank.api.common import ApiError, is_integer, json_body, login_required, reject_unknown_fields, success
from fishtank.api.fishtanks import find_fishtank
from fishtank.db import database, to_iso, utcnow
from fishtank.models.diary import MEASURES, DiaryEntry
from fishtank.models.fishtank_record import FishtankRecord
from fishtank.simulation.cycling import STEP_READY, follow_cycle
from fishtank.simulation.water import LIMITS, all_animals, good_range, water_problem

blueprint = Blueprint('diary', __name__)

# the highest value of each measure that is not a typing mistake
HIGHEST = {'temperature': 45, 'ph': 14, 'hardness': 100, 'ammonia': 50, 'nitrite': 50, 'nitrate': 1000}
CONTENT_FIELDS = MEASURES + ('water_change', 'note')
NOTE_MAX_LENGTH = 1000
SCHEDULE_DAYS_MAX = 90
# a test every day for more than two years, the ui reads the whole diary at once
ENTRIES_MAX = 1000
EARLIEST = datetime(1990, 1, 1)
# the clock of the person's device can be a little ahead
CLOCK_LEEWAY = timedelta(minutes=10)


# only the owner reads a diary, it is not part of a shared or copied fishtank
def find_saved_fishtank(key):
    record = find_fishtank(key)
    if not record.is_saved():
        raise ApiError('save this fishtank first, a visitor\'s fishtank does not last long enough for a diary', 409)
    return record


def find_entry(record, entry_id):
    entry = DiaryEntry.get_or_none((DiaryEntry.id == entry_id) & (DiaryEntry.fishtank == record))
    if entry is None:
        raise ApiError('no such diary entry', 404)
    return entry


def read_moment(value, name='logged_at'):
    try:
        moment = datetime.fromisoformat(value)
        if moment.tzinfo is None:
            raise ValueError
        moment = moment.astimezone(timezone.utc).replace(tzinfo=None, microsecond=0)
    except (TypeError, ValueError, OverflowError):
        raise ApiError('{} must be a time with its timezone, e.g. 2026-12-27T09:30:00Z'.format(name), field=name)
    if moment > utcnow() + CLOCK_LEEWAY:
        raise ApiError('{} cannot be in the future'.format(name), field=name)
    if moment < EARLIEST:
        raise ApiError('{} is too long ago'.format(name), field=name)
    return moment


def read_value(name, value):
    if name == 'logged_at':
        return read_moment(value)
    if value is None:
        return None
    if name == 'note':
        if not isinstance(value, str) or len(value.strip()) > NOTE_MAX_LENGTH:
            raise ApiError('note must be text of at most {} characters'.format(NOTE_MAX_LENGTH), field=name)
        return value.strip() or None
    if name == 'water_change':
        if not is_integer(value) or not 1 <= value <= 100:
            raise ApiError('water_change must be a whole percentage from 1 to 100', field=name)
        return value
    # python's json also reads NaN, which no comparison would catch
    if not (is_integer(value) or (isinstance(value, float) and math.isfinite(value))) or \
            not 0 <= value <= HIGHEST[name]:
        raise ApiError('{} must be a number from 0 to {}'.format(name, HIGHEST[name]), field=name)
    return float(value)


def change_entry(entry, payload):
    reject_unknown_fields(payload, ('logged_at',) + CONTENT_FIELDS)
    for name, value in payload.items():
        setattr(entry, name, read_value(name, value))
    if all(getattr(entry, name) is None for name in CONTENT_FIELDS):
        raise ApiError('an entry needs a measurement, a water change or a note')


# where the fishtank is in the new tank guide, from the tests since it was started
def guide_dic(record, entries):
    tests = [entry for entry in reversed(entries) if entry.logged_at >= record.cycling_since]
    progress = follow_cycle(tests, utcnow())
    return {'since': to_iso(record.cycling_since), 'step': progress.step, 'dosed_at': to_iso(progress.dosed_at),
            'tips': progress.tips}


# the whole diary, newest first, and the latest value of each measure with the range that is good for the animals that
# live in the fishtank now, and what is wrong with the value. Without any nothing is wrong: the water of a new fishtank has to go through ammonia and nitrite
def diary_answer(record, status_code=200):
    entries = list(DiaryEntry.of(record))
    fish = [entry.fish for entry in record.entries()]
    others = [species for species, _ in record.other_species() if species.is_animal()]
    # the fish in a tank that is still cycling are a plan, so nothing is wrong for them until it is ready for them
    # ammonia, nitrite and nitrate are left to the guide until it ends
    guide = guide_dic(record, entries) if record.cycling_since is not None else None
    water = []
    for measure in MEASURES:
        latest = next((entry for entry in entries if getattr(entry, measure) is not None), None)
        if latest is not None:
            value = getattr(latest, measure)
            residents = all_animals(measure, fish, others)
            good = good_range(measure, [] if guide and measure in LIMITS else residents)
            affected = [] if guide and (measure in LIMITS or guide['step'] != STEP_READY) else residents
            water.append({'measure': measure, 'value': value, 'logged_at': to_iso(latest.logged_at),
                          'good': {'min': good[0], 'max': good[1]} if good is not None else None,
                          'problem': water_problem(measure, value, affected)})
    return success(status_code, entries=[entry.to_dic() for entry in entries], water=water, guide=guide,
                   water_change_schedule=record.water_change_schedule())


@blueprint.route('/fishtanks/<key>/diary')
@login_required
def get_diary(key):
    return diary_answer(find_saved_fishtank(key))


# body: at least one of temperature (°C), ph, hardness (dGH), ammonia, nitrite, nitrate (mg/l), water_change (percent) and
# note, logged_at is now when it is left out. Every change answers with the whole diary
@blueprint.route('/fishtanks/<key>/diary', methods=['POST'])
@login_required
def add_entry(key):
    payload = json_body()
    with database.atomic('IMMEDIATE'):
        record = find_saved_fishtank(key)
        if DiaryEntry.of(record).count() >= ENTRIES_MAX:
            raise ApiError('this diary is full, it holds {} entries, please remove some old ones'.format(ENTRIES_MAX), 409)
        entry = DiaryEntry(fishtank=record, logged_at=utcnow().replace(microsecond=0))
        change_entry(entry, payload)
        entry.save()
    return diary_answer(record, 201)


# changes only the fields that are sent, null clears one
@blueprint.route('/fishtanks/<key>/diary/<int:entry_id>', methods=['PATCH'])
@login_required
def update_entry(key, entry_id):
    payload = json_body()
    with database.atomic('IMMEDIATE'):
        record = find_saved_fishtank(key)
        entry = find_entry(record, entry_id)
        change_entry(entry, payload)
        entry.save()
    return diary_answer(record)


@blueprint.route('/fishtanks/<key>/diary/<int:entry_id>', methods=['DELETE'])
@login_required
def remove_entry(key, entry_id):
    record = find_saved_fishtank(key)
    find_entry(record, entry_id).delete_instance()
    return diary_answer(record)


# Follows the new tank guide, body (optional): {"since": when the tank was set up}, now when it is left out
# Tests from then on count, starting again with another time is fine
@blueprint.route('/fishtanks/<key>/diary/guide', methods=['POST'])
@login_required
def start_guide(key):
    payload = json_body(allow_empty=True)
    reject_unknown_fields(payload, {'since'})
    since = read_moment(payload['since'], 'since') if 'since' in payload else utcnow().replace(microsecond=0)
    with database.atomic('IMMEDIATE'):
        record = find_saved_fishtank(key)
        record.cycling_since = since
        record.save(only=[FishtankRecord.cycling_since])
    return diary_answer(record)


# the tank is ready for fish, or its owner no longer wants the guide, the diary stays
@blueprint.route('/fishtanks/<key>/diary/guide', methods=['DELETE'])
@login_required
def stop_guide(key):
    with database.atomic('IMMEDIATE'):
        record = find_saved_fishtank(key)
        record.cycling_since = None
        record.save(only=[FishtankRecord.cycling_since])
    return diary_answer(record)


# Reminds the owner of water changes, body: {"days": every how many days}
@blueprint.route('/fishtanks/<key>/diary/schedule', methods=['PUT'])
@login_required
def set_schedule(key):
    payload = json_body()
    reject_unknown_fields(payload, {'days'})
    days = payload.get('days')
    if not is_integer(days) or not 1 <= days <= SCHEDULE_DAYS_MAX:
        raise ApiError('days must be a whole number from 1 to {}'.format(SCHEDULE_DAYS_MAX), field='days')
    with database.atomic('IMMEDIATE'):
        record = find_saved_fishtank(key)
        # another number of days keeps the start, so changing it does not put off a change that is due
        if record.water_change_days is None:
            record.water_change_since = utcnow().replace(microsecond=0)
        record.water_change_days = days
        record.save(only=[FishtankRecord.water_change_days, FishtankRecord.water_change_since])
    return diary_answer(record)


@blueprint.route('/fishtanks/<key>/diary/schedule', methods=['DELETE'])
@login_required
def remove_schedule(key):
    with database.atomic('IMMEDIATE'):
        record = find_saved_fishtank(key)
        record.water_change_days = record.water_change_since = None
        record.save(only=[FishtankRecord.water_change_days, FishtankRecord.water_change_since])
    return diary_answer(record)


# The next water change of every fishtank with a schedule, soonest first, for the reminder the ui shows on every page
# It answers those that are not due yet as well, only the browser knows what day it is where its person lives
@blueprint.route('/reminders')
@login_required
def list_reminders():
    records = FishtankRecord.select().where((FishtankRecord.owner == g.user) & FishtankRecord.water_change_days.is_null(False)
                                            & FishtankRecord.cycling_since.is_null())
    reminders = [{'key': record.key, 'name': record.name, **record.water_change_schedule()} for record in records]
    return success(reminders=sorted(reminders, key=lambda reminder: reminder['due_at']))
