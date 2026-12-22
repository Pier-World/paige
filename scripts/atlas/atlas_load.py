"""Load Network Atlas data into Supabase (tables from migration 20261222000000_network_atlas.sql).

  python3 scripts/atlas/atlas_load.py network <file.json>     one teammate's network (convert.py format)
  python3 scripts/atlas/atlas_load.py crm <crm.json>          the CRM list file (crm_to_atlas.py format)
  python3 scripts/atlas/atlas_load.py --dry-run ...           print counts, write nothing

Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. People are keyed by LinkedIn path; a CRM person
without a LinkedIn link joins an existing person by name plus firm (or a unique name with no firm on
either side), else becomes a new person keyed "first|last|firm". CRM facts are rewritten on every run
(source 'crm' and 'deal_tab'); other facts are left alone.
"""
import json, os, re, sys, unicodedata, urllib.error, urllib.request

LI_PROFILE_COLS = ['industries', 'functional_expertise', 'management_seniority', 'current_location', 'warnings',
    'angel_investor_fit', 'angel_investor_reason', 'fund_lp_fit', 'fund_lp_reason', 'lp_introducer_fit',
    'lp_introducer_reason', 'operator_talent_fit', 'operator_talent_reason', 'City', 'State', 'Country',
    'Metropolitan', 'Venture Capitalist (value)', 'Venture Capitalist (reason)', 'VC Stage (value)',
    'VC Lead? (value)', 'VC Strategy (value)', 'VC Strategy (reason)', 'Connector']


def person_key(url, first, last, company):
    if url and re.search(r'linkedin\.com/in/', url, re.I):
        k = re.sub(r'^https?://(www\.)?', '', url.strip().lower())
        return re.sub(r'/+$', '', re.sub(r'[?#].*$', '', k))
    return f'{first}|{last}|{company}'.lower()


def name_id(first, last):
    s = unicodedata.normalize('NFD', f'{first} {last}')
    s = ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn').lower()
    s = re.sub(r',.*$', '', s)
    s = re.sub(r'\([^)]*\)', ' ', s)
    w = [x for x in re.sub(r"[^a-z\s'-]", ' ', s).split() if len(x) > 1]
    return f'{w[0]} {w[-1]}' if len(w) >= 2 else ''


STOP = r'\b(capital|ventures?|partners|management|group|funds?|vc|investments?|holdings|advisors|llc|inc|lp|ltd|the|[ivx]{1,4}|\d+)\b'


def firm_norm(s):
    s = re.sub(r'[^a-z0-9 ]+', ' ', (s or '').lower())
    return re.sub(r'\s+', ' ', re.sub(STOP, ' ', s)).strip()


def same_firm(a, b):
    x, y = firm_norm(a), firm_norm(b)
    return bool(x and y and (x == y or (len(x) >= 4 and len(y) >= 4 and (x in y or y in x))))


def no_nul(v):
    """Postgres text cannot hold NUL characters, which some LinkedIn exports contain."""
    if isinstance(v, str):
        return v.replace('\x00', '')
    if isinstance(v, list):
        return [no_nul(x) for x in v]
    if isinstance(v, dict):
        return {k: no_nul(x) for k, x in v.items()}
    return v


class Rest:
    def __init__(self, dry):
        self.dry = dry
        self.url = os.environ['VITE_SUPABASE_URL'].rstrip('/') + '/rest/v1/'
        key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
        self.h = {'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'}

    def call(self, method, path, body=None, prefer=None):
        if self.dry and method != 'GET':
            return None
        h = dict(self.h)
        if prefer:
            h['Prefer'] = prefer
        req = urllib.request.Request(self.url + path, method=method, headers=h,
                                     data=None if body is None else json.dumps(no_nul(body)).encode())
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                t = r.read()
                return json.loads(t) if t else None
        except urllib.error.HTTPError as e:
            raise SystemExit(f'{method} {path.split("?")[0]} failed ({e.code}): {e.read().decode()[:300]}')

    def upsert(self, table, rows, conflict):
        for i in range(0, len(rows), 500):
            self.call('POST', f'{table}?on_conflict={conflict}', rows[i:i + 500], 'resolution=merge-duplicates,return=minimal')

    def get_all(self, table, select, order='person_key'):
        out, start = [], 0
        while True:
            h = dict(self.h); h['Range'] = f'{start}-{start + 999}'
            req = urllib.request.Request(self.url + f'{table}?select={select}&order={order}', headers=h)
            with urllib.request.urlopen(req, timeout=120) as r:
                page = json.loads(r.read())
            out += page
            if len(page) < 1000:
                return out
            start += 1000


def rows_of(path):
    d = json.load(open(path))
    cols = d['columns']
    return d['meta'], [dict(zip(cols, r)) for r in d['rows']]


def load_network(api, path):
    meta, rows = rows_of(path)
    people, links, seen = [], [], set()
    for r in rows:
        first, last = r.get('First Name', '').strip(), r.get('Last Name', '').strip()
        url, company = r.get('URL', '').strip(), r.get('Company', '').strip()
        if not (first or last or url):
            continue
        k = person_key(url, first, last, company)
        if k in seen:
            continue
        seen.add(k)
        prof = {c: r[c] for c in LI_PROFILE_COLS if r.get(c)}
        p = {'person_key': k, 'first_name': first, 'last_name': last, 'linkedin_url': url or None,
             'company': company, 'title': r.get('Position', '').strip()}
        if prof:
            p['profile'] = prof
        people.append(p)
        links.append({'person_key': k, 'owner_label': meta['label'], 'owner_name': meta['owner'],
                      'connected_on': r.get('Connected On', ''), 'source_file': meta.get('file', '')})
    # rows with and without a profile go in separate batches so a bare export never blanks a profile
    api.upsert('atlas_people', [p for p in people if 'profile' in p], 'person_key')
    api.upsert('atlas_people', [p for p in people if 'profile' not in p], 'person_key')
    api.upsert('atlas_connections', links, 'person_key,owner_label')
    print(f"{meta['label']}: {len(people)} people, {len(links)} connections")


FACT_COLS = [('crm_relationship', 'relationship'), ('crm_gplp', 'gp_lp'), ('crm_type', 'investor_type'),
             ('crm_focus', 'mandate'), ('crm_member', 'pier_member'), ('crm_owner', 'owner')]


def load_crm(api, path):
    meta, rows = rows_of(path)
    existing = api.get_all('atlas_people', 'person_key,first_name,last_name,company,title,location,linkedin_url')
    by_key = {p['person_key']: p for p in existing}
    keys = {p['person_key'] for p in existing}
    by_name = {}
    for p in existing:
        by_name.setdefault(name_id(p['first_name'], p['last_name']), []).append(p)
    new_people, updates, facts, matched, by_url, created = [], {}, [], 0, 0, 0
    for r in rows:
        first, last, url, company = r['First Name'], r['Last Name'], r['URL'], r['Company']
        k = person_key(url, first, last, company)
        if k in keys:
            by_url += 1
        else:
            cands = by_name.get(name_id(first, last)) or []
            firm = [c for c in cands if same_firm(c['company'], company)]
            hit = firm[0] if len(firm) == 1 else (cands[0] if len(cands) == 1 and not (company and cands[0]['company']) else None)
            if hit:
                k, matched = hit['person_key'], matched + 1
            else:
                created += 1
                new_people.append({'person_key': k, 'first_name': first, 'last_name': last, 'linkedin_url': url or None,
                                   'company': company, 'title': r['Position'], 'location': r['current_location']})
                keys.add(k)
                by_name.setdefault(name_id(first, last), []).append({'person_key': k, 'company': company})
        # The CRM is kept current by its daily sync, so its firm, title, place and LinkedIn link win over
        # an older LinkedIn export. Run this after the network loads.
        old = by_key.get(k)
        if old:
            url_ok = bool(url and re.search(r'linkedin\.com/in/', url, re.I))
            new = {'company': company or old['company'], 'title': r['Position'] or old['title'],
                   'location': r['current_location'] or old['location'],
                   'linkedin_url': old['linkedin_url'] or (url if url_ok else None)}
            if any(new[f] != old[f] for f in new):
                updates[k] = {'person_key': k, **new}
        for col, kind in FACT_COLS:
            if r.get(col):
                facts.append({'person_key': k, 'kind': kind, 'value': r[col], 'detail': {}, 'source': 'crm', 'source_ref': 'crm'})
        for d in (r.get('crm_deals') or '').split('|'):
            if ':' in d:
                deal, status = d.rsplit(':', 1)
                facts.append({'person_key': k, 'kind': 'deal_status', 'value': status.strip(), 'detail': {'deal': deal.strip()},
                              'source': 'deal_tab', 'source_ref': deal.strip()})
    # one fact per person, kind, source and ref: the last one wins
    uniq = {}
    for f in facts:
        uniq[(f['person_key'], f['kind'], f['source'], f['source_ref'], f['value'])] = f
    facts = list(uniq.values())
    api.upsert('atlas_people', new_people, 'person_key')
    api.upsert('atlas_people', list(updates.values()), 'person_key')
    api.call('DELETE', 'atlas_facts?source=in.(crm,deal_tab)')
    for i in range(0, len(facts), 500):
        api.call('POST', 'atlas_facts', facts[i:i + 500], 'return=minimal')
    print(f'CRM: {len(rows)} rows; {by_url} joined by LinkedIn link, {matched} by name and firm, {created} new people; {len(updates)} people updated from the CRM; {len(facts)} facts')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--dry-run']
    api = Rest('--dry-run' in sys.argv)
    {'network': load_network, 'crm': load_crm}[args[0]](api, args[1])
