"""Upsert build.py output into the Venture Terminal tables over the Supabase REST API.

  SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... python3 load.py out/ [table]

The tables are admin-read-only for signed-in users, so loading needs the service role key. Firms go first
(sources and funds reference them by firm_key). Every batch is an upsert, so a rerun is safe. After a full
load, funds and firms the build no longer produces (for example a vehicle since reclassified as a deal SPV)
are deleted, so the tables always match the last build.
"""
import urllib.parse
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
    ('venture_evidence', 'evidence.json', 'firm_key,url', 1000),  # written by evidence.py; skipped when absent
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


def request(base, key, path, method='GET', headers=None):
    req = urllib.request.Request(f'{base}/rest/v1/{path}', method=method,
                                 headers={'apikey': key, 'Authorization': f'Bearer {key}', **(headers or {})})
    with urllib.request.urlopen(req, timeout=120) as res:
        return json.load(res) if method == 'GET' else None


def existing_keys(base, key, table, column, page=1000):
    keys, offset = set(), 0
    while True:
        rows = request(base, key, f'{table}?select={column}&order={column}', headers={'Range': f'{offset}-{offset + page - 1}'})
        keys |= {r[column] for r in rows}
        if len(rows) < page:
            return keys
        offset += page


def prune(base, key, table, column, keep, batch=200):
    stale = sorted(existing_keys(base, key, table, column) - keep)
    for i in range(0, len(stale), batch):
        values = ','.join('"%s"' % v.replace('"', '\\"') for v in stale[i:i + batch])
        request(base, key, f'{table}?{column}=in.({urllib.parse.quote(values)})', method='DELETE')
    print(f'{table}: removed {len(stale)} no longer in the build', flush=True)


def prune_evidence(base, key, keep, page=1000, batch=200):
    """Evidence is unique per (manager, link): drop pairs the build no longer produces, e.g. after a manager split."""
    stale, offset = [], 0
    while True:
        rows = request(base, key, f'venture_evidence?select=id,firm_key,url&order=id', headers={'Range': f'{offset}-{offset + page - 1}'})
        stale += [r['id'] for r in rows if (r['firm_key'], r['url']) not in keep]
        if len(rows) < page:
            break
        offset += page
    for i in range(0, len(stale), batch):
        request(base, key, f"venture_evidence?id=in.({','.join(map(str, stale[i:i + batch]))})", method='DELETE')
    print(f'venture_evidence: removed {len(stale)} no longer in the build', flush=True)


def main(out_dir, only=None):
    base = (os.environ.get('SUPABASE_URL') or os.environ['VITE_SUPABASE_URL']).rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    for table, name, conflict, size in TABLES:
        if only and table != only:
            continue
        path = os.path.join(out_dir, name)
        if not os.path.exists(path):
            print(f'{table}: no {name}, skipped')
            continue
        rows = json.load(open(path))
        for i in range(0, len(rows), size):
            upsert(base, key, table, conflict, rows[i:i + size])
            print(f'{table}: {min(i + size, len(rows))}/{len(rows)}', flush=True)
    if only:
        return
    # Children first: a stale firm can still be referenced by stale funds or source rows.
    prune(base, key, 'venture_funds', 'cik', {r['cik'] for r in json.load(open(os.path.join(out_dir, 'funds.json')))})
    firms = {r['firm_key'] for r in json.load(open(os.path.join(out_dir, 'firms.json')))}
    prune(base, key, 'venture_firm_sources', 'firm_key', firms)
    prune(base, key, 'venture_firms', 'firm_key', firms)
    evidence_path = os.path.join(out_dir, 'evidence.json')
    if os.path.exists(evidence_path):
        prune_evidence(base, key, {(r['firm_key'], r['url']) for r in json.load(open(evidence_path))})


if __name__ == '__main__':
    main(*sys.argv[1:3])
