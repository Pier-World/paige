import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  dashboardSummary,
  dealKind,
  descriptionParagraphs,
  groupDealsByStatus,
  sortCapitalDealsForDealFlow,
} from './capitalDeals.ts';
import { LOCKED_DEAL_TERMS, termHintsFromPreviewFlags } from './dealPreview.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('Deal Flow sorts Closing Soon before Open, then Closed', () => {
  const sorted = sortCapitalDealsForDealFlow([
    { id: 'open-late', status: 'open' as const, closeDate: '2026-12-01' },
    { id: 'closed', status: 'closed' as const, closeDate: '2026-01-01' },
    { id: 'closing-late', status: 'closing' as const, closeDate: '2026-08-01' },
    { id: 'open-soon', status: 'open' as const, closeDate: '2026-06-01' },
    { id: 'closing-soon', status: 'closing' as const, closeDate: '2026-05-01' },
  ]);

  assert.deepEqual(
    sorted.map((deal) => deal.id),
    ['closing-soon', 'closing-late', 'open-soon', 'open-late', 'closed']
  );
});

test('Deal Flow pins a lower sort_order first within a status, then sorts by close date', () => {
  const sorted = sortCapitalDealsForDealFlow([
    { id: 'closing-dated', status: 'closing' as const, closeDate: '2026-12-31', sortOrder: 10 },
    { id: 'open-pinned', status: 'open' as const, sortOrder: -5 },
    { id: 'closing-pinned', status: 'closing' as const, sortOrder: 0 },
    { id: 'closing-dated-same-pin', status: 'closing' as const, closeDate: '2026-12-20', sortOrder: 10 },
    { id: 'open-default', status: 'open' as const, closeDate: '2026-01-01' },
  ]);

  assert.deepEqual(
    sorted.map((deal) => deal.id),
    ['closing-pinned', 'closing-dated-same-pin', 'closing-dated', 'open-pinned', 'open-default']
  );
});

test('Deal Flow introduces Vestera relationship before opportunities', () => {
  const src = readFileSync(join(root, 'src/pages/capital-markets/DealsPage.tsx'), 'utf8');
  assert.match(src, /title="Deal Flow"/);
  assert.match(src, /Vestera\s+Capital Partners/);
});

test('Standard previews keep performance and terms off the client', () => {
  assert.equal(LOCKED_DEAL_TERMS.targetIrr, 0);
  assert.equal(LOCKED_DEAL_TERMS.minCommitment, 0);
  assert.equal(LOCKED_DEAL_TERMS.targetSize, 0);
  assert.equal(LOCKED_DEAL_TERMS.returnDisplay, '');
  assert.equal(LOCKED_DEAL_TERMS.closeDate, '');
  assert.equal(LOCKED_DEAL_TERMS.termsLocked, true);

  const hints = termHintsFromPreviewFlags({
    has_target: true,
    has_min_commitment: false,
    has_return: true,
    has_close_date: true,
    has_progress: false,
    has_holding_period: false,
    has_liquidity: false,
    has_vintage: false,
    has_moic: true,
  });
  assert.equal(hints.target, true);
  assert.equal(hints.minCommitment, false);
  assert.equal(hints.return, true);
  assert.equal(hints.moic, true);
});

test('published deal preview SQL does not return performance or terms', () => {
  const sql = readFileSync(
    join(root, 'supabase/migrations/20261124201545_standard_member_deal_previews.sql'),
    'utf8'
  );
  const returns = sql.slice(sql.indexOf('RETURNS TABLE'), sql.indexOf('LANGUAGE sql'));
  for (const column of [
    'target_irr',
    'moic_target',
    'return_display',
    'min_commitment',
    'target_size',
    'raised_size',
    'contacts',
    'internal_notes',
    'close_date',
    'holding_period_years',
    'liquidity_note',
  ]) {
    assert.equal(new RegExp(`\\b${column}\\b`).test(returns), false, column);
  }
  assert.match(returns, /has_return boolean/);
  assert.match(sql, /published_at IS NOT NULL/);
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public.published_capital_deal_previews\(uuid, text\) TO authenticated/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public.published_capital_deal_previews\(uuid, text\) FROM anon/);
});

test('descriptionParagraphs splits on blank lines and joins wrapped lines', () => {
  assert.deepEqual(descriptionParagraphs('First line\nstill first.\n\n  \n\nSecond.\r\n\r\nThird.'), [
    'First line still first.',
    'Second.',
    'Third.',
  ]);
  assert.deepEqual(descriptionParagraphs('One paragraph only.'), ['One paragraph only.']);
  assert.deepEqual(descriptionParagraphs(''), []);
  assert.deepEqual(descriptionParagraphs(null), []);
});

test('a deal has one plain label for what it is', () => {
  assert.equal(dealKind({ type: 'fund', assetClass: 'Hedge Fund' }), 'Hedge fund');
  assert.equal(dealKind({ type: 'fund', assetClass: 'Venture Capital' }), 'Venture capital fund');
  assert.equal(dealKind({ type: 'secondary', assetClass: 'Secondaries' }), 'Secondary');
  assert.equal(dealKind({ type: 'co-invest', assetClass: 'AI' }), 'AI co-invest');
  assert.equal(dealKind({ type: 'spv', assetClass: ' ' }), 'SPV');
});

test('Deal Flow sections leave pending deals out', () => {
  const groups = groupDealsByStatus([
    { id: 'a', status: 'pending' as const },
    { id: 'b', status: 'open' as const },
    { id: 'c', status: 'closing' as const },
    { id: 'd', status: 'closed' as const },
  ]);
  assert.deepEqual(
    [groups.closing, groups.open, groups.closed].map((deals) => deals.map((deal) => deal.id)),
    [['c'], ['b'], ['d']]
  );
});

test('the dashboard line names what needs attention, or nothing', () => {
  assert.equal(dashboardSummary(0, null), null);
  assert.equal(dashboardSummary(1, null), 'One deal is closing soon.');
  assert.equal(dashboardSummary(12, null), '12 deals are closing soon.');
  assert.equal(
    dashboardSummary(2, 'Jan 27'),
    'Two deals are closing soon, and the next gathering is Jan 27.'
  );
  assert.equal(dashboardSummary(0, 'Jan 27'), 'The next gathering is Jan 27.');
});

test('Standard previews name closed deals, keep open ones private, and leak no terms', () => {
  const sql = readFileSync(
    join(root, 'supabase/migrations/20261228230000_deal_photos_and_closed_names.sql'),
    'utf8'
  );
  assert.match(sql, /WHEN deals\.status = 'closed' THEN deals\.name/);
  assert.match(sql, /ELSE COALESCE\(NULLIF\(btrim\(deals\.public_name\), ''\), deals\.name\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.published_capital_deal_previews\(uuid, text\) FROM anon/);

  const returned = /RETURNS TABLE \(([\s\S]*?)\n\)/.exec(sql)?.[1] ?? '';
  assert.match(returned, /cover_image_url/);
  for (const column of ['public_name', 'target_size', 'raised_size', 'min_commitment', 'target_irr', 'moic_target', 'close_date', 'return_display']) {
    assert.doesNotMatch(returned, new RegExp(`^\\s*${column}\\s`, 'm'), column);
  }
});
