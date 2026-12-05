"""Pull Fund Radar's venture funds (the live hourly feed) in the shape build.py reads from classify_history.ts.

  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... python3 fetch_radar.py radar.json

The quarterly Form D data sets lag by a quarter; Fund Radar has every filing since its backfill start. Passing
this file to build.py links those newer funds to their managers. Fund Radar's row wins for a CIK in both.
"""
import json
import os
import sys
import urllib.parse
import urllib.request

FIELDS = ['cik', 'first_filed_on', 'latest_filed_on', 'filing_count', 'name', 'family_name', 'fund_number', 'program_key',
          'manager_firm', 'managers', 'city', 'state_or_country', 'state_or_country_description', 'form_d_fund_type',
          'offering_amount', 'offering_indefinite', 'amount_sold', 'total_investors', 'minimum_investment',
          'date_of_first_sale', 'is_tracked', 'exclusion_reason', 'vehicle_role', 'tags', 'year_of_inc']
# Single-deal SPVs and access wrappers of other managers' funds are kept by Fund Radar but are not venture managers.
NOT_A_MANAGER = {'notable_spv', 'access_wrapper'}
PAGE = 1000


def fetch(base, key):
    rows, offset = [], 0
    query = urllib.parse.urlencode({'select': ','.join(FIELDS), 'strategy': 'eq.venture', 'order': 'cik'})
    while True:
        req = urllib.request.Request(f'{base}/rest/v1/fund_radar_funds?{query}',
                                     headers={'apikey': key, 'Authorization': f'Bearer {key}',
                                              'Range': f'{offset}-{offset + PAGE - 1}'})
        with urllib.request.urlopen(req, timeout=120) as res:
            page = json.load(res)
        rows += page
        if len(page) < PAGE:
            return rows
        offset += PAGE


def to_history_row(r):
    r = dict(r)
    r['filings'] = r.pop('filing_count')
    r['tags'] = r.get('tags') or []
    r['managers'] = r.get('managers') or []
    if NOT_A_MANAGER & set(r['tags']):
        r['is_tracked'] = False
        r['exclusion_reason'] = r.get('exclusion_reason') or 'not a venture manager vehicle'
    return r


def main(out_path):
    base = (os.environ.get('SUPABASE_URL') or os.environ['VITE_SUPABASE_URL']).rstrip('/')
    rows = [to_history_row(r) for r in fetch(base, os.environ['SUPABASE_SERVICE_ROLE_KEY'])]
    json.dump(rows, open(out_path, 'w'))
    print(f'{len(rows)} Fund Radar venture funds -> {out_path}')


if __name__ == '__main__':
    main(sys.argv[1])
