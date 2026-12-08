"""Unit tests for raise timing: python3 -m unittest scripts/venture-terminal/test_timing.py"""
import importlib.util
import pathlib
import sys
import unittest
from datetime import date

sys.path.insert(0, str(pathlib.Path(__file__).parent))
spec = importlib.util.spec_from_file_location('timing', pathlib.Path(__file__).with_name('timing.py'))
timing = importlib.util.module_from_spec(spec)
spec.loader.exec_module(timing)


def fund(program, first_filed, role='main', first_sale=None, number=None):
    return {'program_key': program, 'first_filed_on': first_filed, 'date_of_first_sale': first_sale,
            'vehicle_role': role, 'fund_number': number}


TYPICAL = {t: {'median': m, 'q1': m * 0.6, 'q3': m * 1.4, 'n': 100} for t, m in {1: 30.0, 2: 26.0, 3: 24.0, 4: 18.0}.items()}
SPREAD = {k: {'q1': -0.4, 'q3': 0.35, 'n': 100} for k in (1, 2, 3)}


class RaiseDatesTest(unittest.TestCase):
    def test_side_vehicles_and_close_launches_are_one_raise(self):
        funds = [
            fund('a#1', '2018-03-01', first_sale='2018-01-15'),
            fund('a#1', '2018-03-01', role='parallel'),
            fund('a-opp#1', '2018-06-01'),  # opportunity fund launched alongside: same raise
            fund('a#2', '2020-09-01'),
            fund('a#2-feeder', '2019-01-01', role='feeder'),  # feeders never count
        ]
        self.assertEqual(timing.raise_dates(funds), [date(2018, 1, 15), date(2020, 9, 1)])


class PredictTest(unittest.TestCase):
    def test_one_raise_uses_typical_gap_for_next_fund(self):
        p = timing.predict([date(2024, 1, 1)], TYPICAL, SPREAD)
        self.assertEqual(p['next_raise_basis'], 'typical_next_fund')
        self.assertEqual(p['typical_gap_months'], 30.0)
        self.assertEqual(p['next_raise_from'], timing.add_months(date(2024, 1, 1), 18.0).isoformat())

    def test_fund_number_moves_a_first_tracked_raise_along(self):
        p = timing.predict([date(2024, 1, 1)], TYPICAL, SPREAD, fund_number=5)
        self.assertEqual(p['typical_gap_months'], 18.0)

    def test_own_history_is_shrunk_towards_typical(self):
        events = [date(2016, 1, 1), date(2018, 1, 1), date(2020, 1, 1)]  # two 24-month gaps
        p = timing.predict(events, TYPICAL, SPREAD)
        own = timing.statistics.median(timing.gaps_in_months(events))
        expected = (own * 2 + TYPICAL[3]['median']) / 3
        self.assertAlmostEqual(p['typical_gap_months'], round(expected, 1))
        self.assertEqual(p['next_raise_basis'], 'own_history')
        self.assertLess(p['next_raise_from'], p['next_raise_to'])

    def test_no_raises_no_estimate(self):
        self.assertIsNone(timing.predict([], TYPICAL, SPREAD))


class ReportedTest(unittest.TestCase):
    def test_list_vintage_only_counts_when_its_year_is_newer(self):
        tracked = [date(2021, 3, 1)]
        self.assertEqual(timing.with_reported(tracked, date(2021, 7, 1)), tracked)
        self.assertEqual(timing.with_reported(tracked, date(2024, 7, 1)), [date(2021, 3, 1), date(2024, 7, 1)])
        self.assertEqual(timing.with_reported([], date(2024, 7, 1)), [date(2024, 7, 1)])


class FitTest(unittest.TestCase):
    def test_model_measures_typical_gaps_and_labels_list_only_managers(self):
        firms = {f'm{i}': [fund(f'm{i}#1', '2015-01-01'), fund(f'm{i}#2', f'{2017 + i % 3}-01-01'), fund(f'm{i}#3', f'{2020 + i % 3}-01-01')]
                 for i in range(12)}
        predictions, fit = timing.model(firms, {'list-only': date(2025, 7, 1)})
        self.assertIn(1, fit['typical_gap_months'])
        self.assertIn(1, fit['window_relative_error'])
        self.assertEqual(predictions['list-only']['next_raise_basis'], 'list_only')
        self.assertEqual(predictions['m0']['next_raise_basis'], 'own_history')


if __name__ == '__main__':
    unittest.main()
