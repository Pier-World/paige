// End-to-end run against a real Postgres + PostgREST with the fund_radar migration applied, with SEC mocked.
// Skipped unless FUND_RADAR_TEST_REST_URL (PostgREST root) and FUND_RADAR_TEST_JWT_SECRET are set.
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { SecClient } from '../lib/sec.ts';
import { run } from '../lib/pipeline.ts';

const REST = Deno.env.get('FUND_RADAR_TEST_REST_URL');
const SECRET = Deno.env.get('FUND_RADAR_TEST_JWT_SECRET');

async function serviceJwt(secret: string) {
  const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const data = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  return `${data}.${btoa(String.fromCharCode(...sig)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
}

const today = new Date().toISOString().slice(0, 10);
const base = Deno.readTextFileSync(new URL('./fixtures/venture-fund.xml', import.meta.url));
const doc = (o: { cik: string; name: string; type?: string; industry?: string; amendment?: boolean; offering?: string; sold?: string }) =>
  base
    .replace('<cik>0002109004</cik>', `<cik>${o.cik}</cik>`)
    .replace('NORTHWIND VENTURES FUND III, L.P.', o.name)
    .replace('<submissionType>D</submissionType>', `<submissionType>${o.amendment ? 'D/A' : 'D'}</submissionType>`)
    .replace('<isAmendment>false</isAmendment>', `<isAmendment>${o.amendment ? 'true' : 'false'}</isAmendment>`)
    .replace('<investmentFundType>Venture Capital Fund</investmentFundType>', `<investmentFundType>${o.type ?? 'Venture Capital Fund'}</investmentFundType>`)
    .replace('<industryGroupType>Pooled Investment Fund</industryGroupType>', `<industryGroupType>${o.industry ?? 'Pooled Investment Fund'}</industryGroupType>`)
    .replace('<totalOfferingAmount>150000000</totalOfferingAmount>', `<totalOfferingAmount>${o.offering ?? '150000000'}</totalOfferingAmount>`)
    .replace('<totalAmountSold>42500000</totalAmountSold>', `<totalAmountSold>${o.sold ?? '42500000'}</totalAmountSold>`);

type Fake = { acc: string; cik: string; form: string; date: string; xml: string };
type Prior = { acc: string; cik: string; date: string; name: string };
function fakeSec(filings: Fake[], priorFor: (q: string) => Prior[] = () => []) {
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('efts.sec.gov')) {
      const q = new URL(url).searchParams.get('q');
      // A quoted name is a fund-history lookup; no query or the pooled-fund query lists the window's filings.
      const hits = q && !q.includes('Pooled Investment Fund')
        ? priorFor(q).map((p) => ({
            _id: `${p.acc}:primary_doc.xml`,
            _source: { adsh: p.acc, ciks: [p.cik], form: 'D', file_date: p.date, display_names: [`${p.name}  (CIK ${p.cik})`] },
          }))
        : filings.map((f) => ({
            _id: `${f.acc}:primary_doc.xml`,
            _source: { adsh: f.acc, ciks: [f.cik], form: f.form, file_date: f.date, display_names: [`X  (CIK ${f.cik})`] },
          }));
      return new Response(JSON.stringify({ hits: { total: { value: hits.length }, hits } }));
    }
    if (url.includes('getcurrent')) return new Response('<feed></feed>');
    const f = filings.find((x) => url.includes(x.acc.replace(/-/g, '')));
    return f?.xml ? new Response(f.xml) : new Response('not found', { status: 404 });
  }) as typeof fetch;
  return new SecClient('Test Suite test@example.com', 0, fetchImpl);
}

Deno.test({
  name: 'pipeline: ingests, groups, excludes, amends and alerts once',
  ignore: !REST || !SECRET,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    const jwt = await serviceJwt(SECRET!);
    const db = createClient('http://placeholder', jwt, {
      auth: { persistSession: false },
      global: {
        headers: { Authorization: `Bearer ${jwt}` },
        fetch: (input, init) => fetch(String(input).replace('http://placeholder/rest/v1', REST!), init),
      },
    });

    const slack: unknown[] = [];
    const server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
      slack.push(await req.json());
      return new Response('ok');
    });
    const hook = `http://localhost:${server.addr.port}/hook`;

    const filings: Fake[] = [
      { acc: '0000000001-26-000001', cik: '0000000001', form: 'D', date: today, xml: doc({ cik: '0000000001', name: 'NORTHWIND VENTURES FUND III, L.P.' }) },
      { acc: '0000000002-26-000001', cik: '0000000002', form: 'D', date: today, xml: doc({ cik: '0000000002', name: 'NORTHWIND VENTURES FUND III-A, L.P.', offering: '50000000', sold: '1000000' }) },
      { acc: '0000000003-26-000001', cik: '0000000003', form: 'D', date: today, xml: doc({ cik: '0000000003', name: 'AI Chip, a series of Azuro Capital Ventures LLC' }) },
      { acc: '0000000004-26-000001', cik: '0000000004', form: 'D', date: today, xml: doc({ cik: '0000000004', name: 'Acme Bio Inc', industry: 'Biotechnology' }) },
      { acc: '0000000005-26-000001', cik: '0000000005', form: 'D', date: today, xml: doc({ cik: '0000000005', name: 'Polar Systematic Macro Fund LP', type: 'Hedge Fund', offering: 'Indefinite' }) },
      { acc: '0000000006-26-000001', cik: '0000000006', form: 'D/A', date: today, xml: doc({ cik: '0000000006', name: 'Old Oak Buyout Fund IV LP', type: 'Private Equity Fund', amendment: true }) },
    ];
    const opts = { mode: 'hourly' as const, maxFilings: 100, skipNews: true, skipAlerts: false };
    // Past its time budget, a run starts no filings and leaves them all as backlog.
    const r0 = await run(db, fakeSec(filings), { ...opts, skipAlerts: true, deadline: Date.now() - 1 });
    assertEquals([r0.filings_parsed, r0.backlog], [0, 6], JSON.stringify(r0));

    const r1 = await run(db, fakeSec(filings), opts, { slackWebhookUrl: hook });
    assertEquals(r1.status, 'ok', JSON.stringify(r1));
    assertEquals(r1.filings_new, 6);
    assertEquals(r1.funds_new, 5); // the biotech is recorded as a filing only
    assertEquals(r1.tracked_new, 4); // SPV set aside

    const { data: programs } = await db.from('fund_radar_programs').select('*').order('name');
    assertEquals(programs!.map((p) => p.name), ['Northwind Ventures Fund III, L.P.', 'Old Oak Buyout Fund IV LP', 'Polar Systematic Macro Fund LP']);
    const nw = programs!.find((p) => p.name.startsWith('Northwind'))!;
    assertEquals(nw.vehicle_count, 2);
    assertEquals(Number(nw.offering_amount), 200_000_000);
    assertEquals(nw.strategy, 'venture');
    assertEquals(nw.prior_fund_count, 0);
    assert(nw.tags.includes('possible_first_fund'));
    assertEquals(programs!.find((p) => p.name.startsWith('Polar'))!.strategy, 'quant');

    // One Slack digest with the two new programs (the D/A-only buyout fund is not a new raise).
    assertEquals(slack.length, 1);
    const text = JSON.stringify(slack[0]);
    assert(text.includes('2 new funds on Form D'), text);
    assert(text.includes('+1 parallel vehicle'));
    assert(!text.includes('Old Oak'));
    assert(!text.includes('Azuro'));

    // Second run: an amendment to Northwind III updates amounts; nothing new is alerted.
    filings.push({
      acc: '0000000001-26-000002',
      cik: '0000000001',
      form: 'D/A',
      date: today,
      xml: doc({ cik: '0000000001', name: 'NORTHWIND VENTURES FUND III, L.P.', amendment: true, sold: '90000000' }),
    });
    const r2 = await run(db, fakeSec(filings), opts, { slackWebhookUrl: hook });
    assertEquals(r2.filings_new, 1);
    assertEquals(r2.funds_new, 0);
    assertEquals(slack.length, 1);
    const { data: lead } = await db.from('fund_radar_funds').select('amount_sold, filing_count, is_new_raise').eq('cik', '0000000001').single();
    assertEquals(Number(lead!.amount_sold), 90_000_000);
    assertEquals(lead!.filing_count, 2);
    assertEquals(lead!.is_new_raise, true);

    const { data: runs } = await db.from('fund_radar_runs').select('status').order('started_at');
    assertEquals(runs!.map((r) => r.status), ['ok', 'ok', 'ok']);

    // Search vector is maintained by trigger.
    const { data: found } = await db.from('fund_radar_funds').select('name').textSearch('search', 'jane', { config: 'simple' });
    assert(found!.length >= 3);
    await server.shutdown();
  },
});

const daysBack = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

Deno.test({
  name: 'pipeline: retries failed filings, keeps backfills quiet, closes stuck runs, checks fund history',
  ignore: !REST || !SECRET,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    const jwt = await serviceJwt(SECRET!);
    const db = createClient('http://placeholder', jwt, {
      auth: { persistSession: false },
      global: {
        headers: { Authorization: `Bearer ${jwt}` },
        fetch: (input, init) => fetch(String(input).replace('http://placeholder/rest/v1', REST!), init),
      },
    });
    const opts = { mode: 'hourly' as const, maxFilings: 100, skipNews: true, skipAlerts: false };

    // A run the platform killed long ago is closed out by the next run.
    const { data: stuck } = await db
      .from('fund_radar_runs')
      .insert({ trigger: 'hourly', started_at: new Date(Date.now() - 3_600_000).toISOString() })
      .select('id')
      .single();

    // Hourly: one new fund (no Slack configured, so it stays pending) and one filing whose document fails to load.
    const pending = { acc: '0000000101-26-000001', cik: '0000000101', form: 'D', date: today, xml: doc({ cik: '0000000101', name: 'Larkspur Credit Fund II LP', type: 'Private Equity Fund' }) };
    const flaky = { acc: '0000000102-26-000001', cik: '0000000102', form: 'D', date: today, xml: doc({ cik: '0000000102', name: 'Juniper Ventures Fund I, L.P.' }) };
    const r1 = await run(db, fakeSec([pending, { ...flaky, xml: '' }]), opts, {});
    assertEquals(r1.filings_parsed, 1, JSON.stringify(r1));
    const { data: failed } = await db.from('fund_radar_filings').select('parse_error').eq('accession', flaky.acc).single();
    assert(failed!.parse_error);
    const { data: closed } = await db.from('fund_radar_runs').select('status').eq('id', stuck!.id).single();
    assertEquals(closed!.status, 'error');

    // Next hourly: SEC no longer lists the failed filing in the window, but it is retried and now parses.
    const r2 = await run(db, fakeSec([flaky]), opts, {});
    assertEquals(r2.filings_parsed, 1, JSON.stringify(r2));
    const { data: fixed } = await db.from('fund_radar_filings').select('parse_error, fund_id').eq('accession', flaky.acc).single();
    assertEquals(fixed!.parse_error, null);
    assert(fixed!.fund_id);

    // Backfill: its own historical fund is never alerted, and it leaves the hourly fund pending.
    const old = { acc: '0000000103-26-000001', cik: '0000000103', form: 'D', date: daysBack(2), xml: doc({ cik: '0000000103', name: 'Old Oak Buyout Fund V LP', type: 'Private Equity Fund' }) };
    await run(db, fakeSec([old]), { ...opts, mode: 'backfill' }, {});
    const { data: states } = await db.from('fund_radar_funds').select('cik, alerted_at').in('cik', [pending.cik, old.cik]).order('cik');
    assertEquals(states!.map((s) => s.alerted_at === null), [true, false]);

    // Enrich: the backfilled program gets its history check. A prior Old Oak fund on EDGAR clears the first-fund tag.
    const history = fakeSec([old], (q) => (q.includes('Old Oak') ? [{ acc: '0000009999-15-000001', cik: '0000009999', date: '2015-03-01', name: 'Old Oak Buyout Fund IV LP' }] : []));
    const r3 = await run(db, history, { ...opts, mode: 'enrich' }, {});
    assertEquals(r3.status, 'ok', JSON.stringify(r3));
    const { data: oak } = await db.from('fund_radar_funds').select('prior_fund_count, tags').eq('cik', old.cik).single();
    assertEquals(oak!.prior_fund_count, 1);
    assert(!oak!.tags.includes('possible_first_fund'));
    // Juniper "Fund I" with no history keeps the tag and records zero prior funds.
    const { data: juniper } = await db.from('fund_radar_funds').select('prior_fund_count, tags').eq('cik', flaky.cik).single();
    assertEquals(juniper!.prior_fund_count, 0);
    assert(juniper!.tags.includes('possible_first_fund'));

    // Reclassify: stale labels are rebuilt from the stored filing, paging through every fund,
    // and a settled history verdict (Old Oak has a prior fund) is kept.
    await db.from('fund_radar_funds').update({ strategy: 'other', is_tracked: false, tags: ['possible_first_fund'] }).in('cik', [old.cik, flaky.cik]);
    let after: string | undefined;
    let pages = 0;
    do {
      const r = await run(db, fakeSec([]), { ...opts, mode: 'reclassify', maxFilings: 1, after }, {});
      assertEquals(r.status, 'ok', JSON.stringify(r));
      after = r.next ?? undefined;
      pages++;
    } while (after && pages < 20);
    assert(pages >= 3, `paged ${pages} times`);

    // A new strategy from an established manager (different fund name, different people) is not a first fund:
    // the manager entity already ran Old Oak Buyout Fund V.
    const sameHouse = {
      acc: '0000000104-26-000001',
      cik: '0000000104',
      form: 'D',
      date: today,
      xml: doc({ cik: '0000000104', name: 'White River Opportunities Fund I LP', type: 'Hedge Fund' })
        .replace('<firstName>JANE</firstName><middleName>Q</middleName><lastName>DOE</lastName>', '<firstName>Ann</firstName><lastName>Lee</lastName>')
        .replace('<firstName>John</firstName><lastName>Smith</lastName>', '<firstName>Bo</firstName><lastName>Park</lastName>'),
    };
    await run(db, fakeSec([sameHouse]), { ...opts, skipAlerts: true }, {});
    const { data: river } = await db.from('fund_radar_funds').select('prior_fund_count, tags').eq('cik', sameHouse.cik).single();
    assertEquals(river!.prior_fund_count, 1);
    assert(!river!.tags.includes('possible_first_fund'));
    const { data: redone } = await db.from('fund_radar_funds').select('cik, strategy, is_tracked, tags').in('cik', [old.cik, flaky.cik]).order('cik');
    assertEquals(redone!.map((f) => [f.strategy, f.is_tracked, f.tags.includes('possible_first_fund')]), [
      ['venture', true, true],
      ['private_equity', true, false],
    ]);
  },
});
