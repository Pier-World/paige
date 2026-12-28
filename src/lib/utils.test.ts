import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatCurrency } from './utils.ts';

test('compact money drops empty decimals and keeps real ones', () => {
  assert.equal(formatCurrency(250_000, 'USD', true), '$250K');
  assert.equal(formatCurrency(4_000_000, 'USD', true), '$4M');
  assert.equal(formatCurrency(2_500_000, 'USD', true), '$2.5M');
  assert.equal(formatCurrency(1_250_000, 'USD', true), '$1.25M');
  assert.equal(formatCurrency(1_000_000_000, 'USD', true), '$1B');
});

test('compact money moves up a unit when rounding reaches it', () => {
  assert.equal(formatCurrency(999_999, 'USD', true), '$1M');
  assert.equal(formatCurrency(999_999_999, 'USD', true), '$1B');
});

test('small, zero and negative amounts stay readable', () => {
  assert.equal(formatCurrency(500, 'USD', true), '$500');
  assert.equal(formatCurrency(0, 'USD', true), '$0');
  assert.equal(formatCurrency(-250_000, 'USD', true), '-$250K');
});

test('other currencies use their own symbol, unknown codes keep the code', () => {
  assert.equal(formatCurrency(2_500_000, 'eur', true), '€2.5M');
  assert.equal(formatCurrency(2_500_000, 'CAD', true), 'CA$2.5M');
  assert.equal(formatCurrency(2_500_000, 'POINTS', true), 'POINTS 2.5M');
  assert.equal(formatCurrency(2_500_000, '', true), '$2.5M');
});

test('full money is unchanged', () => {
  assert.equal(formatCurrency(250_000), '$250,000');
});
