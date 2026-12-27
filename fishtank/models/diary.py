from peewee import *

from fishtank.db import BaseModel, to_iso, utcnow
from fishtank.models.fishtank_record import FishtankRecord

# what a water test measures, each is a column of the diary
MEASURES = ('temperature', 'ph', 'hardness', 'ammonia', 'nitrite', 'nitrate')


# One moment in the life of a saved fishtank: a water test, a water change, a note, or several of them
class DiaryEntry(BaseModel):
    id = AutoField()
    fishtank = ForeignKeyField(FishtankRecord, backref='diary', column_name='fishtank_id', on_delete='CASCADE')
    logged_at = DateTimeField()
    temperature = DoubleField(null=True)
    ph = DoubleField(null=True)
    hardness = DoubleField(null=True)
    ammonia = DoubleField(null=True)
    nitrite = DoubleField(null=True)
    nitrate = DoubleField(null=True)
    # percent of the water that was replaced
    water_change = IntegerField(null=True)
    note = TextField(null=True)
    created_at = DateTimeField(default=utcnow)

    class Meta:
        table_name = 'diary_entry'

    # newest first
    @classmethod
    def of(cls, fishtank):
        return cls.select().where(cls.fishtank == fishtank).order_by(cls.logged_at.desc(), cls.id.desc())

    def to_dic(self):
        return {'id': self.id, 'logged_at': to_iso(self.logged_at),
                **{measure: getattr(self, measure) for measure in MEASURES},
                'water_change': self.water_change, 'note': self.note}
