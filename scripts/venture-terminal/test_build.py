"""Unit tests for the Venture Terminal merge rules: python3 -m unittest scripts/venture-terminal/test_build.py"""
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('build', pathlib.Path(__file__).with_name('build.py'))
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class Keys(unittest.TestCase):
    def test_gp_entities_and_funds_share_a_firm_key(self):
        self.assertEqual(build.firm_key('Astia Partners GP II, LLC'), build.firm_key('Astia Venture Fund II, LP'))
        self.assertEqual(build.firm_key('Andreessen Horowitz Fund I-A, L.P.'), 'andreessen horowitz')
        self.assertEqual(build.firm_key('645 Ventures III, L.P.'), '645')
        self.assertEqual(build.firm_key('2am Ventures Opportunity Fund II, LP'), '2am')

    def test_short_generic_names_fall_back_to_the_strict_key(self):
        self.assertEqual(build.firm_key('VC Fund'), 'vc')

    def test_domain_stem(self):
        self.assertEqual(build.domain_stem('https://www.10d.vc/'), '10d')
        self.assertEqual(build.domain_stem('https://acme-ventures.com'), 'acme')
        self.assertIsNone(build.domain_stem(''))


class Geography(unittest.TestCase):
    def test_us_never_meets_another_country(self):
        self.assertFalse(build.same_geography('Germany', 'United States'))
        self.assertTrue(build.same_geography('USA', 'United States'))

    def test_display_country(self):
        self.assertEqual(build.display_country('USA'), 'United States')
        self.assertEqual(build.display_country('UK'), 'United Kingdom')
        self.assertEqual(build.display_country('UNITED KINGDOM'), 'United Kingdom')
        self.assertEqual(build.display_country('ONTARIO, CANADA'), 'Canada')
        self.assertIsNone(build.display_country(None))

    def test_aliases_and_domiciles(self):
        self.assertTrue(build.same_geography('UK', 'UNITED KINGDOM'))
        self.assertTrue(build.same_geography('UK', 'CAYMAN ISLANDS'))
        self.assertTrue(build.same_geography('USA', 'ONTARIO, CANADA') is False)
        self.assertTrue(build.same_geography('Europe', 'SPAIN'))
        self.assertFalse(build.same_geography('France', 'Germany'))
        self.assertTrue(build.same_geography(None, 'Germany'))


class Merge(unittest.TestCase):
    def test_location_moves_as_a_unit_and_curated_sources_win(self):
        firm = {'hq_city': 'Boston', 'hq_state': 'MA', 'hq_country': 'United States', '_rank': {'location': build.SOURCE_RANK['sec_form_d']}}
        build.merge(firm, {'hq_city': 'San Francisco', 'hq_country': 'United States'}, 'emerging_manager_map')
        self.assertEqual((firm['hq_city'], firm['hq_state']), ('San Francisco', None))
        build.merge(firm, {'hq_city': 'Austin'}, 'shai_sheet')
        self.assertEqual(firm['hq_city'], 'San Francisco')


class LatestFundTest(unittest.TestCase):
    def fund(self, cik, start, name, amount=None):
        return {'cik': cik, 'name': name, 'first_filed_on': start, 'date_of_first_sale': None, 'vehicle_role': 'main',
                'program_key': cik, 'offering_amount': amount, 'offering_indefinite': False, 'fund_number': None,
                'amount_sold': None, 'total_investors': None, 'latest_filed_on': start}

    def test_tracked_fund_replaces_an_older_list_fund(self):
        firm = {'latest_fund_name': 'Acme II', 'latest_fund_size_usd': 50e6, 'latest_fund_vintage': 2022}
        funds = [self.fund('1', '2022-03-01', 'Acme II, L.P.'), self.fund('2', '2026-02-01', 'Acme III, L.P.', 90e6)]
        prediction = {'raise_dates': ['2022-03-01', '2026-02-01'], 'typical_gap_months': 30, 'next_raise_from': '2027-01-01',
                      'next_raise_to': '2029-01-01', 'next_raise_basis': 'own_history'}
        build.apply_timing(firm, prediction, funds)
        self.assertEqual((firm['latest_fund_name'], firm['latest_fund_size_usd'], firm['latest_fund_cik']), ('Acme III, L.P.', 90e6, '2'))
        self.assertEqual(firm['last_raise_on'], '2026-02-01')

    def test_newer_list_fund_is_kept(self):
        firm = {'latest_fund_name': 'Acme IV', 'latest_fund_size_usd': 120e6, 'latest_fund_vintage': 2025}
        prediction = {'raise_dates': ['2021-03-01', '2025-07-01'], 'typical_gap_months': 30, 'next_raise_from': '2027-01-01',
                      'next_raise_to': '2029-01-01', 'next_raise_basis': 'list_reported'}
        build.apply_timing(firm, prediction, [self.fund('1', '2021-03-01', 'Acme III, L.P.')])
        self.assertEqual(firm['latest_fund_name'], 'Acme IV')
        self.assertIsNone(firm['latest_fund_cik'])


if __name__ == '__main__':
    unittest.main()
