import assert from 'node:assert/strict';
import test from 'node:test';
import { accreditationPreferences } from './accreditation.ts';
import { buildDashboardOrientedSteps, orientationProgress, type JoinedGathering } from './orientationSteps.ts';
import type { UserPreferences } from '../types/index.ts';

const joined: JoinedGathering = { id: 'dinner', title: 'Pier dinner' };

function steps(overrides: Partial<Parameters<typeof buildDashboardOrientedSteps>[0]> = {}) {
  return buildDashboardOrientedSteps({
    loading: false,
    calendarError: false,
    capitalRole: 'lp',
    firm: 'Vestera Capital Partners',
    city: 'San Francisco',
    joinedEvent: null,
    hasUpcoming: true,
    preferences: { capital_role: 'lp', firm: 'Vestera Capital Partners', primary_city: 'San Francisco' },
    ...overrides,
  });
}

test('join a gathering opens the events page instead of one registration link', () => {
  const gathering = steps().find((step) => step.id === 'gathering');
  assert.equal(gathering?.state, 'open');
  assert.equal(gathering?.href, '/events');
  assert.equal(gathering?.detail, 'See upcoming gatherings.');
  assert.equal(gathering?.href.startsWith('http'), false);
});

test('a joined gathering stays on the events page', () => {
  const gathering = steps({ joinedEvent: joined, hasUpcoming: true }).find((step) => step.id === 'gathering');
  assert.equal(gathering?.state, 'done');
  assert.equal(gathering?.href, '/events#event-dinner');
});

test('accreditation is a later step and stays open until it is confirmed', () => {
  const oriented = steps();
  assert.deepEqual(
    oriented.map((step) => step.id),
    ['role', 'place', 'gathering', 'accreditation', 'share-opportunity']
  );
  const accreditation = oriented[3];
  assert.equal(accreditation.state, 'open');
  assert.equal(accreditation.href, '/profile/personal#accreditation');
  assert.equal(accreditation.detail, 'Confirm whether you are an accredited investor.');
});

test('share an opportunity opens deals and completes after compose', () => {
  const open = steps().find((step) => step.id === 'share-opportunity');
  assert.equal(open?.state, 'open');
  assert.equal(open?.href, '/deals');
  assert.equal(
    open?.detail,
    'Submit your first co-invest or fund opportunity with the community.'
  );

  const done = steps({ opportunityShared: true }).find((step) => step.id === 'share-opportunity');
  assert.equal(done?.state, 'done');
  assert.equal(done?.detail, 'Submitted for Pier review.');
});

test('accreditation confirmed in onboarding or profile completes the step', () => {
  const confirmed = accreditationPreferences(
    { confirmed: true, basis: 'net_worth', qualifiedPurchaser: false, declined: false },
    '2026-10-27T00:00:00.000Z'
  ) as UserPreferences;
  const declined = accreditationPreferences(
    { confirmed: false, basis: null, qualifiedPurchaser: null, declined: true },
    '2026-10-27T00:00:00.000Z'
  ) as UserPreferences;

  const verified = steps({ preferences: confirmed }).find((step) => step.id === 'accreditation');
  assert.equal(verified?.state, 'done');
  assert.equal(verified?.detail, 'Verified · Net worth');

  const notAccredited = steps({ preferences: declined }).find((step) => step.id === 'accreditation');
  assert.equal(notAccredited?.state, 'done');
  assert.equal(notAccredited?.detail, 'Not accredited');

  const legacy = steps({ preferences: { accredited_investor: 'Yes' } }).find(
    (step) => step.id === 'accreditation'
  );
  assert.equal(legacy?.state, 'open');
});

test('an empty calendar waits on Pier instead of counting as done', () => {
  const oriented = steps({ hasUpcoming: false });
  assert.equal(oriented.find((step) => step.id === 'gathering')?.state, 'waiting');

  const progress = orientationProgress(oriented);
  assert.equal(progress.done, 2);
  assert.equal(progress.total, 4);
  assert.equal(progress.percent, 50);
  assert.equal(progress.next?.id, 'accreditation');
});

test('an empty calendar does not hold back a member who did everything else', () => {
  const preferences = accreditationPreferences(
    { confirmed: true, basis: 'net_worth', qualifiedPurchaser: false, declined: false },
    '2026-10-27T00:00:00.000Z'
  ) as UserPreferences;
  const finished = { preferences, opportunityShared: true };

  const waiting = orientationProgress(steps({ ...finished, hasUpcoming: false }));
  assert.equal(waiting.complete, true);
  assert.equal(waiting.next, undefined);

  const reopened = orientationProgress(steps({ ...finished, hasUpcoming: true }));
  assert.equal(reopened.complete, false);
  assert.equal(reopened.next?.id, 'gathering');
});

test('progress over no steps is empty, not complete', () => {
  assert.deepEqual(orientationProgress([]), {
    done: 0,
    total: 0,
    percent: 0,
    complete: false,
    next: undefined,
  });
});
