import assert from 'node:assert/strict';
import test from 'node:test';
import { needsFullScan, scanDogs, shouldAlert } from './discovery.ts';
import { parsePage, type Animal } from './verhuisdieren.ts';
import { isWantedBreed } from './match.ts';

const now = '2026-12-14T12:00:00Z';
const dog = (id: number, reserved = false, publishedAt = now): Animal => ({
  id, name: 'Dog', race: 'Golden Retriever', age: null, slug: 'dog', thumbnail: null,
  publishedAt, updatedAt: null, isReserved: reserved, address: null,
});

test('new reserved dogs alert; previously reserved dogs can alert again', () => {
  const seen = new Set([1]);
  assert.equal(shouldAlert(dog(1, true), seen, {}, new Set()), false);
  assert.equal(shouldAlert(dog(2, true), seen, {}, new Set()), true);
  assert.equal(shouldAlert(dog(1), seen, {}, new Set()), false);
  assert.equal(shouldAlert(dog(1), seen, { '1': true }, new Set()), true);
  assert.equal(shouldAlert(dog(2), seen, {}, new Set()), true);
  assert.equal(shouldAlert(dog(1), seen, {}, new Set([1])), true);
});

test('scan extends beyond minimum pages for recent listings and deduplicates IDs', async () => {
  const pages = [ [dog(1)], [dog(1), dog(2)], [dog(3, false, '2026-12-13T00:00:00Z')], [dog(4)] ];
  const result = await scanDogs(async page => ({ animals: pages[page - 1]!, lastPage: pages.length }), 2, false, now);
  assert.deepEqual([...result.dogs.keys()], [1, 2, 3]);
  assert.equal(result.complete, false);
});

test('full scan finds older listings', async () => {
  const result = await scanDogs(async page => ({ animals: [dog(page, false, '2026-12-12T00:00:00Z')], lastPage: 4 }), 2, true, now);
  assert.equal(result.dogs.size, 4);
  assert.equal(result.complete, true);
});

test('missing checkpoint, daily reconciliation or pending alerts trigger full scan', () => {
  const state = { initializedAt: now, seenIds: [], lastFullScan: now, lastSuccessfulCheck: now };
  assert.equal(needsFullScan(state, Date.parse(now)), false);
  assert.equal(needsFullScan({ ...state, lastFullScan: undefined }, Date.parse(now)), true);
  assert.equal(needsFullScan(state, Date.parse(now) + 86400000), true);
  assert.equal(needsFullScan({ ...state, pendingIds: [1] }, Date.parse(now)), true);
});

test('invalid API availability or pagination cannot be mistaken for valid data', () => {
  assert.throws(() => parsePage({ data: [{ ...dog(1), isReserved: undefined }], meta: { last_page: 1 } }));
  assert.throws(() => parsePage({ data: [dog(1)] }));
  assert.equal(parsePage({ data: [dog(1)], meta: { last_page: 1 } }).animals.length, 1);
});

test('additional breed spellings do not match Goldendoodles', () => {
  assert.equal(isWantedBreed('Golden retriver'), true);
  assert.equal(isWantedBreed('Berner Mountain Dog'), true);
  assert.equal(isWantedBreed('Goldendoodle'), false);
});
