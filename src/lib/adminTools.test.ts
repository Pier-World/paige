import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_TOOLS,
  adminToolHref,
  adminToolProblems,
  adminToolsFor,
  isAdmin,
  isAdminPath,
  type AdminTool,
} from './adminTools.ts';

test('only members with role admin are admins', () => {
  assert.equal(isAdmin({ role: 'admin' }), true);
  assert.equal(isAdmin({ role: 'member' }), false);
  assert.equal(isAdmin({ role: 'Admin' }), false);
  assert.equal(isAdmin({ role: '' }), false);
  assert.equal(isAdmin({ role: null }), false);
  assert.equal(isAdmin({}), false);
  assert.equal(isAdmin(null), false);
  assert.equal(isAdmin(undefined), false);
});

test('non-admins get no tools at all', () => {
  assert.deepEqual(adminToolsFor({ role: 'member' }), []);
  assert.deepEqual(adminToolsFor(null), []);
  assert.deepEqual(adminToolsFor(undefined), []);
});

test('admins get every configured tool in order', () => {
  assert.deepEqual(adminToolsFor({ role: 'admin' }), ADMIN_TOOLS);
  const custom: AdminTool[] = [
    { id: 'x', label: 'X', description: '', icon: 'radar', kind: 'route', path: '/admin/x' },
  ];
  assert.deepEqual(adminToolsFor({ role: 'admin' }, custom), custom);
});

test('the shipped tool list is valid', () => {
  assert.deepEqual(adminToolProblems(ADMIN_TOOLS), []);
  assert.ok(ADMIN_TOOLS.length > 0);
});

test('the requested tools are listed', () => {
  const ids = ADMIN_TOOLS.map((tool) => tool.id);
  for (const id of ['applications', 'venture-terminal', 'network-atlas']) {
    assert.ok(ids.includes(id), `${id} missing`);
  }
});

test('every route tool is an admin path', () => {
  for (const tool of ADMIN_TOOLS) {
    if (tool.kind === 'route') assert.ok(isAdminPath(tool.path), tool.path);
  }
});

test('problems are reported for bad entries', () => {
  const bad = [
    { id: 'a', label: 'A', description: '', icon: 'radar', kind: 'route', path: '/dashboard' },
    { id: 'a', label: ' ', description: '', icon: 'radar', kind: 'route', path: '/admin/b' },
    { id: 'c', label: 'C', description: '', icon: 'atlas', kind: 'external', url: 'http://example.com' },
    { id: 'd', label: 'D', description: '', icon: 'atlas', kind: 'route', path: '/admin/b' },
  ] as unknown as AdminTool[];
  const problems = adminToolProblems(bad);
  assert.ok(problems.some((p) => p.startsWith('route outside')));
  assert.ok(problems.some((p) => p === 'duplicate id: a'));
  assert.ok(problems.some((p) => p.startsWith('missing label')));
  assert.ok(problems.some((p) => p.startsWith('external link must be https')));
  assert.ok(problems.some((p) => p === 'duplicate link: /admin/b'));
});

test('admin path detection', () => {
  assert.equal(isAdminPath('/admin'), true);
  assert.equal(isAdminPath('/admin/venture'), true);
  assert.equal(isAdminPath('/administrator'), false);
  assert.equal(isAdminPath('/dashboard'), false);
});

test('href picks path or url', () => {
  const route = ADMIN_TOOLS.find((t) => t.kind === 'route')!;
  const ext: AdminTool = { id: 'x', label: 'X', description: '', icon: 'atlas', kind: 'external', url: 'https://example.com' };
  assert.ok(adminToolHref(route).startsWith('/admin/'));
  assert.equal(adminToolHref(ext), 'https://example.com');
});
