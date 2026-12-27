import hashlib
import json
import sqlite3

# Brings changes of the committed data/fish.db to an app database that was made from it earlier
# For every fish the app database remembers what data/fish.db said last time (catalogue_fish). That tells who changed a
# value: when it still is what data/fish.db said, the new value is taken over, when an admin changed it, the admin's stays
# Fish and pictures an admin removed do not come back, and fish an admin added are never touched

# Values that only make sense together are taken over together, or not at all when an admin changed one of them
GROUPS = [
    ('in_species_temperament', 'cross_species_temperament', 'size_min', 'size_max', 'minimum_group_size', 'group_size_source'),
    ('ph_min', 'ph_max'),
    ('water_hardness_min', 'water_hardness_max'),
    ('temperature_min', 'temperature_max'),
]
UNIQUE_COLUMNS = ('scientific_name', 'fishbase_spec_code')
PICTURE_COLUMNS = ('author', 'licence', 'source_url', 'source')
# how many names the activity log lists
NAMES_MAX = 50


# Runs every time the app starts, it only has something to do when data/fish.db changed
# Returns what it did, or None when there was nothing to do
def apply(seed_path, path, now):
    digest = file_digest(seed_path)
    connection = sqlite3.connect(path, isolation_level=None)
    try:
        if last_digest(connection) == digest:
            return None
        # one process does the work, another one that starts at the same time waits and then finds it done
        connection.execute('BEGIN IMMEDIATE')
        try:
            result = None
            before = last_digest(connection)
            if before != digest:
                seed = read_seed(seed_path)
                if before is None:
                    # a new database, or one from before updates existed: it is taken as up to date
                    # what differs then counts as changed by an admin
                    remember_all(connection, seed)
                else:
                    result = Update(connection, seed).run()
                    if any(result.values()):
                        connection.execute('INSERT INTO audit_event (action, details, created_at) VALUES (?, ?, ?)',
                                           ('catalogue.update', json.dumps(result), str(now)))
                connection.execute('UPDATE catalogue_state SET seed_digest = ?', (digest,))
            connection.execute('COMMIT')
            return result
        except Exception:
            connection.execute('ROLLBACK')
            raise
    finally:
        connection.close()


def last_digest(connection):
    return connection.execute('SELECT seed_digest FROM catalogue_state').fetchone()[0]


def file_digest(path):
    with open(path, 'rb') as file:
        return hashlib.sha256(file.read()).hexdigest()


def read_fish(connection):
    cursor = connection.execute('SELECT * FROM fish ORDER BY id')
    columns = [column[0] for column in cursor.description]
    return {row['id']: row for row in (dict(zip(columns, values)) for values in cursor)}


# {fish id: facts}, the facts are every column but the id, and the pictures by url
def read_seed(path):
    connection = sqlite3.connect('file:{}?mode=ro'.format(path), uri=True)
    try:
        seed = {}
        for fish_id, row in read_fish(connection).items():
            del row['id']
            seed[fish_id] = {**row, 'pictures': {}}
        for fish_id, url, *values in connection.execute(
                'SELECT fish_id, url, {} FROM fish_picture ORDER BY id'.format(', '.join(PICTURE_COLUMNS))):
            seed[fish_id]['pictures'][url] = dict(zip(PICTURE_COLUMNS, values))
        return seed
    finally:
        connection.close()


def remember(connection, seed_id, fish_id, facts):
    connection.execute('INSERT OR REPLACE INTO catalogue_fish (seed_id, fish_id, facts) VALUES (?, ?, ?)',
                       (seed_id, fish_id, json.dumps(facts)))


# A copy keeps the ids of data/fish.db, but an admin may have added a fish under an id data/fish.db uses by now
def remember_all(connection, seed):
    here = read_fish(connection)
    ids_by_name = {row['scientific_name']: fish_id for fish_id, row in here.items()}
    seed_names = {facts['scientific_name'] for facts in seed.values()}
    for seed_id, facts in seed.items():
        fish_id = ids_by_name.get(facts['scientific_name'])
        if fish_id is None and seed_id in here:
            row = here[seed_id]
            # an admin gave it another name
            if row['scientific_name'] not in seed_names and row['data_source'] == facts['data_source']:
                fish_id = seed_id
        remember(connection, seed_id, fish_id, facts)


class Update:
    def __init__(self, connection, seed):
        self.connection = connection
        self.seed = seed
        self.here = read_fish(connection)
        self.added = []
        self.changed = []
        self.retired = []
        self.kept = []
        self.pictures_added = 0
        self.pictures_removed = 0

    def run(self):
        remembered = {seed_id: (fish_id, json.loads(facts)) for seed_id, fish_id, facts in
                      self.connection.execute('SELECT seed_id, fish_id, facts FROM catalogue_fish')}
        for seed_id, facts in self.seed.items():
            if seed_id not in remembered:
                self.add_fish(seed_id, facts)
                continue
            fish_id, before = remembered[seed_id]
            if facts == before:
                continue
            if fish_id is not None:
                self.update_fish(fish_id, before, facts)
                self.update_pictures(fish_id, before['pictures'], facts['pictures'])
            remember(self.connection, seed_id, fish_id, facts)
        for seed_id in set(remembered) - set(self.seed):
            self.drop_fish(seed_id, remembered[seed_id][0])
        return {'added': self.added[:NAMES_MAX], 'added_count': len(self.added),
                'changed': self.changed[:NAMES_MAX], 'changed_count': len(self.changed),
                'retired': self.retired[:NAMES_MAX], 'retired_count': len(self.retired),
                'kept': self.kept[:NAMES_MAX], 'kept_count': len(self.kept),
                'pictures_added': self.pictures_added, 'pictures_removed': self.pictures_removed}

    def find_by(self, column, value):
        if value is None:
            return None
        row = self.connection.execute('SELECT id FROM fish WHERE {} = ?'.format(column), (value,)).fetchone()
        return row[0] if row is not None else None

    # a fish an admin added by hand before data/fish.db had it stays the way the admin made it, it only gets the pictures
    def add_fish(self, seed_id, facts):
        fish_id = next(filter(None, (self.find_by(column, facts[column]) for column in UNIQUE_COLUMNS)), None)
        if fish_id is None:
            columns = [column for column in facts if column != 'pictures']
            # the next free id, the id in data/fish.db may belong to a fish an admin added or removed
            fish_id = self.connection.execute('INSERT INTO fish ({}) VALUES ({})'.format(
                ', '.join(columns), ', '.join('?' * len(columns))), [facts[column] for column in columns]).lastrowid
            self.added.append(facts['scientific_name'])
        else:
            self.kept.append(facts['scientific_name'])
        self.update_pictures(fish_id, {}, facts['pictures'])
        remember(self.connection, seed_id, fish_id, facts)

    def update_fish(self, fish_id, before, facts):
        row = self.here[fish_id]
        grouped = {column for group in GROUPS for column in group}
        groups = GROUPS + [(column,) for column in facts if column != 'pictures' and column not in grouped]
        changes = {}
        kept = False
        for group in groups:
            # a column that is newer than what was remembered got its value from a schema upgrade
            if all(facts[column] == before.get(column, facts[column]) for column in group) or \
                    all(facts[column] == row[column] for column in group):
                continue
            if any(row[column] != before.get(column, row[column]) for column in group) or \
                    any(column in UNIQUE_COLUMNS and self.find_by(column, facts[column]) not in (None, fish_id)
                        for column in group):
                kept = True
                continue
            changes.update({column: facts[column] for column in group})
        if changes:
            self.connection.execute('UPDATE fish SET {} WHERE id = ?'.format(
                ', '.join(column + ' = ?' for column in changes)), list(changes.values()) + [fish_id])
            self.changed.append(facts['scientific_name'])
        if kept:
            self.kept.append(facts['scientific_name'])

    def update_pictures(self, fish_id, before, pictures):
        for url in set(before) - set(pictures):
            self.pictures_removed += self.connection.execute(
                'DELETE FROM fish_picture WHERE fish_id = ? AND url = ?', (fish_id, url)).rowcount
        for url, values in pictures.items():
            if url not in before:
                # an admin may have linked the same picture already
                self.pictures_added += self.connection.execute(
                    'INSERT OR IGNORE INTO fish_picture (fish_id, url, {}) VALUES (?, ?, {})'.format(
                        ', '.join(PICTURE_COLUMNS), ', '.join('?' * len(PICTURE_COLUMNS))),
                    [fish_id, url] + [values[column] for column in PICTURE_COLUMNS]).rowcount
            elif values != before[url]:
                self.connection.execute('UPDATE fish_picture SET {} WHERE fish_id = ? AND url = ?'.format(
                    ', '.join(column + ' = ?' for column in PICTURE_COLUMNS)),
                    [values[column] for column in PICTURE_COLUMNS] + [fish_id, url])

    # people may keep a fish that left data/fish.db in their tanks, so it is retired instead of removed
    def drop_fish(self, seed_id, fish_id):
        if fish_id is not None and self.here[fish_id]['retired_at'] is None:
            self.connection.execute("UPDATE fish SET retired_at = datetime('now') WHERE id = ?", (fish_id,))
            self.retired.append(self.here[fish_id]['scientific_name'])
        self.connection.execute('DELETE FROM catalogue_fish WHERE seed_id = ?', (seed_id,))
