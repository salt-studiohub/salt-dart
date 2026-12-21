// Avatars drawn in the Open Peeps style (hand-drawn people by Pablo Stanley, CC0) through the open-source DiceBear library.
// A person's avatar is stored as a handful of short choices, e.g. { head: 'afro', face: 'smile', skinColor: 'edb98a', ... },
// and drawn on the device. Anything not on the allowed lists is dropped, so stored data can never inject markup.
import { createAvatar } from '@dicebear/core';
import * as peeps from '@dicebear/open-peeps';

const props = (peeps.default ?? peeps).schema.properties;
const list = (k) => props[k].items.enum || props[k].default; // shapes list their choices in `enum`, colours in `default`

export const PARTS = {
  head: list('head'), face: list('face'), facialHair: list('facialHair'), accessories: list('accessories'),
  skinColor: list('skinColor'), headContrastColor: list('headContrastColor'), clothingColor: list('clothingColor'),
  backgroundColor: ['b6e3f4', 'c0aede', 'd1d4f9', 'ffd5dc', 'ffdfbf', 'c1efd1', 'fde68a', 'e2e8f0'],
};
const OPTIONAL = ['facialHair', 'accessories']; // may be empty: "none"
const REQUIRED = ['head', 'face', 'skinColor', 'headContrastColor', 'clothingColor', 'backgroundColor'];

/** Keep only known fields with allowed values. Returns null when there is nothing usable (use initials instead). */
export function cleanAvatar(a) {
  if (!a || typeof a !== 'object') return null;
  const out = {};
  for (const k of REQUIRED) if (PARTS[k].includes(a[k])) out[k] = a[k];
  for (const k of OPTIONAL) out[k] = PARTS[k].includes(a[k]) ? a[k] : null;
  return out.head && out.face ? fill(out) : null;
}

const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];
/** Missing colours get sensible defaults so a half-filled avatar still draws. */
function fill(a) {
  return { skinColor: PARTS.skinColor[1], headContrastColor: PARTS.headContrastColor[0], clothingColor: PARTS.clothingColor[5], backgroundColor: PARTS.backgroundColor[0], ...a };
}

export const randomAvatar = (r = Math.random) => ({
  head: pick(PARTS.head, r), face: pick(PARTS.face, r),
  facialHair: r() < 0.25 ? pick(PARTS.facialHair, r) : null, accessories: r() < 0.25 ? pick(PARTS.accessories, r) : null,
  skinColor: pick(PARTS.skinColor, r), headContrastColor: pick(PARTS.headContrastColor, r), clothingColor: pick(PARTS.clothingColor, r), backgroundColor: pick(PARTS.backgroundColor, r),
});

export const DEFAULT_AVATAR = fill({ head: 'bangs', face: 'smile', facialHair: null, accessories: null });

const cache = new Map();
/** The picture as a data: address you can put in <img src>. Cached, because the same avatar is drawn many times a screen. */
export function avatarSrc(a) {
  const c = cleanAvatar(a); if (!c) return null;
  const key = JSON.stringify(c);
  if (!cache.has(key)) {
    const svg = createAvatar(peeps, {
      seed: 'dart', size: 96, radius: 0, backgroundColor: [c.backgroundColor],
      head: [c.head], face: [c.face], skinColor: [c.skinColor], headContrastColor: [c.headContrastColor], clothingColor: [c.clothingColor],
      facialHair: c.facialHair ? [c.facialHair] : undefined, facialHairProbability: c.facialHair ? 100 : 0,
      accessories: c.accessories ? [c.accessories] : undefined, accessoriesProbability: c.accessories ? 100 : 0,
      maskProbability: 0,
    }).toString();
    cache.set(key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  }
  return cache.get(key);
}

/** Nicer words for the picker tiles: "flatTopLong" -> "Flat top long". */
export const labelOf = (v) => String(v).replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
