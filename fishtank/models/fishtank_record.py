from datetime import timedelta
import secrets

from peewee import *

from fishtank.db import BaseModel, to_iso, utcnow
from fishtank.models.fish import Fish
from fishtank.models.other_species import ALL_SPECIES
from fishtank.simulation.equipment import assess_equipment, filter_warnings
from fishtank.simulation.fishtank import Fishtank
from fishtank.simulation.other_species import species_warnings
from fishtank.simulation.stocking import assess_stocking, tank_warnings
from fishtank.simulation.water import all_animals
from fishtank.models.user import User

DEFAULT_SIZE = (100, 100, 30)
# a visitor's fishtank is removed after a day without changes, unless a user saves it
VISITOR_TANK_LIFETIME = timedelta(hours=24)


# A fishtank as it is stored, the simulation itself happens in a Fishtank built from it
# A fishtank with an owner is saved and kept until it is removed, only its owner can see or change it
# A fishtank without owner belongs to a visitor, whoever knows its key can use it, until it expires
class FishtankRecord(BaseModel):
    id = AutoField()
    # the key is the only thing protecting a visitor's fishtank, so it cannot be guessed
    key = CharField(unique=True, default=lambda: secrets.token_urlsafe(32))
    owner = ForeignKeyField(User, null=True, backref='fishtanks', column_name='owner_id', on_delete='CASCADE')
    name = CharField(null=True)
    length = IntegerField()
    width = IntegerField()
    height = IntegerField()
    created_at = DateTimeField(default=utcnow)
    updated_at = DateTimeField(default=utcnow)
    expires_at = DateTimeField(null=True)
    # set while the fishtank is shared read only, the key itself is never shown to the people it is shared with
    share_token = CharField(null=True, unique=True)
    # set while its owner follows the new tank guide, no fish live in the real tank then
    cycling_since = DateTimeField(null=True)
    # for the equipment advice, null when not told: litres an hour, and the coldest the room gets in °C
    filter_flow = IntegerField(null=True)
    room_temperature = IntegerField(null=True)
    # the water change schedule: every how many days, and when it was set, null without one
    water_change_days = IntegerField(null=True)
    water_change_since = DateTimeField(null=True)

    class Meta:
        table_name = 'fishtank'

    @classmethod
    def create_for(cls, owner, name=None, size=DEFAULT_SIZE):
        now = utcnow()
        expires_at = None if owner is not None else now + VISITOR_TANK_LIFETIME
        return cls.create(owner=owner, name=name, length=size[0], width=size[1], height=size[2],
                          created_at=now, updated_at=now, expires_at=expires_at)

    @classmethod
    def remove_expired(cls):
        return cls.delete().where(cls.owner.is_null() & (cls.expires_at <= utcnow())).execute()

    # returns the fishtank when the given user, or a visitor when user is None, may use it
    # other people's fishtanks look the same as fishtanks that do not exist
    @classmethod
    def find_for(cls, key, user):
        if not isinstance(key, str):
            return None
        record = cls.get_or_none(cls.key == key)
        if record is None:
            return None
        if record.owner_id is None:
            return record if record.expires_at > utcnow() else None
        if user is not None and record.owner_id == user.id:
            return record
        return None

    # a shared fishtank, for anyone with the link, as long as its owner shares it and it has not expired
    @classmethod
    def find_shared(cls, token):
        if not isinstance(token, str):
            return None
        record = cls.get_or_none(cls.share_token == token)
        if record is None or (record.owner_id is None and record.expires_at <= utcnow()):
            return None
        return record

    def is_saved(self):
        return self.owner_id is not None

    def share(self):
        if self.share_token is None:
            self.share_token = secrets.token_urlsafe(24)

    def stop_sharing(self):
        self.share_token = None

    # A new fishtank for owner (a visitor when None) with the same name, size, fish and other species
    # Retired fish cannot be added anymore, they are left out and returned, so the copy can say so
    # with_equipment copies the filter and room as well, for a copy of one's own tank
    def copy_for(self, owner, name=None, with_equipment=False):
        copy = FishtankRecord.create_for(owner, name=name if name is not None else self.name, size=self.size())
        if with_equipment:
            copy.filter_flow, copy.room_temperature = self.filter_flow, self.room_temperature
            copy.save()
        skipped = []
        rows = []
        for entry in self.entries():
            if entry.fish.is_retired():
                skipped.append(entry.fish)
            else:
                rows.append({'fishtank': copy.id, 'fish': entry.fish.id, 'count': entry.count})
        if rows:
            FishtankFish.insert_many(rows).execute()
        others = [{'fishtank': copy.id, 'species_key': species.key, 'count': count} for species, count in self.other_species()]
        if others:
            FishtankSpecies.insert_many(others).execute()
        return copy, skipped

    def size(self):
        return (self.length, self.width, self.height)

    def save_for(self, owner):
        self.owner = owner
        self.expires_at = None

    # When the next water change is due: counted from the last one in the diary, from the start of the schedule without any
    # A tank that follows the new tank guide waits, a water change would take out the ammonia its bacteria live on
    def water_change_schedule(self):
        from fishtank.models.diary import DiaryEntry
        if self.water_change_days is None:
            return None
        due_at = None
        if self.cycling_since is None:
            last = DiaryEntry.of(self).where(DiaryEntry.water_change.is_null(False)).first()
            due_at = (last.logged_at if last else self.water_change_since) + timedelta(days=self.water_change_days)
        return {'days': self.water_change_days, 'due_at': to_iso(due_at)}

    # every change keeps a visitor's fishtank alive for another lifetime
    def touch(self):
        self.updated_at = utcnow()
        if not self.is_saved():
            self.expires_at = self.updated_at + VISITOR_TANK_LIFETIME

    def entries(self):
        return (FishtankFish.select(FishtankFish, Fish).join(Fish)
                .where(FishtankFish.fishtank == self).order_by(Fish.id))

    # The plants, shrimp and snails as (species, count), in the order of the list
    # a species that has left the list is left out, nothing is known about it anymore
    def other_species(self):
        counts = dict(FishtankSpecies.select(FishtankSpecies.species_key, FishtankSpecies.count)
                      .where(FishtankSpecies.fishtank == self).tuples())
        return [(species, counts[key]) for key, species in ALL_SPECIES.items() if key in counts]

    # 0 takes the species out
    def set_other_species(self, species, count):
        FishtankSpecies.delete().where((FishtankSpecies.fishtank == self) & (FishtankSpecies.species_key == species.key)).execute()
        if count:
            FishtankSpecies.insert(fishtank=self.id, species_key=species.key, count=count).execute()

    # the Fishtank simulation knows fish by scientific name
    def to_fishtank(self):
        fish_map = {entry.fish.scientific_name: entry.count for entry in self.entries()}
        return Fishtank(size=self.size(), fish_map=fish_map)

    # stores the fish of a Fishtank by fish id, replacing the fish stored before
    def store_fish(self, fishtank):
        ids_by_name = {fish.scientific_name: fish.id for fish in
                       Fish.select(Fish.id, Fish.scientific_name).where(Fish.scientific_name.in_(list(fishtank.fish_map)))}
        FishtankFish.delete().where(FishtankFish.fishtank == self).execute()
        rows = [{'fishtank': self.id, 'fish': ids_by_name[name], 'count': count} for name, count in fishtank.fish_map.items()]
        if rows:
            FishtankFish.insert_many(rows).execute()

    def to_dic(self):
        return {'key': self.key, **self.contents_dic(with_equipment=True), 'saved': self.is_saved(), 'share_token': self.share_token,
                'cycling_since': to_iso(self.cycling_since),
                'water_change_schedule': self.water_change_schedule(),
                'created_at': to_iso(self.created_at), 'expires_at': to_iso(self.expires_at)}

    # what a shared fishtank shows: no key, no equipment, nothing that changes it
    def shared_dic(self):
        return {'share_token': self.share_token, **self.contents_dic(),
                'owner': self.owner.username if self.owner_id is not None else None}

    def contents_dic(self, with_equipment=False):
        entries = list(self.entries())
        residents = [(entry.fish, entry.count) for entry in entries]
        fish = [entry.fish for entry in entries]
        others = self.other_species()
        stocking = assess_stocking(self.size(), residents)
        warnings = tank_warnings(self.size(), residents, stocking)
        contents = {}
        if with_equipment:
            # the heater keeps the shrimp and snails warm as well
            animals = [(animal, 1) for animal in all_animals('temperature', fish, [species for species, _ in others if species.is_animal()])]
            contents['equipment'] = assess_equipment(self.size(), animals, stocking, self.filter_flow, self.room_temperature)
            warnings += filter_warnings(self.size(), contents['equipment'])
        return {
            **contents,
            'name': self.name,
            'size': {'length': self.length, 'width': self.width, 'height': self.height},
            'fish': [{'id': entry.fish.id, 'scientific_name': entry.fish.scientific_name,
                      'common_name': entry.fish.common_name, 'count': entry.count} for entry in entries],
            # the plants, shrimp and snails, what is wrong for one of them never stops it from being added
            'species': [{'key': species.key, 'kind': species.kind, 'common_name': species.common_name, 'count': count,
                         'warnings': species_warnings(species, fish, [other for other, _ in others])}
                        for species, count in others],
            # advice only, a fishtank can be crowded or keep a lonely schooling fish
            'stocking': stocking,
            'warnings': warnings,
            'updated_at': to_iso(self.updated_at),
        }


class FishtankFish(BaseModel):
    fishtank = ForeignKeyField(FishtankRecord, backref='fish_entries', column_name='fishtank_id', on_delete='CASCADE')
    fish = ForeignKeyField(Fish, backref='fishtank_entries', column_name='fish_id')
    count = IntegerField()

    class Meta:
        table_name = 'fishtank_fish'
        primary_key = CompositeKey('fishtank', 'fish')


class FishtankSpecies(BaseModel):
    fishtank = ForeignKeyField(FishtankRecord, backref='species_entries', column_name='fishtank_id', on_delete='CASCADE')
    species_key = CharField()
    count = IntegerField()

    class Meta:
        table_name = 'fishtank_species'
        primary_key = CompositeKey('fishtank', 'species_key')
