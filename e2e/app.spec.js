import { test, expect } from '@playwright/test';
import { noSideScroll, onScreen, signIn } from './helpers.js';

test('sign in lands on My Work with no errors', async ({ page }) => {
  const errors = await signIn(page, 1);
  await expect(page.locator('h1')).toContainText(/Good (morning|afternoon|evening), Jo/);
  expect(errors).toEqual([]);
});

test('every main screen opens without errors or sideways scrolling', async ({ page }) => {
  const errors = await signIn(page, 0);
  for (const hash of ['#/', '#/projects', '#/project/p1', '#/portfolio', '#/templates', '#/people', '#/new-project', '#/admin']) {
    await page.goto(`/${hash}`);
    await expect(page.locator('main#main')).not.toBeEmpty();
    expect(await noSideScroll(page), `side scroll on ${hash}`).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('a task opens in its drawer and closes with Esc', async ({ page }) => {
  await signIn(page, 1);
  await page.locator('.focus-main').click();
  await expect(page.locator('.drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer')).toHaveCount(0);
});

test('new project form shows a friendly error for a missing name', async ({ page }) => {
  await signIn(page, 1);
  await page.goto('/#/new-project');
  await page.locator('button[type=submit]').click();
  await expect(page.locator('#err-name')).toBeVisible();
});

test('search finds a task and opens it', async ({ page }) => {
  await signIn(page, 1);
  await page.keyboard.press('/');
  await expect(page.locator('#gs-q')).toBeFocused();
  await page.keyboard.type('script');
  await expect(page.locator('#gs-results .sr-row').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/project\/p1/);
  await expect(page.locator('.drawer')).toBeVisible();
});

test('a chat message can tag a task, and the link opens it', async ({ page }) => {
  await signIn(page, 0);
  await page.goto('/#/people');
  await page.locator('[data-action="chat.open"]').first().click();
  await page.fill('.chat-form [name=text]', 'please look at this');
  await page.click('[data-action="tag.toggle"]');
  await page.fill('#tag-q', 'script');
  await page.locator('#tag-results button[data-type="task"]').first().click();
  await expect(page.locator('.tagchip')).toBeVisible();
  await expect(page.locator('.chat-form [name=text]')).toHaveValue('please look at this'); // the draft survives the picker
  await page.click('.chat-form button[type=submit]');
  const link = page.locator('.bubble .ref-link').last();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/#\/project\/p1/);
  await expect(page.locator('.drawer')).toBeVisible();
});

test('a go-link to something that was removed says so and goes home', async ({ page }) => {
  await signIn(page, 1);
  await page.goto('/#/go/task/does-not-exist');
  await expect(page.locator('.toast')).toContainText('no longer exists');
  await expect(page).toHaveURL(/#\/$/);
});

test('avatar maker saves an avatar and a nickname', async ({ page }) => {
  await signIn(page, 2);
  await page.click('[data-action="me.toggle"]');
  await page.click('[data-action="avatar.open"]');
  await page.fill('#av-nick', 'Inay');
  await page.click('[data-action="av.tab"][data-k="pattern"]');
  await page.locator('#av-grid .av-tile').nth(2).click();
  await page.click('[data-action="av.save"]');
  await expect(page.locator('.topbar .me-btn .has-pic')).toHaveCount(1);
  await expect(page.locator('h1')).toContainText('Inay');
});

test('calendar link can be turned on, copied from the dialog and turned off', async ({ page }) => {
  await signIn(page, 1);
  await page.click('[data-action="calfeed.open"]');
  await page.click('[data-action="calfeed.on"]');
  await expect(page.locator('[data-select]')).toHaveValue(/calendarFeed\?t=/);
  await expect(page.locator('.dialog a.btn-primary')).toHaveAttribute('href', /calendar\.google\.com/);
  page.on('dialog', (d) => d.accept());
  await page.click('[data-action="calfeed.off"]');
  await expect(page.locator('[data-action="calfeed.on"]')).toBeVisible();
});

test('the tour can be replayed and finished', async ({ page }) => {
  await signIn(page, 1);
  await page.click('[data-action="me.toggle"]');
  await page.click('[data-action="tour.start"]');
  await expect(page.locator('.tour-card')).toBeVisible();
  for (let i = 0; i < 20 && (await page.locator('.tour').count()); i++) {
    await expect(page.locator('.tour-card')).toBeInViewport();
    await page.click('.tour-actions .btn-primary');
  }
  await expect(page.locator('.tour')).toHaveCount(0);
});

test('menus and panels stay on screen', async ({ page }) => {
  await signIn(page, 1);
  await page.click('[data-action="bell.toggle"]');
  expect(await onScreen(page, page.locator('.bell-panel'))).toBe(true);
  await page.click('[data-action="bell.toggle"]');
  await page.click('[data-action="me.toggle"]');
  expect(await onScreen(page, page.locator('.me-panel'))).toBe(true);
});

test('a menu opened at the bottom of the screen flips up instead of running off it', async ({ page }) => {
  await signIn(page, 1);
  await page.goto('/#/project/p1');
  const summary = page.locator('details.addmenu > summary').first();
  await expect(summary).toBeVisible();
  // a short window puts the button near the bottom edge, where a menu has no room to open downwards
  const box = await summary.boundingBox();
  await page.setViewportSize({ width: page.viewportSize().width, height: Math.round(box.y + box.height + 40) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await summary.click();
  const menu = page.locator('details.addmenu[open] > .menu').first();
  await expect(menu).toBeVisible();
  await page.waitForTimeout(150);
  expect(await onScreen(page, menu)).toBe(true);
});

test('the app is installable: manifest and icons are served', async ({ page, request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  for (const icon of m.icons) expect((await request.get(`/${icon.src}`)).ok(), icon.src).toBe(true);
  expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
});

test('phones are offered the app: Install button on Android, Safari steps on iPhone, and it can be dismissed', async ({ browser }) => {
  const phone = { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true };
  // Android / Chrome: the browser announces it can install the app
  const a = await browser.newContext({ ...phone, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' });
  const p1 = await a.newPage();
  await signIn(p1, 1);
  await p1.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  await expect(p1.locator('.install-banner [data-action="app.install"]')).toBeVisible();
  await p1.click('[data-action="install.dismiss"]');
  await expect(p1.locator('.install-banner')).toHaveCount(0);
  await p1.reload();
  await p1.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; window.dispatchEvent(e); });
  await expect(p1.locator('.install-banner')).toHaveCount(0); // stays dismissed
  await a.close();
  // iPhone / Safari: no install button exists, so it explains Share > Add to Home Screen
  const i = await browser.newContext({ ...phone, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1' });
  const p2 = await i.newPage();
  await signIn(p2, 1);
  await expect(p2.locator('.install-banner')).toContainText('Add to Home Screen');
  await expect(p2.locator('.install-banner [data-action="app.install"]')).toHaveCount(0);
  await i.close();
});

test('wide screens do not show the install banner', async ({ page }, info) => {
  test.skip(info.project.name === 'phone');
  await signIn(page, 1);
  await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; window.dispatchEvent(e); });
  await expect(page.locator('.install-banner')).toBeHidden();
});

test('the home-screen icon and manifest follow the chosen colour theme', async ({ page }) => {
  await signIn(page, 1);
  const read = async () => {
    await page.waitForTimeout(400); // the icon is refreshed a moment after a theme change
    return page.evaluate(async () => {
      const m = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
      return { apple: document.querySelector('link[rel="apple-touch-icon"]').href, manifestHref: document.querySelector('link[rel="manifest"]').href.slice(0, 5), bg: m.background_color, icons: m.icons.length, start: m.start_url };
    });
  };
  const aqua = await read();
  expect(aqua.apple).toMatch(/^data:image\/png/);
  expect(aqua.manifestHref).toBe('blob:');
  expect(aqua.icons).toBe(3);
  expect(aqua.start).toMatch(/^http/);
  await page.click('[data-action="theme.toggle"]');
  await page.click('[data-action="theme.set"][data-id="peach"]');
  const peach = await read();
  expect(peach.bg).not.toBe(aqua.bg);
  expect(peach.apple).not.toBe(aqua.apple);
});

test('a task can be marked as review, approval or changes requested, and filtered', async ({ page }) => {
  await signIn(page, 1);
  await page.goto('/#/project/p1');
  await page.locator('.trow:visible').first().click();
  await page.locator('.kind-pick label', { hasText: 'Approval' }).click();
  await page.waitForTimeout(1500); // autosave
  await page.click('.drawer [data-action="modal.close"]');
  await expect(page.locator('.trow .kind-chip.k-approval').first()).toBeVisible();
  await page.click('[data-action="pd.filter"][data-f="review"]');
  await expect(page.locator('.trow')).toHaveCount(1);
});

test('the sticky project header stays hidden until you scroll', async ({ page }) => {
  await signIn(page, 1);
  await page.goto('/#/project/p1');
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => Number(getComputedStyle(document.getElementById('pmini')).opacity))).toBe(0);
});
