import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/making.html');
});

test('one scribble runs through the whole page', async ({ page }) => {
  await page.getByRole('button', { name: 'Curls', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Curls', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#vitals')).toContainText('Crossings');

  const line = page.locator('.reading .ink').first();
  const before = (await line.getAttribute('d'))!;
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(line).not.toHaveAttribute('d', before);
  await page.getByRole('button', { name: 'Spores', exact: true }).click();
  await expect(page.locator('.reading .spot')).not.toHaveCount(0);

  await page.locator('#bones').scrollIntoViewIfNeeded();
  await expect(page.locator('#grown-species')).toHaveText('Tangle');
  await page.locator('#species').scrollIntoViewIfNeeded();
  await expect(page.locator('.litter li')).toHaveCount(14);
  await expect(page.locator('.litter .winner .name')).toHaveText('Tangle');

  // Another letter goes for every figure that shows one.
  const shown = () => page.locator('.litter path, [data-stage=grown] path').evaluateAll((paths) => paths.map((p) => p.getAttribute('d')));
  const old = await shown();
  expect(old).toHaveLength(15);
  await page.getByRole('button', { name: 'k', exact: true }).click();
  await expect.poll(async () => (await shown()).filter((d) => old.includes(d)).length).toBe(0);

  // Any card with the scribble on it deals the next one, also for what is already on the page.
  await page.locator('#species .seed').click();
  await expect(page.locator('#grown-species')).toHaveText('Swarm');
  await expect(page.locator('.litter .winner .name')).toHaveText('Swarm');
});

test('the network guesses while you draw, and falls for the knot', async ({ page }) => {
  const best = page.locator('.guesses li').first();
  await page.locator('#brain').scrollIntoViewIfNeeded();
  await expect(best).toContainText('R');
  await page.getByRole('button', { name: 'Knot' }).click();
  await expect(best).toContainText('w');
  await expect(best).toContainText('99%');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('.guesses li')).toHaveCount(0);

  await page.locator('.slate').scrollIntoViewIfNeeded();
  const box = (await page.locator('.slate').boundingBox())!;
  const at = ([x, y]: readonly [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  for (const [from, to] of [[[0.25, 0.2], [0.75, 0.2]], [[0.5, 0.2], [0.5, 0.85]]] as const) {
    await page.mouse.move(...at(from));
    await page.mouse.down();
    await page.mouse.move(...at(to), { steps: 8 });
    await page.mouse.up();
  }
  await expect(page.locator('.slate path')).toHaveCount(2);
  await expect(best).toContainText('T');
});

test('the sliders run from polite to feral, and from hungry to full', async ({ page }) => {
  const word = page.locator('.word path').first();
  await page.locator('#feral').scrollIntoViewIfNeeded();
  await expect(page.locator('output[for=feral]')).toHaveText('80');
  const wild = (await word.getAttribute('d'))!;
  await page.locator('#feral').fill('0');
  await expect(word).not.toHaveAttribute('d', wild);
  await expect(page.locator('output[for=feral]')).toHaveText('0');

  await page.locator('#round').scrollIntoViewIfNeeded();
  await expect(page.locator('output[for=round]')).toHaveText('28');
  const eaten = page.locator('.feast .eaten');
  await expect(eaten).not.toHaveCount(0);
  const full = await eaten.count();
  await expect(page.locator('.feast .later')).toHaveCount(0);
  await page.locator('#round').fill('3');
  await expect(page.locator('.feast .later')).not.toHaveCount(0);
  expect(await eaten.count()).toBeLessThan(full / 2);
});

test('a slider plays by itself once, and stops for a hand', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  const slider = page.locator('#feral');
  await expect(slider).toHaveValue('0');
  await slider.scrollIntoViewIfNeeded();
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(5);
  await slider.fill('3');
  await page.waitForTimeout(400);
  await expect(slider).toHaveValue('3');
});

test('the dice on the page are the dice in the font', async ({ page }) => {
  await page.locator('#dice').scrollIntoViewIfNeeded();
  const numbers = page.locator('.rolls text');
  await expect(numbers).toHaveCount(8);
  await page.getByLabel('Type something').fill('zzz, oo!');
  await expect(numbers).toHaveCount(5);
  const takes = (await numbers.allTextContents()).map(Number);
  for (const i of [1, 2, 4]) expect(takes[i]).not.toBe(takes[i - 1]);
});

test('it still makes fonts with the network unplugged', async ({ page, context }) => {
  await page.locator('#plug').scrollIntoViewIfNeeded();
  const receipt = (key: string) => page.locator(`#receipt [data-key=${key}]`);
  await expect(receipt('species')).toHaveText('Shard', { timeout: 20_000 });
  await expect(receipt('time')).toHaveText(/^\d+\.\d seconds, on your machine$/);

  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Grow another font' }).click();
  await expect(receipt('species')).toHaveText('Gouge', { timeout: 20_000 });
  await expect(receipt('scribble')).toHaveText('Nest');
  const family = await page.locator('.made').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family).toMatch(/VontsLive2/);
  expect(requests.filter((url) => url.startsWith('http'))).toEqual([]);
});
