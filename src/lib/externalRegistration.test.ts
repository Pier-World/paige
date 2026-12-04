import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registrationPlatformName } from './externalRegistration.ts';

test('registrationPlatformName names common event platforms', () => {
  assert.equal(registrationPlatformName('https://luma.com/kn47xert'), 'Luma');
  assert.equal(registrationPlatformName('https://lu.ma/abc'), 'Luma');
  assert.equal(registrationPlatformName('https://www.eventbrite.com/e/123'), 'Eventbrite');
  assert.equal(registrationPlatformName('https://www.example.org/rsvp'), 'example.org');
  assert.equal(registrationPlatformName('not a url'), 'the event page');
  assert.equal(registrationPlatformName(undefined), 'the event page');
});
