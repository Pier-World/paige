"""Merge SEC Form D venture history with outside VC lists into Venture Terminal rows.

Inputs (paths as arguments, see README.md):
  venture_hist.json   output of classify_history.ts: one row per Form D venture issuer (CIK)
  emm.json            Emerging Manager Map public directory (array of vc_firms rows)
  shai.csv            Shai Goldman's "New VCs under $200M" sheet, tab "$200M fund data"
  fm.json             FundMomentum public closings feed items
  es.json             EverythingStartups new-funds free preview rows
  radar.json          optional: Fund Radar's live venture funds (fetch_radar.py); wins for a CIK in both
Outputs (to out_dir): firms.json, sources.json, funds.json, coverage.json

Firms are merged on a normalized name key. Each outside record is matched to an SEC manager first by
its exact cleaned name, then by the name without generic words (Capital, Ventures, Partners, VC),
then by its website's domain; a record that matches nothing becomes a firm of its own.
"""
import collections
import csv
import json
import re
import sys
from datetime import date
from pathlib import Path

import families
import timing

LEGAL = r'\b(l\.?\s?p\.?|llc|l\.?l\.?c\.?|ltd|limited|inc|incorporated|corp|corporation|co|company|plc|gmbh|sarl|s\.?a\.?r\.?l\.?|scsp|sca|bv|ag|pte|pty|the|and|&)\b'
ROLE = (r'\b(gp|general partners?|management|manager|managers|managing member|mgmt|advisors?|advisers?|associates|holdings?|group|'
        r'fund|funds|series|founders?|opportunit(y|ies)|parallel|feeder|offshore|onshore|annex|co[- ]?invest(ment)?s?|spv|vehicle|'
        r'entrepreneurs?|affiliates?|investors?)\b')
GENERIC = r'\b(capital|ventures?|venture partners|partners?|vc|investments?|equity|labs?|collective|fund)\b'
ROMAN = r'\b(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii|xiii|xiv|xv|xvi|xvii|xviii|xix|xx)\b'


def clean(s):
    s = (s or '').lower().replace('’', "'").replace('\xa0', ' ')
    s = re.sub(r'\(.*?\)', ' ', s)
    return re.sub(r"[^a-z0-9&' ]", ' ', s)


def squash(s):
    return re.sub(r'\s+', ' ', s).replace("'", '').strip()


def strict_key(s):
    s = clean(s)
    for pattern in (LEGAL, ROLE, ROMAN):
        s = re.sub(pattern, ' ', s)
    # Numbers are fund numbers or years, except a leading number that is the brand ("645 Ventures", "1517 Fund")
    # Share-class letters ("Fund I-A", "V-B") are not part of the name, unless the name is only letters ("A B C")
    without_letters = squash(re.sub(r"\b[a-z]\b", ' ', s))
    s = without_letters if without_letters else squash(s)
    head, _, rest = s.partition(' ')
    return squash(head + ' ' + re.sub(r'\b\d+\b', ' ', rest)) if head.isdigit() else squash(re.sub(r'\b\d+\b', ' ', s))


def loose_key(s):
    return squash(re.sub(GENERIC, ' ', strict_key(s)))


def brand_key(s):
    """The name without legal, numbering and GP-entity words, keeping words like 'Founders' and 'Fund'."""
    s = clean(s)
    for pattern in (LEGAL, families.ADMIN, ROMAN, r'\b\d+\b', r'\b[a-z]\b'):
        s = re.sub(pattern, ' ', s)
    return squash(s)


def brand_words(name):
    """Distinctive words of a name, for telling whether two names share one."""
    return set(squash(re.sub(GENERIC, ' ', brand_key(name))).split())


def firm_key(name):
    """The merge key: the name without generic words, unless that leaves too little to be distinctive."""
    lk = loose_key(name)
    return lk if len(lk.replace(' ', '')) >= 3 else (strict_key(name) or brand_key(name) or clean(name).strip())


def display_brand(name):
    """'The Founders Fund IV Management, LLC' -> 'Founders Fund': the name as written, minus legal and GP words."""
    words = [w for w in re.split(r'\s+', re.sub(r'\(.*?\)|,|\.(?=\s|$)|-(?=[A-Za-z0-9]{1,2}\b)', ' ', name or '')) if w]
    # A leading number is the brand ('500 Startups', '8090 Industries'); later numbers are fund numbers or years.
    # Abbreviations other than legal forms stay ('U.S.'), so they are not mistaken for a gap between words.
    abbreviation = lambda w: re.fullmatch(r'([A-Za-z]\.)+[A-Za-z]?', w) and not re.fullmatch(LEGAL, clean(w).strip())
    keep = [w for i, w in enumerate(words) if brand_key(w) or (i == 0 and w.isdigit()) or abbreviation(w)]
    return title(' '.join(keep)) if keep else None


def domain_stem(url):
    m = re.match(r'^(?:https?://)?(?:www\.)?([a-z0-9-]+)\.', (url or '').lower().strip())
    if not m:
        return None
    return re.sub(GENERIC, '', m.group(1).replace('-', ' ')).replace(' ', '') or None


def title(s):
    if not s or s != s.upper():
        return s
    t = re.sub(r"\b([a-z])([a-z']*)", lambda m: m.group(1).upper() + m.group(2), s.lower())
    return re.sub(r'\b(Lp|Llc|Gp|Ltd|Vc|Ai|Us|Ii|Iii|Iv|Vi|Vii|Viii|Ix)\b', lambda m: m.group(0).upper(), t)


def joined_name(rs):
    """A name for a firm joined from several names: the words its fund and GP names share ('Sequoia Capital' from
    'Sequoia Capital China Growth' and 'Sequoia Capital U.S. Venture'), carried on through the generic words that at
    least a quarter of those names continue with ('Red Swan' + 'Ventures'). None when there are no names."""
    brands = collections.Counter(b for r in rs for n in (r.get('family_name') or r['name'], r.get('manager_firm'))
                                 for b in [display_brand(n)] if b)
    if not brands:
        return None
    top = brands.most_common(1)[0][0]
    shared = families.common_name(list(brands.elements()), firm_key(top) or top.lower())
    if not shared:
        return top
    n = len(shared.split())
    following = [b.split()[:n] for b in brands.elements()]
    tails = collections.Counter()
    for b in brands.elements():
        words = b.split()
        if [w.lower() for w in words[:n]] != [w.lower() for w in shared.split()]:
            continue
        tail = []
        for w in words[n:]:
            if not re.fullmatch(GENERIC, w.lower()):
                break
            tail.append(w)
            tails[' '.join(tail)] += 1
    enough = [t for t, c in tails.items() if c * 4 >= len(following)]
    return f"{shared} {max(enough, key=lambda t: (len(t.split()), tails[t]))}" if enough else shared


def num(v):
    try:
        f = float(str(v).replace('$', '').replace(',', '').strip())
        return f if f == f else None
    except (TypeError, ValueError):
        return None


def none_if_blank(v):
    v = (v or '').strip() if isinstance(v, str) else v
    return None if v in ('', 'None', 'null', None) else v


def split_list(v):
    v = none_if_blank(v)
    if not v:
        return []
    if isinstance(v, list):
        return [x for x in v if x]
    if v.startswith('['):
        return [x.strip(" '\"") for x in v.strip('[]').split(',') if x.strip(" '\"")]
    return [x.strip() for x in re.split(r'[;|]', v) if x.strip()]


# ----------------------------------------------------------------------------- SEC Form D firms

def sec_firms(hist):
    funds = [r for r in hist if r['is_tracked'] and r.get('vehicle_role') != 'spv']
    by_key = collections.defaultdict(list)
    for r in funds:
        r['firm_key'] = firm_key(r.get('manager_firm') or r.get('family_name') or r['name'])
        by_key[r['firm_key']].append(r)
    # One manager filing under several names (programs, GP entities) becomes one firm.
    family_of, joins = families.families(by_key, brand_words)
    joined = collections.defaultdict(list)
    joined_keys = collections.Counter(family_of.values())
    for key, rs in by_key.items():
        for r in rs:
            r['firm_key'] = family_of[key]
        joined[family_of[key]].extend(rs)
    by_key = joined
    firms = {}
    for key, rs in by_key.items():
        rs.sort(key=lambda r: r.get('latest_filed_on') or '')
        latest = rs[-1]
        family_names = collections.Counter(r.get('family_name') or r['name'] for r in rs)
        firms[key] = {
            'firm_key': key,
            'name': (joined_keys[key] > 1 and joined_name(rs)) or title(family_names.most_common(1)[0][0]),
            'hq_city': title(latest.get('city')),
            'hq_state': latest.get('state_or_country') if re.fullmatch(r'[A-Z]{2}', latest.get('state_or_country') or '') else None,
            'hq_country': 'United States' if re.fullmatch(r'[A-Z]{2}', latest.get('state_or_country') or '') and not re.search(r'\d', latest.get('state_or_country') or '') else latest.get('state_or_country_description'),
            'latest_fund_name': title(latest['name']),
            'latest_fund_size_usd': None if latest.get('offering_indefinite') else latest.get('offering_amount'),
            'latest_fund_vintage': int(latest['first_filed_on'][:4]) if latest.get('first_filed_on') else None,
            'fund_count': len({r['program_key'] for r in rs}),
            'sources': ['sec_form_d'],
            'sec_ciks': sorted({r['cik'] for r in rs}),
            'first_fund_filed_on': min((r['first_filed_on'] for r in rs if r.get('first_filed_on')), default=None),
            'latest_fund_filed_on': max((r['latest_filed_on'] for r in rs if r.get('latest_filed_on')), default=None),
        }
    return firms, funds, {k: v for k, v in family_of.items() if k != v}, joins


def match_index(funds):
    strict, loose, compact = (collections.defaultdict(set) for _ in range(3))
    for r in funds:
        for name in {r.get('manager_firm') or '', r.get('family_name') or '', r['name']}:
            if not name:
                continue
            sk, lk = strict_key(name), loose_key(name)
            if sk:
                strict[sk].add(r['firm_key'])
            if len(lk) >= 3:
                loose[lk].add(r['firm_key'])
                compact[lk.replace(' ', '')].add(r['firm_key'])
    return strict, loose, compact


def best(keys, firms):
    """Several SEC firms can share a name; prefer the one with the most funds."""
    return max(keys, key=lambda k: (firms[k]['fund_count'], k)) if keys else None


def match(name, website, idx, firms):
    strict, loose, compact = idx
    sk, lk = strict_key(name), loose_key(name)
    if sk and sk in strict:
        return 'strict', best(strict[sk], firms)
    if len(lk) >= 3 and lk in loose:
        return 'loose', best(loose[lk], firms)
    if len(lk) >= 5 and lk.replace(' ', '') in compact:
        return 'loose', best(compact[lk.replace(' ', '')], firms)
    stem = domain_stem(website)
    if stem and len(stem) >= 4 and stem in compact:
        return 'website', best(compact[stem], firms)
    return None, None


# ----------------------------------------------------------------------------- outside sources

def emm_records(path):
    for f in json.load(open(path)):
        yield {
            'source': 'emerging_manager_map', 'source_key': str(f['id']), 'name': f['firm_name'],
            'source_url': f"https://www.emergingmanagermap.com/directory#{f.get('slug') or f['id']}",
            'website': none_if_blank(f.get('website')), 'payload': f,
            'fields': {
                'website': none_if_blank(f.get('website')), 'linkedin_url': none_if_blank(f.get('linkedin_url')),
                'hq_city': none_if_blank(f.get('hq_city')), 'hq_state': none_if_blank(f.get('hq_state')),
                'hq_country': none_if_blank(f.get('hq_country')), 'founded_year': num(f.get('founded_year')),
                'aum_usd': num(f.get('aum_usd')), 'latest_fund_name': none_if_blank(f.get('latest_fund_name')),
                'latest_fund_size_usd': num(f.get('latest_fund_size_usd')), 'latest_fund_vintage': num(f.get('latest_fund_vintage')),
                'stages': split_list(f.get('stages')), 'sectors': split_list(f.get('categories')) or split_list(f.get('sector_focus')),
                'check_min_usd': num(f.get('check_size_min_usd')), 'check_max_usd': num(f.get('check_size_max_usd')),
                'lead_follow': none_if_blank(f.get('lead_follow')),
                'solo_gp': {'True': True, 'False': False}.get(str(f.get('solo_gp'))),
                'partners': split_list(f.get('partners')), 'about': none_if_blank(f.get('about')),
                'listed_active': str(f.get('status') or '').strip().lower() == 'active',
            },
        }


def shai_records(path):
    rows = list(csv.reader(open(path, encoding='utf-8')))
    for r in rows[1:]:
        if len(r) < 7 or not r[1].strip():
            continue
        name, amount, announced, year, fund_no, location, notes = (x.strip() for x in r[1:8])
        yield {
            'source': 'shai_sheet', 'source_key': f'{name}|{fund_no}|{year}', 'name': name, 'website': None,
            'source_url': 'https://docs.google.com/spreadsheets/d/1ebGZ6-ivf_3woBGC4Kz_3217DhjGsefoRu_5iP3nuFQ',
            'payload': dict(zip(['fund_name', 'amount_m_usd', 'announced', 'year', 'fund_number', 'location', 'notes'], [name, amount, announced, year, fund_no, location, notes])),
            'fields': {
                'latest_fund_name': f'{name} {fund_no}'.strip() if fund_no else name,
                'latest_fund_size_usd': num(amount) * 1e6 if num(amount) else None,
                'latest_fund_vintage': num(year),
                'hq_city': location.split(',')[0].strip() or None,
            },
        }


def fm_records(path):
    for item in json.load(open(path)):
        fm = item['_fund_momentum']
        fund, close = fm['fund'], fm.get('close') or {}
        yield {
            'source': 'fundmomentum', 'source_key': fund['slug'], 'name': fund['name'], 'website': None,
            'source_url': fund['url'], 'payload': fm,
            'fields': {
                'hq_country': fund.get('country'), 'stages': [fund['stage']] if fund.get('stage') else [],
                'latest_fund_name': fund['name'],
                'latest_fund_size_usd': close['amount_m'] * 1e6 if close.get('amount_m') and close.get('currency') == 'USD' else None,
                'latest_fund_vintage': int(close['reported_date'][:4]) if close.get('reported_date') else None,
            },
        }


def es_records(path):
    for r in json.load(open(path)):
        focus = [f for f in r.get('focus', []) if not f.startswith('<')]
        m = re.match(r'(\d{1,2})/(\d{4})', r.get('announced') or '')
        size = num((r.get('size') or '').replace('M', ''))
        yield {
            'source': 'everythingstartups', 'source_key': f"{r['name']}|{r.get('announced')}", 'name': r['name'], 'website': None,
            'source_url': 'https://www.everythingstartups.com/new-vc-funds', 'payload': {**r, 'focus': focus},
            'fields': {
                'sectors': focus, 'latest_fund_size_usd': size * 1e6 if size and (r.get('size') or '').endswith('M') else None,
                'latest_fund_vintage': int(m.group(2)) if m else None,
            },
        }


US_NAMES = {'united states', 'usa', 'us', 'u s', 'united states of america'}
COUNTRY_ALIASES = {'uk': 'united kingdom', 'england': 'united kingdom', 'great britain': 'united kingdom', 'uae': 'united arab emirates'}
# Fund domiciles: a Form D issuer registered here says little about where the manager sits.
DOMICILES = {'cayman islands', 'luxembourg', 'guernsey', 'jersey', 'virgin islands british', 'bermuda', 'ireland', 'mauritius', 'delaware'}
REGIONS = {'europe', 'global', 'worldwide', 'emea', 'asia', 'latam', 'latin america', 'africa', 'middle east'}


def country(c):
    c = re.sub(r'\s+', ' ', clean(c)).strip()
    if c.endswith(' canada'):  # Form D writes provinces as "Ontario, Canada"
        c = 'canada'
    return COUNTRY_ALIASES.get(c, c)


def display_country(c):
    """One spelling per country so filters work: "USA" and "US" become "United States", "UK" becomes "United Kingdom"."""
    if not c:
        return None
    key = country(c)
    if key in US_NAMES:
        return 'United States'
    if key in REGIONS:
        return c.strip()
    return ' '.join(w.capitalize() if w not in ('and', 'of', 'the') else w for w in key.split())


def same_geography(a, b):
    """Unknown on either side is compatible; US never meets non-US; two named countries must agree, unless one is a fund domicile."""
    if not a or not b:
        return True
    a, b = country(a), country(b)
    if a in US_NAMES or b in US_NAMES:
        return (a in US_NAMES) == (b in US_NAMES) or (a in DOMICILES or b in DOMICILES)
    if a in DOMICILES or b in DOMICILES or a in REGIONS or b in REGIONS:
        return True
    return a == b


# Richer, curated sources win when two disagree on a field.
SOURCE_RANK = {'emerging_manager_map': 0, 'fundmomentum': 1, 'shai_sheet': 2, 'everythingstartups': 3, 'sec_form_d': 4}


LOCATION = ('hq_city', 'hq_state', 'hq_country')


def merge(firm, fields, source):
    ranks = firm.setdefault('_rank', {})
    # City, state and country come from one source together, so a city is never paired with another source's state.
    if any(fields.get(k) for k in LOCATION):
        if 'location' not in ranks or SOURCE_RANK[source] < ranks['location'] or not any(firm.get(k) for k in LOCATION):
            for k in LOCATION:
                firm[k] = fields.get(k)
            ranks['location'] = SOURCE_RANK[source]
    for k, v in fields.items():
        if k in LOCATION:
            continue
        if v in (None, [], ''):
            continue
        if k in ('founded_year', 'latest_fund_vintage') and v is not None:
            v = int(v)
        if k not in ranks or SOURCE_RANK[source] < ranks[k] or firm.get(k) in (None, []):
            firm[k] = v
            ranks[k] = SOURCE_RANK[source]


def combine_history(hist, radar):
    """Form D data sets plus Fund Radar's live rows; Fund Radar is newer, so its row wins for a CIK in both."""
    by_cik = {r['cik']: r for r in hist}
    by_cik.update({r['cik']: r for r in radar})
    return list(by_cik.values())


TIMING_EMPTY = {'raise_dates': [], 'last_raise_on': None, 'typical_gap_months': None, 'next_raise_from': None,
                'next_raise_to': None, 'next_raise_basis': None}
LATEST_TRACKED = ('latest_fund_cik', 'latest_fund_number', 'latest_fund_amount_sold_usd', 'latest_fund_investors',
                  'latest_fund_open_ended', 'latest_fund_last_filing_on')


def apply_timing(firm, prediction, funds):
    """Raise timing, and the latest fund taken from whichever source saw the newest raise.

    Curated lists win most fields (see SOURCE_RANK), but the latest fund must be the newest one: a list can
    describe a 2022 fund while filings already show the 2026 one."""
    firm.update(prediction or TIMING_EMPTY)
    firm['last_raise_on'] = firm['raise_dates'][-1] if firm['raise_dates'] else None
    firm.update({k: None for k in LATEST_TRACKED})
    latest = timing.latest_fund(funds)
    if not latest or (prediction and prediction['next_raise_basis'] in ('list_reported', 'list_only')):
        return
    firm.update({
        'latest_fund_name': title(latest['name']),
        'latest_fund_size_usd': None if latest.get('offering_indefinite') else latest.get('offering_amount'),
        'latest_fund_vintage': int(timing.fund_start(latest)[:4]),
        'latest_fund_cik': latest['cik'],
        'latest_fund_number': latest.get('fund_number'),
        'latest_fund_amount_sold_usd': latest.get('amount_sold'),
        'latest_fund_investors': int(latest['total_investors']) if latest.get('total_investors') is not None else None,
        'latest_fund_open_ended': bool(latest.get('offering_indefinite')),
        'latest_fund_last_filing_on': latest.get('latest_filed_on'),
    })


def main(hist_path, emm, shai, fm, es, out_dir, radar_path=None):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    hist = combine_history(json.load(open(hist_path)), json.load(open(radar_path)) if radar_path else [])
    firms, funds, aliases, joins = sec_firms(hist)
    for f in firms.values():
        f['_rank'] = {k: SOURCE_RANK['sec_form_d'] for k, v in f.items() if v not in (None, [])}
        f['_rank']['location'] = SOURCE_RANK['sec_form_d']
    idx = match_index(funds)

    sources, coverage = [], collections.defaultdict(collections.Counter)
    for gen, path in ((emm_records, emm), (fm_records, fm), (shai_records, shai), (es_records, es)):
        for rec in gen(path):
            how, key = match(rec['name'], rec['website'], idx, firms)
            if key and not same_geography(rec['fields'].get('hq_country'), firms[key].get('hq_country')):
                how, key = None, None  # same name, different country: a different firm
            if not key:
                key = firm_key(rec['name'])
                if key in firms and not same_geography(rec['fields'].get('hq_country'), firms[key].get('hq_country')):
                    key = f"{key} {country(rec['fields'].get('hq_country'))}"  # same short name, another country's firm
                how = 'merged' if key in firms else 'new'
                firms.setdefault(key, {'firm_key': key, 'name': rec['name'].strip(), 'sources': [], 'sec_ciks': [], '_rank': {}})
            firm = firms[key]
            if rec['source'] not in firm['sources']:
                firm['sources'].append(rec['source'])
            if rec['source'] == 'emerging_manager_map':
                firm['name'] = rec['name'].strip()  # the brand name, not the GP entity
            merge(firm, rec['fields'], rec['source'])
            coverage[rec['source']]['in_sec' if how in ('strict', 'loose', 'website') else 'not_in_sec'] += 1
            sources.append({'source': rec['source'], 'source_key': rec['source_key'][:300], 'firm_key': key, 'name': rec['name'],
                            'source_url': rec['source_url'], 'match_method': how, 'payload': rec['payload']})

    columns = ['firm_key', 'name', 'website', 'linkedin_url', 'hq_city', 'hq_state', 'hq_country', 'founded_year', 'aum_usd',
               'latest_fund_name', 'latest_fund_size_usd', 'latest_fund_vintage', 'fund_count', 'stages', 'sectors', 'check_min_usd',
               'check_max_usd', 'lead_follow', 'solo_gp', 'partners', 'about', 'sources', 'sec_ciks', 'first_fund_filed_on',
               'latest_fund_filed_on', 'listed_active']
    defaults = {'stages': [], 'sectors': [], 'partners': [], 'sources': [], 'sec_ciks': [], 'listed_active': False}
    firm_rows = [{c: f.get(c, defaults.get(c)) for c in columns} for f in firms.values()]
    for f in firm_rows:
        f['hq_country'] = display_country(f['hq_country'])
    # Raise timing: from tracked funds where we have them, else the year a list gives for the latest fund.
    funds_by_firm = collections.defaultdict(list)
    for r in funds:
        funds_by_firm[r['firm_key']].append(r)
    # A list gives a year (vintage) for the latest fund; mid-year is the least-wrong single date for it.
    reported = {k: date(int(f['latest_fund_vintage']), 7, 1) for k, f in firms.items()
                if f.get('latest_fund_vintage') and f['_rank'].get('latest_fund_vintage') != SOURCE_RANK['sec_form_d']}
    predictions, fit = timing.model(funds_by_firm, reported)
    for f in firm_rows:
        apply_timing(f, predictions.get(f['firm_key']), funds_by_firm.get(f['firm_key'], []))

    fund_cols = ['cik', 'firm_key', 'program_key', 'name', 'family_name', 'fund_number', 'manager_firm', 'managers', 'city',
                 'state_or_country', 'state_or_country_description', 'form_d_fund_type', 'offering_amount', 'offering_indefinite',
                 'amount_sold', 'total_investors', 'minimum_investment', 'date_of_first_sale', 'first_filed_on', 'latest_filed_on',
                 'filings', 'vehicle_role', 'tags', 'is_tracked', 'exclusion_reason']
    fund_rows = []
    for r in funds:
        row = {c: r.get(c) for c in fund_cols}
        row['total_investors'] = int(r['total_investors']) if r.get('total_investors') is not None else None
        row['managers'] = r.get('managers') or []
        row['tags'] = r.get('tags') or []
        row['offering_indefinite'] = bool(r.get('offering_indefinite'))
        fund_rows.append(row)

    json.dump(firm_rows, open(out / 'firms.json', 'w'))
    # A list can repeat a row (same firm, fund and year): keep one record per source key.
    sources = list({(r['source'], r['source_key']): r for r in sources}.values())
    json.dump(sources, open(out / 'sources.json', 'w'))
    json.dump(fund_rows, open(out / 'funds.json', 'w'))
    # Old key -> joined key, so proof gathered under an old key (web finds) still lands on the firm.
    json.dump(aliases, open(out / 'firm_aliases.json', 'w'), indent=0, sort_keys=True)
    json.dump([{'rule': rule, 'a': a, 'b': b} for rule, a, b in joins], open(out / 'firm_joins.json', 'w'), indent=0)
    summary = {
        'firms': len(firm_rows),
        'firms_by_source_count': dict(collections.Counter(len(f['sources']) for f in firm_rows)),
        'firms_only_outside_sec': sum(1 for f in firm_rows if 'sec_form_d' not in f['sources']),
        'sec_funds': len(fund_rows),
        'firm_keys_joined': len(aliases),
        'coverage': {k: dict(v) for k, v in coverage.items()},
        'raise_timing': {'managers_with_estimate': sum(1 for f in firm_rows if f['next_raise_from']), **fit},
    }
    json.dump(summary, open(out / 'coverage.json', 'w'), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == '__main__':
    main(*sys.argv[1:8])
