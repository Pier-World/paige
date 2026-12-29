import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bannerDaysLeft, daysLeftLabel, isBannerLive, type SiteBannerConfig } from './siteBanner.ts';

const base: SiteBannerConfig = {
  enabled: true,
  id: 'test',
  label: 'Test',
  shortLabel: 'Test',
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
  assert.equal(isBannerLive({ ...base, label: '' }, now), false);
  assert.equal(isBannerLive({ ...base, href: '' }, now), false);
});

test('invalid endsAt is treated as no end date', () => {
  const config = { ...base, endsAt: 'not a date' };
  assert.equal(isBannerLive(config, new Date('2030-01-01T00:00:00Z')), true);
});

test('the countdown turns over at the time of day the banner ends', () => {
  // endsAt is midnight Pacific after December 31.
  assert.equal(bannerDaysLeft(base, new Date('2026-12-29T07:59:59Z')), 3); // Dec 28, 11:59 PM Pacific
  assert.equal(bannerDaysLeft(base, new Date('2026-12-29T08:00:00Z')), 2); // Dec 29, midnight
  assert.equal(bannerDaysLeft(base, new Date('2026-12-30T20:00:00Z')), 1);
  assert.equal(bannerDaysLeft(base, new Date('2026-12-31T08:00:00Z')), 0);
  assert.equal(bannerDaysLeft(base, new Date('2027-01-01T07:59:59Z')), 0);
});

test('the countdown never goes negative and needs a valid end date', () => {
  assert.equal(bannerDaysLeft(base, new Date('2027-02-01T00:00:00Z')), 0);
  assert.equal(bannerDaysLeft({ ...base, endsAt: undefined }), null);
  assert.equal(bannerDaysLeft({ ...base, endsAt: 'not a date' }), null);
});

test('days left reads as a phrase', () => {
  assert.equal(daysLeftLabel(12), '12 days left');
  assert.equal(daysLeftLabel(1), '1 day left');
  assert.equal(daysLeftLabel(0), 'Last day');
});
