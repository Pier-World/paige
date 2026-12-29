#!/usr/bin/env node
/* Weekly grade of the Network Atlas.

   Runs the platform page (public/atlas/index.html?src=platform) in a headless browser against the live Supabase data,
   once per deal that has a tab in the CRM, and asks: where do the people who reached Interested or later land?
   It compares five orderings of the same network:
     lp_match the page as the team opens it: evidence that someone would invest in this fund
     atlas    thesis fit (fit x propensity x reach, with meaning-based matching)
     keyword  the same without meaning-based matching, so we can see whether it earns its place
     lp_sort  LP likelihood alone (the field the LI Profiler fills), the simplest baseline
     team     the deal tab itself: the people the team chose to pitch
   A deal's own tab is never used to score that deal (the page leaves it out), so this is a fair test.

   It also counts the week's activity: searches logged, "Tell Atlas" feedback, and deal-status changes, and how many of
   those status changes were people Atlas had ranked in a logged top 50.

     VITE_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/atlas/atlas_grade.mjs --out <dir> [--deals deals.json]

   --deals is an optional JSON object {"Deal name": "one-paragraph description"} for deals whose fund is not in the
   pipeline (the page matches pipeline funds to deals by name). Writes grade-YYYY-MM-DD.json and .md to --out.
   Reads only. Nothing is written to Supabase and no search is logged. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACTORS, MIN_OUTCOMES, MIN_OUTCOMES_PER_TYPE, fitWeights, leaveOneDealOut } from './atlas_learn.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE_DIR = path.join(ROOT, 'public', 'atlas');

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const OUT = arg('--out', '.');
const DEALS_FILE = arg('--deals', null);
const URL_BASE = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_BASE || !KEY) {
  console.error('set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };

async function rest(p, body) {
  const r = await fetch(URL_BASE + '/rest/v1/' + p, body === undefined ? { headers: H } : { method: 'POST', headers: H, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(p + ': ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.json();
}

const since = new Date(Date.now() - 7 * 864e5).toISOString();
const exportJson = JSON.stringify(await rest('rpc/atlas_export', {}));
const extraDeals = DEALS_FILE && fs.existsSync(DEALS_FILE) ? JSON.parse(fs.readFileSync(DEALS_FILE, 'utf8')) : {};

/* the week's activity */
const logged = await rest(`model_predictions?feature=eq.network_atlas&created_at=gte.${since}&select=context_id,subject_id,rank,version,created_at&limit=20000`);
const feedback = await rest(`atlas_facts?kind=eq.feedback&created_at=gte.${since}&select=person_key,value,detail&limit=5000`).catch(() => []);
const moves = await rest(`model_outcomes?feature=eq.network_atlas&created_at=gte.${since}&select=subject_id,context_id,outcome,value,source&limit=5000`);

const browser = await chromium.launch(process.env.SHOTS_CHROMIUM ? { executablePath: process.env.SHOTS_CHROMIUM } : {});
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
await page.route('**/*', async (route) => {
  const u = new URL(route.request().url());
  if (u.host === 'atlas.local') {
    const f = path.join(PAGE_DIR, decodeURIComponent(u.pathname));
    if (!f.startsWith(PAGE_DIR) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
    const type = f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
    return route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: type });
  }
  if (u.host === 'db.local') {
    if (u.pathname === '/rest/v1/rpc/atlas_export') return route.fulfill({ status: 200, body: exportJson, contentType: 'application/json' });
    if (u.pathname === '/functions/v1/atlas-embed') {
      const r = await fetch(URL_BASE + '/functions/v1/atlas-embed', { method: 'POST', headers: H, body: route.request().postData() });
      return route.fulfill({ status: r.status, body: await r.text(), contentType: 'application/json' });
    }
    return route.fulfill({ status: 200, body: '', contentType: 'application/json' }); // searches, shortlist, feedback: not recorded
  }
  return route.abort();
});
await page.goto('http://atlas.local/index.html?src=platform');
await page.evaluate(() => window.postMessage({ type: 'atlas-auth', url: 'http://db.local', anon: 'grade', token: 'grade' }, location.origin));
await page.waitForFunction(() => window.__atlas && window.__atlas.S.ready, null, { timeout: 120000 });

/* which deals to grade, and the text Atlas reads for each */
const deals = await page.evaluate((extra) => {
  const S = window.__atlas.S;
  const names = new Set();
  for (const c of S.contacts) for (const d of (c.crm && c.crm.deals) || []) names.add(d.deal);
  return [...names].sort().map((deal) => {
    const f = S.funds.find((x) => dealOf(x.name) === deal);
    return f ? { deal, fund: f.name, source: 'pipeline' } : extra[deal] ? { deal, fund: deal, text: extra[deal], source: 'deals file' } : { deal, fund: null };
  });
}, extraDeals);

const results = [];
for (const d of deals) {
  if (!d.fund) {
    results.push({ deal: d.deal, skipped: 'no pipeline fund or description for this deal' });
    continue;
  }
  await page.evaluate((d) => {
    const A = window.__atlas;
    A.S.semOff = false;
    if (d.text) A.setFund({ kind: 'new', name: d.fund, text: d.text, meta: 'grade' });
    else A.pickFund(d.fund);
  }, d);
  const semState = await page
    .waitForFunction(() => {
      const S = window.__atlas.S;
      const t = S.P && S.P.semText;
      if (!t || t.length < 12 || !S.P.all.length) return 'none';
      const e = S.sem.get(t);
      return e && !e.pending ? (e.lift ? 'on' : e.failed ? 'failed' : 'none') : false;
    }, null, { timeout: 60000 })
    .then((h) => h.jsonValue())
    .catch(() => 'timeout');
  const r = await page.evaluate((d) => {
    const A = window.__atlas, S = A.S;
    const LP = { High: 3, Medium: 2, Low: 1 };
    const pool = () => S.contacts.filter((c) => !c.m.insider);
    const order = (key) => {
      const all = pool().sort((a, b) => key(b) - key(a) || b.sen - a.sen);
      const pos = new Map();
      all.forEach((c, i) => pos.set(c.key, i));
      return pos;
    };
    const atlas = order((c) => c.m.rank);
    /* thesis fit settles ties, as on the page; the hold-back for a pass on this deal is left out, since it reads the outcome */
    const lpMatch = order((c) => c.m.lpm.total + 1e-4 * Math.min(1, c.m.rank));
    S.semOff = true;
    A.scoreAll(S.P);
    const keyword = order((c) => c.m.rank);
    const lpSort = order((c) => (LP[c.lp] || 0) + 0.001 * c.m.base);
    S.semOff = false;
    A.scoreAll(S.P);
    const status = (c) => c.crm.deals.find((x) => x.deal === d.deal).status;
    const tab = pool().filter((c) => c.crm && c.crm.deals.some((x) => x.deal === d.deal));
    const isPos = (c) => DEAL_RANK_GLOBAL(status(c)) >= 2;
    const pos = tab.filter(isPos), neg = tab.filter((c) => !isPos(c));
    const median = (m) => {
      const v = pos.map((c) => m.get(c.key)).sort((a, b) => a - b);
      return v.length ? v[Math.floor(v.length / 2)] + 1 : null;
    };
    const within = (m, n) => pos.filter((c) => m.get(c.key) < n).length;
    const auc = (m) => {
      let w = 0, n = 0;
      for (const a of pos) for (const z of neg) { n++; const x = m.get(a.key), y = m.get(z.key); w += x < y ? 1 : x === y ? 0.5 : 0; }
      return n ? +(w / n).toFixed(2) : null;
    };
    /* Atlas's top 20 against the team's own picks: among the top 20 the team has already pitched, how many said yes,
       next to the yes rate of everyone the team pitched. The rest of the top 20 were never asked, so they are listed. */
    const top20 = pool().sort((a, b) => b.m.rank - a.m.rank).slice(0, 20);
    const top20OnTab = top20.filter((c) => tab.includes(c));
    const pitched = tab.filter((c) => DEAL_RANK_GLOBAL(status(c)) >= 1);
    /* The learner's rows: the six factors Atlas multiplies, as logs, for everyone on the tab. The whole network's
       factors stay in the page so a learned version can be ranked against the hand-set one on this deal. */
    const lg = (c) => c.m.parts.map((v) => Math.log(Math.max(v, 1e-6)));
    window.__grade = window.__grade || {};
    window.__grade[d.deal] = { keys: pool().map((c) => c.key), X: pool().map(lg), pos: new Set(pos.map((c) => c.key)) };
    const learnRows = tab.filter((c) => DEAL_RANK_GLOBAL(status(c)) >= 1 || isPos(c)).map((c) => ({ x: lg(c), y: isPos(c) ? 1 : 0 }));
    /* Atlas-sourced: people someone starred in Atlas's shared shortlist for a fund that maps to this deal, before or
       after they reached the tab. Everyone else on the tab is the team's own pick. */
    const starred = new Set();
    for (const [fk, ks] of S.shared) if (dealOf(fk) === d.deal) for (const k of ks) starred.add(k);
    const fromAtlas = tab.filter((c) => starred.has(c.key)), own = tab.filter((c) => !starred.has(c.key));
    const yesRate = (L) => { const p = L.filter((c) => DEAL_RANK_GLOBAL(status(c)) >= 1); return p.length ? { pitched: p.length, yes: p.filter(isPos).length } : null; };
    const m = { lp_match: lpMatch, atlas, keyword, lp_sort: lpSort };
    const by = (f) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, f(v)]));
    return {
      deal: d.deal, fund: d.fund, fund_source: d.source, network: pool().length, on_tab: tab.length, positives: pos.length,
      median_rank_of_positives: by(median), positives_in_top_100: by((v) => within(v, 100)), positives_in_top_500: by((v) => within(v, 500)),
      within_tab_auc: by(auc),
      positives_detail: pos.map((c) => ({
        name: c.name, status: status(c), ...by((v) => v.get(c.key) + 1),
        parts: { thesis: +c.m.T.toFixed(2), role: +c.m.R.toFixed(2), place: +c.m.G.toFixed(2), stage: +c.m.S.toFixed(2),
                 propensity: +c.m.P.v.toFixed(2), reach: +c.m.Rch.v.toFixed(2), meaning: +(c.m.sem || 0).toFixed(2), estimated: c.m.est, profiled: !!c.profiled },
      })),
      fund_type: [...S.P.vehicles].sort().join('+') || 'unspecified',
      learn_rows: learnRows,
      atlas_sourced: { on_tab: fromAtlas.length, from_atlas: yesRate(fromAtlas), team_own: yesRate(own) },
      head_to_head: {
        team_yes_rate: pitched.length ? +(pos.length / pitched.length).toFixed(2) : null, team_pitched: pitched.length,
        atlas_top20_on_tab: top20OnTab.length, atlas_top20_yes: top20OnTab.filter(isPos).length,
        atlas_top20_never_asked: top20.filter((c) => !tab.includes(c)).map((c) => c.name + (c.company ? ' (' + c.company + ')' : '')),
      },
    };
  }, d);
  r.meaning_matching = semState;
  results.push(r);
}

/* Learned weights, in shadow. Outcomes = people on a deal tab who were at least pitched. */
const byDeal = Object.fromEntries(results.filter((r) => r.learn_rows).map((r) => [r.deal, r.learn_rows]));
const outcomes = Object.values(byDeal).reduce((n, rows) => n + rows.length, 0);
const byType = {};
for (const r of results) if (r.learn_rows) byType[r.fund_type] = (byType[r.fund_type] || 0) + r.learn_rows.length;
const held = leaveOneDealOut(byDeal);
for (const [deal, h] of Object.entries(held)) {
  // rank the whole network for the held-out deal with the learned weights
  h.median_rank_learned = await page.evaluate(({ deal, w }) => {
    const g = window.__grade[deal];
    const sc = g.X.map((x) => x.reduce((s, v, j) => s + w[j] * v, 0));
    const order = sc.map((v, i) => i).sort((a, b) => sc[b] - sc[a]);
    const rank = new Map();
    order.forEach((i, r) => rank.set(g.keys[i], r + 1));
    const v = [...g.pos].map((k) => rank.get(k)).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  }, { deal, w: h.weights });
  h.median_rank_hand = results.find((r) => r.deal === deal).median_rank_of_positives.atlas;
}
const all = fitWeights(Object.values(byDeal).flat());
const wins = Object.values(held).filter((h) => h.learned_auc > h.hand_auc && h.median_rank_learned < h.median_rank_hand).length;
const learning = {
  outcomes, needed: MIN_OUTCOMES, by_fund_type: byType, per_type_needed: MIN_OUTCOMES_PER_TYPE,
  weights_all_deals: Object.fromEntries(FACTORS.map((f, j) => [f, all.w[j]])), held_out: held,
  ready_to_propose: outcomes >= MIN_OUTCOMES && Object.keys(held).length >= 2 && wins === Object.keys(held).length,
};
for (const r of results) delete r.learn_rows;

const loggedTop = new Map();
for (const p of logged) if (p.rank <= 50) loggedTop.set(p.subject_id, (loggedTop.get(p.subject_id) || 0) + 1);
const week = {
  since: since.slice(0, 10), searches_logged: new Set(logged.map((p) => p.context_id + '|' + p.created_at.slice(0, 16))).size,
  feedback: feedback.length, feedback_by_reason: feedback.reduce((a, f) => ((a[f.value] = (a[f.value] || 0) + 1), a), {}),
  status_changes: moves.length, status_changes_atlas_had_in_top50: moves.filter((o) => loggedTop.has(o.subject_id)).length,
};
const today = new Date().toISOString().slice(0, 10);
await browser.close();
const grade = { date: today, page_errors: pageErrors, week, deals: results, learning };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, `grade-${today}.json`), JSON.stringify(grade, null, 1));

const md = [`# Atlas weekly grade, ${today}`, ''];
md.push(`Week since ${week.since}: ${week.searches_logged} searches logged, ${week.feedback} pieces of feedback, ${week.status_changes} deal-status changes (${week.status_changes_atlas_had_in_top50} of them people Atlas had in a logged top 50).`, '');
md.push('Median rank of the people who reached Interested or later (lower is better), out of the whole network:', '');
md.push('| Deal | On tab | Yes | LP match | Thesis fit | Keyword only | LP likelihood | Atlas top 20: pitched / yes | Team yes rate | Meaning |', '|---|---|---|---|---|---|---|---|---|---|');
for (const r of results) {
  if (r.skipped) { md.push(`| ${r.deal} | | | skipped: ${r.skipped} | | | | | | |`); continue; }
  const x = r.median_rank_of_positives, h = r.head_to_head;
  md.push(`| ${r.deal} | ${r.on_tab} | ${r.positives} | ${x.lp_match ?? 'n/a'} | ${x.atlas ?? 'n/a'} | ${x.keyword ?? 'n/a'} | ${x.lp_sort ?? 'n/a'} | ${h.atlas_top20_on_tab} / ${h.atlas_top20_yes} | ${h.team_yes_rate ?? 'n/a'} | ${r.meaning_matching} |`);
}
md.push('', 'Atlas-sourced vs the team\'s own picks (pitched / yes), from the shared shortlist:', '');
for (const r of results) if (!r.skipped) {
  const a = r.atlas_sourced, f = (x) => (x ? `${x.pitched} / ${x.yes}` : 'none yet');
  md.push(`- ${r.deal}: from Atlas ${f(a.from_atlas)}, team's own ${f(a.team_own)}`);
}
md.push('', `Learned weights (shadow): ${outcomes} outcomes of the ${MIN_OUTCOMES} needed. By fund type: ${Object.entries(byType).map(([t, n]) => `${t} ${n}`).join(', ') || 'none'} (a type gets its own weights at ${MIN_OUTCOMES_PER_TYPE}).`);
md.push(`Weights fit on every deal so far (hand-set = 1 each): ${FACTORS.map((f, j) => `${f} ${all.w[j]}`).join(', ')}.`);
for (const [deal, h] of Object.entries(held)) md.push(`- Held out ${deal}: within-tab AUC hand ${h.hand_auc} vs learned ${h.learned_auc}; median rank of yeses hand ${h.median_rank_hand} vs learned ${h.median_rank_learned}.`);
md.push(learning.ready_to_propose ? '**The learned weights beat the hand-set ones on every held-out deal with enough outcomes: propose them in the Atlas thread.**' : 'Not ready to propose: keep the hand-set weights.');
if (pageErrors.length) md.push('', 'Page errors: ' + pageErrors.join('; '));
fs.writeFileSync(path.join(OUT, `grade-${today}.md`), md.join('\n') + '\n');
console.log(md.join('\n'));
