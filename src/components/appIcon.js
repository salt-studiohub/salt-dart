// The home-screen icon follows the colour theme a person picked: a flat tile in the theme's accent colour with a white target.
// Phones read the icon when the app is installed (or added to the home screen), so we rewrite the page's icon links and
// manifest to match the current theme. An app that is already installed keeps the icon it was installed with.
const SIZES = { any192: [192, 1], any512: [512, 1], maskable: [512, 0.82], apple: [180, 1], tab: [64, 1] };

function tile(size, scale, color) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); if (!g) return null;
  g.fillStyle = color; g.fillRect(0, 0, size, size);
  const u = (size / 100) * scale, mid = size / 2, ring = (r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(mid, mid, r * u, 0, Math.PI * 2); g.fill(); };
  ring(31, '#fff'); ring(19.5, color); ring(8.5, '#fff');
  return c.toDataURL('image/png');
}

let blobUrl = null;
export function applyAppIcon() {
  const css = getComputedStyle(document.documentElement);
  const color = css.getPropertyValue('--red').trim() || '#25a4a8';
  const paper = css.getPropertyValue('--paper').trim() || '#fcfdfd';
  const png = Object.fromEntries(Object.entries(SIZES).map(([k, [s, sc]]) => [k, tile(s, sc, color)]));
  if (Object.values(png).some((v) => !v)) return; // no canvas: keep the built-in icon
  const link = (rel) => document.querySelector(`link[rel="${rel}"]`);
  link('apple-touch-icon')?.setAttribute('href', png.apple);
  const tab = link('icon'); if (tab) { tab.setAttribute('href', png.tab); tab.setAttribute('type', 'image/png'); }
  const here = new URL('./', location.href).href; // a manifest made on the fly needs absolute addresses
  const manifest = {
    name: 'DART: Design & Development Accountability Tracker', short_name: 'DART', description: 'Design & Development Accountability Tracker for the Ateneo SALT Institute',
    start_url: here, scope: here, display: 'standalone', orientation: 'any', background_color: color, theme_color: paper, categories: ['productivity', 'business'],
    icons: [
      { src: png.any192, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: png.any512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: png.maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  const next = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
  link('manifest')?.setAttribute('href', next);
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = next;
}

let timer = 0;
/** Safe to call often (every theme change, every start): it waits a moment and does the work once. */
export const refreshAppIcon = () => { clearTimeout(timer); timer = setTimeout(applyAppIcon, 150); };
