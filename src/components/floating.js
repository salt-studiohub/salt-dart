import { computePosition, flip, offset, shift, size } from '@floating-ui/dom';

// Menus and panels used to sit at fixed offsets from their buttons, so near a screen edge they ran off it.
// Floating UI places each one next to its button, flips it above when there is no room below, slides it back inside the
// screen, and caps its height to the space left. mountFloating() runs after each redraw, on scroll, resize and menu toggles.
const PANELS = '.bell-panel, .me-panel, .theme-menu, .deps-pop, details[open] > .menu';
const END_ALIGNED = '.bell-panel, .me-panel, .theme-menu, .rowmenu > .menu, .newmenu > .menu';

const anchorOf = (el) => (el.parentElement?.tagName === 'DETAILS' ? el.parentElement.querySelector('summary') : el.parentElement);

async function place(el) {
  const ref = anchorOf(el);
  if (!ref) return;
  const { x, y } = await computePosition(ref, el, {
    placement: el.matches(END_ALIGNED) ? 'bottom-end' : 'bottom-start',
    middleware: [
      offset(6), flip({ padding: 8 }), shift({ padding: 8 }),
      size({ padding: 8, apply({ availableHeight }) { el.style.maxHeight = `${Math.max(180, Math.floor(availableHeight))}px`; el.style.overflowY = 'auto'; } }),
    ],
  });
  Object.assign(el.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, right: 'auto', bottom: 'auto', margin: '0' });
}

export function mountFloating() { document.querySelectorAll(PANELS).forEach((el) => { place(el); }); }

let queued = false;
const soon = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; mountFloating(); }); };
addEventListener('resize', soon);
addEventListener('scroll', soon, true);
document.addEventListener('toggle', soon, true); // <details> menus open and close without a redraw
