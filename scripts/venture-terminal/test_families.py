"""Tests for joining one manager's several filing names: python3 -m unittest test_families.py"""
import importlib.util
import pathlib
import unittest

here = pathlib.Path(__file__).parent


def load(name):
    spec = importlib.util.spec_from_file_location(name, here / f'{name}.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


build = load('build')
families = build.families


def fund(name, managers=(), city='MENLO PARK', state='CA', number=None, program=None, started='2020-01-01', manager_firm=None):
    return {'name': name, 'family_name': name, 'manager_firm': manager_firm or name, 'managers': list(managers),
            'city': city, 'state_or_country': state, 'fund_number': number, 'program_key': program or f'{name}#{number}',
            'first_filed_on': started, 'date_of_first_sale': None, 'latest_filed_on': started}


def join(funds):
    by_key = {}
    for f in funds:
        by_key.setdefault(build.firm_key(f['manager_firm']), []).append(f)
    family_of, _ = families.families(by_key, build.brand_words)
    return family_of


PARTNERS = ['Ilya Fushman', 'Mamoon Hamid', 'Wen Hsieh']


class PersonKey(unittest.TestCase):
    def test_initials_case_and_order_do_not_matter(self):
        self.assertEqual(families.person_key('Peter H. Fenton'), 'peter fenton')
        self.assertEqual(families.person_key('PETER FENTON'), 'peter fenton')
        self.assertEqual(families.person_key('Fenton, Peter H.'), 'peter fenton')

    def test_entities_are_not_people(self):
        self.assertIsNone(families.person_key('General Partner SC China Growth III Management, L.P.'))
        self.assertIsNone(families.person_key('Madonna'))


class Joins(unittest.TestCase):
    def test_base_name_with_shared_people(self):
        f = join([fund('Kleiner Perkins', PARTNERS, number=19), fund('Kleiner Perkins Select', PARTNERS[:2], number=2)])
        self.assertEqual(f['kleiner perkins select'], 'kleiner perkins')

    def test_base_name_with_gp_entities_only_needs_the_same_city(self):
        f = join([fund('Sequoia Capital U.S. Venture', ['Douglas Leone', 'Roelof Botha'], number=15),
                  fund('Sequoia Capital China Growth', ['General Partner SC China Growth III Management, L.P.'], number=3)])
        self.assertEqual(f['sequoia china growth'], 'sequoia')

    def test_base_name_alone_is_not_enough(self):
        f = join([fund('Accel', PARTNERS, city='PALO ALTO', number=15),
                  fund('Accel-KKR Capital Partners', ['Thomas Barnds', 'Robert Palumbo'], number=6)])
        self.assertEqual(f['accel kkr'], 'accel kkr')

    def test_entity_only_side_in_another_city_stays_apart(self):
        f = join([fund('Greylock', PARTNERS, city='SAN FRANCISCO', number=16),
                  fund('Greylock Israel', ['Greylock Israel II GP, L.P.'], city='HERZLIYA', state='L3', number=2)])
        self.assertEqual(f['greylock israel'], 'greylock israel')

    def test_same_people_and_a_shared_word_without_a_base_name(self):
        people = ['Peter Thiel', 'Brian Singerman', 'Keith Rabois', 'Trae Stephens']
        f = join([fund('Founders Fund IX', people, city='SAN FRANCISCO', number=9, manager_firm='The Founders Fund IX Management, LLC'),
                  fund('Founders Fund Growth', people[:3] + ['Napoleon Ta'], city='SAN FRANCISCO', number=2)])
        self.assertEqual(f['growth'], f['founders fund'])

    def test_shared_people_without_a_shared_word_stay_apart(self):
        f = join([fund('Alpha Ventures', PARTNERS, number=1), fund('Omega Partners', PARTNERS, number=1)])
        self.assertNotEqual(f[build.firm_key('Alpha Ventures')], f[build.firm_key('Omega Partners')])

    def test_one_number_started_years_apart_is_two_managers(self):
        f = join([fund('Northstar', PARTNERS[:2], number=3, program='northstar#3', started='2012-03-01'),
                  fund('Northstar Growth', PARTNERS[:2], number=3, program='northstar#3', started='2021-06-01')])
        self.assertEqual(f['northstar growth'], 'northstar growth')

    def test_sleeves_of_one_fund_join(self):
        f = join([fund('General Catalyst', PARTNERS, number=10, program='general catalyst#10', started='2019-10-01'),
                  fund('General Catalyst Early', PARTNERS, number=10, program='general catalyst#10', started='2019-12-01')])
        self.assertEqual(f['general catalyst early'], 'general catalyst')


class Names(unittest.TestCase):
    def test_display_brand_drops_legal_and_gp_words(self):
        self.assertEqual(build.display_brand('The Founders Fund IV Management, LLC'), 'Founders Fund')
        self.assertEqual(build.display_brand('500 Startups-A, L.P.'), '500 Startups')

    def test_joined_name_is_the_shared_words_plus_common_generic_tail(self):
        rs = [fund('Sequoia Capital U.S. Venture'), fund('Sequoia Capital China Growth'), fund('Sequoia Capital Israel Venture')]
        self.assertEqual(build.joined_name(rs), 'Sequoia Capital')
        rs = [fund('Red Swan Ventures 1A'), fund('Red Swan Ventures 1B'), fund('Red Swan Ventures 1C')]
        self.assertEqual(build.joined_name(rs), 'Red Swan Ventures')


if __name__ == '__main__':
    unittest.main()
