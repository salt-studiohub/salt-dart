// Themes are just CSS variables (see styles/app.css). The choice is remembered per browser.
import { actions, rerender, ui } from './ui.js';
import { refreshAppIcon } from './components/appIcon.js';

export const THEMES = [
  { id: 'aqua', label: 'Aqua Splash', swatch: '#7fd1d3' },
  { id: 'stone', label: 'Stone', swatch: '#5d7388' },
  { id: 'mist', label: 'Mist', swatch: '#0f9d8a' },
  { id: 'peach', label: 'Peach', swatch: '#f2603f' },
  { id: 'lavender', label: 'Lavender', swatch: '#7b5cd6' },
  { id: 'midnight', label: 'Midnight', swatch: '#8e84d8' },
];
const KEY = 'dart-theme';
const DEFAULT = 'aqua';

export function currentTheme() {
  const t = localStorage.getItem(KEY);
  return THEMES.some((x) => x.id === t) ? t : DEFAULT;
}

export function applyTheme(id = currentTheme()) {
  document.documentElement.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() || '#fcfdfd');
  refreshAppIcon(); // the home-screen icon takes the theme's accent colour
}

const dots = (cur) => THEMES.map((t) =>
  `<button class="theme-dot ${t.id === cur ? 'on' : ''}" style="--sw:${t.swatch}" data-action="theme.set" data-id="${t.id}" title="${t.label}" aria-label="${t.label} theme" aria-pressed="${t.id === cur}"></button>`).join('');

/** big = inline row (sign-in). Otherwise one swatch that opens a small menu. */
export function themePicker(big = false) {
  const cur = currentTheme();
  if (big) return `<div class="themes big" role="group" aria-label="Colour theme">${dots(cur)}</div>`;
  const t = THEMES.find((x) => x.id === cur);
  return `<div class="theme-wrap">
    <button class="theme-dot cur" style="--sw:${t.swatch}" data-action="theme.toggle" title="Theme: ${t.label}" aria-label="Change colour theme, now ${t.label}" aria-expanded="${!!ui.themeOpen}"></button>
    ${ui.themeOpen ? `<div class="theme-menu" role="menu">${THEMES.map((x) => `<button class="theme-item ${x.id === cur ? 'on' : ''}" role="menuitemradio" aria-checked="${x.id === cur}" data-action="theme.set" data-id="${x.id}"><i style="--sw:${x.swatch}"></i>${x.label}</button>`).join('')}</div>` : ''}
  </div>`;
}

actions['theme.toggle'] = () => { ui.themeOpen = !ui.themeOpen; rerender(); };
actions['theme.set'] = ({ id }) => { localStorage.setItem(KEY, id); ui.themeOpen = false; applyTheme(id); rerender(); };
