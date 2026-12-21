// Avatars drawn in the Open Peeps style (hand-drawn people by Pablo Stanley, CC0) through the open-source DiceBear library.
// A person's avatar is stored as a handful of short choices, e.g. { head: 'afro', face: 'smile', skinColor: 'edb98a', ... },
// and drawn on the device. Anything not on the allowed lists is dropped, so stored data can never inject markup.
import { createAvatar } from '@dicebear/core';
import * as peeps from '@dicebear/open-peeps';

const props = (peeps.default ?? peeps).schema.properties;
const list = (k) => props[k].items.enum || props[k].default; // shapes list their choices in `enum`, colours in `default`

export const PARTS = {
  head: list('head'), face: list('face'), facialHair: list('facialHair'), accessories: list('accessories'),
  skinColor: ['fde3d1', 'ffdbb4', 'f5c9a3', 'edb98a', 'e0a070', 'd08b5b', 'b87440', 'ae5d29', '8d5524', '694d3d', '5a3f31', '4a3226'], // light to deep
  // The library only draws hair in black (its "contrast colour" tints little accents), so hair colour is applied by tinting the head drawing.
  hairColor: ['2c1b18', '4a312c', '724133', 'a55728', 'c93305', 'd6b370', 'ecdcbf', 'bfc5cc', 'f59797', 'c0aede', '8fa7df', '78e185'],
  clothingColor: ['e78276', 'c0392b', 'e67e22', 'ffcf77', 'fdea6b', '78e185', '16a085', '9ddadb', '8fa7df', '3b5bdb', '8e44ad', 'e279c7', 'f5b7c5', 'ffffff', 'cbd2d9', '6d4c41', '4a5568', '2c3e50', '1f2933'],
  pattern: ['stripes', 'vstripes', 'dots', 'checks', 'diagonal'],
  backgroundColor: ['b6e3f4', 'c0aede', 'd1d4f9', 'ffd5dc', 'ffdfbf', 'c1efd1', 'fde68a', 'e2e8f0'],
};
const OPTIONAL = ['facialHair', 'accessories', 'pattern']; // may be empty: "none"
const REQUIRED = ['head', 'face', 'skinColor', 'hairColor', 'clothingColor', 'backgroundColor'];

/** Keep only known fields with allowed values. Returns null when there is nothing usable (use initials instead). */
export function cleanAvatar(a) {
  if (!a || typeof a !== 'object') return null;
  const out = {};
  for (const k of REQUIRED) if (PARTS[k].includes(a[k])) out[k] = a[k];
  for (const k of OPTIONAL) out[k] = PARTS[k].includes(a[k]) ? a[k] : null;
  if (PARTS.clothingColor.includes(a.patternColor)) out.patternColor = a.patternColor;
  return out.head && out.face ? fill(out) : null;
}

const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];
/** Missing colours get sensible defaults so a half-filled avatar still draws. */
function fill(a) {
  return { patternColor: 'ffffff', skinColor: 'edb98a', hairColor: PARTS.hairColor[0], clothingColor: '8fa7df', backgroundColor: PARTS.backgroundColor[0], ...a };
}

export const randomAvatar = (r = Math.random) => ({
  head: pick(PARTS.head, r), face: pick(PARTS.face, r),
  facialHair: r() < 0.25 ? pick(PARTS.facialHair, r) : null, pattern: r() < 0.3 ? pick(PARTS.pattern, r) : null, patternColor: pick(PARTS.clothingColor, r), accessories: r() < 0.25 ? pick(PARTS.accessories, r) : null,
  skinColor: pick(PARTS.skinColor, r), hairColor: pick(PARTS.hairColor, r), clothingColor: pick(PARTS.clothingColor, r), backgroundColor: pick(PARTS.backgroundColor, r),
});

export const DEFAULT_AVATAR = fill({ head: 'bangs', face: 'smile', facialHair: null, accessories: null });

/**
 * The head is the first group with a matrix transform (the face parts that follow use translate). Its black ink is the hair,
 * in whatever shape the style nests it, so find the group's end by counting <g> and </g>, then tint the black inside it.
 */
function tintHair(svg, hex) {
  const start = svg.indexOf('<g transform="matrix(');
  if (start < 0) return svg;
  let depth = 0, end = -1;
  for (const m of svg.slice(start).matchAll(/<g[\s>]|<\/g>/g)) {
    depth += m[0] === '</g>' ? -1 : 1;
    if (depth === 0) { end = start + m.index + 4; break; }
  }
  if (end < 0) return svg;
  const head = svg.slice(start, end).replace(/fill="#000"/g, `fill="#${hex}"`);
  return svg.slice(0, start) + head + svg.slice(end);
}

// ---- shirt patterns ----
// Colour patterns laid over the library's own shirt and clipped to its outline, so they follow the neckline and shoulders.
// They are inserted right after the shirt shape, which keeps the black outline drawn on top.
const rows = (n, f) => Array.from({ length: n }, (_v, i) => f(i)).join('');
const PATTERNS = {
  stripes: (col) => rows(14, (i) => `<rect x="0" y="${560 + i * 40}" width="704" height="18" fill="#${col}"/>`),
  vstripes: (col) => rows(18, (i) => `<rect x="${i * 40}" y="500" width="18" height="800" fill="#${col}"/>`),
  dots: (col) => rows(14, (r) => rows(17, (k) => `<circle cx="${k * 44 + (r % 2) * 22}" cy="${580 + r * 40}" r="9" fill="#${col}"/>`)),
  checks: (col) => `<g opacity=".6">${rows(14, (i) => `<rect x="0" y="${560 + i * 48}" width="704" height="22" fill="#${col}"/>`)}${rows(16, (i) => `<rect x="${i * 48}" y="500" width="22" height="800" fill="#${col}"/>`)}</g>`,
  diagonal: (col) => `<g transform="rotate(-35 352 700)">${rows(30, (i) => `<rect x="-300" y="${200 + i * 40}" width="1300" height="16" fill="#${col}"/>`)}</g>`,
};
function addPattern(svg, c) {
  const make = PATTERNS[c.pattern]; if (!make) return svg;
  const m = svg.match(new RegExp(`<path d="([^"]+)" fill="#${c.clothingColor}"\\s*/>`, 'i'));
  if (!m) return svg;
  return svg.replace(m[0], `${m[0]}<clipPath id="shirt"><path d="${m[1]}"/></clipPath><g clip-path="url(#shirt)">${make(c.patternColor || 'ffffff')}</g>`);
}

const cache = new Map();
/** The picture as a data: address you can put in <img src>. Cached, because the same avatar is drawn many times a screen. */
export function avatarSrc(a) {
  const c = cleanAvatar(a); if (!c) return null;
  const key = JSON.stringify(c);
  if (!cache.has(key)) {
    const svg = createAvatar(peeps, {
      seed: 'dart', size: 96, radius: 0, backgroundColor: [c.backgroundColor],
      head: [c.head], face: [c.face], skinColor: [c.skinColor], headContrastColor: [c.hairColor], clothingColor: [c.clothingColor],
      facialHair: c.facialHair ? [c.facialHair] : undefined, facialHairProbability: c.facialHair ? 100 : 0,
      accessories: c.accessories ? [c.accessories] : undefined, accessoriesProbability: c.accessories ? 100 : 0,
      maskProbability: 0,
    }).toString();
    cache.set(key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.pattern ? addPattern(tintHair(svg, c.hairColor), c) : tintHair(svg, c.hairColor))}`);
  }
  return cache.get(key);
}

/** Nicer words for the picker tiles: "flatTopLong" -> "Flat top long". */
export const labelOf = (v) => String(v).replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

export const PATTERN_LABELS = { stripes: 'Stripes', vstripes: 'Vertical stripes', dots: 'Dots', checks: 'Checks', diagonal: 'Diagonal' };
