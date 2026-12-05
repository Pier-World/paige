"""Upsert build.py output into the Venture Terminal tables over the Supabase REST API.

  SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... python3 load.py out/ [table]

The tables are admin-read-only for signed-in users, so loading needs the service role key. Firms go first
(sources and funds reference them by firm_key). Every batch is an upsert, so a rerun is safe.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

TABLES = [
    ('venture_firms', 'firms.json', 'firm_key', 1000),
    ('venture_firm_sources', 'sources.json', 'source,source_key', 500),
    ('venture_funds', 'funds.json', 'cik', 1000),
]


def upsert(base, key, table, conflict, rows, attempts=4):
    req = urllib.request.Request(
        f'{base}/rest/v1/{table}?on_conflict={conflict}',
        data=json.dumps(rows).encode(),
        method='POST',
        headers={'apikey': key, 'Authorization': f'Bearer {key}', 'Content-Type': 'application/json',
                 'Prefer': 'resolution=merge-duplicates,return=minimal'},
    )
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(req, timeout=120):
                return
        except urllib.error.HTTPError as err:
            detail = err.read().decode()[:500]
            if err.code < 500 or attempt == attempts - 1:
                sys.exit(f'{table}: HTTP {err.code} {detail}')
        except OSError as err:
            if attempt == attempts - 1:
                raise
            print(f'  retry {table}: {err}', file=sys.stderr)
        time.sleep(2 ** attempt)


def main(out_dir, only=None):
    base = (os.environ.get('SUPABASE_URL') or os.environ['VITE_SUPABASE_URL']).rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    for table, name, conflict, size in TABLES:
        if only and table != only:
            continue
        rows = json.load(open(os.path.join(out_dir, name)))
        for i in range(0, len(rows), size):
            upsert(base, key, table, conflict, rows[i:i + size])
            print(f'{table}: {min(i + size, len(rows))}/{len(rows)}', flush=True)


if __name__ == '__main__':
    main(*sys.argv[1:3])
