import os
import shutil
import sqlite3
import sys

# Upgrades a copy of the fish database to the latest schema, the source file is never changed
# The schema version is kept in sqlite's user_version, each upgrade step runs only once,
# so migrating an up to date database just copies it
# Usage: python -m fishtank.migrations data/fish.db data/fish_migrated.db

LATEST_VERSION = 16

FISH_COLUMNS = ['scientific_name', 'common_name', 'family_name', 'size_min', 'size_max', 'ph_min', 'ph_max',
                'water_hardness_min', 'water_hardness_max', 'temperature_min', 'temperature_max', 'reproduce_method',
                'origin', 'in_species_temperament', 'cross_species_temperament', 'fishtank_position']


# Version 1: every fish gets a stable integer id as primary key, scientific names stay unique but are now
# an ordinary attribute, so a species can be renamed without changing its identity
# Ids follow the order of scientific names, so the same data always gets the same ids
# AUTOINCREMENT makes sure the id of a removed fish is never handed to another fish
def upgrade_to_version_1(connection):
    connection.execute('''CREATE TABLE fish_new(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scientific_name char(100) not null unique,
    common_name char(100),
    family_name char(50) not null,
    size_min int not null,
    size_max int not null,
    ph_min double not null,
    ph_max double not null,
    water_hardness_min int not null,
    water_hardness_max int not null,
    temperature_min int not null,
    temperature_max int not null,
    reproduce_method char(20) not null,
    origin char(36) not null,
    in_species_temperament char(36) not null,
    cross_species_temperament char(36) not null,
    fishtank_position char(20) not null
)''')
    column_list = ', '.join(FISH_COLUMNS)
    rows = connection.execute('SELECT {} FROM fish ORDER BY scientific_name'.format(column_list)).fetchall()
    connection.executemany('INSERT INTO fish_new (id, {}) VALUES ({})'.format(column_list, ', '.join(['?'] * (len(FISH_COLUMNS) + 1))),
                           [(new_id,) + tuple(row) for new_id, row in enumerate(rows, start=1)])
    connection.execute('DROP TABLE fish')
    connection.execute('ALTER TABLE fish_new RENAME TO fish')


# Version 2: prepares for fish from other sources, which do not describe every attribute
# Attributes FishBase does not provide become optional, the water parameters and temperaments stay required
# Every fish records where its data comes from and, when known, its FishBase species code
# Pictures are not stored, only the url where they are hosted, with author, licence and source page for attribution
# Sqlite cannot drop a not null constraint, so the fish table is rebuilt, keeping every id and the id sequence
def upgrade_to_version_2(connection):
    sequence_row = connection.execute("SELECT seq FROM sqlite_sequence WHERE name = 'fish'").fetchone()
    connection.execute('''CREATE TABLE fish_new(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scientific_name char(100) not null unique,
    common_name char(100),
    family_name char(50) not null,
    size_min int,
    size_max int,
    ph_min double not null,
    ph_max double not null,
    water_hardness_min int not null,
    water_hardness_max int not null,
    temperature_min int not null,
    temperature_max int not null,
    reproduce_method char(20),
    origin char(36),
    in_species_temperament char(36) not null,
    cross_species_temperament char(36) not null,
    fishtank_position char(20),
    fishbase_spec_code int unique,
    data_source char(50) not null
)''')
    column_list = ', '.join(['id'] + FISH_COLUMNS)
    connection.execute("INSERT INTO fish_new ({0}, data_source) SELECT {0}, 'aqua-fish.net' FROM fish".format(column_list))
    connection.execute('DROP TABLE fish')
    connection.execute('ALTER TABLE fish_new RENAME TO fish')
    if sequence_row is not None:
        connection.execute("UPDATE sqlite_sequence SET seq = max(seq, ?) WHERE name = 'fish'", (sequence_row[0],))
    connection.execute('''CREATE TABLE fish_picture(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fish_id int not null references fish(id),
    url text not null unique,
    author text,
    licence text not null,
    source_url text not null
)''')
    connection.execute('CREATE INDEX fish_picture_fish_id ON fish_picture(fish_id)')


# Version 3: users, their login tokens and fishtanks
# A user is either a 'user' or an 'admin', usernames are unique ignoring case
# Only a hash of each login token is stored, a leaked database does not let anyone log in
# A fishtank without owner belongs to a visitor and expires, a fishtank with an owner is kept until it is removed
# The fish in a fishtank are kept by fish id, so a renamed species stays in the tanks it lives in,
# a fish cannot be removed from the database while it lives in a fishtank
def upgrade_to_version_3(connection):
    connection.execute('''CREATE TABLE user(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username char(32) not null unique collate nocase,
    password_hash text not null,
    role char(10) not null check (role in ('user', 'admin')),
    created_at datetime not null
)''')
    connection.execute('''CREATE TABLE auth_token(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id int not null references user(id) on delete cascade,
    token_hash char(64) not null unique,
    created_at datetime not null,
    expires_at datetime not null
)''')
    connection.execute('CREATE INDEX auth_token_user_id ON auth_token(user_id)')
    connection.execute('''CREATE TABLE fishtank(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key char(64) not null unique,
    owner_id int references user(id) on delete cascade,
    name char(100),
    length int not null,
    width int not null,
    height int not null,
    created_at datetime not null,
    updated_at datetime not null,
    expires_at datetime
)''')
    connection.execute('CREATE INDEX fishtank_owner_id ON fishtank(owner_id)')
    connection.execute('''CREATE TABLE fishtank_fish(
    fishtank_id int not null references fishtank(id) on delete cascade,
    fish_id int not null references fish(id),
    count int not null check (count > 0),
    PRIMARY KEY (fishtank_id, fish_id)
)''')
    connection.execute('CREATE INDEX fishtank_fish_fish_id ON fishtank_fish(fish_id)')


# Version 4: a fish can be retired instead of removed, it leaves the catalogue and cannot be added to a fishtank,
# fishtanks that already keep it are not changed. retired_at is null for a fish in the catalogue
def upgrade_to_version_4(connection):
    connection.execute('ALTER TABLE fish ADD COLUMN retired_at datetime')


# Version 5: rate limits, every counted attempt (a failed login, a visitor's new fishtank...) is one row,
# kept in the database so every worker process of the app sees the same counts
# bucket names what is limited, key who it is limited for (an ip address or a username)
def upgrade_to_version_5(connection):
    connection.execute('''CREATE TABLE rate_limit_hit(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bucket char(32) not null,
    key char(100) not null,
    created_at datetime not null
)''')
    connection.execute('CREATE INDEX rate_limit_hit_bucket_key ON rate_limit_hit(bucket, key, created_at)')


# Schooling and shoaling fish feel safe only in a group, 6 is the minimum most fishkeeping guides give for them
# No open dataset records it per species: FishBase marks 2 of our fish as schooling (not even neon tetras),
# ShoalBase (CC BY-NC-ND, no derivatives) has a handful of records for a few aquarium species
# So the starting values come from this list of genera known for schooling or shoaling, admins adjust each fish
SCHOOLING_GENERA = [
    # characins: tetras, pencilfish, hatchetfish, silver dollars
    'Alestopetersius', 'Aphyocharax', 'Arnoldichthys', 'Axelrodia', 'Carnegiella', 'Copella', 'Gasteropelecus',
    'Gymnocorymbus', 'Hemigrammus', 'Hyphessobrycon', 'Inpaichthys', 'Metynnis', 'Moenkhausia', 'Myleus', 'Myloplus',
    'Nannostomus', 'Nematobrycon', 'Paracheirodon', 'Petitella', 'Phenacogrammus', 'Pristella', 'Thayeria',
    'Thoracocharax',
    # cyprinids: rasboras, danios, barbs, white clouds
    'Boraras', 'Brevibora', 'Celestichthys', 'Danio', 'Devario', 'Horadandia', 'Microdevario', 'Pethia', 'Puntigrus',
    'Puntius', 'Rasbora', 'Rasbosoma', 'Tanichthys', 'Trigonostigma',
    # loaches and catfish
    'Ambastaia', 'Aspidoras', 'Botia', 'Brochis', 'Chromobotia', 'Corydoras', 'Otocinclus', 'Pangio', 'Scleromystax',
    'Yasuhikotakia',
    # rainbowfish, blue eyes, glassfish
    'Chilatherina', 'Glossolepis', 'Iriatherina', 'Marosatherina', 'Melanotaenia', 'Parambassis', 'Pseudomugil',
    'Telmatherina',
]
SCHOOLING_GROUP_SIZE = 6
GROUP_SIZE_LIST_SOURCE = 'Fishtank list'


# Version 6: the smallest group a fish feels safe in, and where that number comes from
# Null when not known or when the fish is happy alone. Only fish that live peacefully with their own kind get one,
# the simulation lets no second fish of any other species in, so a group could never be kept
def upgrade_to_version_6(connection):
    connection.execute('ALTER TABLE fish ADD COLUMN minimum_group_size int '
                       'check (minimum_group_size is null or minimum_group_size between 2 and 50)')
    connection.execute('ALTER TABLE fish ADD COLUMN group_size_source char(50)')
    genus = "substr(scientific_name, 1, instr(scientific_name || ' ', ' ') - 1)"
    connection.execute('''UPDATE fish SET minimum_group_size = ?, group_size_source = ?
WHERE in_species_temperament = 'peaceful' AND cross_species_temperament != 'unknown' AND {} IN ({})'''.format(
        genus, ', '.join(['?'] * len(SCHOOLING_GENERA))),
        [SCHOOLING_GROUP_SIZE, GROUP_SIZE_LIST_SOURCE] + SCHOOLING_GENERA)


# Version 7: pictures come from more than FishBase, each says where it comes from, so it is credited the way
# its source asks: FishBase, Wikimedia Commons or iNaturalist. The pictures so far all come from FishBase
def upgrade_to_version_7(connection):
    connection.execute("ALTER TABLE fish_picture ADD COLUMN source char(50) not null default 'FishBase'")


# Version 8: users who know a fish suggest its temperament, size and group, an admin approves or rejects each suggestion
# A suggestion keeps what was proposed, approving it copies the values onto the fish
def upgrade_to_version_8(connection):
    connection.execute('''CREATE TABLE temperament_suggestion(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fish_id int not null references fish(id) on delete cascade,
    user_id int references user(id) on delete set null,
    in_species_temperament char(36) not null,
    cross_species_temperament char(36) not null,
    size_min int,
    size_max int,
    minimum_group_size int,
    note text,
    status char(10) not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    created_at datetime not null,
    reviewed_by int references user(id) on delete set null,
    reviewed_at datetime
)''')
    connection.execute('CREATE INDEX temperament_suggestion_status ON temperament_suggestion(status, created_at)')
    connection.execute('CREATE INDEX temperament_suggestion_fish_id ON temperament_suggestion(fish_id)')


# Version 9: a fishtank can be shared read only through its own token, which its owner can withdraw at any time,
# the key that changes the fishtank stays private
# Every change admins make (fish, roles, suggestions, imports) is recorded in the audit log, what changed is kept as json
def upgrade_to_version_9(connection):
    connection.execute('ALTER TABLE fishtank ADD COLUMN share_token char(64)')
    connection.execute('CREATE UNIQUE INDEX fishtank_share_token ON fishtank(share_token)')
    connection.execute('''CREATE TABLE audit_event(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id int references user(id) on delete set null,
    username char(32),
    action char(40) not null,
    fish_id int,
    target_user_id int,
    details text,
    created_at datetime not null
)''')
    connection.execute('CREATE INDEX audit_event_created_at ON audit_event(created_at)')
    connection.execute('CREATE INDEX audit_event_fish_id ON audit_event(fish_id)')


# Version 10: logging in at an OpenID Connect provider. A user is found by the provider's id for them, a login keeps the
# provider's refresh token (encrypted) and when to ask the provider about the user again
def upgrade_to_version_10(connection):
    connection.execute('ALTER TABLE user ADD COLUMN oidc_subject text')
    connection.execute('CREATE UNIQUE INDEX user_oidc_subject ON user(oidc_subject)')
    connection.execute('ALTER TABLE auth_token ADD COLUMN refresh_token text')
    connection.execute('ALTER TABLE auth_token ADD COLUMN next_check_at datetime')


# Version 11: keeping up with data/fish.db after the app made its own copy, see fishtank/catalogue_updates.py
# catalogue_fish remembers what data/fish.db last said about each of its fish (seed_id is the id there), so a later change
# in data/fish.db can be told apart from a change an admin made here. fish_id is null once the fish is removed here
# catalogue_state has one row: which data/fish.db was applied last, and a number that goes up with every change to a fish
# or picture, however it is made, so a kept copy of the catalogue is known to be out of date
# A later step that rebuilds the fish or fish_picture table has to make its triggers again
def upgrade_to_version_11(connection):
    connection.execute('''CREATE TABLE catalogue_fish(
    seed_id INTEGER PRIMARY KEY,
    fish_id int references fish(id) on delete set null,
    facts text not null
)''')
    connection.execute('CREATE INDEX catalogue_fish_fish_id ON catalogue_fish(fish_id)')
    connection.execute('''CREATE TABLE catalogue_state(
    id INTEGER PRIMARY KEY check (id = 1),
    version int not null,
    seed_digest char(64)
)''')
    connection.execute('INSERT INTO catalogue_state (id, version) VALUES (1, 1)')
    for table in ('fish', 'fish_picture'):
        for change in ('insert', 'update', 'delete'):
            connection.execute('''CREATE TRIGGER {0}_{1}_changes_catalogue AFTER {1} ON {0}
BEGIN UPDATE catalogue_state SET version = version + 1; END'''.format(table, change))


# Version 12: the diary of a saved fishtank: water tests, water changes and notes, each entry has at least one of them
# The hardness is in dGH like the catalogue's, ammonia, nitrite and nitrate are in mg/l, water_change in percent
def upgrade_to_version_12(connection):
    connection.execute('''CREATE TABLE diary_entry(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fishtank_id int not null references fishtank(id) on delete cascade,
    logged_at datetime not null,
    temperature double,
    ph double,
    hardness double,
    ammonia double,
    nitrite double,
    nitrate double,
    water_change int,
    note text,
    created_at datetime not null
)''')
    connection.execute('CREATE INDEX diary_entry_fishtank_id ON diary_entry(fishtank_id, logged_at)')


# Version 13: the new tank guide, cycling_since is set while an owner gets a tank without fish ready for its first ones
def upgrade_to_version_13(connection):
    connection.execute('ALTER TABLE fishtank ADD COLUMN cycling_since datetime')


# Version 14: what a fishtank's equipment advice needs, the flow of its filter (l/h) and the coldest its room gets (°C)
def upgrade_to_version_14(connection):
    connection.execute('ALTER TABLE fishtank ADD COLUMN filter_flow int')
    connection.execute('ALTER TABLE fishtank ADD COLUMN room_temperature int')


# Version 15: the plants, shrimp and snails of a fishtank, species_key is their key in data/other_species.json
def upgrade_to_version_15(connection):
    connection.execute('''CREATE TABLE fishtank_species(
    fishtank_id int not null references fishtank(id) on delete cascade,
    species_key varchar(50) not null,
    count int not null check (count > 0),
    primary key (fishtank_id, species_key)
)''')


# Version 16: how often the owner of a fishtank wants to change its water, and since when, both null without a schedule
def upgrade_to_version_16(connection):
    connection.execute('ALTER TABLE fishtank ADD COLUMN water_change_days int')
    connection.execute('ALTER TABLE fishtank ADD COLUMN water_change_since datetime')


UPGRADE_STEPS = {1: upgrade_to_version_1, 2: upgrade_to_version_2, 3: upgrade_to_version_3, 4: upgrade_to_version_4,
                 5: upgrade_to_version_5, 6: upgrade_to_version_6, 7: upgrade_to_version_7, 8: upgrade_to_version_8,
                 9: upgrade_to_version_9, 10: upgrade_to_version_10, 11: upgrade_to_version_11,
                 12: upgrade_to_version_12, 13: upgrade_to_version_13, 14: upgrade_to_version_14,
                 15: upgrade_to_version_15, 16: upgrade_to_version_16}


def migrate(source_path, target_path):
    if os.path.abspath(source_path) == os.path.abspath(target_path):
        raise Exception('The target must be a different file from the source')
    if os.path.exists(target_path):
        raise Exception('{} already exists, please choose a new target'.format(target_path))

    shutil.copyfile(source_path, target_path)
    return upgrade(target_path)


# Upgrades a database in place, the app uses this for its own database, which is a copy of data/fish.db
def upgrade(path):
    # transactions are opened explicitly, so table changes are part of them as well
    connection = sqlite3.connect(path, isolation_level=None)
    try:
        version = connection.execute('PRAGMA user_version').fetchone()[0]
        for next_version in range(version + 1, LATEST_VERSION + 1):
            # each step and its version number are committed together, or not at all
            connection.execute('BEGIN')
            try:
                UPGRADE_STEPS[next_version](connection)
                connection.execute('PRAGMA user_version = {}'.format(next_version))
                connection.execute('COMMIT')
            except Exception:
                connection.execute('ROLLBACK')
                raise
        return connection.execute('PRAGMA user_version').fetchone()[0]
    finally:
        connection.close()


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print('Usage: python -m fishtank.migrations <source database> <target database>')
        sys.exit(1)
    print('Migrated to version {}'.format(migrate(sys.argv[1], sys.argv[2])))
