import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agreement, declineReasonLabel, firstCallLabel, fitScore, needsFirstCall, scoreRevealed } from './applicationReview.ts';

test('first call is asked only while undecided and not yet made', () => {
  assert.ok(needsFirstCall({ status: 'new', review_call: null }));
  assert.ok(needsFirstCall({ status: 'on_hold', review_call: null }));
  assert.ok(!needsFirstCall({ status: 'new', review_call: 'invite' }));
  assert.ok(!needsFirstCall({ status: 'invited', review_call: null }));
  assert.ok(!needsFirstCall({ status: 'declined', review_call: null }));
  assert.ok(!needsFirstCall({ status: 'approved', review_call: null }));
});

test('score stays hidden until a first call exists', () => {
  assert.ok(!scoreRevealed({ review_call: null }));
  assert.ok(scoreRevealed({ review_call: 'hold' }));
});

test('agreement between first call and predicted decision', () => {
  assert.equal(agreement('invite', 'invite'), 'agree');
  assert.equal(agreement('decline', 'invite'), 'disagree');
  assert.equal(agreement(null, 'invite'), 'unknown');
  assert.equal(agreement('hold', undefined), 'unknown');
});

test('fit score accepts 1 to 5 only', () => {
  assert.equal(fitScore(4), 4);
  assert.equal(fitScore('3'), 3);
  assert.equal(fitScore(3.25), 3.3);
  assert.equal(fitScore(0), null);
  assert.equal(fitScore(6), null);
  assert.equal(fitScore('high'), null);
  assert.equal(fitScore(null), null);
});

test('labels', () => {
  assert.equal(firstCallLabel('decline'), 'Decline');
  assert.equal(declineReasonLabel('not_investor'), 'Not an investor');
  assert.equal(declineReasonLabel('mystery'), 'mystery');
  assert.equal(declineReasonLabel(null), '');
});
