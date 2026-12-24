import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, cleanKind, isReviewWork, kindOf } from '../src/domain/kinds.js';

test('task types: only review, approval and changes are real', () => {
  assert.deepEqual(Object.keys(KINDS), ['review', 'approval', 'changes']);
  assert.equal(cleanKind('review'), 'review');
  assert.equal(cleanKind('nonsense'), '');
  assert.equal(cleanKind(null), '');
  assert.equal(kindOf({}), '');
  assert.equal(isReviewWork({ kind: 'approval' }), true);
  assert.equal(isReviewWork({ kind: '' }), false);
});
