from flask import Blueprint, g, request

from fishtank.api.common import (ApiError, check_rate_limit, client_ip, is_integer, json_body, login_required,
                                 reject_unknown_fields, success)
from fishtank.db import database
from fishtank.models.fish import Fish, FishPicture
from fishtank.models.rate_limit import VISITOR_TANKS_PER_IP
from fishtank.simulation.errors import FishError
from fishtank.models.fishtank_record import DEFAULT_SIZE, FishtankRecord
from fishtank.models.other_species import ALL_SPECIES
from fishtank.simulation.conflicts import explain_conflicts
from fishtank.simulation.fishdao import Fishdao
from fishtank.simulation.other_species import species_warnings
from fishtank.simulation.suggestions import rank_companions

blueprint = Blueprint('fishtanks', __name__)

NAME_MAX_LENGTH = 100
SIZE_DIMENSIONS = ('length', 'width', 'height')
SIZE_MAX = 10000
FILTER_FLOW_MAX = 1000000
ROOM_TEMPERATURE_MAX = 40
SPECIES_COUNT_MAX = 500
SUGGESTION_LIMIT = 12
SUGGESTION_LIMIT_MAX = 50
# seconds the search for companions may take, the whole catalogue takes about 1.5 s
SUGGESTION_TIME_LIMIT = 4


def find_fishtank(key):
    record = FishtankRecord.find_for(key, g.user)
    if record is None:
        raise ApiError('no such fishtank', 404)
    return record


def read_name(payload):
    name = payload['name']
    if name is None:
        return None
    if not isinstance(name, str) or len(name.strip()) > NAME_MAX_LENGTH:
        raise ApiError('name must be text of at most {} characters'.format(NAME_MAX_LENGTH))
    return name.strip() or None


def read_size(payload):
    size = payload['size']
    if not isinstance(size, dict) or set(size) != set(SIZE_DIMENSIONS) or \
            not all(is_integer(size[dimension]) and 0 < size[dimension] <= SIZE_MAX for dimension in SIZE_DIMENSIONS):
        raise ApiError('size must be {{"length", "width", "height"}}, whole numbers from 1 to {}'.format(SIZE_MAX))
    return tuple(size[dimension] for dimension in SIZE_DIMENSIONS)


# a whole number within its limits, or null to forget it
def read_optional_number(payload, field, minimum, maximum):
    value = payload[field]
    if value is not None and not (is_integer(value) and minimum <= value <= maximum):
        raise ApiError('{} must be a whole number from {} to {}, or null'.format(field, minimum, maximum), field=field)
    return value


# A visitor's fishtank is kept for a day after its last change, a logged in user's fishtank is saved
# body (optional): {"name": text, "size": {"length", "width", "height"}}
@blueprint.route('/fishtanks', methods=['POST'])
def create_fishtank():
    payload = json_body(allow_empty=True)
    reject_unknown_fields(payload, {'name', 'size'})
    name = read_name(payload) if 'name' in payload else None
    size = read_size(payload) if 'size' in payload else DEFAULT_SIZE
    limit_visitor_tanks()
    FishtankRecord.remove_expired()
    record = FishtankRecord.create_for(g.user, name=name, size=size)
    return success(201, fishtank=record.to_dic())


# visitors build tanks without an account, a copy counts as a new tank as well
def limit_visitor_tanks():
    if g.user is None:
        check_rate_limit(VISITOR_TANKS_PER_IP, client_ip(), 'You have built a lot of tanks in a short time, '
                                                            'please try again in {} or log in to build more')
        VISITOR_TANKS_PER_IP.hit(client_ip())


# the saved fishtanks of the logged in user, latest change first
@blueprint.route('/fishtanks')
@login_required
def list_fishtanks():
    records = (FishtankRecord.select().where(FishtankRecord.owner == g.user)
               .order_by(FishtankRecord.updated_at.desc(), FishtankRecord.id.desc()))
    return success(fishtanks=[record.to_dic() for record in records])


@blueprint.route('/fishtanks/<key>')
def get_fishtank(key):
    return success(fishtank=find_fishtank(key).to_dic())


# changes a fishtank, body: {"name": text or null, "size": {"length", "width", "height"},
# "filter_flow": litres an hour or null, "room_temperature": the coldest the room gets in °C or null}
@blueprint.route('/fishtanks/<key>', methods=['PATCH'])
def update_fishtank(key):
    payload = json_body()
    reject_unknown_fields(payload, {'name', 'size', 'filter_flow', 'room_temperature'})
    with database.atomic():
        record = find_fishtank(key)
        if 'name' in payload:
            record.name = read_name(payload)
        if 'size' in payload:
            record.length, record.width, record.height = read_size(payload)
        if 'filter_flow' in payload:
            record.filter_flow = read_optional_number(payload, 'filter_flow', 1, FILTER_FLOW_MAX)
        if 'room_temperature' in payload:
            record.room_temperature = read_optional_number(payload, 'room_temperature', 0, ROOM_TEMPERATURE_MAX)
        record.touch()
        record.save()
    return success(fishtank=record.to_dic())


@blueprint.route('/fishtanks/<key>', methods=['DELETE'])
def delete_fishtank(key):
    find_fishtank(key).delete_instance()
    return success(message='fishtank removed', key=key)


# A logged in user keeps a visitor's fishtank, e.g. one they built before logging in
@blueprint.route('/fishtanks/<key>/save', methods=['POST'])
@login_required
def save_fishtank(key):
    with database.atomic():
        record = find_fishtank(key)
        if not record.is_saved():
            record.save_for(g.user)
            record.touch()
            record.save()
    return success(fishtank=record.to_dic())


# Adds or removes a group of fish, the fishtank only changes when every fish can be added or removed
# body: {"fish": list of fish ids}, the same id twice means two fish
@blueprint.route('/fishtanks/<key>/<any(add, remove):action>', methods=['POST'])
def operate_fishtank(key, action):
    payload = json_body()
    reject_unknown_fields(payload, {'fish'})
    fish_ids = payload.get('fish')
    if not isinstance(fish_ids, list):
        raise ApiError('please provide a list of fish ids in array')
    for fish_id in fish_ids:
        if not is_integer(fish_id):
            raise ApiError('{} is not a valid fish id'.format(fish_id))

    # immediate, so two changes to the same fishtank at once cannot overwrite each other
    with database.atomic('IMMEDIATE'):
        record = find_fishtank(key)
        fish_by_id = {fish.id: fish for fish in Fish.select().where(Fish.id.in_(fish_ids))}
        for fish_id in fish_ids:
            if fish_id not in fish_by_id:
                raise ApiError('{} does not exist in database'.format(fish_id), 404)
            # fish already in a fishtank can still be removed after they are retired
            if action == 'add' and fish_by_id[fish_id].is_retired():
                raise ApiError('{} is retired and can no longer be added'.format(fish_by_id[fish_id].scientific_name), 409)

        fishtank = record.to_fishtank()
        try:
            for fish_id in fish_ids:
                if action == 'add':
                    fishtank.add_fish(fish_by_id[fish_id])
                else:
                    fishtank.remove_fish(fish_by_id[fish_id])
        except FishError as e:
            # the alarm: these fish cannot live together, the fishtank stays as it was
            raise ApiError(str(e), 422)

        record.store_fish(fishtank)
        record.touch()
        record.save()
    return success(fishtank=record.to_dic())


# every plant, shrimp and snail there is, the list is short and only changes with a new version of the app
@blueprint.route('/species')
def list_species():
    response, _ = success(species=[species.to_dic() for species in ALL_SPECIES.values()])
    response.headers['Cache-Control'] = 'no-cache'
    response.add_etag()
    return response.make_conditional(request)


# how well each plant, shrimp and snail would do in the fishtank now, no warnings means it fits in well
@blueprint.route('/fishtanks/<key>/species')
def fitting_species(key):
    record = find_fishtank(key)
    fish = [entry.fish for entry in record.entries()]
    others = [other for other, _ in record.other_species()]
    return success(species=[{'key': species.key, 'warnings': species_warnings(species, fish, others)}
                            for species in ALL_SPECIES.values()])


# Sets how many of a plant, shrimp or snail live in the fishtank, body: {"count": number}, 0 takes them out
# Nothing is refused because of the fish, the warnings in the answer say what may go wrong
@blueprint.route('/fishtanks/<key>/species/<species_key>', methods=['PUT'])
def set_species(key, species_key):
    payload = json_body()
    reject_unknown_fields(payload, {'count'})
    count = payload.get('count')
    if not is_integer(count) or not 0 <= count <= SPECIES_COUNT_MAX:
        raise ApiError('count must be a whole number from 0 to {}'.format(SPECIES_COUNT_MAX), field='count')
    with database.atomic('IMMEDIATE'):
        record = find_fishtank(key)
        species = ALL_SPECIES.get(species_key)
        if species is None:
            raise ApiError('no such species', 404)
        record.set_other_species(species, count)
        record.touch()
        record.save()
    return success(fishtank=record.to_dic())


# Which fish in the catalogue could join the fishtank now, one more of a species already in it included
# The same check as adding a fish, so the answer holds for the next add, until the fishtank changes
@blueprint.route('/fishtanks/<key>/compatible')
def compatible_fish(key):
    fishtank = find_fishtank(key).to_fishtank()
    fish_dao = Fishdao()
    compatible = []
    incompatible = []
    for fish_id, fish in sorted(fish_dao.all_fish_by_id.items()):
        if fish.is_retired():
            continue
        try:
            fishtank.check_can_add(fish, fish_dao.all_fish)
            compatible.append(fish_id)
        except FishError as e:
            incompatible.append({'id': fish_id, 'reason': str(e)})
    return success(compatible=compatible, incompatible=incompatible)


# Everything that keeps a fish out of the fishtank, fish by fish, where a refused add only names the first reason
# no conflicts means it can join, taking out every fish in conflicts makes room for it
@blueprint.route('/fishtanks/<key>/conflicts/<int:fish_id>')
def fish_conflicts(key, fish_id):
    record = find_fishtank(key)
    fish = Fish.get_or_none(Fish.id == fish_id)
    if fish is None:
        raise ApiError('{} does not exist in database'.format(fish_id), 404)
    if fish.is_retired():
        raise ApiError('{} is retired and can no longer be added'.format(fish.scientific_name), 409)
    return success(conflicts=explain_conflicts(fish, [(entry.fish, entry.count) for entry in record.entries()]))


# The largest group of new species that can all join the fishtank together, in any order, best first
# ?limit= how many to answer, 12 by default and at most 50, any first part of the group keeps the promise
# group_size is the size of the whole group, complete is False when the search ran out of time,
# the group then still gets along, but a larger one may exist
@blueprint.route('/fishtanks/<key>/suggestions')
def suggest_companions(key):
    limit = request.args.get('limit', str(SUGGESTION_LIMIT))
    if not limit.isdigit() or not 1 <= int(limit) <= SUGGESTION_LIMIT_MAX:
        raise ApiError('limit must be a whole number from 1 to {}'.format(SUGGESTION_LIMIT_MAX), field='limit')
    fishtank = find_fishtank(key).to_fishtank()
    fish_dao = Fishdao()
    search = fishtank.find_largest_group(time_limit=SUGGESTION_TIME_LIMIT, fish_dao=fish_dao)
    pictured_ids = {picture.fish_id for picture in FishPicture.select(FishPicture.fish).distinct()}
    ranked = rank_companions([fish_dao.all_fish[name] for name in fishtank.fish_map],
                             [fish_dao.all_fish[name] for name in search.species], pictured_ids)
    return success(suggestions=[fish.id for fish in ranked[:int(limit)]], group_size=len(ranked),
                   complete=search.complete)


# Sharing gives a fishtank a read only link (/shared/<token>), its key stays private, sharing again keeps the same link
@blueprint.route('/fishtanks/<key>/share', methods=['POST'])
def share_fishtank(key):
    with database.atomic():
        record = find_fishtank(key)
        record.share()
        record.save()
    return success(fishtank=record.to_dic())


# the shared link stops working, sharing again makes a new one
@blueprint.route('/fishtanks/<key>/share', methods=['DELETE'])
def stop_sharing_fishtank(key):
    with database.atomic():
        record = find_fishtank(key)
        record.stop_sharing()
        record.save()
    return success(fishtank=record.to_dic())


@blueprint.route('/shared/<token>')
def get_shared_fishtank(token):
    record = FishtankRecord.find_shared(token)
    if record is None:
        raise ApiError('this fishtank is not shared anymore', 404)
    return success(fishtank=record.shared_dic())


# A copy belongs to whoever makes it: saved for a logged in user, a visitor's tank otherwise
# Retired fish are left out of the copy, skipped names them
def copy_answer(record, with_equipment=False):
    limit_visitor_tanks()
    with database.atomic():
        copy, skipped = record.copy_for(g.user, with_equipment=with_equipment)
    return success(201, fishtank=copy.to_dic(), skipped=[{'id': fish.id, 'scientific_name': fish.scientific_name,
                                                         'common_name': fish.common_name} for fish in skipped])


@blueprint.route('/fishtanks/<key>/copy', methods=['POST'])
def copy_fishtank(key):
    return copy_answer(find_fishtank(key), with_equipment=True)


@blueprint.route('/shared/<token>/copy', methods=['POST'])
def copy_shared_fishtank(token):
    record = FishtankRecord.find_shared(token)
    if record is None:
        raise ApiError('this fishtank is not shared anymore', 404)
    return copy_answer(record)
