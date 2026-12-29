"""python3 -m unittest scripts/atlas/test_atlas_load.py"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas_load import fact_problem, load_crm, load_traits  # noqa: E402

COLS = ['First Name', 'Last Name', 'URL', 'Company', 'Position', 'current_location', 'crm_deals']
LINK = 'https://www.linkedin.com/in/'


class FakeApi:
    dry = False

    def __init__(self, people, deals):
        self.people = [{'person_key': k, 'first_name': f, 'last_name': l, 'company': c, 'title': '', 'location': '',
                        'linkedin_url': None} for k, f, l, c in people]
        self.deals = [{'person_key': k, 'source_ref': d, 'value': v} for k, d, v in deals]
        self.outcomes = []

    def get_all(self, table, select, order='person_key'):
        return self.people if table == 'atlas_people' else self.deals

    def upsert(self, *a):
        pass

    def call(self, method, path, body=None, prefer=None):
        if path == 'model_outcomes':
            self.outcomes += body


def changes(people, deals, rows):
    """Run the CRM load and return the logged changes as (key, from, to)."""
    api = FakeApi(people, deals)
    with tempfile.NamedTemporaryFile('w', suffix='.json') as f:
        json.dump({'meta': {}, 'columns': COLS, 'rows': rows}, f)
        f.flush()
        with contextlib.redirect_stdout(io.StringIO()):
            load_crm(api, f.name)
    return [(o['subject_id'], o['detail']['from'], o['value']) for o in api.outcomes]


def row(first, last, slug, firm, deals):
    return [first, last, LINK + slug if slug else '', firm, '', '', deals]


class DealChanges(unittest.TestCase):
    by_name = ('ann|lee|acme', 'Ann', 'Lee', 'Acme')
    by_link = ('linkedin.com/in/annlee', 'Ann', 'Lee', 'Acme')

    def test_new_link_same_status_is_not_a_change(self):
        for people in ([self.by_name], [self.by_name, self.by_link]):
            self.assertEqual(changes(people, [('ann|lee|acme', 'Deal', 'Pitched')],
                                     [row('Ann', 'Lee', 'annlee', 'Acme', 'Deal: Pitched')]), [])

    def test_new_link_keeps_the_old_status_on_a_real_change(self):
        self.assertEqual(changes([self.by_name, self.by_link], [('ann|lee|acme', 'Deal', 'Pitched')],
                                 [row('Ann', 'Lee', 'annlee', 'Acme', 'Deal: Committed')]),
                         [('linkedin.com/in/annlee', 'Pitched', 'Committed')])

    def test_new_link_and_new_firm(self):
        self.assertEqual(changes([self.by_name], [('ann|lee|acme', 'Deal', 'Pitched')],
                                 [row('Ann', 'Lee', 'annlee', 'Other Co', 'Deal: Pitched')]), [])

    def test_corrected_link(self):
        self.assertEqual(changes([self.by_link], [('linkedin.com/in/annlee', 'Deal', 'Pitched')],
                                 [row('Ann', 'Lee', 'annlee2', 'Acme', 'Deal: Pitched')]), [])

    def test_unchanged_person_and_new_deal(self):
        self.assertEqual(changes([self.by_link], [('linkedin.com/in/annlee', 'Deal', 'Pitched')],
                                 [row('Ann', 'Lee', 'annlee', 'Acme', 'Deal: Pitched|Next: To contact')]),
                         [('linkedin.com/in/annlee', None, 'To contact')])

    def test_same_name_still_in_the_crm_is_someone_else(self):
        self.assertEqual(changes([self.by_link], [('linkedin.com/in/annlee', 'Deal', 'Pitched')],
                                 [row('Ann', 'Lee', 'annlee', 'Acme', 'Deal: Pitched'),
                                  row('Ann', 'Lee', 'annlee2', 'Other Co', 'Deal: Pitched')]),
                         [('linkedin.com/in/annlee2', None, 'Pitched')])

    def test_two_new_people_with_the_name_inherit_nothing(self):
        got = changes([self.by_name], [('ann|lee|acme', 'Deal', 'Pitched')],
                      [row('Ann', 'Lee', 'one', 'X', 'Deal: Pitched'), row('Ann', 'Lee', 'two', 'Y', 'Deal: Pitched')])
        self.assertEqual([g[1] for g in got], [None, None])


class FactRules(unittest.TestCase):
    web = {'kind': 'lp_position', 'value': 'LP in Acme Fund', 'source': 'web', 'source_ref': 'https://example.com/a',
           'quote': 'LP in Acme Fund', 'observed_on': '2026-01-01'}

    def test_a_sourced_fact_is_accepted(self):
        self.assertEqual(fact_problem(self.web), '')
        self.assertEqual(fact_problem({'kind': 'interest', 'value': 'x', 'source_ref': 'meeting-1'}), '')

    def test_no_source_means_no_entry(self):
        for gap in ('source_ref', 'quote', 'observed_on'):
            self.assertNotEqual(fact_problem({k: v for k, v in self.web.items() if k != gap}), '', gap)
        self.assertNotEqual(fact_problem({**self.web, 'source_ref': 'example.com'}), '')

    def test_a_trait_needs_a_level_its_source_can_support(self):
        t = {**self.web, 'kind': 'trait', 'value': 'decides'}
        self.assertNotEqual(fact_problem(t), '')
        self.assertNotEqual(fact_problem({**t, 'level': 'confirmed'}), '')
        self.assertEqual(fact_problem({**t, 'level': 'public'}), '')


class TraitApi:
    def __init__(self):
        self.saved, self.deleted = [], []

    def get_all(self, *a, **k):
        return [{'name': 'Orbit & Co Fund I'}]

    def upsert(self, table, rows, conflict):
        self.saved += rows

    def call(self, method, path, *a):
        self.deleted.append((method, path))


class FundTraits(unittest.TestCase):
    def load(self, doc):
        api = TraitApi()
        with tempfile.NamedTemporaryFile('w', suffix='.json') as f:
            json.dump(doc, f)
            f.flush()
            with contextlib.redirect_stdout(io.StringIO()):
                load_traits(api, f.name)
        return api

    def test_the_list_replaces_the_old_one_for_that_fund_only(self):
        api = self.load({'fund': 'Orbit & Co Fund I', 'traits': [{'key': 'space', 'label': 'Space', 'points': 12, 'terms': [' space tech ', '']}]})
        self.assertEqual(api.saved[0]['terms'], ['space tech'])
        self.assertEqual(api.deleted, [('DELETE', 'atlas_fund_traits?fund_name=eq.Orbit%20%26%20Co%20Fund%20I&trait_key=not.in.(space)')])

    def test_an_unknown_fund_an_empty_list_or_a_shared_key_changes_nothing(self):
        for doc in ({'fund': 'Nope', 'traits': [{'key': 'a', 'label': 'A', 'points': 1}]}, {'fund': 'Orbit & Co Fund I', 'traits': []},
                    {'fund': 'Orbit & Co Fund I', 'traits': [{'key': 'check_size', 'label': 'A', 'points': 1}]}):
            with self.assertRaises(SystemExit):
                self.load(doc)


if __name__ == '__main__':
    unittest.main()
