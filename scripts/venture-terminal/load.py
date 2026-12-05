"""Upload build.py output to the Venture Terminal tables through the fund-radar edge function.

  FUND_RADAR_URL=https://<ref>.supabase.co/functions/v1/fund-radar FUND_RADAR_SECRET=... python3 load.py out/

Firms go first (sources and funds reference them by firm_key). Batches are upserts, so a rerun is safe.
"""
import json
import os
import sys
import time
import urllib.request

BATCH = {'venture_firms': 1000, 'venture_firm_sources': 500, 'venture_funds': 1000}
FILES = [('venture_firms', 'firms.json'), ('venture_firm_sources', 'sources.json'), ('venture_funds', 'funds.json')]


def post(url, secret, table, rows, attempts=4):
    body = json.dumps({'mode': 'import_venture', 'table': table, 'rows': rows}).encode()
    for attempt in range(attempts):
        req = urllib.request.Request(url, data=body, method='POST', headers={'Content-Type': 'application/json', 'x-fund-radar-secret': secret})
        try:
            with urllib.request.urlopen(req, timeout=140) as res:
                return json.loads(res.read())
        except Exception as err:  # network blips and 5xx: back off and retry the same batch
            if attempt == attempts - 1:
                raise
            print(f'  retry {table} after {err}', file=sys.stderr)
            time.sleep(2 ** attempt)


def main(out_dir, only=None):
    url, secret = os.environ['FUND_RADAR_URL'], os.environ['FUND_RADAR_SECRET']
    for table, name in FILES:
        if only and table != only:
            continue
        rows = json.load(open(os.path.join(out_dir, name)))
        size = BATCH[table]
        for i in range(0, len(rows), size):
            res = post(url, secret, table, rows[i:i + size])
            if res.get('status') != 'ok':
                sys.exit(f'{table} batch {i}: {res}')
            print(f'{table}: {min(i + size, len(rows))}/{len(rows)}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
