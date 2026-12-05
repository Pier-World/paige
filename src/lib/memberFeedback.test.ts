import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FEEDBACK_MESSAGE_MAX,
  buildFeedbackInsert,
  feedbackPageContext,
  isFeedbackCategory,
  validateFeedback,
} from './memberFeedback.ts';

test('validateFeedback requires a real message', () => {
  assert.ok(validateFeedback({ message: '  ', category: null }));
  assert.ok(validateFeedback({ message: 'ok', category: null }));
  assert.equal(validateFeedback({ message: 'Love the deal flow', category: null }), null);
  assert.equal(validateFeedback({ message: 'Filters reset', category: 'bug' }), null);
});

test('validateFeedback caps length', () => {
  assert.ok(validateFeedback({ message: 'a'.repeat(FEEDBACK_MESSAGE_MAX + 1), category: null }));
  assert.equal(validateFeedback({ message: 'a'.repeat(FEEDBACK_MESSAGE_MAX), category: null }), null);
});

test('validateFeedback rejects unknown categories', () => {
  // @ts-expect-error runtime guard for values that bypass the type
  assert.ok(validateFeedback({ message: 'Hello there', category: 'pricing' }));
  assert.equal(isFeedbackCategory('idea'), true);
  assert.equal(isFeedbackCategory('nope'), false);
});

test('feedbackPageContext keeps path and query, drops empty search', () => {
  assert.equal(feedbackPageContext({ pathname: '/events', search: '?tab=past' }), '/events?tab=past');
  assert.equal(feedbackPageContext({ pathname: '/deals', search: '' }), '/deals');
  assert.equal(feedbackPageContext({ pathname: '/deals', search: '?' }), '/deals');
  assert.equal(feedbackPageContext({ pathname: '' }), '/');
});

test('buildFeedbackInsert trims the message and bounds the user agent', () => {
  const row = buildFeedbackInsert(
    { message: '  Add a calendar export \n', category: 'idea' },
    { userId: 'u1', page: '/events', userAgent: 'x'.repeat(900) }
  );
  assert.equal(row.message, 'Add a calendar export');
  assert.equal(row.category, 'idea');
  assert.equal(row.user_id, 'u1');
  assert.equal(row.page, '/events');
  assert.equal(row.user_agent?.length, 500);
  assert.equal(
    buildFeedbackInsert({ message: 'Hi there', category: null }, { userId: 'u', page: '/' }).user_agent,
    null
  );
});
