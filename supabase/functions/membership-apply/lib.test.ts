import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTERESTS,
  LP_TYPES,
  isAllowedOrigin,
  normalizeLinkedIn,
  normalizePhone,
  parseApplication,
  receiptHtml,
  receiptText,
  summaryLine,
} from './lib.ts';

const base = {
  first_name: ' Ada ',
  last_name: 'Lovelace',
  email: 'Ada@Example.COM ',
  linkedin_url: 'linkedin.com/in/ada/',
  city: 'New York City',
  firm: 'Analytical Capital',
  title: 'Partner',
  consent: true,
};

test('LP application keeps LP fields and drops GP fields', () => {
  const { value, errors } = parseApplication({
    ...base,
    investor_role: 'lp',
    lp_type: 'single_family_office',
    check_size: '1m_5m',
    fund_number: '2',
    raising_now: 'yes',
    interests: ['co-invests', 'bogus', 'co-invests', 'network'],
  });
  assert.deepEqual(errors, {});
  assert.equal(value!.email, 'ada@example.com');
  assert.equal(value!.first_name, 'Ada');
  assert.equal(value!.linkedin_url, 'https://www.linkedin.com/in/ada');
  assert.equal(value!.fund_number, null);
  assert.equal(value!.raising_now, null);
  assert.deepEqual(value!.interests, ['co-invests', 'network']);
});

test('GP branch questions are required for GP and both', () => {
  for (const role of ['gp', 'both']) {
    const { value, errors } = parseApplication({ ...base, investor_role: role });
    assert.equal(value, null);
    for (const key of ['fund_number', 'fund_target_size', 'fund_strategy', 'raising_now']) assert.ok(errors[key], `${role} ${key}`);
    assert.equal(Boolean(errors.lp_type), role === 'both');
  }
  const { value } = parseApplication({
    ...base,
    investor_role: 'gp',
    fund_number: '1',
    fund_target_size: 'under_50m',
    fund_strategy: 'venture',
    raising_now: 'no',
  });
  assert.equal(value!.raising_now, false);
  assert.equal(value!.lp_type, null);
});

test('other role needs no branch answers', () => {
  const { value, errors } = parseApplication({ ...base, investor_role: 'other' });
  assert.deepEqual(errors, {});
  assert.equal(value!.investor_role, 'other');
});

test('missing basics, bad LinkedIn, bad phone and no consent are reported', () => {
  const { value, errors } = parseApplication({ email: 'nope', linkedin_url: 'twitter.com/ada', phone: '12', investor_role: 'x' });
  assert.equal(value, null);
  for (const key of ['first_name', 'last_name', 'email', 'linkedin_url', 'phone', 'city', 'firm', 'title', 'investor_role', 'consent']) {
    assert.ok(errors[key], key);
  }
});

test('normalizeLinkedIn accepts profile links only', () => {
  assert.equal(normalizeLinkedIn('https://uk.linkedin.com/in/jane-doe-1a2b/?utm=x'), 'https://www.linkedin.com/in/jane-doe-1a2b');
  assert.equal(normalizeLinkedIn('www.linkedin.com/company/pier'), null);
  assert.equal(normalizeLinkedIn('https://evil-linkedin.com/in/x'), null);
  assert.equal(normalizeLinkedIn(''), null);
});

test('normalizePhone', () => {
  assert.equal(normalizePhone('+1 (212) 555-0100'), '+1 (212) 555-0100');
  assert.equal(normalizePhone('call me'), null);
});

test('isAllowedOrigin', () => {
  const list = ['https://joinpier.com', 'https://www.joinpier.com', '*.webflow.io'];
  assert.ok(isAllowedOrigin('https://www.joinpier.com', list));
  assert.ok(isAllowedOrigin('https://join-pier.webflow.io', list));
  assert.ok(!isAllowedOrigin('http://joinpier.com', list));
  assert.ok(!isAllowedOrigin('https://joinpier.com.evil.io', list));
  assert.ok(!isAllowedOrigin(null, list));
});

test('option values match the platform profile values', () => {
  assert.ok(LP_TYPES.some((o) => o.value === 'single_family_office'));
  assert.deepEqual(
    INTERESTS.map((o) => o.value),
    ['exclusive-funds', 'co-invests', 'network', 'gatherings', 'emerging-managers'],
  );
});

test('receipt email escapes the name and promises 3 to 4 weeks', () => {
  const html = receiptHtml('<b>Ada</b>');
  assert.ok(html.includes('&lt;b&gt;Ada&lt;/b&gt;'));
  assert.ok(!html.includes('<b>Ada'));
  assert.match(receiptText('Ada'), /3 to 4 weeks/);
  assert.match(receiptText('Ada'), /^Hi Ada,/);
});

test('summaryLine describes both sides', () => {
  const line = summaryLine({
    first_name: 'Ada', last_name: 'L', title: 'Partner', firm: 'AC', city: 'NYC',
    investor_role: 'both', lp_type: 'endowment', check_size: '5m_25m',
    fund_number: '2', fund_target_size: '50m_150m', fund_strategy: 'venture', raising_now: true,
  });
  assert.match(line, /LP: Endowment, \$5M to \$25M checks; GP: Fund II, Venture, \$50M to \$150M, raising now/);
});
