import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';
import { importWithChunkReloadOnce, isChunkLoadError } from './chunkLoadRetry.ts';

const SAFARI_MIME_ERROR = new TypeError(
  "'text/html' is not a valid JavaScript MIME type for module script 'https://pier.vip/assets/AtlasAdmin-Yi7ZkXGY.js'."
);

let reloads = 0;
let store: Map<string, string>;

function stubGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

/** Lets the import promise settle; a reload leaves the returned promise pending on purpose. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  reloads = 0;
  store = new Map();
  stubGlobal('window', { location: { reload: () => { reloads += 1; } } });
  stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'sessionStorage');
});

test('recognises every browser wording for a missing chunk', () => {
  for (const message of [
    'Failed to fetch dynamically imported module: https://pier.vip/assets/DealsPage-abc.js',
    'error loading dynamically imported module: https://pier.vip/assets/DealsPage-abc.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/DealsPage-abc.css',
    SAFARI_MIME_ERROR.message,
  ]) {
    assert.equal(isChunkLoadError(new TypeError(message)), true, message);
    assert.equal(isChunkLoadError({ message }), true, message);
  }
});

test('leaves ordinary errors alone', () => {
  for (const error of [null, undefined, new Error('Network request failed'), new TypeError('x is not a function')]) {
    assert.equal(isChunkLoadError(error), false);
  }
});

test("reloads once on Safari's stale chunk error", async () => {
  void importWithChunkReloadOnce(() => Promise.reject(SAFARI_MIME_ERROR));
  await settle();
  assert.equal(reloads, 1);
});

test('surfaces the error instead of reloading again when the chunk is still missing', async () => {
  void importWithChunkReloadOnce(() => Promise.reject(SAFARI_MIME_ERROR));
  await settle();
  await assert.rejects(importWithChunkReloadOnce(() => Promise.reject(SAFARI_MIME_ERROR)), SAFARI_MIME_ERROR);
  assert.equal(reloads, 1);
});

test('a successful load re-arms the reload for the next deploy', async () => {
  void importWithChunkReloadOnce(() => Promise.reject(SAFARI_MIME_ERROR));
  await settle();
  assert.equal(await importWithChunkReloadOnce(() => Promise.resolve('page')), 'page');
  void importWithChunkReloadOnce(() => Promise.reject(SAFARI_MIME_ERROR));
  await settle();
  assert.equal(reloads, 2);
});

test('does not reload when storage is blocked, since a loop could not be detected', async () => {
  const blocked = () => { throw new Error('SecurityError'); };
  stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  await assert.rejects(importWithChunkReloadOnce(() => Promise.reject(SAFARI_MIME_ERROR)), SAFARI_MIME_ERROR);
  assert.equal(reloads, 0);
});

test('an ordinary error is rethrown without a reload', async () => {
  const error = new Error('boom');
  await assert.rejects(importWithChunkReloadOnce(() => Promise.reject(error)), error);
  assert.equal(reloads, 0);
});
