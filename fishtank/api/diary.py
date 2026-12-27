from datetime import datetime, timedelta, timezone
import math

from flask import Blueprint

from fishtank.api.common import ApiError, is_integer, json_body, login_required, reject_unknown_fields, success
from fishtank.api.fishtanks import find_fishtank
from fishtank.db import database, to_iso, utcnow
from fishtank.models.diary import MEASURES, DiaryEntry
from fishtank.simulation.water import good_range, water_problem

blueprint = Blueprint('diary', __name__)

# the highest value of each measure that is not a typing mistake
HIGHEST = {'temperature': 45, 'ph': 14, 'hardness': 100, 'ammonia': 50, 'nitrite': 50, 'nitrate': 1000}
CONTENT_FIELDS = MEASURES + ('water_change', 'note')
NOTE_MAX_LENGTH = 1000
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


def read_moment(value):
    try:
        moment = datetime.fromisoformat(value)
        if moment.tzinfo is None:
            raise ValueError
        moment = moment.astimezone(timezone.utc).replace(tzinfo=None, microsecond=0)
    except (TypeError, ValueError, OverflowError):
        raise ApiError('logged_at must be a time with its timezone, e.g. 2026-12-27T09:30:00Z', field='logged_at')
    if moment > utcnow() + CLOCK_LEEWAY:
        raise ApiError('logged_at cannot be in the future', field='logged_at')
    if moment < EARLIEST:
        raise ApiError('logged_at is too long ago', field='logged_at')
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


# the whole diary, newest first, and the latest value of each measure with the range that is good for the fish that live
# in the fishtank now, and what is wrong with the value. Without fish nothing is wrong: the water of a new fishtank has to go through ammonia and nitrite
def diary_answer(record, status_code=200):
    entries = list(DiaryEntry.of(record))
    residents = [entry.fish for entry in record.entries()]
    water = []
    for measure in MEASURES:
        latest = next((entry for entry in entries if getattr(entry, measure) is not None), None)
        if latest is not None:
            value = getattr(latest, measure)
            good = good_range(measure, residents)
            water.append({'measure': measure, 'value': value, 'logged_at': to_iso(latest.logged_at),
                          'good': {'min': good[0], 'max': good[1]} if good is not None else None,
                          'problem': water_problem(measure, value, residents)})
    return success(status_code, entries=[entry.to_dic() for entry in entries], water=water)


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
