import os
import shutil
import sqlite3
import tempfile
import unittest

from fishtank import catalogue_updates, migrations
from fishtank.db import SEED_DATABASE, utcnow

# Tests for fishtank/catalogue_updates.py: a newer data/fish.db reaches a database made from an older one

PICTURE = "INSERT INTO fish_picture (fish_id, url, licence, source_url, source) VALUES ({}, '{}', 'CC0', 'https://example.org', 'GBIF')"


class CatalogueUpdateTest(unittest.TestCase):

    def setUp(self):
        directory = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, directory)
        self.seed = os.path.join(directory, 'seed.db')
        self.app = os.path.join(directory, 'app.db')
        shutil.copyfile(SEED_DATABASE, self.seed)
        migrations.migrate(self.seed, self.app)
        self.assertIsNone(self.apply())

    def apply(self):
        return catalogue_updates.apply(self.seed, self.app, utcnow())

    def run_sql(self, path, *statements):
        connection = sqlite3.connect(path)
        try:
            connection.execute('PRAGMA foreign_keys = 1')
            rows = [connection.execute(statement).fetchall() for statement in statements]
            connection.commit()
        finally:
            connection.close()
        return rows[-1]

    def in_seed(self, *statements):
        return self.run_sql(self.seed, *statements)

    def in_app(self, *statements):
        return self.run_sql(self.app, *statements)

    def test_does_nothing_until_the_seed_changes(self):
        self.in_app("UPDATE fish SET common_name = 'Mine' WHERE id = 1")
        self.assertIsNone(self.apply())
        self.assertEqual(self.in_app('SELECT count(*) FROM audit_event'), [(0,)])

    def test_takes_over_a_corrected_value(self):
        self.in_seed("UPDATE fish SET common_name = 'Better name', ph_max = 8.4 WHERE id = 5")
        result = self.apply()
        self.assertEqual((result['changed_count'], result['kept_count']), (1, 0))
        self.assertEqual(self.in_app('SELECT common_name, ph_max FROM fish WHERE id = 5'), [('Better name', 8.4)])
        self.assertEqual(self.in_app('SELECT action, username FROM audit_event'), [('catalogue.update', None)])
        self.assertIsNone(self.apply())

    def test_keeps_what_an_admin_changed_and_takes_the_rest(self):
        self.in_app("UPDATE fish SET common_name = 'Admin name' WHERE id = 5")
        self.in_seed("UPDATE fish SET common_name = 'Seed name', origin = 'Peru' WHERE id = 5")
        result = self.apply()
        self.assertEqual((result['changed_count'], result['kept_count']), (1, 1))
        self.assertEqual(self.in_app('SELECT common_name, origin FROM fish WHERE id = 5'), [('Admin name', 'Peru')])

    def test_values_that_belong_together_are_not_mixed(self):
        self.in_seed('UPDATE fish SET temperature_min = 20, temperature_max = 24 WHERE id = 5')
        self.apply()
        self.in_app('UPDATE fish SET temperature_min = 23 WHERE id = 5')
        self.in_seed('UPDATE fish SET temperature_min = 18, temperature_max = 22 WHERE id = 5')
        self.apply()
        self.assertEqual(self.in_app('SELECT temperature_min, temperature_max FROM fish WHERE id = 5'), [(23, 24)])

    def test_a_kept_value_stays_kept_the_next_time(self):
        self.in_app("UPDATE fish SET origin = 'Admin' WHERE id = 5")
        for origin in ('First', 'Second'):
            self.in_seed("UPDATE fish SET origin = '{}' WHERE id = 5".format(origin))
            self.apply()
            self.assertEqual(self.in_app('SELECT origin FROM fish WHERE id = 5'), [('Admin',)])

    def test_new_fish_does_not_take_the_id_of_a_fish_an_admin_added(self):
        copy = '''INSERT INTO fish (scientific_name, family_name, ph_min, ph_max, water_hardness_min, water_hardness_max,
            temperature_min, temperature_max, in_species_temperament, cross_species_temperament, data_source)
            SELECT '{}', family_name, ph_min, ph_max, water_hardness_min, water_hardness_max, temperature_min,
            temperature_max, 'peaceful', 'peaceful', '{}' FROM fish WHERE id = 1'''
        self.in_app(copy.format('Admin fish', 'manual entry'))
        seed_id = self.in_seed(copy.format('Seed fish', 'aqua-fish.net'), 'SELECT max(id) FROM fish')[0][0]
        self.in_seed(PICTURE.format(seed_id, 'https://example.org/new.jpg'))
        result = self.apply()
        self.assertEqual((result['added'], result['pictures_added']), (['Seed fish'], 1))
        rows = dict(self.in_app("SELECT scientific_name, id FROM fish WHERE id >= {}".format(seed_id)))
        self.assertEqual(rows, {'Admin fish': seed_id, 'Seed fish': seed_id + 1})
        self.assertEqual(self.in_app("SELECT fish_id FROM fish_picture WHERE url = 'https://example.org/new.jpg'"),
                         [(seed_id + 1,)])
        # later corrections find the fish under its id here
        self.in_seed("UPDATE fish SET origin = 'Peru' WHERE id = {}".format(seed_id))
        self.apply()
        self.assertEqual(self.in_app('SELECT origin FROM fish WHERE id >= {} ORDER BY id'.format(seed_id)), [(None,), ('Peru',)])

    def test_a_fish_the_admin_added_first_is_not_added_twice(self):
        self.in_seed("DELETE FROM fish_picture WHERE fish_id = 1040", "DELETE FROM fish WHERE id = 1040")
        app = self.app + '.second'
        migrations.migrate(self.seed, app)
        self.app = app
        self.apply()
        row = "SELECT * FROM source.fish WHERE id = 1040"
        self.in_app("ATTACH '{}' AS source".format(SEED_DATABASE), 'INSERT INTO fish ' + row,
                    "UPDATE fish SET origin = 'Admin' WHERE id = 1040")
        self.in_seed("ATTACH '{}' AS source".format(SEED_DATABASE), 'INSERT INTO fish ' + row)
        result = self.apply()
        self.assertEqual((result['added_count'], result['kept_count']), (0, 1))
        self.assertEqual(self.in_app('SELECT origin FROM fish WHERE id = 1040'), [('Admin',)])

    def test_a_removed_fish_does_not_come_back(self):
        self.in_app('DELETE FROM fish_picture WHERE fish_id = 5', 'DELETE FROM fish WHERE id = 5')
        self.in_seed("UPDATE fish SET origin = 'Peru' WHERE id = 5", PICTURE.format(5, 'https://example.org/new.jpg'))
        self.assertFalse(any(self.apply().values()))
        self.assertEqual(self.in_app('SELECT count(*) FROM fish WHERE id = 5'), [(0,)])

    def test_pictures_are_added_and_removed_but_an_admins_choice_stays(self):
        fish_id, first, second = self.in_seed('''SELECT fish_id, min(url), max(url) FROM fish_picture
            GROUP BY fish_id HAVING count(*) = 2 LIMIT 1''')[0]
        self.in_app("DELETE FROM fish_picture WHERE url = '{}'".format(first), PICTURE.format(fish_id, 'https://example.org/admin.jpg'))
        self.in_seed("UPDATE fish_picture SET author = 'Someone' WHERE url = '{}'".format(first),
                     "DELETE FROM fish_picture WHERE url = '{}'".format(second),
                     PICTURE.format(fish_id, 'https://example.org/new.jpg'))
        result = self.apply()
        self.assertEqual((result['pictures_added'], result['pictures_removed']), (1, 1))
        self.assertEqual(self.in_app('SELECT url FROM fish_picture WHERE fish_id = {} ORDER BY id'.format(fish_id)),
                         [('https://example.org/admin.jpg',), ('https://example.org/new.jpg',)])

    def test_a_fish_that_left_the_seed_is_retired_once(self):
        self.in_seed('DELETE FROM fish_picture WHERE fish_id = 5', 'DELETE FROM fish WHERE id = 5')
        self.assertEqual(self.apply()['retired_count'], 1)
        self.assertEqual(self.in_app('SELECT retired_at IS NOT NULL FROM fish WHERE id = 5'), [(1,)])
        self.in_app('UPDATE fish SET retired_at = NULL WHERE id = 5')
        self.in_seed("UPDATE fish SET origin = 'Peru' WHERE id = 6")
        self.apply()
        self.assertEqual(self.in_app('SELECT retired_at FROM fish WHERE id = 5'), [(None,)])

    def test_a_name_another_fish_has_is_left_out(self):
        self.in_app("UPDATE fish SET scientific_name = 'Taken' WHERE id = 6")
        self.in_seed("UPDATE fish SET scientific_name = 'Taken', origin = 'Peru' WHERE id = 5")
        self.assertEqual(self.apply()['kept_count'], 1)
        self.assertEqual(self.in_app('SELECT origin FROM fish WHERE id = 5'), [('Peru',)])

    def test_an_older_database_with_changes_starts_as_it_is(self):
        self.in_app('DELETE FROM catalogue_fish', 'UPDATE catalogue_state SET seed_digest = NULL',
                    "UPDATE fish SET scientific_name = 'Renamed', origin = 'Admin' WHERE id = 5")
        self.assertIsNone(self.apply())
        self.in_seed("UPDATE fish SET origin = 'Peru', family_name = 'Newidae' WHERE id = 5")
        self.apply()
        self.assertEqual(self.in_app('SELECT scientific_name, origin, family_name FROM fish WHERE id = 5'),
                         [('Renamed', 'Admin', 'Newidae')])

    def test_a_failed_update_changes_nothing(self):
        self.in_seed("UPDATE fish SET origin = 'Peru' WHERE id = 5")
        self.in_app('ALTER TABLE audit_event RENAME TO gone')
        with self.assertRaises(sqlite3.OperationalError):
            self.apply()
        self.in_app('ALTER TABLE gone RENAME TO audit_event')
        self.assertNotEqual(self.in_app('SELECT origin FROM fish WHERE id = 5'), [('Peru',)])
        self.assertEqual(self.apply()['changed_count'], 1)


if __name__ == '__main__':
    unittest.main()
