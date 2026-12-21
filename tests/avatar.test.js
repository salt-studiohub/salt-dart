import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AVATAR, PARTS, avatarSrc, cleanAvatar, randomAvatar } from '../src/domain/avatar.js';

test('only allowed choices survive; junk is dropped', () => {
  const c = cleanAvatar({ head: 'afro', face: 'calm', skinColor: '"><script>', facialHair: 'nope', accessories: 'glasses', evil: 1 });
  assert.equal(c.head, 'afro'); assert.equal(c.facialHair, null); assert.equal(c.accessories, 'glasses');
  assert.ok(PARTS.skinColor.includes(c.skinColor)); // bad colour replaced by a default
  assert.equal('evil' in c, false);
});

test('without a head and face there is no avatar (initials are shown)', () => {
  assert.equal(cleanAvatar(null), null); assert.equal(cleanAvatar({ head: 'nope', face: 'calm' }), null); assert.equal(avatarSrc({}), null);
});

test('every head, face and accessory draws', () => {
  for (const head of PARTS.head) assert.match(avatarSrc({ ...DEFAULT_AVATAR, head }), /^data:image\/svg\+xml/);
  for (const face of PARTS.face) assert.ok(avatarSrc({ ...DEFAULT_AVATAR, face }));
  for (const accessories of PARTS.accessories) assert.ok(avatarSrc({ ...DEFAULT_AVATAR, accessories }));
  for (const facialHair of PARTS.facialHair) assert.ok(avatarSrc({ ...DEFAULT_AVATAR, facialHair }));
});

test('different choices give different pictures; the same choices are cached', () => {
  assert.notEqual(avatarSrc(DEFAULT_AVATAR), avatarSrc({ ...DEFAULT_AVATAR, head: 'afro' }));
  assert.equal(avatarSrc(DEFAULT_AVATAR), avatarSrc({ ...DEFAULT_AVATAR }));
});

test('shuffle always makes a valid avatar', () => {
  for (let i = 0; i < 40; i++) assert.ok(cleanAvatar(randomAvatar()));
});

test('hair colour changes the picture, for hair of every kind, and the face stays black', () => {
  const dec = (a) => decodeURIComponent(avatarSrc(a).split(',')[1]);
  for (const head of ['long', 'afro', 'bangs', 'bun', 'flatTop']) {
    const a = dec({ ...DEFAULT_AVATAR, head, hairColor: PARTS.hairColor[0] }), b = dec({ ...DEFAULT_AVATAR, head, hairColor: PARTS.hairColor[4] });
    assert.notEqual(a, b, head);
    assert.ok(b.includes(`#${PARTS.hairColor[4]}`));
  }
  assert.ok(dec({ ...DEFAULT_AVATAR, hairColor: PARTS.hairColor[4] }).includes('fill="#000"')); // eyes and mouth keep their ink
});

test('every skin tone and top colour is drawn and stored as chosen', () => {
  const dec = (a) => decodeURIComponent(avatarSrc(a).split(',')[1]);
  assert.ok(PARTS.skinColor.length >= 12 && PARTS.clothingColor.length >= 15);
  for (const skinColor of PARTS.skinColor) assert.ok(dec({ ...DEFAULT_AVATAR, skinColor }).includes(`#${skinColor}`), skinColor);
  for (const clothingColor of PARTS.clothingColor) assert.ok(dec({ ...DEFAULT_AVATAR, clothingColor }).includes(`#${clothingColor}`), clothingColor);
  assert.equal(cleanAvatar({ ...DEFAULT_AVATAR, skinColor: '4a3226' }).skinColor, '4a3226');
});

test('shirt patterns draw over the shirt in the chosen colour, below the outline', () => {
  const dec = (a) => decodeURIComponent(avatarSrc(a).split(',')[1]);
  const plain = dec(DEFAULT_AVATAR);
  for (const pattern of PARTS.pattern) {
    const svg = dec({ ...DEFAULT_AVATAR, pattern, patternColor: 'c0392b' });
    assert.notEqual(svg, plain, pattern);
    assert.ok(svg.includes('clip-path="url(#shirt)"') && svg.includes('#c0392b'), pattern);
    assert.ok(svg.indexOf('url(#shirt)') < svg.lastIndexOf('fill="#000"/>'), pattern); // the black outline comes after the pattern
  }
  assert.equal(cleanAvatar({ ...DEFAULT_AVATAR, pattern: 'nope' }).pattern, null);
  assert.equal(cleanAvatar({ ...DEFAULT_AVATAR, pattern: 'dots', patternColor: 'zzzzzz' }).patternColor, 'ffffff');
});

import { callName, cleanNickname } from '../src/domain/names.js';
test('a nickname, when set, is what people are called; otherwise the short name', () => {
  assert.equal(callName({ name: 'Ina Cruz' }), 'Ina');
  assert.equal(callName({ name: 'Dr. Vega' }), 'Dr. Vega');
  assert.equal(callName({ name: 'Ina Cruz', nickname: 'Inay' }), 'Inay');
  assert.equal(callName({ name: 'Ina Cruz', nickname: '   ' }), 'Ina');
  assert.equal(callName(null), '');
});

test('nicknames are plain, short text', () => {
  assert.equal(cleanNickname('  Mara   J  '), 'Mara J');
  assert.equal(cleanNickname('<b>Hi</b>'), 'bHi/b');
  assert.equal(cleanNickname('x'.repeat(60)).length, 24);
  assert.equal(cleanNickname(undefined), '');
});
