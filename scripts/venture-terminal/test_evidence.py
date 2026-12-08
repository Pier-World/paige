"""Unit tests for the proof rules: python3 -m unittest scripts/venture-terminal/test_evidence.py"""
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('evidence', pathlib.Path(__file__).with_name('evidence.py'))
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)
spec_b = importlib.util.spec_from_file_location('build', pathlib.Path(__file__).with_name('build.py'))
build = importlib.util.module_from_spec(spec_b)
spec_b.loader.exec_module(build)


class KindTest(unittest.TestCase):
    def test_linkedin_posts_and_pages(self):
        self.assertEqual(evidence.kind_of('https://www.linkedin.com/posts/someone_launching-fund-iii-activity-1'), 'linkedin_post')
        self.assertEqual(evidence.kind_of('https://uk.linkedin.com/pulse/new-fund-launched'), 'linkedin_post')
        self.assertEqual(evidence.kind_of('https://www.linkedin.com/company/acme-ventures'), 'linkedin_page')

    def test_x_wires_and_news(self):
        self.assertEqual(evidence.kind_of('https://x.com/acme/status/123'), 'x_post')
        self.assertEqual(evidence.kind_of('https://twitter.com/acme'), 'x_profile')
        self.assertEqual(evidence.kind_of('https://www.businesswire.com/news/home/1/en/'), 'press_release')
        self.assertEqual(evidence.kind_of('https://techcrunch.com/2024/12/02/x-launches-60m-fund/'), 'news')


class EventTest(unittest.TestCase):
    def test_events_from_titles(self):
        self.assertEqual(evidence.event_of('Acme closes oversubscribed $60M fund'), 'final_close')
        self.assertEqual(evidence.event_of('Acme hits first close on Fund II'), 'first_close')
        self.assertEqual(evidence.event_of('Omri Casspi launches $60M fund'), 'launch')
        self.assertIsNone(evidence.event_of('Acme partner joins board'))


class RowTest(unittest.TestCase):
    def test_trailing_punctuation_and_publisher(self):
        r = evidence.row('acme', 'https://www.techcrunch.com/a.', found_via='shai_sheet')
        self.assertEqual(r['url'], 'https://www.techcrunch.com/a')
        self.assertEqual(r['publisher'], 'techcrunch.com')


class CombineHistoryTest(unittest.TestCase):
    def test_live_feed_wins_for_same_cik(self):
        hist = [{'cik': '1', 'name': 'old'}, {'cik': '2', 'name': 'kept'}]
        radar = [{'cik': '1', 'name': 'new'}, {'cik': '3', 'name': 'added'}]
        merged = {r['cik']: r['name'] for r in build.combine_history(hist, radar)}
        self.assertEqual(merged, {'1': 'new', '2': 'kept', '3': 'added'})


if __name__ == '__main__':
    unittest.main()
