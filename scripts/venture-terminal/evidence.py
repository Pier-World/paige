"""Collect public proof that a venture manager is real and raising: news, press releases, LinkedIn posts and pages.

  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... python3 evidence.py out/ [web_finds.json ...]

Reads build.py output (sources.json, funds.json) and Fund Radar's matched news, plus any number of web-finds
files (a JSON array of {"cik" or "firm_key", "url", "title", "publisher", "published_on", "event"} gathered by
searching the web for a fund's name). Writes out/evidence.json, one row per (firm_key, url), for load.py.

What counts as proof: a link someone outside the fund published or the manager posted in public. List entries
(Shai's sheet, FundMomentum) count only through the article or post they cite, never on their own.
"""
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

PRESS_WIRES = ('prnewswire.com', 'businesswire.com', 'globenewswire.com', 'accesswire.com', 'einpresswire.com', 'newswire.com')
EVENT_WORDS = [('final_close', r'final close|closes? (?:its )?(?:oversubscribed )?(?:fund|\$)|closed (?:its )?(?:debut|first|second|new)?\s*fund'),
               ('first_close', r'first close'),
               ('launch', r'launch|debut|unveil|introduc|new fund|raising|is raising'),
               ('raise', r'rais')]
URL = re.compile(r'https?://[^\s,;)\]]+')


def host(url):
    return re.sub(r'^www\.', '', urllib.parse.urlparse(url).netloc.lower())


def kind_of(url):
    h, path = host(url), urllib.parse.urlparse(url).path
    if h.endswith('linkedin.com'):
        return 'linkedin_post' if re.match(r'/(posts|feed/update|pulse)/', path) else 'linkedin_page'
    if h in ('x.com', 'twitter.com'):
        return 'x_post' if '/status/' in path else 'x_profile'
    if h.endswith(PRESS_WIRES):
        return 'press_release'
    return 'news'


def event_of(text):
    t = (text or '').lower()
    return next((e for e, pattern in EVENT_WORDS if re.search(pattern, t)), None)


def publisher_of(url):
    return host(url).split(':')[0]


def row(firm_key, url, *, title=None, publisher=None, published_on=None, event=None, amount_usd=None, found_via, fund_cik=None):
    url = url.strip().rstrip('.')
    return {'firm_key': firm_key, 'fund_cik': fund_cik, 'kind': kind_of(url), 'url': url, 'title': title,
            'publisher': publisher or publisher_of(url), 'published_on': published_on,
            'event': event or event_of(f'{title or ""} {url}'), 'amount_usd': amount_usd, 'found_via': found_via}


def from_sources(sources):
    for s in sources:
        p, key = s['payload'], s['firm_key']
        if s['source'] == 'emerging_manager_map':
            for field in ('linkedin_url', 'x_url'):
                if (p.get(field) or '').startswith('http'):
                    yield row(key, p[field], title=f"{s['name']} on {'LinkedIn' if field == 'linkedin_url' else 'X'}", found_via=s['source'])
        elif s['source'] == 'shai_sheet':
            announced = p.get('announced') or ''
            m = re.match(r'(\d{1,2})/(\d{1,2})/(\d{4})$', announced)
            published = f'{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}' if m else None
            amount = p.get('amount_m_usd', '').replace('$', '').replace(',', '')
            for url in URL.findall(p.get('notes') or ''):
                yield row(key, url, title=None, published_on=published, found_via=s['source'],
                          amount_usd=float(amount) * 1e6 if re.fullmatch(r'\d+(\.\d+)?', amount) else None)
        elif s['source'] == 'fundmomentum':
            close = p.get('close') or {}
            event = {'first': 'first_close', 'final': 'final_close'}.get(close.get('type'))
            amount = close['amount_m'] * 1e6 if close.get('amount_m') and close.get('currency') == 'USD' else None
            press = (p.get('sources') or {}).get('primary_press_release')
            if press:
                yield row(key, press, title=p['fund']['name'], published_on=close.get('reported_date'), event=event,
                          amount_usd=amount, found_via=s['source'])


def rest(path):
    base = (os.environ.get('SUPABASE_URL') or os.environ['VITE_SUPABASE_URL']).rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    rows, offset = [], 0
    while True:
        req = urllib.request.Request(f'{base}/rest/v1/{path}', headers={'apikey': key, 'Authorization': f'Bearer {key}',
                                                                        'Range': f'{offset}-{offset + 999}'})
        with urllib.request.urlopen(req, timeout=120) as res:
            page = json.load(res)
        rows += page
        if len(page) < 1000:
            return rows
        offset += 1000


def from_radar_news(firm_by_cik):
    cik_by_id = {f['id']: f['cik'] for f in rest('fund_radar_funds?select=id,cik&strategy=eq.venture')}
    for n in rest('fund_radar_news?select=url,title,source,published_at,amount_usd,event_type,fund_id&fund_id=not.is.null'):
        cik = cik_by_id.get(n['fund_id'])
        if cik in firm_by_cik:
            yield row(firm_by_cik[cik], n['url'], title=n['title'], publisher=n['source'],
                      published_on=(n['published_at'] or '')[:10] or None,
                      event=None if n['event_type'] == 'other' else n['event_type'], amount_usd=n['amount_usd'],
                      found_via='fund_radar_news', fund_cik=cik)


def from_web_finds(path, firm_by_cik, firms, aliases=None):
    aliases = aliases or {}
    for f in json.load(open(path)):
        key = f.get('firm_key') or firm_by_cik.get(f.get('cik'))
        key = aliases.get(key, key)  # a key since joined into its firm
        if key not in firms:
            print(f'  skipped, no manager for {f.get("cik") or f.get("firm_key")}: {f["url"]}', file=sys.stderr)
            continue
        yield row(key, f['url'], title=f.get('title'), publisher=f.get('publisher'), published_on=f.get('published_on'),
                  event=f.get('event'), amount_usd=f.get('amount_usd'), found_via='web_search', fund_cik=f.get('cik'))


def main(out_dir, *web_finds):
    out = Path(out_dir)
    firms = {f['firm_key'] for f in json.load(open(out / 'firms.json'))}
    firm_by_cik = {f['cik']: f['firm_key'] for f in json.load(open(out / 'funds.json'))}
    rows = [*from_sources(json.load(open(out / 'sources.json'))), *from_radar_news(firm_by_cik)]
    alias_file = out / 'firm_aliases.json'
    aliases = json.load(open(alias_file)) if alias_file.exists() else {}
    for path in web_finds:
        rows += from_web_finds(path, firm_by_cik, firms, aliases)
    # One row per manager and link; a richer row (title, date, fund) wins over a bare one.
    best = {}
    for r in rows:
        k = (r['firm_key'], r['url'])
        score = sum(v is not None for v in r.values())
        if k not in best or score > best[k][0]:
            best[k] = (score, r)
    evidence = [r for _, r in best.values()]
    json.dump(evidence, open(out / 'evidence.json', 'w'))
    counts = {}
    for r in evidence:
        counts[r['kind']] = counts.get(r['kind'], 0) + 1
    print(json.dumps({'rows': len(evidence), 'managers': len({r['firm_key'] for r in evidence}), 'by_kind': counts}))


if __name__ == '__main__':
    main(*sys.argv[1:])
