"""python3 -m unittest scripts/atlas/test_atlas_load.py"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas_load import load_crm  # noqa: E402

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


if __name__ == '__main__':
    unittest.main()
