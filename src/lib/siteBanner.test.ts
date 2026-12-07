import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bannerMessages,
  countdownPhrase,
  daysRemaining,
  isBannerLive,
  type SiteBannerConfig,
} from './siteBanner.ts';

const base: SiteBannerConfig = {
  enabled: true,
  id: 'test',
  label: 'Test',
  messages: ['One', 'Two'],
  ctaLabel: 'Go',
  href: 'https://example.com',
  endsAt: '2027-01-01T08:00:00Z',
};

test('isBannerLive respects the enabled flag and null config', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  assert.equal(isBannerLive(base, now), true);
  assert.equal(isBannerLive({ ...base, enabled: false }, now), false);
  assert.equal(isBannerLive(null, now), false);
});

test('isBannerLive hides after endsAt and runs forever without one', () => {
  assert.equal(isBannerLive(base, new Date('2027-01-01T07:59:59Z')), true);
  assert.equal(isBannerLive(base, new Date('2027-01-01T08:00:00Z')), false);
  assert.equal(isBannerLive({ ...base, endsAt: undefined }, new Date('2030-01-01T00:00:00Z')), true);
});

test('isBannerLive refuses a banner with nothing to say or nowhere to go', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  assert.equal(isBannerLive({ ...base, messages: [] }, now), false);
  assert.equal(isBannerLive({ ...base, href: '' }, now), false);
});

test('invalid endsAt is treated as no end date', () => {
  const config = { ...base, endsAt: 'not a date' };
  assert.equal(isBannerLive(config, new Date('2030-01-01T00:00:00Z')), true);
  assert.equal(daysRemaining(config), null);
});

test('countdown rounds up and switches to last day', () => {
  assert.equal(daysRemaining(base, new Date('2026-12-07T08:00:00Z')), 25);
  assert.equal(daysRemaining(base, new Date('2026-12-07T08:00:01Z')), 25);
  assert.equal(countdownPhrase(base, new Date('2026-12-07T08:00:00Z')), '25 days left');
  assert.equal(countdownPhrase(base, new Date('2026-12-31T12:00:00Z')), 'Last day to respond');
  assert.equal(countdownPhrase({ ...base, endsAt: undefined }), null);
});

test('bannerMessages leads with the countdown when there is one', () => {
  const now = new Date('2026-12-07T08:00:00Z');
  assert.deepEqual(bannerMessages(base, now), ['25 days left', 'One', 'Two']);
  assert.deepEqual(bannerMessages({ ...base, endsAt: undefined }, now), ['One', 'Two']);
});

test('countdown drops by one at each midnight Pacific before the close', () => {
  assert.equal(countdownPhrase(base, new Date('2026-12-08T07:59:00Z')), '25 days left');
  assert.equal(countdownPhrase(base, new Date('2026-12-08T08:01:00Z')), '24 days left');
  assert.equal(countdownPhrase(base, new Date('2026-12-30T17:00:00Z')), '2 days left');
  assert.equal(countdownPhrase(base, new Date('2026-12-31T08:30:00Z')), 'Last day to respond');
});
