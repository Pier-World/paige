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
function fakeSec(filings: Fake[]) {
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('efts.sec.gov')) {
      const q = new URL(url).searchParams.get('q');
      const hits = q
        ? [] // fund-history lookups: no prior funds
        : filings.map((f) => ({
            _id: `${f.acc}:primary_doc.xml`,
            _source: { adsh: f.acc, ciks: [f.cik], form: f.form, file_date: f.date, display_names: [`X  (CIK ${f.cik})`] },
          }));
      return new Response(JSON.stringify({ hits: { total: { value: hits.length }, hits } }));
    }
    if (url.includes('getcurrent')) return new Response('<feed></feed>');
    const f = filings.find((x) => url.includes(x.acc.replace(/-/g, '')));
    return f ? new Response(f.xml) : new Response('not found', { status: 404 });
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
    assertEquals([r0.filings_parsed, r0.backlog], [0, 6]);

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
