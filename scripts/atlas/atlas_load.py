"""Load Network Atlas data into Supabase (tables from migration 20261222000000_network_atlas.sql).

  python3 scripts/atlas/atlas_load.py network <file.json>     one teammate's network (convert.py format)
  python3 scripts/atlas/atlas_load.py crm <crm.json>          the CRM list file (crm_to_atlas.py format)
  python3 scripts/atlas/atlas_load.py facts <facts.json>       dated facts from meetings (see load_facts)
  python3 scripts/atlas/atlas_load.py funds <funds.json>       the Notion fund pipeline (see load_funds)
  python3 scripts/atlas/atlas_load.py traits <traits.json>     what an LP for one fund looks like (see load_traits)
  python3 scripts/atlas/atlas_load.py --dry-run ...           print counts, write nothing

Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. People are keyed by LinkedIn path; a CRM person
without a LinkedIn link joins an existing person by name plus firm (or a unique name with no firm on
either side), else becomes a new person keyed "first|last|firm". CRM facts are rewritten on every run
(source 'crm' and 'deal_tab'); other facts are left alone.
"""
import json, os, re, sys, unicodedata, urllib.error, urllib.parse, urllib.request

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
            sep = '' if table.endswith('&') else '?'
            req = urllib.request.Request(self.url + f'{table}{sep}select={select}&order={order}', headers=h)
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


def carried_from(row_names, before, people):
    """Match CRM people whose key changed since the last load to the key their deal history is under.

    A person's key changes when the CRM gains, loses or corrects their LinkedIn link. Returns {new key: old key}.
    row_names is {key: name_id} for this load's CRM rows, before is {(key, deal): status} from the last load, and
    people maps a key to its atlas_people row. The old key must no longer belong to any CRM row, the new key must have
    no history of its own, and the name must point to exactly one of each, so two people who share a name never
    inherit each other's deals."""
    had = {k for k, _ in before}
    old, new = {}, {}
    for k in had - set(row_names):
        p = people.get(k)
        n = name_id(p['first_name'], p['last_name']) if p else ''
        if n:
            old.setdefault(n, []).append(k)
    for k, n in row_names.items():
        if n and k not in had:
            new.setdefault(n, []).append(k)
    return {new[n][0]: ks[0] for n, ks in old.items() if len(ks) == 1 and len(new.get(n, [])) == 1}


def load_crm(api, path):
    meta, rows = rows_of(path)
    existing = api.get_all('atlas_people', 'person_key,first_name,last_name,company,title,location,linkedin_url')
    by_key = {p['person_key']: p for p in existing}
    keys = {p['person_key'] for p in existing}
    by_name = {}
    for p in existing:
        by_name.setdefault(name_id(p['first_name'], p['last_name']), []).append(p)
    new_people, updates, facts, matched, by_url, created = [], {}, [], 0, 0, 0
    row_names = {}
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
        row_names[k] = name_id(first, last)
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
    # deal-tab status changes since the last load become outcomes the scorecard grades Atlas on
    before = {}
    for f in api.get_all('atlas_facts?source=eq.deal_tab&', 'person_key,value,source_ref', 'id'):
        before[(f['person_key'], f['source_ref'])] = f['value']
    first_load = not before
    moved = carried_from(row_names, before, by_key)
    outcomes = []
    for f in facts:
        if f['source'] != 'deal_tab':
            continue
        k = f['person_key']
        old = before.get((moved.get(k, k), f['source_ref']))
        if old != f['value'] and not first_load:
            outcomes.append({'feature': 'network_atlas', 'subject_type': 'contact', 'subject_id': f['person_key'],
                             'context_id': f['source_ref'].strip().lower(), 'outcome': 'deal_status', 'value': f['value'],
                             'source': 'crm_sync', 'detail': {'from': old, 'deal': f['source_ref']}})
    api.upsert('atlas_people', new_people, 'person_key')
    api.upsert('atlas_people', list(updates.values()), 'person_key')
    api.call('DELETE', 'atlas_facts?source=in.(crm,deal_tab)')
    for i in range(0, len(facts), 500):
        api.call('POST', 'atlas_facts', facts[i:i + 500], 'return=minimal')
    if outcomes:
        api.call('POST', 'model_outcomes', outcomes, 'return=minimal')
    print(f'CRM: {len(outcomes)} deal status changes logged;' if not first_load else 'CRM: first load, no changes logged;', end=' ')
    print(f'{len(rows)} rows; {by_url} joined by LinkedIn link, {matched} by name and firm, {created} new people; {len(updates)} people updated from the CRM; {len(facts)} facts')
    for k, was in moved.items():
        print(f'  key changed: {was} is now {k}; deal history carried over, old entry left in atlas_people')


FACT_KINDS = {'interest', 'lp_position', 'check_size', 'passed', 'event', 'role_change', 'trait'}
# scored for every fund, so a fund's own list can't reuse them (atlas.html, LP match)
SHARED_TRAITS = {'invests_in_funds', 'check_size', 'decides', 'emerging_managers', 'layered_fees', 'ready_to_fund', 'warm_path', 'raising_now'}
TRAIT_LEVELS = {'confirmed', 'public', 'inferred', 'excluded'}


def fact_problem(it):
    """Why a fact can't be saved, or '' when it can. No source means no entry, and web facts need a link and a quote."""
    if it.get('kind') not in FACT_KINDS or not it.get('value') or not it.get('source_ref'):
        return 'missing kind, value or source_ref'
    if it.get('source') == 'li_profiler':
        return 'a guess from a profile is not a fact'
    if it.get('source') == 'web' and not (str(it['source_ref']).startswith('https://') and it.get('quote') and it.get('observed_on')):
        return 'a web fact needs an https link, a quote and a date'
    if it['kind'] == 'trait' and it.get('level') not in TRAIT_LEVELS:
        return 'a trait needs a level: ' + ', '.join(sorted(TRAIT_LEVELS))
    if it.get('source') == 'web' and it.get('level') == 'confirmed':
        return 'a web source is public evidence, not confirmed'
    return ''


def load_facts(api, path):
    """Add dated facts from meetings. The file is a JSON list of
    {"first","last","company","url"?,"kind","value","quote"?,"meeting"?,"source_ref","observed_on","source"?}.
    A 'trait' fact also carries "level" (confirmed, public, inferred, or excluded for a stated policy against it) and
    an optional "why"; its value is the trait's key.
    A fact joins a person by LinkedIn link, then by name plus firm; people we can't place are listed, not created."""
    items = json.load(open(path))
    existing = api.get_all('atlas_people', 'person_key,first_name,last_name,company,linkedin_url')
    keys = {p['person_key'] for p in existing}
    by_name = {}
    for p in existing:
        by_name.setdefault(name_id(p['first_name'], p['last_name']), []).append(p)
    rows, unplaced = {}, []
    for it in items:
        problem = fact_problem(it)
        if problem:
            unplaced.append((it.get('first', ''), it.get('last', ''), problem))
            continue
        k = person_key(it.get('url') or '', it.get('first', ''), it.get('last', ''), it.get('company', ''))
        if k not in keys:
            cands = by_name.get(name_id(it.get('first', ''), it.get('last', ''))) or []
            firm = [c for c in cands if same_firm(c['company'], it.get('company', ''))]
            hit = firm[0] if len(firm) == 1 else (cands[0] if len(cands) == 1 else None)
            if not hit:
                unplaced.append((it.get('first', ''), it.get('last', ''), 'not in Atlas'))
                continue
            k = hit['person_key']
        r = {'person_key': k, 'kind': it['kind'], 'value': str(it['value'])[:500],
             'detail': {x: it[x] for x in ('quote', 'meeting', 'level', 'why') if it.get(x)}, 'source': it.get('source', 'granola'),
             'source_ref': it['source_ref'], 'observed_on': it.get('observed_on')}
        rows[(k, r['kind'], r['source'], r['source_ref'], r['value'])] = r
    api.upsert('atlas_facts', list(rows.values()), 'person_key,kind,source,source_ref,value')
    print(f'Facts: {len(rows)} saved; {len(unplaced)} not placed')
    for u in unplaced:
        print('  not placed:', *u)


def load_funds(api, path):
    """Replace atlas_funds with the Notion fund pipeline. The file is a JSON list of
    {"name","focus","strategy":[...],"stage","target"(number, $M),"manager","url"}."""
    items = json.load(open(path))
    rows = {}
    for f in items:
        name = (f.get('name') or '').strip()[:120]
        if not name:
            continue
        t = f.get('target')
        rows[name] = {'name': name, 'focus': f.get('focus') or '', 'strategy': list(f.get('strategy') or []),
                      'stage': f.get('stage') or '', 'target': t if isinstance(t, (int, float)) else None,
                      'manager': f.get('manager') or '', 'notion_url': f.get('url') or ''}
    if not rows:
        raise SystemExit('No funds in the file; atlas_funds left as it was.')
    api.upsert('atlas_funds', list(rows.values()), 'name')
    gone = [f['name'] for f in api.get_all('atlas_funds', 'name', 'name') if f['name'] not in rows]
    for i in range(0, len(gone), 50):
        names = ','.join('"' + n.replace('"', '') + '"' for n in gone[i:i + 50])
        api.call('DELETE', 'atlas_funds?name=in.(' + urllib.parse.quote(names) + ')')
    print(f'Funds: {len(rows)} saved, {len(gone)} removed')


def load_traits(api, path):
    """Save what an LP for a fund should look like. The file is
    {"fund": "<pipeline name>", "traits": [{"key","label","points","terms":[...]}]}; it replaces that fund's list.
    Terms are plain phrases; one starting with "-" is a phrase to ignore. Atlas scales the points to 30."""
    d = json.load(open(path))
    fund = (d.get('fund') or '').strip()
    known = {f['name'] for f in api.get_all('atlas_funds', 'name', 'name')}
    if fund not in known:
        raise SystemExit(f'"{fund}" is not a fund in atlas_funds; use its exact pipeline name.')
    rows = [{'fund_name': fund, 'trait_key': t['key'], 'label': t['label'], 'points': t['points'],
             'terms': [x.strip() for x in t.get('terms') or [] if x.strip()], 'position': i} for i, t in enumerate(d.get('traits') or [])]
    if not rows or len({r['trait_key'] for r in rows}) != len(rows):
        raise SystemExit('Give at least one trait, each with its own key; nothing was changed.')
    taken = sorted(SHARED_TRAITS & {r['trait_key'] for r in rows})
    if taken:
        raise SystemExit('Every fund already scores ' + ', '.join(taken) + '; use another key. Nothing was changed.')
    api.upsert('atlas_fund_traits', rows, 'fund_name,trait_key')
    gone = ','.join(r['trait_key'] for r in rows)
    api.call('DELETE', 'atlas_fund_traits?fund_name=eq.' + urllib.parse.quote(fund, safe='') + f'&trait_key=not.in.({gone})')
    print(f'Traits: {len(rows)} saved for {fund}')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--dry-run']
    api = Rest('--dry-run' in sys.argv)
    {'network': load_network, 'crm': load_crm, 'facts': load_facts, 'funds': load_funds, 'traits': load_traits}[args[0]](api, args[1])
