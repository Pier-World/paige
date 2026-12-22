"""Convert an LI Profiler export (.xlsx) or a plain LinkedIn connections export (.csv) into the atlas's network JSON format.
Pure format conversion: keeps the sheet's own column names and cell text; all
interpretation (normalising places, roles, dates) happens in the page so that
files added later from other teammates go through the same logic."""
import json, sys, datetime, csv
src, dst, owner, label, fname = sys.argv[1:6]
KEEP = ['First Name','Last Name','URL','Company','Position','Connected On','Connector',
 'industries','functional_expertise','management_seniority','current_location','warnings',
 'angel_investor_fit','angel_investor_reason','fund_lp_fit','fund_lp_reason',
 'lp_introducer_fit','lp_introducer_reason','operator_talent_fit','operator_talent_reason',
 'City','State','Country','Metropolitan','Venture Capitalist (value)','Venture Capitalist (reason)',
 'VC Stage (value)','VC Lead? (value)','VC Strategy (value)','VC Strategy (reason)']
def read_table(path):
    """Return (header, row iterator). LinkedIn's CSV export starts with a few lines of notes
    before the real header, so the header is the first row that names First Name or URL.
    Columns outside KEEP (such as Email Address) are dropped."""
    if path.lower().endswith('.csv'):
        with open(path, encoding='utf-8-sig', newline='') as f:
            table = list(csv.reader(f))
        start = next(i for i, r in enumerate(table) if any(c.strip() in ('First Name', 'URL') for c in r))
        return [h.strip() for h in table[start]], iter(table[start + 1:])
    import openpyxl
    ws = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    it = ws.iter_rows(values_only=True)
    return [str(h).strip() if h is not None else '' for h in next(it)], it
hdr, it = read_table(src)
idx = [hdr.index(k) for k in KEEP if k in hdr]
cols = [hdr[i] for i in idx]
def cell(v):
    if v is None: return ''
    if isinstance(v, (datetime.datetime, datetime.date)): return v.strftime('%Y-%m-%d')
    return str(v).strip()
rows = []
for r in it:
    vals = [cell(r[i]) if i < len(r) else '' for i in idx]
    if not any(vals): continue
    rows.append(vals)
meta = {"owner": owner, "label": label, "file": fname, "rows": len(rows)}
with open(dst, 'w') as f:
    f.write('{"meta":' + json.dumps(meta) + ',\n"columns":' + json.dumps(cols) + ',\n"rows":[\n')
    f.write(',\n'.join(json.dumps(v, ensure_ascii=False) for v in rows))
    f.write('\n]}\n')
print(len(rows), 'rows', len(cols), 'cols')
