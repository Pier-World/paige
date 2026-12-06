import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_FILTERS,
  applyFilters,
  buildMatrix,
  cellKey,
  focusOf,
  isDebut,
  isVentureManagerFund,
  regionOf,
  sizeBandOf,
  firmToProgram,
  periodCounts,
  raiseStatus,
  timingTag,
  type ActiveFirmInput,
  sortEvidence,
  summarize,
  summarizeProof,
  titleCase,
  toVentureFund,
  vintageOf,
  weeklyCounts,
  type VentureProgramInput,
} from './ventureTerminal.ts';

const base: VentureProgramInput = {
  program_key: 'k',
  name: 'Example Ventures Fund II, L.P.',
  family_name: 'Example Ventures',
  fund_number: 2,
  strategy: 'venture',
  manager_firm: 'Example Ventures Management LLC',
  city: 'San Francisco',
  state_or_country: 'CA',
  state_or_country_description: 'California',
  offering_amount: 50e6,
  offering_indefinite: false,
  amount_sold: 10e6,
  first_filed_on: '2026-11-03',
  is_new_raise: true,
  prior_fund_count: 1,
  vehicle_names: [],
  tags: [],
};
const fund = (o: Partial<VentureProgramInput>) => ({ ...base, ...o });

test('only venture funds that are not deal SPVs or wrappers are managers', () => {
  assert.equal(isVentureManagerFund(base), true);
  assert.equal(isVentureManagerFund(fund({ strategy: 'private_equity' })), false);
  assert.equal(isVentureManagerFund(fund({ tags: ['notable_spv', 'company:Anthropic'] })), false);
  assert.equal(isVentureManagerFund(fund({ tags: ['access_wrapper'] })), false);
  assert.equal(isVentureManagerFund(fund({ tags: null })), true);
});

test('vintage rows: Fund I includes unnumbered debuts', () => {
  assert.equal(vintageOf(fund({ fund_number: 1 })), 'fund_1');
  assert.equal(vintageOf(fund({ fund_number: null, tags: ['possible_first_fund'], prior_fund_count: 0 })), 'fund_1');
  assert.equal(vintageOf(fund({ fund_number: null, tags: ['possible_first_fund'], prior_fund_count: 3 })), 'unnumbered');
  assert.equal(isDebut(fund({ fund_number: 1, prior_fund_count: 0 })), true);
  assert.equal(isDebut(fund({ fund_number: 1, prior_fund_count: null })), true);
  assert.equal(isDebut(fund({ fund_number: 1, prior_fund_count: 2 })), false, 'a Fund I from an existing manager is not a debut');
  assert.equal(vintageOf(fund({ fund_number: null })), 'unnumbered');
  assert.equal(vintageOf(fund({ fund_number: 2 })), 'fund_2');
  assert.equal(vintageOf(fund({ fund_number: 3 })), 'fund_3');
  assert.equal(vintageOf(fund({ fund_number: 9 })), 'fund_4_plus');
});

test('regions from Form D address', () => {
  assert.equal(regionOf(fund({ city: 'MENLO PARK', state_or_country: 'CA' })), 'bay_area');
  assert.equal(regionOf(fund({ city: 'SAN FRANCSICO', state_or_country: 'CA' })), 'bay_area');
  assert.equal(regionOf(fund({ city: 'Los Angeles', state_or_country: 'CA' })), 'west');
  assert.equal(regionOf(fund({ city: 'San Diego', state_or_country: 'CA' })), 'west');
  assert.equal(regionOf(fund({ city: 'Brooklyn', state_or_country: 'NY' })), 'new_york');
  assert.equal(regionOf(fund({ city: 'Greenwich', state_or_country: 'CT' })), 'new_york');
  assert.equal(regionOf(fund({ city: 'Boston', state_or_country: 'MA' })), 'new_england');
  assert.equal(regionOf(fund({ city: 'Miami', state_or_country: 'FL' })), 'southeast');
  assert.equal(regionOf(fund({ city: 'Austin', state_or_country: 'TX' })), 'central');
  assert.equal(regionOf(fund({ city: 'Tel Aviv', state_or_country: 'L3' })), 'international');
  assert.equal(regionOf(fund({ city: 'George Town', state_or_country: 'E9' })), 'international');
  assert.equal(regionOf(fund({ city: null, state_or_country: null })), 'international');
});

test('size bands use the Form D target; open-ended offerings are their own band', () => {
  assert.equal(sizeBandOf(fund({ offering_amount: 10e6 })), 'micro');
  assert.equal(sizeBandOf(fund({ offering_amount: 25e6 })), 'small');
  assert.equal(sizeBandOf(fund({ offering_amount: 250e6 })), 'mid');
  assert.equal(sizeBandOf(fund({ offering_amount: 2e9 })), 'large');
  assert.equal(sizeBandOf(fund({ offering_indefinite: true })), 'undisclosed');
  assert.equal(sizeBandOf(fund({ offering_amount: null })), 'undisclosed');
});

test('focus is guessed only from words in the names, never defaulted', () => {
  assert.equal(focusOf(fund({ name: 'Northwind AI Fund I, LP' })), 'ai');
  assert.equal(focusOf(fund({ name: 'Helix Bio Ventures II' })), 'bio');
  assert.equal(focusOf(fund({ name: 'Orbit Defense Tech Fund' })), 'frontier');
  assert.equal(focusOf(fund({ name: 'Acme Private Equity Fund III' })), null);
  assert.equal(focusOf(fund({ name: 'Greenspring Opportunities' })), null);
  assert.equal(focusOf(fund({ name: 'Blackbird Ventures' })), null);
  assert.equal(focusOf(fund({ name: 'Example Ventures II', vehicle_names: ['Example Climate Fund II'] })), 'climate');
});

test('titleCase keeps legal suffixes and numerals readable', () => {
  assert.equal(titleCase('ACME VENTURES FUND III, LP'), 'Acme Ventures Fund III, LP');
  assert.equal(titleCase('Already Mixed Case'), 'Already Mixed Case');
});

test('filters, matrix, stats and weekly counts', () => {
  const now = Date.parse('2026-12-05T00:00:00Z');
  const funds = [
    toVentureFund(fund({ program_key: 'a', fund_number: 1, prior_fund_count: 0, first_filed_on: '2026-12-01', name: 'Alpha AI Fund I' })),
    toVentureFund(fund({ program_key: 'b', fund_number: 1, prior_fund_count: 0, first_filed_on: '2026-11-20', city: 'Austin', state_or_country: 'TX' })),
    toVentureFund(fund({ program_key: 'c', fund_number: 4, first_filed_on: '2026-09-10', is_new_raise: false })),
    toVentureFund(fund({ program_key: 'd', fund_number: 1, prior_fund_count: 2, first_filed_on: '2026-12-03', offering_amount: 5e6 })),
  ];
  assert.equal(applyFilters(funds, EMPTY_FILTERS, now).length, 3);
  assert.equal(applyFilters(funds, { ...EMPTY_FILTERS, newRaisesOnly: false }, now).length, 4);
  assert.deepEqual(applyFilters(funds, { ...EMPTY_FILTERS, regions: ['central'] }, now).map((f) => f.program_key), ['b']);
  assert.deepEqual(applyFilters(funds, { ...EMPTY_FILTERS, focus: 'ai' }, now).map((f) => f.program_key), ['a']);
  assert.equal(applyFilters(funds, { ...EMPTY_FILTERS, focus: 'unknown' }, now).length, 2);
  assert.deepEqual(applyFilters(funds, { ...EMPTY_FILTERS, sinceDays: 7 }, now).map((f) => f.program_key).sort(), ['a', 'd']);
  assert.deepEqual(applyFilters(funds, { ...EMPTY_FILTERS, search: 'alpha' }, now).map((f) => f.program_key), ['a']);

  const cells = buildMatrix(funds);
  assert.deepEqual(cells.get(cellKey('fund_1', 'bay_area'))?.map((f) => f.program_key), ['d', 'a']);
  assert.equal(cells.get(cellKey('fund_4_plus', 'bay_area'))?.length, 1);

  const s = summarize(funds, now);
  assert.equal(s.funds, 4);
  assert.equal(s.managers, 1);
  assert.equal(s.debuts, 2);
  assert.equal(s.last30, 3);
  assert.equal(s.targetCapital, 50e6 * 3 + 5e6);

  const weeks = weeklyCounts(funds);
  assert.equal(weeks[0].week, '2026-09-07');
  assert.equal(weeks.at(-1)?.week, '2026-11-30');
  assert.equal(weeks.reduce((n, w) => n + w.total, 0), 4);
  assert.ok(weeks.some((w) => w.total === 0), 'empty weeks are kept');
});

test('summarizeProof counts published items apart from profile pages', () => {
  const s = summarizeProof([
    { kind: 'news', published_on: '2024-02-01' },
    { kind: 'linkedin_post', published_on: '2025-06-10' },
    { kind: 'linkedin_page', published_on: null },
    { kind: 'x_profile', published_on: null },
    { kind: 'press_release', published_on: null },
  ]);
  assert.deepEqual(s, { published: 3, linkedin: 2, x: 1, latest: '2025-06-10' });
  assert.deepEqual(summarizeProof([]), { published: 0, linkedin: 0, x: 0, latest: null });
});

test('sortEvidence puts published items first, newest first, undated last', () => {
  const sorted = sortEvidence([
    { kind: 'linkedin_page', published_on: null, id: 'page' },
    { kind: 'news', published_on: null, id: 'undated' },
    { kind: 'news', published_on: '2021-01-01', id: 'old' },
    { kind: 'press_release', published_on: '2026-04-28', id: 'new' },
  ]);
  assert.deepEqual(sorted.map((r) => r.id), ['new', 'old', 'undated', 'page']);
});

const firm = (over: Partial<ActiveFirmInput> = {}): ActiveFirmInput => ({
  firm_key: 'acme',
  name: 'Acme Ventures',
  website: null,
  hq_city: 'Palo Alto',
  hq_state: 'CA',
  hq_country: 'United States',
  sectors: [],
  stages: [],
  sources: ['sec_form_d'],
  fund_count: 1,
  latest_fund_name: 'Acme Ventures Fund I, L.P.',
  latest_fund_size_usd: 50e6,
  latest_fund_vintage: 2025,
  latest_fund_cik: '1',
  latest_fund_number: null,
  latest_fund_amount_sold_usd: 10e6,
  latest_fund_investors: 12,
  latest_fund_open_ended: false,
  latest_fund_last_filing_on: '2025-03-01',
  last_raise_on: '2025-03-01',
  raise_dates: ['2025-03-01'],
  typical_gap_months: 30,
  next_raise_from: '2026-08-01',
  next_raise_to: '2028-09-01',
  next_raise_basis: 'typical_next_fund',
  listed_active: false,
  ...over,
});

test('firmToProgram places a manager by its headquarters and marks a lone tracked raise as a possible debut', () => {
  const f = toVentureFund(firmToProgram(firm()));
  assert.equal(f.region, 'bay_area');
  assert.equal(f.vintage, 'fund_1');
  assert.equal(f.debut, true);
  assert.equal(f.target, 50e6);
  const listOnly = toVentureFund(firmToProgram(firm({ next_raise_basis: 'list_only', hq_state: null, hq_country: 'Germany' })));
  assert.equal(listOnly.debut, false, 'history unknown, so not called a debut');
  assert.equal(listOnly.region, 'international');
});

test('raiseStatus walks the fundraising cycle', () => {
  const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const f = firm();
  assert.equal(raiseStatus(f, at('2025-12-01')), 'raising');
  assert.equal(raiseStatus(f, at('2026-04-01')), 'soon');
  assert.equal(raiseStatus(f, at('2027-01-01')), 'window');
  assert.equal(raiseStatus(f, at('2029-01-01')), 'past');
  assert.equal(raiseStatus({ ...f, next_raise_from: '2030-01-01', next_raise_to: '2031-01-01' }, at('2026-06-01')), 'later');
  assert.equal(raiseStatus({ ...f, last_raise_on: null }, at('2026-06-01')), 'unknown');
  assert.equal(timingTag({ ...f, next_raise_from: '2030-01-01', next_raise_to: '2031-06-01' }, at('2026-06-01')), 'Next 2030–31');
});

test('periodCounts by month keeps empty months', () => {
  const funds = [firm({ last_raise_on: '2025-01-20' }), firm({ last_raise_on: '2025-03-02' })].map((f) => toVentureFund(firmToProgram(f)));
  assert.deepEqual(periodCounts(funds, 'month').map((m) => [m.week, m.total]), [['2025-01-01', 1], ['2025-02-01', 0], ['2025-03-01', 1]]);
});
