"""Turn SEC Form D quarterly data sets into FormDFiling-shaped JSON lines for pooled VC/other funds."""
import csv, glob, io, json, sys, zipfile
csv.field_size_limit(10**9)
KEEP = {'Venture Capital Fund', 'Other Investment Fund'}
def rows(z, name):
    n = [x for x in z.namelist() if x.upper().endswith('/' + name) or x.upper() == name][0]
    with z.open(n) as fh:
        yield from csv.DictReader(io.TextIOWrapper(fh, 'utf-8', errors='replace'), delimiter='\t', quoting=csv.QUOTE_NONE)
def num(v):
    try: return float(v)
    except: return None
def b(v): return {'true': True, 'false': False}.get((v or '').lower())
out = open(sys.argv[2], 'w')
total = 0
for path in sorted(glob.glob(sys.argv[1] + '/*.zip')):
    z = zipfile.ZipFile(path)
    off = {r['ACCESSIONNUMBER']: r for r in rows(z, 'OFFERING.TSV')
           if r.get('INDUSTRYGROUPTYPE') == 'Pooled Investment Fund' and r.get('INVESTMENTFUNDTYPE') in KEEP}
    if not off: continue
    sub = {r['ACCESSIONNUMBER']: r for r in rows(z, 'FORMDSUBMISSION.TSV') if r['ACCESSIONNUMBER'] in off}
    iss = {}
    for r in rows(z, 'ISSUERS.TSV'):
        if r['ACCESSIONNUMBER'] in off and (r.get('IS_PRIMARYISSUER_FLAG', 'YES').upper() in ('YES', 'TRUE', '1') or r['ACCESSIONNUMBER'] not in iss):
            iss[r['ACCESSIONNUMBER']] = r
    rel = {}
    for r in rows(z, 'RELATEDPERSONS.TSV'):
        a = r['ACCESSIONNUMBER']
        if a not in off: continue
        blank = lambda v: (v or '').strip() if (v or '').strip().lower() not in ('n/a', 'na', 'n.a.', '-', 'none', '.') else ''
        first, middle, last = blank(r.get('FIRSTNAME')), blank(r.get('MIDDLENAME')), blank(r.get('LASTNAME'))
        name = ' '.join(x for x in [first, middle, last] if x)
        if not name: continue
        rel.setdefault(a, []).append({'name': name, 'firstName': first or None, 'lastName': last or None,
            'isEntity': not first,
            'relationships': [x.strip() for x in (r.get('RELATIONSHIP_1') or '', r.get('RELATIONSHIP_2') or '', r.get('RELATIONSHIP_3') or '') if x.strip()],
            'clarification': r.get('RELATIONSHIPCLARIFICATION') or None, 'city': r.get('CITY') or None, 'state': r.get('STATEORCOUNTRY') or None})
    for a, o in off.items():
        s, i = sub.get(a), iss.get(a)
        if not s or not i: continue
        rec = {'accession': a, 'filedOn': s.get('FILING_DATE'), 'submissionType': s.get('SUBMISSIONTYPE'),
            'isAmendment': b(o.get('ISAMENDMENT')) or False, 'previousAccession': o.get('PREVIOUSACCESSIONNUMBER') or None,
            'cik': (i.get('CIK') or '').zfill(10), 'entityName': i.get('ENTITYNAME') or '', 'entityType': i.get('ENTITYTYPE') or None,
            'jurisdiction': i.get('JURISDICTIONOFINC') or None, 'yearOfInc': i.get('YEAROFINC_VALUE_ENTERED') or None,
            'yearOfIncBucket': None, 'previousNames': [x for x in (i.get('ISSUER_PREVIOUSNAME_1'), i.get('ISSUER_PREVIOUSNAME_2'), i.get('ISSUER_PREVIOUSNAME_3')) if x],
            'street': i.get('STREET1') or None, 'city': i.get('CITY') or None, 'stateOrCountry': i.get('STATEORCOUNTRY') or None,
            'stateOrCountryDescription': i.get('STATEORCOUNTRYDESCRIPTION') or None, 'zip': i.get('ZIPCODE') or None, 'phone': i.get('ISSUERPHONENUMBER') or None,
            'industryGroup': o.get('INDUSTRYGROUPTYPE'), 'investmentFundType': o.get('INVESTMENTFUNDTYPE'), 'is40Act': b(o.get('IS40ACT')),
            'aggregateNavRange': o.get('AGGREGATENETASSETVALUERANGE') or None,
            'exemptions': [x.strip() for x in (o.get('FEDERALEXEMPTIONS_ITEMS_LIST') or '').split(',') if x.strip()],
            'dateOfFirstSale': o.get('SALE_DATE') or None, 'firstSaleYetToOccur': b(o.get('YETTOOCCUR')) or False, 'moreThanOneYear': b(o.get('MORETHANONEYEAR')),
            'securities': [k for k in ('ISEQUITYTYPE', 'ISDEBTTYPE', 'ISPOOLEDINVESTMENTFUNDTYPE') if b(o.get(k))],
            'minimumInvestment': num(o.get('MINIMUMINVESTMENTACCEPTED')),
            'offeringAmount': num(o.get('TOTALOFFERINGAMOUNT')), 'offeringIndefinite': (o.get('TOTALOFFERINGAMOUNT') or '').lower() == 'indefinite',
            'amountSold': num(o.get('TOTALAMOUNTSOLD')), 'amountRemaining': num(o.get('TOTALREMAINING')),
            'hasNonAccredited': b(o.get('HASNONACCREDITEDINVESTORS')), 'nonAccreditedCount': num(o.get('NUMBERNONACCREDITEDINVESTORS')),
            'totalInvestors': num(o.get('TOTALNUMBERALREADYINVESTED')), 'salesCommissions': num(o.get('SALESCOMM_DOLLARAMOUNT')),
            'findersFees': num(o.get('FINDERSFEE_DOLLARAMOUNT')), 'relatedPersons': rel.get(a, []), 'salesRecipients': []}
        out.write(json.dumps(rec) + '\n'); total += 1
    print(path.split('/')[-1], len(off), file=sys.stderr)
print('total', total, file=sys.stderr)
