import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapAuthErrorMessage, parseRetryAfterSeconds } from './authErrors.ts';

test('parseRetryAfterSeconds reads the Supabase throttle message', () => {
  assert.equal(parseRetryAfterSeconds('For security purposes, you can only request this after 37 seconds.'), 37);
  assert.equal(parseRetryAfterSeconds('after 1 second'), 1);
  assert.equal(parseRetryAfterSeconds('Email rate limit exceeded'), null);
  assert.equal(parseRetryAfterSeconds(undefined), null);
});

test('a throttled code request points to the code already sent', () => {
  const message = mapAuthErrorMessage(
    'For security purposes, you can only request this after 42 seconds.',
    'otp_send'
  );
  assert.equal(message.kind, 'plain');
  assert.match(message.kind === 'plain' ? message.text : '', /most recent email.*42 seconds/);
});
