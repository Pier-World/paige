"""Convert the Pier Master GP / LP CRM Contacts tab (values JSON from the Sheets API) into an
Atlas list file. Keeps only what Atlas needs to score and explain: no email, phone, amounts or notes."""
import json, sys, re
src, dst = sys.argv[1:3]
vals = json.load(open(src))['values']
hdr, rows = vals[0], vals[1:]
ix = {h: i for i, h in enumerate(hdr)}
g = lambda r, k: (r[ix[k]].strip() if k in ix and ix[k] < len(r) and r[ix[k]] else '')
TEST = re.compile(r'\btest\b', re.I)
cols = ['First Name', 'Last Name', 'URL', 'Company', 'Position', 'current_location',
        'crm_relationship', 'crm_gplp', 'crm_type', 'crm_focus', 'crm_deals', 'crm_member', 'crm_owner', 'crm_vestera']
out = []
for r in rows:
    name = g(r, 'Name')
    if not name or name.startswith('(') or TEST.search(name):
        continue
    parts = name.split()
    first, last = parts[0], ' '.join(parts[1:])
    li = g(r, 'LinkedIn')
    url = li if re.match(r'https?://(www\.)?linkedin\.com/in/', li, re.I) else ''
    # "Name in URL" means the link was guessed from the name and not checked: keep it as a match key only if verified or plausible
    if g(r, 'LinkedIn Check') == 'Wrong? check':
        url = ''
    deals = '|'.join(d.strip() for d in g(r, 'Deals').split(';') if d.strip())
    out.append([first, last, url, g(r, 'Firm'), g(r, 'Title'), g(r, 'Location'),
                g(r, 'Relationship'), g(r, 'GP / LP'), g(r, 'Type'), g(r, 'Focus / Mandate'), deals,
                g(r, 'Pier Member'), g(r, 'Pier Owner'), g(r, 'Vestera GP Status')])
meta = {"owner": "Pier CRM", "label": "CRM", "kind": "list", "file": "Pier Master GP / LP CRM", "rows": len(out)}
with open(dst, 'w') as f:
    f.write('{"meta":' + json.dumps(meta) + ',\n"columns":' + json.dumps(cols) + ',\n"rows":[\n')
    f.write(',\n'.join(json.dumps(v, ensure_ascii=False) for v in out))
    f.write('\n]}\n')
print(len(out), 'rows')
