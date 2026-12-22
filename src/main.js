import { autoSnapshot } from './services.js';
import './styles/app.css';
import { applyTheme } from './theme.js';
applyTheme();
import { data } from './data/index.js';
import { actions, can, changes, inputs, setRender, toast, ui } from './ui.js';
import { currentUser } from './session.js';
import { setRoles } from './domain/templates.js';
import { resolveRef } from './domain/tags.js';
import { shell, emailModal } from './components/shell.js';
import { taskDrawer } from './components/taskDrawer.js';
import { mountFloating } from './components/floating.js';
import { tourLayer, mountTour } from './components/tour.js';
import { avatarDialog, maybeAskAvatar } from './components/avatarEditor.js';
import { calendarDialog } from './components/calendarUi.js';
import { mountDrive } from './components/drivePicker.js';
import { searchDialog, mountSearch } from './components/search.js';
import { blockerDialog } from './components/blockerUi.js';
import { signInView } from './views/signIn.js';
import { myWorkView } from './views/myWork.js';
import { projectsView, projectView } from './views/projects.js';
import { newProjectView, mountNewProject } from './views/newProject.js';
import { portfolioView } from './views/portfolio.js';
import { templatesView } from './views/templates.js';
import { templateEditorView } from './views/templateEditor.js';
import { peopleView, peopleModal } from './views/people.js';
import { addDialog, teamModal } from './views/projects.js';
import { adminView } from './views/admin.js';

const ROUTES = {
  'my-work': myWorkView,
  tasks: myWorkView, // old link: standalone tasks now live in My Work
  projects: projectsView,
  project: projectView,
  'new-project': newProjectView,
  portfolio: portfolioView,
  templates: templatesView,
  workflow: templateEditorView,
  module: templateEditorView,
  task: templateEditorView,
  template: templateEditorView,
  people: peopleView,
  admin: adminView,
};
const ADMIN_ONLY = new Set(['admin']);
const MANAGER_ONLY = new Set(['portfolio']);

function parseRoute(me) {
  const [name, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (!name || !ROUTES[name]) return { name: 'my-work' }; // everyone lands on My Work, managers included
  if (ADMIN_ONLY.has(name) && !can.admin(me)) return { name: 'my-work' };
  if (MANAGER_ONLY.has(name) && !can.manage(me)) return { name: 'my-work' };
  return { name, id };
}

const app = document.getElementById('app');
let lastRouteKey = null;

/** A link from a chat tag: work out where it leads, go there, and open or highlight the item. */
function followLink(state, type, id) {
  const ref = resolveRef(state, { type, id });
  if (!ref) { location.replace('#/'); toast('That item no longer exists.'); return; }
  ui.pending = { type, id, projectId: ref.projectId };
  if (type === 'task') ui.modal = null;
  const to = ref.projectId ? `#/project/${ref.projectId}` : '#/';
  ui.arrive = to; location.replace(to);
}

function applyPending() {
  const g = ui.pending; if (!g) return;
  ui.pending = null;
  if (g.type === 'task') { ui.modal = { type: 'task', id: g.id }; return 'redraw'; }
  if (g.type === 'milestone') {
    const m = data.getState().milestones.find((x) => x.id === g.id);
    if (m?.moduleId) ui.shutMods = (ui.shutMods || []).filter((x) => x !== m.moduleId);
    ui.foldDoneMs = true; ui.pdFilter = 'all';
    setTimeout(() => {
      const el = document.querySelector(`[data-ms="${CSS.escape(g.id)}"]`);
      if (!el) return;
      el.open = true; el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2400);
    }, 60);
  }
}

function render() {
  if (ui.quiet) return; // an autosave is writing: don't redraw under the person who is typing
  const scroll = window.scrollY;
  const state = data.getState();
  setRoles(state.settings.roles); // roles are data: admins can add their own
  const me = currentUser();
  if (state.auth?.pending) { app.className = ''; app.innerHTML = '<main class="signin"><div class="signin-card"><p class="muted" role="status">Loading…</p></div></main>'; return; }
  if (!me) {
    app.className = lastRouteKey === 'signin' ? '' : 'reveal';
    lastRouteKey = 'signin';
    app.innerHTML = signInView(state);
    return;
  }
  const go = location.hash.match(/^#\/go\/(project|milestone|task)\/(.+)$/);
  if (go) { followLink(state, go[1], decodeURIComponent(go[2])); return; }
  const route = parseRoute(me);
  maybeAskAvatar(me, route); // first visit: offer the avatar maker before the tour
  // Play the staggered entrance only when the screen changes, not on every data update.
  const key = `${route.name}/${route.id || ''}`;
  app.className = key !== lastRouteKey ? 'reveal' : '';
  lastRouteKey = key;

  const body = ROUTES[route.name]({ state, me, route });
  // Every redraw replaces the HTML. Without this the open drawer would slide in again each time (the "blink"),
  // the chat would jump to the top, and a half-typed message would vanish.
  const hadDrawer = !!app.querySelector('.drawer');
  if (hadDrawer) app.setAttribute('data-settled', ''); else app.removeAttribute('data-settled');
  const oldBubbles = app.querySelector('#bubbles');
  const stickToEnd = !oldBubbles || oldBubbles.scrollHeight - oldBubbles.scrollTop - oldBubbles.clientHeight < 40;
  const bubblesTop = oldBubbles ? oldBubbles.scrollTop : 0;
  const act = document.activeElement;
  const chatIn = app.querySelector('.chat-form [name=text]');
  const draft = chatIn ? { v: chatIn.value, s: chatIn.selectionStart, e: chatIn.selectionEnd, id: chatIn.form.dataset.id, focus: act === chatIn } : null;
  app.innerHTML = shell({
    state, me, route, body,
    extras: taskDrawer(state, me) + blockerDialog(state, me) + peopleModal(state) + teamModal(state) + addDialog(state) + emailModal(state, me) + calendarDialog() + avatarDialog() + searchDialog(state, me) + tourLayer(me, route),
  });
  if (route.name === 'new-project') mountNewProject(app);
  const newBubbles = app.querySelector('#bubbles');
  if (newBubbles) newBubbles.scrollTop = stickToEnd ? newBubbles.scrollHeight : bubblesTop;
  if (draft) {
    const input = app.querySelector('.chat-form [name=text]');
    if (input && input.form.dataset.id === draft.id) {
      input.value = draft.v;
      if (draft.focus || ui.focusChat) { input.focus(); try { input.setSelectionRange(draft.s, draft.e); } catch { /* not a text input */ } }
    }
  }
  if (ui.focusTag) { app.querySelector('#tag-q')?.focus(); }
  mountSearch(); mountDrive(); mountTour(); mountFloating();
  ui.focusTag = false; ui.focusChat = false;
  if (applyPending() === 'redraw') { render(); return; }
  window.scrollTo(0, key === lastRouteKey && app.className === '' ? scroll : 0);
}

setRender(render);
data.subscribe(render);
// Template editors keep a draft until Save. Leaving with unsaved changes asks first.
let lastHash = location.hash;
let reverting = false;
const inDraft = () => ui.draft && location.hash.startsWith(`#/${ui.draft.root}/${ui.draft.id}`);
addEventListener('hashchange', () => {
  if (reverting) { reverting = false; return; }
  if (ui.draft && !inDraft()) {
    if (ui.draft.dirty && !confirm('You have unsaved changes to this template. Leave without saving?')) {
      reverting = true; location.hash = lastHash; return;
    }
    ui.draft = null;
  }
  lastHash = location.hash;
  const arrived = ui.arrive === location.hash; ui.arrive = null; // a go-link just brought us here: keep what it opened
  if (!arrived) ui.modal = null;
  ui.bellOpen = false; ui.meOpen = false; render();
autoSnapshot().catch(() => {}); // the prototype's stand-in for the nightly backup
});
addEventListener('beforeunload', (e) => { if (ui.draft?.dirty) { e.preventDefault(); e.returnValue = ''; } });

// One listener for every click: elements declare what they do with data-action.
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el) {
    const fn = actions[el.dataset.action];
    if (fn) fn(el.dataset, e, el);
  } else if ((ui.bellOpen && !e.target.closest('.bell-wrap')) || (ui.meOpen && !e.target.closest('.me-wrap'))) {
    ui.bellOpen = false; ui.meOpen = false;
    render();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.modal) actions['modal.close']();
  else if (e.key === 'Escape' && (ui.bellOpen || ui.meOpen)) { ui.bellOpen = false; ui.meOpen = false; render(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role=button][data-action]')) {
    e.preventDefault();
    actions[e.target.dataset.action]?.(e.target.dataset, e, e.target);
  }
});
document.addEventListener('submit', (e) => {
  const name = e.target.dataset.form;
  if (!name) return;
  e.preventDefault();
  inputs[name]?.(e.target, e);
});
document.addEventListener('change', (e) => {
  const name = e.target.dataset?.change;
  if (name) changes[name]?.(e.target);
});

render();
