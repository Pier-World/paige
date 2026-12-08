import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATUSES, daysSince, isOverdue, labelFor } from './membershipApplicationOptions.ts';

test('daysSince and overdue', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  assert.equal(daysSince('2026-12-08T12:00:00Z', now), 22);
  assert.ok(isOverdue('reviewing', '2026-12-08T12:00:00Z', now));
  assert.ok(!isOverdue('invited', '2026-12-08T12:00:00Z', now));
  assert.ok(!isOverdue('new', '2026-12-20T12:00:00Z', now));
});

test('labels come from the shared option list', () => {
  assert.equal(labelFor(STATUSES, 'on_hold'), 'On hold');
  assert.equal(labelFor(STATUSES, 'mystery'), 'mystery');
});
