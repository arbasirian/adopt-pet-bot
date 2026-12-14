import assert from 'node:assert/strict';
import test from 'node:test';
import { suitability } from './suitability.ts';
import { formatCaption } from './telegram.ts';
import type { Animal } from './verhuisdieren.ts';
const dog: Animal = { id: 1, name: 'Dog', race: 'Golden Retriever', age: '3 jaar', slug: 'dog', thumbnail: null, publishedAt: null, updatedAt: null, isReserved: true, address: null };
test('unknown child compatibility limits score and is visible', () => {
  const fit = suitability(dog);
  assert.ok(fit.score <= 7);
  assert.equal(fit.confidence, 20);
  assert.ok(fit.unknown.includes('children'));
  assert.match(formatCaption(dog), /Family fit/);
  assert.match(formatCaption(dog), /Not confirmed/);
});
test('confirmed child incompatibility caps score', () => {
  assert.ok(suitability(dog, { children: 'poor', temperament: 'good' }).score <= 4);
});
test('fully documented suitable dog can score ten', () => {
  assert.equal(suitability(dog, { children: 'good', temperament: 'good', energy: 'good', alone: 'good', health: 'good', training: 'good', housing: 'good' }).score, 10);
});
