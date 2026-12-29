/* LP match, run on its own from the page's source. Every person and fund here is made up. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('./atlas.html', import.meta.url), 'utf8');
const block = html.match(/\/\* LP-MATCH:START[\s\S]*?\/\* LP-MATCH:END \*\//)[0];
const LPM = new Function(`${block}\nreturn LPM;`)();

const fund = (over = {}) => ({
  name: 'Orbit Fund I', deal: 'Orbit', early: false,
  traits: [
    { key: 'space', label: 'Backs space', points: 20, match: LPM.matcher(['space tech', 'Rocketco', '-space planning']) },
    { key: 'nordic', label: 'Nordic ecosystem', points: 10, match: LPM.placeMatcher(/\bnordics?\b/i) },
  ],
  ...over,
});
const person = (over = {}) => ({ title: '', company: '', sen: 0.5, isVC: false, texts: {}, facts: [], crm: null, connections: [], ...over });
const crm = (over = {}) => ({ rel: '', gplp: '', type: '', member: '', deals: [], ...over });
const fact = (kind, value, over = {}) => ({ kind, value, source: 'granola', ref: 'm1', observed_on: '2026-12-01', detail: {}, ...over });
const trait = (r, key) => r.list.find((t) => t.key === key);

test('no record scores zero and every trait reads unknown', () => {
  const r = LPM.assess(person(), fund());
  assert.equal(r.total, 0);
  assert.ok(r.list.every((t) => t.level === 'unknown'));
  assert.equal(r.bucket, 'unknown');
});

test('evidence levels multiply the points', () => {
  const at = (level) => trait(LPM.assess(person({ facts: [fact('trait', 'check_size', { detail: { level } })] }), fund()), 'check_size').got;
  assert.deepEqual(['confirmed', 'public', 'inferred'].map(at), [20, 15, 5]);
});

test('a committed LP who backs the theme is a first call; without the theme, a pitch on access', () => {
  const base = { crm: crm({ deals: [{ deal: 'Other', status: 'Wired' }] }), facts: [fact('check_size', '$50k-$100k checks')] };
  assert.equal(LPM.assess(person({ ...base, texts: { mandate: 'space tech' } }), fund()).bucket, 'call');
  assert.equal(LPM.assess(person(base), fund()).bucket, 'pitch');
});

test("the fund's own tab never feeds its own score, but a pass there holds the person back", () => {
  const on = (status) => LPM.assess(person({ crm: crm({ deals: [{ deal: 'Orbit', status }] }) }), fund());
  assert.equal(on('Wired').total, 0);
  assert.equal(on('Passed').bucket, 'hold');
});

test('someone who runs a fund counts at 40% until there is a record of investing in others', () => {
  const gp = person({ title: 'General Partner', company: 'Acme Ventures', isVC: true, connections: ['A'], texts: { focus: 'space tech' } });
  const alone = LPM.assess(gp, fund());
  const withRecord = LPM.assess({ ...gp, facts: [fact('lp_position', 'LP in two venture funds')] }, fund());
  assert.equal(alone.bucket, 'connector');
  assert.notEqual(withRecord.bucket, 'connector');
  assert.ok(withRecord.total > alone.total * 2);
});

test('a fund of funds is an allocator, not a fund manager looking for one', () => {
  const r = LPM.assess(person({ title: 'Partner', company: 'Acme Fund of Funds', isVC: true, sen: 1 }), fund());
  assert.equal(r.gp, false);
  assert.equal(trait(r, 'decides').level, 'public');
});

test('first-fund appetite counts only for early funds, at the top weight', () => {
  const p = person({ facts: [fact('interest', 'wants Fund I emerging managers')] });
  assert.equal(trait(LPM.assess(p, fund()), 'emerging_managers'), undefined);
  const e = trait(LPM.assess(p, fund({ early: true })), 'emerging_managers');
  assert.equal(e.got, 25);
  assert.equal(e.points, Math.max(...LPM.GENERAL.map((t) => t.points)));
});

test('running an emerging fund is not the same as backing one', () => {
  const p = person({ title: 'Founding Partner', company: 'Acme Ventures', isVC: true, texts: { background: 'Runs an emerging manager fund' } });
  assert.equal(trait(LPM.assess(p, fund({ early: true })), 'emerging_managers').level, 'unknown');
});

test('a place counts when someone invests there, never as an address', () => {
  const m = LPM.placeMatcher(/\bnordics?\b/i);
  assert.ok(m('Invests in Nordic startups'));
  assert.equal(m('Lives in the Nordics'), null);
});

test('negated and ignored phrases do not match', () => {
  const m = LPM.matcher(['space tech', 'space', '-space planning']);
  assert.ok(m('Space-tech investor'));
  assert.equal(m('Does not invest in space tech'), null);
  assert.equal(m('Retail space planning'), null);
  assert.ok(m('No retail. Backs space tech'));
  assert.equal(m('workspace'), null);
});

test('a research note that guesses or denies is not a record of investing in funds', () => {
  const why = (lpWhy) => trait(LPM.assess(person({ lpWhy }), fund()), 'invests_in_funds').level;
  assert.equal(why('Listed as a Limited Partner at Acme Fund.'), 'inferred');
  assert.equal(why('There is no direct evidence of Ann Lee, Ph.D. ever personally committing her own capital over the years as an LP into a fund.'), 'unknown');
  assert.equal(why('Runs a firm, which implies capacity to commit as an LP into funds.'), 'unknown');
});

test('check sizes read ranges and units, and a check below the minimum earns nothing', () => {
  assert.equal(LPM.topCheck('$250k-$1M checks'), 1e6);
  assert.equal(LPM.topCheck('$50,000'), 50000);
  assert.equal(LPM.topCheck('25-100k'), 100000);
  assert.equal(LPM.topCheck('two checks a year'), null);
  const small = trait(LPM.assess(person({ facts: [fact('check_size', '$10k')] }), fund()), 'check_size');
  assert.equal(small.got, 0);
  assert.match(small.why, /below the minimum/);
});

test('web sources are public evidence, meetings are confirmed', () => {
  const at = (source) => trait(LPM.assess(person({ facts: [fact('lp_position', 'LP in Acme Fund', { source })] }), fund()), 'invests_in_funds').level;
  assert.equal(at('web'), 'public');
  assert.equal(at('granola'), 'confirmed');
});

test('a stated policy against one of the fund traits holds the person back', () => {
  const p = person({ facts: [fact('trait', 'space', { detail: { level: 'excluded' } })] });
  assert.equal(LPM.assess(p, fund()).bucket, 'hold');
  assert.notEqual(LPM.assess(p, fund({ traits: [] })).bucket, 'hold');
});

test('the fund block tops out at 30 however many ways there are to qualify, and the total at 100', () => {
  const traits = ['a', 'b', 'c', 'd'].map((k) => ({ key: k, label: k, points: 12, match: () => null }));
  const keys = [...LPM.GENERAL, LPM.EMERGING, ...LPM.PRACTICAL, ...traits].map((t) => t.key);
  const r = LPM.assess(person({ facts: keys.map((k) => fact('trait', k, { detail: { level: 'confirmed' } })) }), fund({ early: true, traits }));
  assert.equal(r.own, 30);
  assert.equal(r.total, 100);
});

test('a fund with no traits is still scored on general evidence', () => {
  const r = LPM.assess(person({ facts: ['invests_in_funds', 'check_size'].map((k) => fact('trait', k, { detail: { level: 'confirmed' } })) }), fund({ traits: [] }));
  assert.equal(r.bucket, 'call');
  assert.equal(r.general, 45);
});

test('a place in an address, a job title or a firm name is not a thesis', () => {
  const m = LPM.placeMatcher(/\b(?:U\.S\.|New York)/);
  for (const t of ['Founder based in New York', 'Investor living in New York', 'New York-based founder', 'New York']) assert.equal(m(t), null, t);
  for (const t of ['Invests in U.S. startups', 'Backs New York-based founders', 'New York startups']) assert.ok(m(t), t);
  const place = { key: 'ny', label: 'NY', points: 10, place: true, match: m };
  assert.equal(trait(LPM.assess(person({ company: 'New York Venture Lawyers', texts: { company: 'New York Venture Lawyers' } }), fund({ traits: [place] })), 'ny').level, 'unknown');
});

test('a stated no beats what a title or tag suggests', () => {
  const p = (facts) => LPM.assess(person({ title: 'Principal', company: 'Acme Family Office', sen: 1, crm: crm({ gplp: 'LP' }), facts }), fund({ early: true }));
  assert.equal(trait(p([fact('check_size', '$10k max')]), 'check_size').got, 0);
  assert.equal(trait(p([fact('lp_position', 'Not an LP in any funds')]), 'invests_in_funds').got, 0);
  assert.equal(p([fact('trait', 'emerging_managers', { detail: { level: 'excluded' } })]).bucket, 'hold');
});

test('fund sizes and assets beside a check are not the check', () => {
  assert.equal(LPM.topCheck('$25k, manages $2B'), 25000);
  assert.equal(LPM.topCheck('$250k into a $5M fund'), 250000);
});

test('"the fund I run" is not a first fund; Fund I and fund 1s are', () => {
  const at = (v) => trait(LPM.assess(person({ facts: [fact('interest', v)] }), fund({ early: true })), 'emerging_managers').level;
  assert.equal(at('Likes the fund I run'), 'unknown');
  assert.equal(at('Wants Fund I managers'), 'confirmed');
  assert.equal(at('Loves fund 1s'), 'confirmed');
  assert.equal(LPM.isEarly('Fund IV, after the fund I ran'), false);
  assert.equal(LPM.isEarly('Orbit Fund II'), true);
});

test('a denial covers its own clause, not the next one', () => {
  const m = LPM.matcher(['space tech', 'robotics']);
  assert.ok(m('No crypto, backs space tech'));
  assert.equal(m('Does not invest in crypto, space tech or robotics'), null);
});

test('people who raise for funds are connectors, unless they invested in one', () => {
  const p = { title: 'Head of Investor Relations', company: 'Acme' };
  assert.equal(LPM.assess(person(p), fund()).bucket, 'connector');
  assert.equal(LPM.assess(person({ ...p, crm: crm({ deals: [{ deal: 'Other', status: 'Wired' }] }) }), fund()).gp, false);
});

test('an allocator is a firm that allocates, not a word inside a name', () => {
  const level = (title, company) => trait(LPM.assess(person({ title, company, sen: 1 }), fund()), 'decides').level;
  assert.equal(level('President', 'Apex Suspension Systems'), 'unknown');
  assert.equal(level('VP Marketing', 'Acme Foundation'), 'unknown');
  assert.equal(level('Chief Investment Officer', 'Acme Foundation'), 'public');
});

test('a profile guess never counts as told to us, and an existing investor is a warm path', () => {
  assert.equal(trait(LPM.assess(person({ facts: [fact('lp_position', 'LP in two funds', { source: 'li_profiler' })] }), fund()), 'invests_in_funds').level, 'inferred');
  assert.equal(trait(LPM.assess(person({ crm: crm({ rel: 'Invested' }) }), fund()), 'warm_path').level, 'confirmed');
});
