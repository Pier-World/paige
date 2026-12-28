import assert from 'node:assert/strict';
import test from 'node:test';
import { dealFacts, dealProgress, formatCloseDate, hasLockedTerms, isPastCloseDate } from './dealFacts.ts';

const now = new Date(2026, 11, 14, 12);
const deal = {
  minCommitment: 250_000,
  targetSize: 150_000_000,
  raisedSize: 62_000_000,
  allocationSubscribedPercent: 41,
  currencyCode: 'USD',
  closeDate: '2027-01-28',
};
const empty = {
  ...deal,
  minCommitment: 0,
  targetSize: 0,
  raisedSize: 0,
  allocationSubscribedPercent: 0,
  closeDate: '',
};

test('a close date prints the day that was entered, in any time zone', () => {
  const original = process.env.TZ;
  try {
    for (const zone of ['America/Los_Angeles', 'UTC', 'Asia/Tokyo']) {
      process.env.TZ = zone;
      assert.match(formatCloseDate('2026-12-31', 'long'), /December 31, 2026/, zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('a close date is past only after the whole day is over', () => {
  assert.equal(isPastCloseDate('2026-12-14', now), false);
  assert.equal(isPastCloseDate('2026-12-13', now), true);
  assert.equal(isPastCloseDate('', now), false);
  assert.equal(isPastCloseDate('rolling', now), false);
});

test('listings show the terms they have, in order', () => {
  assert.deepEqual(
    dealFacts(deal, { now }).map((fact) => fact.label),
    ['Minimum', 'Raised', 'Closes']
  );
  assert.deepEqual(
    dealFacts(deal, { now, omitProgress: true }).map((fact) => fact.label),
    ['Minimum', 'Closes']
  );
  assert.deepEqual(dealFacts(empty, { now }), []);
});

test('a target without progress shows as a target, and a past date says Closed', () => {
  const labels = dealFacts(
    { ...deal, raisedSize: 0, allocationSubscribedPercent: 0, closeDate: '2026-12-01' },
    { now }
  ).map((fact) => fact.label);
  assert.deepEqual(labels, ['Minimum', 'Target', 'Closed']);
});

test('progress stays within 0 and 100 percent', () => {
  assert.equal(dealProgress({ ...deal, allocationSubscribedPercent: 130 })?.percent, 100);
  assert.equal(dealProgress({ ...deal, allocationSubscribedPercent: 41.25 })?.percentLabel, '41.3%');
  assert.equal(dealProgress(empty), null);
});

test('locked terms are only mentioned when there are terms to unlock', () => {
  assert.equal(hasLockedTerms({ termsLocked: true, termHints: undefined }), false);
  assert.equal(hasLockedTerms({ termsLocked: false }), false);
});
