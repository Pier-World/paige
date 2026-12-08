import { assert, assertEquals, assertMatch } from 'jsr:@std/assert@1';
import { parseFormD, tidyName } from '../lib/formd.ts';
import { classify, looksLikeSpvName, normalizeKey, parseFundName, romanToInt } from '../lib/classify.ts';
import { extractAmount, isFundAnnouncement, matchFamily, parseRss, eventTypeOf } from '../lib/news.ts';
import { formatUsd, placeLabel, sizeLabel, slackDigest } from '../lib/alerts.ts';
import type { FormDFiling } from '../lib/formd.ts';
import { SecClient } from '../lib/sec.ts';

const fixture = (name: string) => Deno.readTextFileSync(new URL(`./fixtures/${name}`, import.meta.url));

Deno.test('parseFormD reads issuer, offering, people and sales comp', () => {
  const f = parseFormD(fixture('venture-fund.xml'));
  assertEquals(f.cik, '0002109004');
  assertEquals(f.entityName, 'Northwind Ventures Fund III, L.P.');
  assertEquals(f.submissionType, 'D');
  assertEquals(f.isAmendment, false);
  assertEquals(f.city, 'San Francisco');
  assertEquals(f.stateOrCountry, 'CA');
  assertEquals(f.street, '100 MAIN STREET, SUITE 400');
  assertEquals(f.industryGroup, 'Pooled Investment Fund');
  assertEquals(f.investmentFundType, 'Venture Capital Fund');
  assertEquals(f.is40Act, false);
  assertEquals(f.offeringAmount, 150_000_000);
  assertEquals(f.amountSold, 42_500_000);
  assertEquals(f.amountRemaining, 107_500_000);
  assertEquals(f.offeringIndefinite, false);
  assertEquals(f.minimumInvestment, 250_000);
  assertEquals(f.totalInvestors, 37);
  assertEquals(f.dateOfFirstSale, '2026-11-20');
  assertEquals(f.yearOfIncBucket, 'withinFiveYears');
  assertEquals(f.previousNames, []);
  assertEquals(f.exemptions, ['06b', '3C', '3C.1']);
  assertEquals(f.relatedPersons.length, 3);
  assertEquals(f.relatedPersons[0], {
    name: 'Northwind Ventures GP III, LLC',
    firstName: null,
    lastName: 'Northwind Ventures GP III, LLC',
    isEntity: true,
    relationships: ['Promoter'],
    clarification: 'General Partner of the Issuer',
    city: 'San Francisco',
    state: 'CA',
  });
  assertEquals(f.relatedPersons[1].name, 'Jane Q Doe');
  assertEquals(f.relatedPersons[1].relationships, ['Executive Officer', 'Director']);
  assertEquals(f.salesRecipients, [{ name: 'Acme Placement LLC', crd: '123456', broker: 'None', states: ['CA', 'NY'] }]);
  assertEquals(f.signers[0].name, 'Jane Q. Doe');
});

Deno.test('parseFormD handles indefinite offerings, amendments and yet-to-occur first sale', () => {
  const xml = fixture('venture-fund.xml')
    .replace('<submissionType>D</submissionType>', '<submissionType>D/A</submissionType>')
    .replace('<isAmendment>false</isAmendment>', '<isAmendment>true</isAmendment><previousAccessionNumber>0002109004-26-000001</previousAccessionNumber>')
    .replace('<totalOfferingAmount>150000000</totalOfferingAmount>', '<totalOfferingAmount>Indefinite</totalOfferingAmount>')
    .replace('<totalRemaining>107500000</totalRemaining>', '<totalRemaining>Indefinite</totalRemaining>')
    .replace('<dateOfFirstSale><value>2026-11-20</value></dateOfFirstSale>', '<dateOfFirstSale><yetToOccur>true</yetToOccur></dateOfFirstSale>');
  const f = parseFormD(xml);
  assertEquals(f.isAmendment, true);
  assertEquals(f.previousAccession, '0002109004-26-000001');
  assertEquals(f.offeringIndefinite, true);
  assertEquals(f.offeringAmount, null);
  assertEquals(f.amountRemaining, null);
  assertEquals(f.firstSaleYetToOccur, true);
  assertEquals(f.dateOfFirstSale, null);
});

Deno.test('tidyName only re-cases ALL CAPS names', () => {
  assertEquals(tidyName('ACME CAPITAL PARTNERS II, LLC'), 'Acme Capital Partners II, LLC');
  assertEquals(tidyName('a16z Perennial Fund'), 'a16z Perennial Fund');
});

Deno.test('romanToInt', () => {
  assertEquals(romanToInt('XVI'), 16);
  assertEquals(romanToInt('IV'), 4);
  assertEquals(romanToInt('MIX'), null);
});

Deno.test('parseFundName extracts family and fund number', () => {
  assertEquals(parseFundName('Franklin Park Venture Capital Fund XVI, L.P.').familyName, 'Franklin Park Venture Capital');
  assertEquals(parseFundName('Franklin Park Venture Capital Fund XVI, L.P.').fundNumber, 16);
  const a = parseFundName('22C Capital III-A Plus, L.P.');
  assertEquals([a.familyName, a.fundNumber], ['22C Capital', 3]);
  const b = parseFundName('Five Arrows Principal Investments V (USD) SCSp');
  assertEquals([b.familyName, b.fundNumber], ['Five Arrows Principal Investments', 5]);
  const c = parseFundName('Goose Pond Hedge LP');
  assertEquals([c.familyName, c.fundNumber], ['Goose Pond Hedge', null]);
  const d = parseFundName('Darmen Debt Fund I LP');
  assertEquals([d.familyName, d.fundNumber], ['Darmen Debt', 1]);
});

Deno.test('related persons: placeholders and split entity names', () => {
  const xml = fixture('venture-fund.xml')
    .replace('<firstName>N/A</firstName>', '<firstName>null</firstName>')
    .replace('<firstName>John</firstName><lastName>Smith</lastName>', '<firstName>Lotus</firstName><lastName>Capital Group, LLC</lastName>');
  const f = parseFormD(xml);
  assertEquals(f.relatedPersons[0].isEntity, true);
  assertEquals(f.relatedPersons[0].name, 'Northwind Ventures GP III, LLC');
  assertEquals(f.relatedPersons[2], { ...f.relatedPersons[2], name: 'Lotus Capital Group, LLC', isEntity: true, firstName: null });
  assertEquals(classify(f).managers, ['Jane Q Doe']);
});

Deno.test('onshore and offshore feeders share a program key', () => {
  const base = parseFormD(fixture('venture-fund.xml'));
  const key = (n: string) => classify({ ...base, entityName: n }).programKey;
  assertEquals(key('Harvey Capital Offshore Fund, Ltd.'), key('Harvey Capital Onshore Fund, L.P.'));
  assertEquals(key('Brevan Howard PT Fund, L.P.'), key('Brevan Howard PT Fund Ltd'));
  assertEquals(key('Global Moat Fund, LP'), key('Global Moat Offshore Fund, LP'));
});

Deno.test('parallel vehicles share a program key', () => {
  const base = parseFormD(fixture('venture-fund.xml'));
  const keys = ['22C Capital III, L.P.', '22C Capital III-A, L.P.', '22C Capital III Plus, L.P.', '22C Capital III-A Plus, L.P.'].map(
    (n) => classify({ ...base, entityName: n }).programKey,
  );
  assertEquals(new Set(keys).size, 1);
  assertEquals(classify({ ...base, entityName: '22C Capital III-A Plus, L.P.' }).vehicleRole, 'parallel');
  assertEquals(classify({ ...base, entityName: '22C Capital III, L.P.' }).vehicleRole, 'main');
});

const withFund = (over: Partial<FormDFiling>): FormDFiling => ({ ...parseFormD(fixture('venture-fund.xml')), ...over });

Deno.test('classify: venture fund is tracked with managers and manager firm', () => {
  const c = classify(withFund({}));
  assertEquals(c.strategy, 'venture');
  assertEquals(c.isTracked, true);
  assertEquals(c.exclusionReason, null);
  assertEquals(c.fundNumber, 3);
  assertEquals(c.managers, ['Jane Q Doe', 'John Smith']);
  assertEquals(c.managerFirm, 'Northwind Ventures GP III');
  assert(c.priority >= 70, `priority ${c.priority}`);
});

Deno.test('classify: strategy inference from Form D type and name', () => {
  const t = (entityName: string, investmentFundType: string) => classify(withFund({ entityName, investmentFundType })).strategy;
  assertEquals(t('Goose Pond Hedge LP', 'Hedge Fund'), 'hedge');
  assertEquals(t('Polar Systematic Macro Fund LP', 'Hedge Fund'), 'quant');
  assertEquals(t('Tower Quantitative Strategies LP', 'Hedge Fund'), 'quant');
  assertEquals(t('Harbor Credit Opportunities Fund II LP', 'Hedge Fund'), 'credit');
  assertEquals(t('AG Direct Lending Fund IV Annex, L.P.', 'Private Equity Fund'), 'credit');
  assertEquals(t('Acme Ventures Fund II LP', 'Private Equity Fund'), 'venture');
  assertEquals(t('Summit Buyout Partners V LP', 'Private Equity Fund'), 'private_equity');
  assertEquals(t('Granite Secondaries Fund I', 'Other Investment Fund'), 'fund_of_funds');
  assertEquals(t('Blue Oak Private Debt Fund', 'Other Investment Fund'), 'credit');
  assertEquals(t('Sunbelt Multifamily Fund III LLC', 'Other Investment Fund'), 'real_estate');
  assertEquals(t('Generic Opportunity Fund LP', 'Other Investment Fund'), 'other');
});

Deno.test('classify: excludes SPVs, real estate, registered funds and operating companies', () => {
  const reason = (over: Partial<FormDFiling>) => classify(withFund(over)).exclusionReason;
  assertMatch(reason({ entityName: 'AI Chip, a series of Azuro Capital Ventures LLC' })!, /SPV/);
  assertMatch(reason({ entityName: 'Litquidity Ventures Fund LLC - Series 69' })!, /SPV/);
  assertMatch(reason({ entityName: 'Core Compute I a Series of CGF2026 LLC' })!, /SPV/);
  assertEquals(reason({ entityName: 'Alpha Prosperity US Fund, LLC - Series A', investmentFundType: 'Hedge Fund' }), null);
  assertEquals(reason({ entityName: 'Blue Owl HomeCourt US Investors II LP', investmentFundType: 'Other Investment Fund' }), null);
  assertEquals(reason({ entityName: 'Acme Data Storage Ventures Fund I', investmentFundType: 'Venture Capital Fund' }), null);
  assertMatch(reason({ entityName: 'Acme Co-Invest II LP' })!, /SPV/);
  assertMatch(reason({ entityName: '1615 L Investor, LLC' })!, /SPV|single-deal/);
  assertMatch(
    reason({
      entityName: 'Blue Fund I LLC',
      relatedPersons: [{ name: 'Sydecar Inc', firstName: null, lastName: 'Sydecar Inc', isEntity: true, relationships: ['Promoter'], clarification: null, city: null, state: null }],
    })!,
    /SPV platform/,
  );
  assertEquals(reason({ entityName: 'AAA Storage Growth Fund II, LLC', investmentFundType: 'Other Investment Fund' }), 'Real estate vehicle');
  assertEquals(reason({ entityName: 'Sunbelt Apartments Fund III LLC', investmentFundType: 'Other Investment Fund' }), 'Real estate vehicle');
  assertEquals(reason({ is40Act: true }), 'Registered (40 Act) fund');
  assertMatch(reason({ industryGroup: 'Biotechnology' })!, /Not a pooled fund/);
  const spv = classify(withFund({ entityName: 'AI II, a series of Azuro Capital Ventures LLC' }));
  assertEquals(spv.vehicleRole, 'spv');
  assertEquals(spv.isTracked, false);
  assertEquals(spv.priority, 0);
});

Deno.test('classify: priority favours large, original filings', () => {
  const big = classify(withFund({ offeringAmount: 750_000_000 })).priority;
  const small = classify(withFund({ offeringAmount: 500_000, amountSold: 0 })).priority;
  const amendment = classify(withFund({ isAmendment: true })).priority;
  const original = classify(withFund({})).priority;
  assert(big > original && original > small, `${big} ${original} ${small}`);
  assert(original > amendment);
});

Deno.test('normalizeKey drops generic words so news and filings match', () => {
  assertEquals(normalizeKey('Northwind Ventures'), 'northwind');
  assertEquals(normalizeKey('The Acme & Co. Capital Partners'), 'acme and co');
});

Deno.test('news: announcement detection, amounts and event types', () => {
  assert(isFundAnnouncement('Altair Industries Closes Debut Fund'));
  assert(isFundAnnouncement('Northwind Ventures closes $150M Fund III, oversubscribed'));
  assert(isFundAnnouncement('Harbor Capital holds first close on new credit vehicle'));
  assert(!isFundAnnouncement('Acme AI raises $20M Series A led by Northwind Ventures'));
  assert(!isFundAnnouncement('Why the Fed held rates steady'));
  assertEquals(extractAmount('closes $1.2 billion fund')?.usd, 1.2e9);
  assertEquals(extractAmount('raises €300M for Fund IV')?.usd, 300e6 * 1.08);
  assertEquals(extractAmount('a USD 50 million vehicle')?.usd, 50e6);
  assertEquals(extractAmount('$40M first close of $150 million fund')?.usd, 150e6);
  assertEquals(extractAmount('no amount here'), null);
  assertEquals(eventTypeOf('Holds first close on Fund II'), 'first_close');
  assertEquals(eventTypeOf('Closes oversubscribed Fund III at hard cap'), 'final_close');
  assertEquals(eventTypeOf('Launches inaugural fund'), 'launch');
});

Deno.test('news: RSS parsing keeps only fund announcements', () => {
  const xml = `<rss><channel>
    <item><title><![CDATA[Northwind Ventures Closes $150 Million Fund III]]></title><link>https://example.com/a</link>
      <pubDate>Fri, 04 Dec 2026 15:00:00 GMT</pubDate><description>&lt;p&gt;The firm held its final close.&lt;/p&gt;</description></item>
    <item><title>Company X announces quarterly results</title><link>https://example.com/b</link></item>
  </channel></rss>`;
  const items = parseRss(xml, { id: 't', name: 'Test', kind: 'rss', url: '' });
  assertEquals(items.length, 1);
  assertEquals(items[0].url, 'https://example.com/a');
  assertEquals(items[0].amountUsd, 150e6);
  assertEquals(items[0].publishedAt, '2026-12-04T15:00:00.000Z');
  assertEquals(items[0].summary, 'The firm held its final close.');
  assertEquals(items[0].eventType, 'final_close');
});

Deno.test('news: matchFamily prefers the most specific family', () => {
  const fams = [
    { key: normalizeKey('Northwind'), id: 'a' },
    { key: normalizeKey('Northwind Harbor'), id: 'b' },
    { key: 'ab', id: 'c' },
  ];
  assertEquals(matchFamily('Northwind Harbor closes Fund II', fams), 'b');
  assertEquals(matchFamily('Northwind Ventures closes Fund III', fams), 'a');
  assertEquals(matchFamily('Unrelated headline about AB testing', fams), null);
});

Deno.test('alerts: size labels and Slack digest', () => {
  assertEquals(formatUsd(150_000_000), '$150M');
  assertEquals(formatUsd(1_250_000_000), '$1.3B');
  assertEquals(formatUsd(2_500_000), '$2.5M');
  assertEquals(formatUsd(null), null);
  assertEquals(sizeLabel({ offeringAmount: 150e6, offeringIndefinite: false, amountSold: 42.5e6 }), '$150M target · $42.5M raised');
  assertEquals(sizeLabel({ offeringAmount: null, offeringIndefinite: true, amountSold: null }), 'open-ended target');
  const msg = slackDigest(
    [
      {
        programKey: 'k',
        name: 'Northwind Ventures Fund III, L.P.',
        strategy: 'venture',
        offeringAmount: 150e6,
        offeringIndefinite: false,
        amountSold: 42.5e6,
        city: 'San Francisco',
        state: 'CA',
        managerFirm: 'Northwind Ventures GP III',
        managers: ['Jane Q Doe'],
        vehicleCount: 2,
        filedOn: '2026-12-04',
        priority: 80,
        tags: ['possible_first_fund'],
        secUrl: 'https://sec.example/x',
      },
    ],
    [{ title: 'A <b> fund', url: 'https://n.example', source: 'Wire', amountText: '$1B', fundName: null }],
    'https://pier.example/admin/fund-radar',
  );
  assertEquals(msg.text, 'Fund Radar: 1 new fund on Form D and 1 announcement');
  const json = JSON.stringify(msg.blocks);
  assert(json.includes('+1 parallel vehicle'));
  assert(json.includes('Venture · $150M target · $42.5M raised · San Francisco, CA'));
  assert(json.includes('A &lt;b&gt; fund'));
});

Deno.test('SecClient retries a failed or stalled request, then gives up with a clear error', async () => {
  let calls = 0;
  const flaky = ((_url: string) => {
    calls++;
    return calls === 1 ? Promise.reject(new Error('timed out')) : Promise.resolve(new Response('ok'));
  }) as typeof fetch;
  const sec = new SecClient('Test test@example.com', 0, flaky, 50);
  assertEquals(await sec.get('https://www.sec.gov/x'), 'ok');
  assertEquals(calls, 2);

  const dead = (() => Promise.reject(new Error('timed out'))) as typeof fetch;
  const failing = new SecClient('Test test@example.com', 0, dead, 50);
  const origTimeout = globalThis.setTimeout;
  // Skip the backoff waits so the test stays fast.
  globalThis.setTimeout = ((fn: () => void) => origTimeout(fn, 0)) as typeof setTimeout;
  try {
    const err = await failing.get('https://www.sec.gov/y').catch((e) => e as Error);
    assertMatch(String(err), /SEC request failed .*timed out/);
  } finally {
    globalThis.setTimeout = origTimeout;
  }
});

// Cases from the Dec 2026 audit of live data.
Deno.test('classify: real funds are not mistaken for SPVs', () => {
  const reason = (entityName: string) => classify(withFund({ entityName })).exclusionReason;
  assertEquals(reason('Risk Parity Multi-Asset Fund, a series of The PanAgora Group Trust'), null);
  assertEquals(reason('Martingale Investment Trust, Series 1-U.S. Low Volatility LargeCap'), null);
  assertEquals(reason('Franklin Park Co-Investment Fund VII, L.P.'), null);
  assertEquals(reason('AE Co-Invest Partners I, L.P.'), null);
  assertEquals(reason('Saluda Grade Tactical Credit Holdings LLC'), null);
  assertEquals(reason('Black Hills Capital Investors, LLC'), null);
  assertEquals(reason('Acme Growth Fund LP - Series B'), null);
  assertEquals(reason('Acme Fund LP - Series II'), null);
});

Deno.test('classify: single-deal vehicles and access platforms are set aside', () => {
  const reason = (entityName: string, extra: Partial<FormDFiling> = {}) => classify(withFund({ entityName, ...extra })).exclusionReason;
  for (const n of [
    'Endur Opportunities LLC - Series Hyper3',
    'TC I IS LLC - Series I251',
    'Rosecliff Next Generation LP - Series Sand',
    'Blue Sky Capital Group, LLC - BSC Vudoo',
    'CP VIII Coinvestment A, L.P.',
    'AEH Investors, LLC',
  ]) assertMatch(reason(n) ?? 'null', /SPV|single-deal/, n);
  assertEquals(looksLikeSpvName('Wing Innovative Medicines Fund, L.P.'), false);
});

Deno.test('classify: access / feeder wrappers are tracked and labelled, without the first-fund tag', () => {
  for (const n of [
    'Graham Absolute Return ASP Fund, a series of Alternative Strategies Managed Futures & Commodities Platform, LLC',
    'Patina IS Access Fund I, LLC',
    'Blue Owl Direct Lending Insurance Dedicated Fund Series Interests of the SALI Multi-Series Fund, L.P.',
  ]) {
    const c = classify(withFund({ entityName: n }));
    assertEquals([c.isTracked, c.exclusionReason, c.vehicleRole], [true, null, 'feeder'], n);
    assert(c.tags.includes('access_wrapper'), n);
    assert(!c.tags.includes('possible_first_fund'), n);
  }
});

Deno.test('classify: SPVs into notable late-stage companies are tracked; other SPVs stay set aside', () => {
  const cls = (entityName: string, extra: Partial<FormDFiling> = {}) => classify(withFund({ entityName, ...extra }));
  for (const [n, company] of [
    ['Augurey Ventures Qp Fund, LLC - Series Anthropic Sp-6', 'Anthropic'],
    ['Openai SPV', 'OpenAI'],
    ['HII Kalshi-06, a Series of HII Kalshi-A LLC', 'Kalshi'],
    ['Ramp 39 a Series of Denver Ventures I LLC', 'Ramp'],
    ['WCM Partners X, LLC - Series X4, Databricks', 'Databricks'],
    ['Payward (Kraken) 2026 1, a Series of Join Odin Master LP', 'Kraken'],
  ] as const) {
    const c = cls(n);
    assertEquals([c.isTracked, c.vehicleRole], [true, 'spv'], n);
    assert(c.tags.includes(`company:${company}`), `${n} -> ${c.tags}`);
    assert(!c.tags.includes('possible_first_fund'), n);
  }
  // Also on an SPV platform, and ranked below a manager's own new fund of the same size.
  const sydecar = { name: 'Sydecar Inc', firstName: null, lastName: 'Sydecar Inc', isEntity: true, relationships: ['Promoter'], clarification: null, city: null, state: null };
  assert(cls('Cognition Fund I LLC', { relatedPersons: [sydecar] }).isTracked);
  assert(cls('Openai SPV').priority < cls('Northwind Ventures Fund III, L.P.').priority);
  // Unknown or coded deals, and look-alike names, stay set aside.
  for (const n of ['AM-0901 Fund I, a series of Mute Ventures, LP', 'Mercury Fund II A Series of V360 Holdings LLC', 'Harvey Capital SPV I LLC', 'Endur Opportunities LLC - Series Hyper3']) {
    assertEquals(cls(n).isTracked, false, n);
  }
  // A real fund that happens to share a company's name is untouched.
  const ramp = cls('Ramp Capital Fund II LP');
  assertEquals([ramp.isTracked, ramp.vehicleRole], [true, 'main']);
  assert(!ramp.tags.includes('notable_spv'));
});

Deno.test('classify: industrial / logistics real estate and real-estate managers', () => {
  const reason = (over: Partial<FormDFiling>) => classify(withFund(over)).exclusionReason;
  const reGp = { name: 'EQT Real Estate Industrial Value Management VII', firstName: null, lastName: 'EQT Real Estate Industrial Value Management VII', isEntity: true, relationships: ['Promoter'], clarification: null, city: null, state: null };
  assertEquals(reason({ entityName: 'EQT Exeter Industrial Value Fund VII, LP', investmentFundType: 'Private Equity Fund' }), 'Real estate vehicle');
  assertEquals(reason({ entityName: 'Exeter VII Parallel LP', investmentFundType: 'Private Equity Fund', relatedPersons: [reGp] }), 'Real estate vehicle');
  assertEquals(reason({ entityName: 'Acme Logistics Real Estate Fund II LP', investmentFundType: 'Other Investment Fund' }), 'Real estate vehicle');
  assertEquals(reason({ entityName: 'Acme Industrial Technology Ventures II', investmentFundType: 'Venture Capital Fund' }), null);
  assertEquals(reason({ entityName: 'American Industrial Partners Capital Fund VIII, L.P.', investmentFundType: 'Private Equity Fund' }), null);
  assertEquals(reason({ entityName: 'Acme Intellectual Property Fund II LP', investmentFundType: 'Other Investment Fund' }), null);
});

Deno.test('classify: first-fund tag needs a "Fund I", not just a recent incorporation', () => {
  const tags = (over: Partial<FormDFiling>) => classify(withFund(over)).tags;
  assertEquals(tags({ entityName: 'PIMCO White River Fund LP', yearOfIncBucket: 'withinFiveYears' }).includes('possible_first_fund'), false);
  assertEquals(tags({ entityName: 'Acme Ventures Fund I, L.P.' }).includes('possible_first_fund'), true);
});

Deno.test('alerts: non-US locations and Slack text limits', () => {
  assertEquals(placeLabel({ city: 'Luxembourg', state: 'N4', stateDescription: 'Luxembourg' }), 'Luxembourg, Luxembourg');
  assertEquals(placeLabel({ city: 'Austin', state: 'TX', stateDescription: 'Texas' }), 'Austin, TX');
  const news = Array.from({ length: 10 }, (_, i) => ({ title: 'x'.repeat(400) + i, url: `https://example.com/${i}`, source: 'Wire', amountText: null, fundName: null }));
  // deno-lint-ignore no-explicit-any
  const blocks = slackDigest([], news, null).blocks as any[];
  for (const b of blocks) if (b.text?.type === 'mrkdwn') assert(b.text.text.length <= 3000);
  assertEquals(tidyName('APOLLO ABF OVERSEAS RNF 1 LP'), 'Apollo Abf Overseas RNF 1 LP');
  assertEquals(tidyName('KC VC 6, LP'), 'KC VC 6, LP');
  assertEquals(tidyName('JOHN NG'), 'John Ng');
});

Deno.test('news: "closed to new capital" is not a raise', () => {
  assertEquals(isFundAnnouncement('Balyasny closes flagship fund to new capital'), false);
  assertEquals(isFundAnnouncement('Altair Industries Closes Debut Fund at $650 Million, Above Target and at Hard Cap'), true);
});

Deno.test('tidyName: consonant-only acronyms, but not ordinary words', () => {
  assertEquals(tidyName('ART ELM ASH CAPITAL LLC'), 'Art Elm Ash Capital LLC');
});

Deno.test('syndicate deal vehicles are SPVs, real funds from the same platforms are not', () => {
  for (const name of [
    'OURCROWD (INVESTMENT IN KELA) L.P.',
    'AVSF - Secureframe 2022, LLC',
    'AVGSF - HYPR 2019',
    'Coinbase FC Fund I LLC',
    'American Ventures LLC, Series XIX SKBL',
    'GSV VENTURES I LLC, SERIES H-8',
  ]) assertEquals(looksLikeSpvName(name), true, name);
  for (const name of [
    'PROOF Fund II, LP',
    'Point 406 Ventures III, L.P.',
    'Acme Ventures Fund LLC, Series A',
    'Acme Ventures Fund LLC, Series II',
    'GSV VENTURES III LLC',
    'NextGen Ventures Fund II (QP), L.P.',
  ]) assertEquals(looksLikeSpvName(name), false, name);
});
