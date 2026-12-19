import test from 'node:test';
import assert from 'node:assert/strict';
import { shortName } from '../src/domain/names.js';

test('first name, but keep a title with the surname', () => {
  assert.equal(shortName('Ina Cruz'), 'Ina');
  assert.equal(shortName('Dr. Vega'), 'Dr. Vega');
  assert.equal(shortName('prof. Maria Santos'), 'prof. Maria');
  assert.equal(shortName(''), '');
});
