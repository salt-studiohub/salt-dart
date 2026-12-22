import { expect } from '@playwright/test';

/** Sign in to the offline demo as one of its people (0 Mara admin, 1 Jo PM, 2 Ina, ...). Collects page errors. */
export async function signIn(page, who = 1) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.click('[data-action="signin.google"]');
  await page.locator('.demo-user').nth(who).click();
  await expect(page.locator('.topbar')).toBeVisible();
  return errors;
}

/** The page never scrolls sideways. */
export const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Is the element fully on screen? */
export async function onScreen(page, locator) {
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  return !!box && box.x >= -0.5 && box.y >= -0.5 && box.x + box.width <= vp.width + 0.5 && box.y + box.height <= vp.height + 0.5;
}
