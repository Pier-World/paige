import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { capitalRoleFor, inviteBlocker, inviteHtml, inviteText, memberPreferencesFor, randomToken, sha256Hex, welcomeUrl } from './lib.ts';

const app = {
  id: 'a1', status: 'approved', first_name: 'Ada', last_name: 'L', email: 'ada@example.com', phone: null,
  linkedin_url: 'https://www.linkedin.com/in/ada', city: 'New York City', firm: 'AC', title: 'Partner',
  investor_role: 'both', lp_type: 'endowment', interests: ['co-invests', 'network', 'bogus'], member_id: null,
};

test('capital role mapping', () => {
  assert.equal(capitalRoleFor('lp'), 'lp');
  assert.equal(capitalRoleFor('gp'), 'gp');
  assert.equal(capitalRoleFor('both'), 'gp');
  assert.equal(capitalRoleFor('other'), null);
});

test('member preferences prefill onboarding fields', () => {
  const p = memberPreferencesFor(app);
  assert.equal(p.capital_role, 'gp');
  assert.equal(p.firm, 'AC');
  assert.equal(p.role_label, 'Partner');
  assert.equal(p.primary_city, 'New York City');
  assert.deepEqual(p.preferred_cities, ['New York City']);
  assert.equal(p.investor_type, 'endowment');
  assert.deepEqual(p.interests, ['Directs and co-investments', 'The membership']);
  const gpOnly = memberPreferencesFor({ ...app, investor_role: 'gp', lp_type: 'endowment' });
  assert.equal(gpOnly.investor_type, undefined);
  const other = memberPreferencesFor({ ...app, investor_role: 'other', city: null });
  assert.equal(other.capital_role, undefined);
  assert.deepEqual(other.preferred_cities, []);
});

test('declined applications cannot be invited', () => {
  assert.ok(inviteBlocker({ status: 'declined', member_id: null }));
  assert.equal(inviteBlocker({ status: 'new', member_id: null }), null);
});

test('token hash matches the database/importer hash', async () => {
  const raw = randomToken();
  assert.match(raw, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await sha256Hex(raw), createHash('sha256').update(raw, 'utf8').digest('hex'));
});

test('invite email', () => {
  const url = welcomeUrl('https://pier.vip/', 'abc');
  assert.equal(url, 'https://pier.vip/welcome?token=abc');
  assert.match(inviteText('Ada', url), /https:\/\/pier\.vip\/welcome\?token=abc/);
  assert.ok(inviteHtml('<i>', url).includes('&lt;i&gt;'));
});
