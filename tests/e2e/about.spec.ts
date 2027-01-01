import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import type * as OpenType from 'opentype.js';

// Node resolves opentype.js to its UMD build here, which only works through require().
const { parse } = createRequire(import.meta.url)('opentype.js') as typeof OpenType;

const giant = (species: string) => `.giant[data-species="${species}"]`;

test('the menu leads to every page and back', async ({ page }) => {
  await page.goto('/');
  const menu = page.getByRole('navigation', { name: 'Pages' });
  await expect(menu.getByRole('link', { name: 'Draw' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'About' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About');
  await expect(menu.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'Making of' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Making of');
  await expect(menu.getByRole('link', { name: 'Making of' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'Draw' }).click();
  await expect(page.getByTestId('pad')).toBeVisible();
});

test('the giant letters grow when they scroll into view, and again when pressed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/about.html');
  for (const [species, letters] of [['thorn', 1], ['shard', 2], ['mold', 3], ['eclipse', 1]] as const) {
    const figure = page.locator(giant(species));
    await figure.scrollIntoViewIfNeeded();
    await expect(figure.locator('button path')).toHaveCount(letters);
  }
  await expect(page.locator('.seed svg')).toHaveCount(4);
  await expect(page.locator(`${giant('mold')} text`)).toHaveText(['Day 1', 'Day 3', 'Day 7']);

  const takes = await page.locator(`${giant('shard')} path`).evaluateAll((paths) => paths.map((p) => p.getAttribute('d')));
  expect(takes[0]).not.toBe(takes[1]);

  const letter = page.locator(`${giant('thorn')} path`);
  const before = (await letter.getAttribute('d'))!;
  await page.locator(`${giant('thorn')} button`).click();
  await expect(letter).not.toHaveAttribute('d', before);
});

test('a letter takes a slow press, also while it boils', async ({ page }) => {
  await page.goto('/about.html');
  const figure = page.locator(giant('thorn'));
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('path')).toHaveCount(1);
  await page.waitForTimeout(1200);
  const atRest = (await figure.locator('path').getAttribute('d'))!;
  // The pointer arrives, so the letter starts to boil, and the button stays down for a few frames of it.
  await figure.locator('button').click({ delay: 300 });
  await page.waitForTimeout(1500);
  await expect(figure.locator('path')).not.toHaveAttribute('d', atRest);
});

test('a letter boils for a moment and comes to rest', async ({ page }) => {
  await page.goto('/about.html');
  const figure = page.locator(giant('thorn'));
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('path')).toHaveCount(1);
  const seen = await figure.evaluate(async (el) => {
    const shapes: string[] = [];
    for (let i = 0; i < 40; i++) {
      shapes.push(el.querySelector('path')!.getAttribute('d')!);
      await new Promise((r) => setTimeout(r, 50));
    }
    return shapes;
  });
  expect(new Set(seen).size).toBeGreaterThan(1);
  expect(new Set(seen.slice(-10)).size).toBe(1);
});

test('the house fonts and the posters can be taken home', async ({ page }) => {
  await page.goto('/about.html');
  for (const [id, glyphs] of [['claw', 2 + 62 * 3], ['slab', 2 + 62], ['quill', 2 + 62]] as const) {
    const res = await page.request.get(await page.locator(`#${id}-download`).evaluate((a: HTMLAnchorElement) => a.href));
    expect(res.ok()).toBe(true);
    expect(parse(new Uint8Array(await res.body()).buffer).numGlyphs).toBe(glyphs);
  }
  const posters = page.getByRole('link', { name: 'Save as picture' });
  await expect(posters).toHaveCount(7);
  for (const url of await posters.evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href))) {
    const res = await page.request.get(url);
    expect(res.headers()['content-type']).toBe('image/png');
  }
});

for (const width of [1280, 360])
  test(`all pages fit a window of ${width}px, and the title survives a new font`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const path of ['/about.html', '/making.html']) {
      await page.goto(path);
      // One line of menu, also on a phone with a wide font.
      await page.addStyleTag({ content: ':root { --ui: Verdana, "DejaVu Sans", sans-serif }' });
      expect(await sideways()).toBe(0);
      expect((await page.locator('.top').boundingBox())!.height).toBeLessThan(60);
      const last = (await page.locator('.top a').last().boundingBox())!;
      expect(last.x + last.width).toBeLessThanOrEqual(width);
    }
    await page.goto('/');
    for (const id of ['spiral', 'swell']) {
      await page.evaluate((id) => window.vonts.loadPreset(id), id);
      await expect(page.locator('.wordmark')).toHaveClass(/live/);
      await page.waitForTimeout(1500);
      const [title, menu] = await page.evaluate(() => ['.wordmark', '.masthead .top'].map((s) => document.querySelector(s)!.getBoundingClientRect().toJSON() as DOMRect));
      expect(title.width).toBeGreaterThan(200);
      expect(title.right).toBeLessThanOrEqual(width);
      expect(title.right <= menu.left || title.top >= menu.bottom).toBe(true);
      expect(await sideways()).toBe(0);
    }
  });
