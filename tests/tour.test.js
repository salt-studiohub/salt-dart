import test from 'node:test';
import assert from 'node:assert/strict';
import { TOUR_STEPS, stepsFor, tourKey } from '../src/domain/tour.js';

test('everyone gets the welcome and the closing step', () => {
  const s = stepsFor({ permission: 'member' }, 'my-work');
  assert.equal(s[0].id, 'welcome'); assert.equal(s.at(-1).id, 'done');
});

test('portfolio is for managers only', () => {
  assert.ok(!stepsFor({ permission: 'member' }, 'my-work').some((x) => x.id === 'portfolio'));
  assert.ok(stepsFor({ permission: 'pm' }, 'my-work').some((x) => x.id === 'portfolio'));
  assert.ok(stepsFor({ permission: 'admin' }, 'my-work').some((x) => x.id === 'portfolio'));
});

test('steps that live on My Work are dropped elsewhere', () => {
  const s = stepsFor({ permission: 'member' }, 'projects').map((x) => x.id);
  assert.ok(!s.includes('calendar') && !s.includes('task'));
});

test('every step has words, ids are unique, keys are per person', () => {
  assert.equal(new Set(TOUR_STEPS.map((s) => s.id)).size, TOUR_STEPS.length);
  TOUR_STEPS.forEach((s) => assert.ok(s.title && s.text));
  assert.notEqual(tourKey('a'), tourKey('b'));
});
