import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  collectionRoot,
  isCollectionIndex,
  isDetailOf,
} from './routeMemory.ts';

describe('routeMemory', () => {
  it('maps collection and detail paths', () => {
    assert.equal(collectionRoot('/deals'), '/deals');
    assert.equal(collectionRoot('/deals/acme'), '/deals');
    assert.equal(collectionRoot('/events'), '/events');
    assert.equal(collectionRoot('/partners/x'), '/partners');
    assert.equal(collectionRoot('/dashboard'), null);
  });

  it('distinguishes collection indexes from detail routes', () => {
    assert.equal(isCollectionIndex('/deals'), true);
    assert.equal(isCollectionIndex('/deals/acme'), false);
    assert.equal(isDetailOf('/deals/acme', '/deals'), true);
    assert.equal(isDetailOf('/deals', '/deals'), false);
  });
});
