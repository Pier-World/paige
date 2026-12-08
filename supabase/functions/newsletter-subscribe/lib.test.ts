import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomFields,
  hasAnyProfileValue,
  isAllowedOrigin,
  normalizeEmail,
  normalizeLinkedIn,
  parseAttribution,
  parseProfile,
  signToken,
  splitName,
  verifyToken,
} from './lib.ts';

test('normalizeEmail lowercases, trims and rejects junk', () => {
  assert.equal(normalizeEmail('  Alex@Harbor.COM '), 'alex@harbor.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(normalizeEmail('a@b'), null);
  assert.equal(normalizeEmail(42), null);
  assert.equal(normalizeEmail(`${'a'.repeat(250)}@x.com`), null);
});

test('splitName keeps multi-word last names', () => {
  assert.deepEqual(splitName('Alex Morgan'), { first: 'Alex', last: 'Morgan' });
  assert.deepEqual(splitName('Ana de la Cruz'), { first: 'Ana', last: 'de la Cruz' });
  assert.deepEqual(splitName('Cher'), { first: 'Cher', last: null });
  assert.deepEqual(splitName(null), { first: null, last: null });
});

test('normalizeLinkedIn accepts common forms and rejects other hosts', () => {
  assert.equal(normalizeLinkedIn('linkedin.com/in/alex/'), 'https://www.linkedin.com/in/alex');
  assert.equal(normalizeLinkedIn('https://uk.linkedin.com/in/alex'), 'https://www.linkedin.com/in/alex');
  assert.equal(normalizeLinkedIn('https://evil.com/linkedin.com/in/alex'), null);
  assert.equal(normalizeLinkedIn('https://notlinkedin.com/in/x'), null);
  assert.equal(normalizeLinkedIn('linkedin.com'), null);
  assert.equal(normalizeLinkedIn(''), null);
});

test('parseProfile only keeps LP type for allocators and drops unknown options', () => {
  const lp = parseProfile({ role: 'allocating', lp_type: 'family_office', full_name: ' Alex   Morgan ', firm: 'Harbor', city: 'New York' });
  assert.equal(lp.role, 'allocating');
  assert.equal(lp.lpType, 'family_office');
  assert.equal(lp.fullName, 'Alex Morgan');

  const gp = parseProfile({ role: 'raising', lp_type: 'family_office' });
  assert.equal(gp.lpType, null);

  const junk = parseProfile({ role: '__proto__', lp_type: 'toString' });
  assert.equal(junk.role, null);
  assert.equal(junk.lpType, null);
  assert.equal(hasAnyProfileValue(junk), false);
});

test('buildCustomFields sends only filled fields with beehiiv display names', () => {
  const fields = buildCustomFields(parseProfile({ role: 'both', lp_type: 'ria_wealth', full_name: 'Alex Morgan', city: 'NYC' }));
  assert.deepEqual(fields, [
    { name: 'First Name', value: 'Alex' },
    { name: 'Last Name', value: 'Morgan' },
    { name: 'Location', value: 'NYC' },
    { name: 'Pier Role', value: 'Both' },
    { name: 'LP Type', value: 'RIA / wealth' },
  ]);
  assert.deepEqual(buildCustomFields(parseProfile({})), []);
});

test('parseAttribution keeps utm fields and referring site only', () => {
  assert.deepEqual(parseAttribution({ utm_source: 'linkedin', utm_medium: '', evil: 'x', referring_site: 'https://x.com' }), {
    utm_source: 'linkedin',
    referring_site: 'https://x.com',
  });
});

test('isAllowedOrigin matches exact origins and wildcard preview hosts', () => {
  const list = ['https://joinpier.com', 'https://www.joinpier.com', '*.webflow.io'];
  assert.equal(isAllowedOrigin('https://joinpier.com', list), true);
  assert.equal(isAllowedOrigin('https://pier.webflow.io', list), true);
  assert.equal(isAllowedOrigin('http://joinpier.com', list), false);
  assert.equal(isAllowedOrigin('https://joinpier.com.evil.com', list), false);
  assert.equal(isAllowedOrigin('https://evilwebflow.io', list), false);
  assert.equal(isAllowedOrigin(null, list), false);
});

test('tokens round-trip, expire, and reject tampering', async () => {
  const secret = 'test-secret';
  const now = 1_700_000_000;
  const token = await signToken({ sub: 'sub_123', email: 'a@b.co', exp: now + 60 }, secret);
  assert.deepEqual(await verifyToken(token, secret, now), { sub: 'sub_123', email: 'a@b.co', exp: now + 60 });
  assert.equal(await verifyToken(token, secret, now + 61), null);
  assert.equal(await verifyToken(token, 'other-secret', now), null);
  const [payload, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'sub_999', email: 'a@b.co', exp: now + 60 })).toString('base64url');
  assert.equal(await verifyToken(`${forged}.${sig}`, secret, now), null);
  assert.equal(await verifyToken(`${payload}.${sig}.x`, secret, now), null);
  assert.equal(await verifyToken('garbage', secret, now), null);
  assert.equal(await verifyToken(undefined, secret, now), null);
});
