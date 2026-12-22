import { type Page, test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type * as OpenType from 'opentype.js';
import { padPoint, padTools, drawN, generatedCount, tame } from './helpers';

// Node resolves opentype.js to its UMD build here, which only works through require().
const { parse } = createRequire(import.meta.url)('opentype.js') as typeof OpenType;

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  (page as unknown as { errors: string[] }).errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as unknown as { errors: string[] }).errors).toEqual([]);
});

test('starts with an empty pad and 62 empty glyph cells', async ({ page }) => {
  await expect(page.getByTestId('glyph-cell')).toHaveCount(62);
  await expect(page.locator('.cell.empty')).toHaveCount(62);
  await expect(page.getByTestId('export')).toBeDisabled();
  const chars = await page.getByTestId('glyph-cell').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.char).join(''));
  expect(chars).toBe('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
});

test('pen tool draws lines and curves as SVG paths', async ({ page }) => {
  const pad = await padTools(page);
  await pad.click(200, 700);
  await pad.drag([500, 300], [650, 300]);
  await pad.click(800, 700);
  await page.keyboard.press('Enter');
  const d = await page.locator('#pad .stroke').getAttribute('d');
  expect(d).toMatch(/^M200 700 C/);
  const sketch = await page.evaluate(() => window.vonts.sketch);
  expect(sketch.paths).toHaveLength(1);
  expect(sketch.paths[0].anchors).toHaveLength(3);
  expect(sketch.paths[0].anchors[1].hout).toEqual({ x: 650, y: 300 });
});

test('glyphs are generated automatically after three idle seconds', async ({ page }) => {
  await drawN(page);
  await expect(page.getByTestId('status')).toContainText('pause');
  await page.waitForTimeout(2000);
  expect(await generatedCount(page)).toBe(0);
  await expect.poll(() => generatedCount(page), { timeout: 5000 }).toBe(1);
  await expect(page.locator('.cell.empty')).toHaveCount(0);
  const ds = await page.locator('.cell .glyph').evaluateAll((els) => els.map((e) => e.getAttribute('d') ?? ''));
  expect(ds.every((d) => d.startsWith('M') && d.length > 20)).toBe(true);
  await expect(page.getByTestId('status')).toContainText('Generated 62 glyphs');
  await expect(page.getByTestId('traits').locator('li')).toHaveCount(12);
  await expect(page.getByTestId('export')).toBeEnabled();
  // The specimen is real text set in the freshly generated font.
  const family = await page.getByTestId('specimen').getAttribute('data-live-font');
  expect(family).toMatch(/^VontsLive\d+$/);
  expect(await page.evaluate((f) => document.fonts.check(`40px ${f}`, 'vonts'), family)).toBe(true);
  await expect(page.locator('.w1')).toBeVisible();
});

test('drawing again restarts the idle countdown', async ({ page }) => {
  const pad = await padTools(page);
  await pad.click(300, 300);
  await pad.click(300, 700);
  await page.waitForTimeout(2000);
  await pad.click(600, 700); // still drawing: resets the timer
  await page.waitForTimeout(2000);
  expect(await generatedCount(page)).toBe(0);
  await expect.poll(() => generatedCount(page), { timeout: 4000 }).toBe(1);
});

/** How much of the culture shows: rounds of threads, and the size of the biggest colony. */
const culture = (page: Page) =>
  page.evaluate(() => ({
    threads: document.querySelectorAll('#pad .thread.on').length,
    size: Math.max(0, ...[...document.querySelectorAll('#pad .colony')].map((g) => Number(/scale\((.*?)\)/.exec(g.getAttribute('transform') ?? '')?.[1] ?? 0))),
  }));

test('a culture grows while the pen rests, withers when it returns, and stays once the letters are there', async ({ page }) => {
  const pad = await padTools(page, 'Scribble');
  const tape = page.getByTestId('tape');
  await expect(tape).toContainText('unlabeled');
  await pad.scribble((t) => [250 + 500 * t, 500 + 180 * Math.sin(t * 20)]);
  await expect(tape).toContainText('day 1');
  await expect(tape).toContainText('day 2');
  await expect.poll(async () => (await culture(page)).size).toBeGreaterThan(0.3);

  // Pen down: everything shrinks back, and the wait starts over.
  await page.mouse.move(...pad.at(300, 800));
  await page.mouse.down();
  await page.mouse.move(...pad.at(500, 820), { steps: 5 });
  await expect.poll(() => culture(page)).toEqual({ threads: 0, size: 0 });
  expect(await generatedCount(page)).toBe(0);
  await page.mouse.up();

  // Full-grown when the countdown ends. It must not wither while the letters are being made.
  await expect(page.getByTestId('status')).toContainText('Generat', { timeout: 5000 });
  const sizes = await page.evaluate(async () => {
    const seen: number[] = [];
    while (!document.body.dataset.generated) {
      seen.push(document.querySelectorAll('#pad .thread.on').length);
      await new Promise(requestAnimationFrame);
    }
    return seen;
  });
  for (const n of sizes) expect(n).toBeGreaterThan(20);
  expect(await culture(page)).toEqual({ threads: 24, size: 1 });
  await expect(tape).toContainText('crossing');

  await page.getByRole('button', { name: 'Clear' }).click();
  expect((await culture(page)).threads).toBe(0);
  await expect(tape).toContainText('unlabeled');
});

test('without motion the culture shows as a few stills', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drawN(page);
  const seen = await page.evaluate(async () => {
    const stills = new Set<number>();
    while (!document.body.dataset.generated) {
      stills.add(document.querySelectorAll('#pad .thread.on').length);
      await new Promise(requestAnimationFrame);
    }
    return [...stills];
  });
  expect(seen).toEqual([0, 8, 16, 24]);
});

test('a stroke can spill over the rim of the dish, but has to start inside', async ({ page }) => {
  const pad = await padTools(page, 'Scribble');
  await pad.scribble((t) => [500 + 680 * t, 500 + 40 * Math.sin(t * 9)]);
  const xs = await page.evaluate(() => window.vonts.sketch.paths[0].anchors.map((a) => a.x));
  expect(Math.max(...xs)).toBeGreaterThan(1150);
  // The corner of the square around the dish is just page.
  await pad.scribble((t) => [-90 + 60 * t, -90 + 60 * t]);
  expect(await page.evaluate(() => window.vonts.sketch.paths.length)).toBe(1);
  // Whatever was spilled can still be picked up. (The key, because clicking the button scrolls the page.)
  await page.keyboard.press('a');
  const end = await page.evaluate(() => window.vonts.sketch.paths[0].anchors.at(-1)!);
  await pad.drag([end.x, end.y], [end.x - 300, end.y]);
  const moved = await page.evaluate(() => window.vonts.sketch.paths[0].anchors.at(-1)!);
  expect(moved.x).toBeLessThan(end.x - 250);
});

test('the drawing is recognised and placed into its slot', async ({ page }) => {
  await drawN(page);
  await page.getByRole('button', { name: 'Generate now' }).click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  const result = await page.evaluate(() => {
    const r = window.vonts.result!;
    return { predictions: r.predictions, anchor: r.anchor };
  });
  expect(result.predictions.length).toBe(3);
  expect(result.predictions.map((p) => p.char)).toContain('n');
  if (result.anchor) await expect(page.locator(`.cell.from-sketch[data-char="${result.anchor}"]`)).toHaveCount(1);
  await expect(page.getByTestId('prediction')).not.toBeEmpty();
});

test('exports a valid OpenType font', async ({ page }) => {
  await drawN(page);
  await page.getByRole('button', { name: 'Generate now' }).click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  await page.getByLabel('Font name').fill('My Test Face');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export').click()]);
  expect(download.suggestedFilename()).toBe('My-Test-Face.otf');
  const bytes = readFileSync((await download.path())!);
  const font = parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  expect(font.numGlyphs).toBe(2 + 62 * 3); // .notdef, space and three takes on every letter
  expect(JSON.stringify(font.names)).toContain('My Test Face');
  for (const ch of ['a', 'Q', '7']) expect(font.charToGlyph(ch).path.commands.length).toBeGreaterThan(3);

  // Chromium sanitises web fonts with OTS, so a successful load means the file is well-formed.
  const widths = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const face = new FontFace('VontsExport', bytes.buffer);
    await face.load();
    document.fonts.add(face);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = '100px VontsExport, monospace';
    const w = ctx.measureText('mmm').width;
    ctx.font = '100px monospace';
    return { vonts: w, fallback: ctx.measureText('mmm').width };
  }, bytes.toString('base64'));
  expect(widths.vonts).toBeGreaterThan(0);
  expect(widths.vonts).not.toBe(widths.fallback);
});

test('weight slider regenerates with thicker strokes', async ({ page }) => {
  await drawN(page);
  await page.getByRole('button', { name: 'Generate now' }).click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  const before = await page.locator('.cell[data-char="l"] .glyph').getAttribute('d');
  await page.locator('#weight').fill('140');
  await expect.poll(() => generatedCount(page)).toBe(2);
  const after = await page.locator('.cell[data-char="l"] .glyph').getAttribute('d');
  expect(after).not.toBe(before);
  await expect(page.locator('#weight-value')).toHaveText('140');
});

test('undo, redo and clear', async ({ page }) => {
  const pad = await padTools(page);
  await pad.click(300, 300);
  await pad.click(700, 300);
  await pad.click(700, 700);
  await page.keyboard.press('Enter');
  const count = () => page.evaluate(() => window.vonts.sketch.paths[0]?.anchors.length ?? 0);
  expect(await count()).toBe(3);
  await page.keyboard.press('Control+z');
  expect(await count()).toBe(2);
  await page.getByRole('button', { name: 'Redo' }).click();
  expect(await count()).toBe(3);
  await page.getByRole('button', { name: 'Generate now' }).click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#pad .stroke')).toHaveCount(0);
  await expect(page.locator('.cell.empty')).toHaveCount(62);
  await expect(page.getByTestId('export')).toBeDisabled();
});

test('select tool moves anchors and deletes them', async ({ page }) => {
  const pad = await padTools(page);
  await pad.click(300, 300);
  await pad.click(700, 300);
  await pad.click(700, 700);
  await page.keyboard.press('Enter');
  await page.keyboard.press('a');
  await expect(page.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
  await pad.drag([700, 700], [600, 800]);
  const a = await page.evaluate(() => window.vonts.sketch.paths[0].anchors[2]);
  expect(Math.round(a.x)).toBe(600);
  expect(Math.round(a.y)).toBe(800);
  await pad.click(600, 800);
  await page.keyboard.press('Delete');
  expect(await page.evaluate(() => window.vonts.sketch.paths[0].anchors.length)).toBe(2);
});

test('a square sketch yields faceted, chisel-pen glyphs', async ({ page }) => {
  await page.evaluate(() =>
    window.vonts.loadSketch({
      paths: [
        {
          id: 'sq',
          closed: true,
          anchors: [
            { x: 300, y: 300, hin: null, hout: null },
            { x: 700, y: 300, hin: null, hout: null },
            { x: 700, y: 700, hin: null, hout: null },
            { x: 300, y: 700, hin: null, hout: null },
          ],
        },
      ],
    }),
  );
  await page.evaluate(() => window.vonts.generateNow());
  await expect.poll(() => generatedCount(page)).toBe(1);
  await expect(page.locator('[data-trait="bowls"] b')).toHaveText('4-sided');
  await expect(page.locator('[data-trait="pen"] b')).toHaveText('chisel');
});

test('preset sketches load and generate immediately', async ({ page }) => {
  await tame(page);
  await expect(page.locator('.preset')).toHaveCount(17);
  await page.locator('[data-preset="block"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  await expect(page.locator('[data-trait="bowls"] b')).toHaveText('4-sided');
  await expect(page.locator('#weight-value')).toHaveText('80');
  await page.locator('[data-preset="quill"]').click();
  await expect.poll(() => generatedCount(page)).toBe(2);
  await expect(page.locator('[data-trait="terminals"] b')).toHaveText('hook');
});

test('clicking a glyph opens the inspector, arrows step through glyphs', async ({ page }) => {
  await page.locator('[data-preset="loop"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  await page.locator('.cell[data-char="g"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('inspector-title')).toContainText('g');
  await expect(dialog.locator('.spine')).toBeAttached();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('inspector-title')).toContainText('h');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('masthead is set in the house font generated by vonts', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('100px "Vonts Claw"', 'vonts'))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.wordmark')!).fontFamily)).toContain('Vonts Claw');
  const href = await page.locator('#claw-download').getAttribute('href');
  const res = await page.request.get(href!);
  expect(res.ok()).toBe(true);
  expect(parse(new Uint8Array(await res.body()).buffer).numGlyphs).toBe(2 + 62 * 3);
});

test('temperature slider and reroll make the output less predictable', async ({ page }) => {
  await tame(page);
  await expect(page.locator('#reroll')).toBeDisabled();
  await expect(page.getByTestId('temperature-value')).toHaveText('exact');
  await page.locator('[data-preset="loop"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  const exact = await page.locator('.cell[data-char="n"] .glyph').getAttribute('d');

  await page.locator('#temperature').fill('90');
  await expect(page.getByTestId('temperature-value')).toHaveText('0.90 drift');
  await expect.poll(() => generatedCount(page)).toBe(2);
  await expect(page.locator('[data-trait="temperature"] b')).toContainText('drift 0.90');
  const hot = await page.locator('.cell[data-char="n"] .glyph').getAttribute('d');
  expect(hot).not.toBe(exact);

  await expect(page.locator('#reroll')).toBeEnabled();
  await page.locator('#reroll').click();
  await expect.poll(() => generatedCount(page)).toBe(3);
  const rerolled = await page.locator('.cell[data-char="n"] .glyph').getAttribute('d');
  expect(rerolled).not.toBe(hot);

  await page.locator('#temperature').fill('0');
  await expect.poll(() => generatedCount(page)).toBe(4);
  expect(await page.locator('.cell[data-char="n"] .glyph').getAttribute('d')).toBe(exact);
  await expect(page.locator('[data-trait="temperature"]')).toHaveCount(0);
});

const KNOT = (t: number): [number, number] => [500 + 260 * Math.sin(t * 27), 480 + 230 * Math.sin(t * 34 + 1)];

test('a freehand scribble grows a feral font and dresses the page in it', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Scribble', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const pad = await padTools(page, 'Scribble');
  await pad.scribble(KNOT, 140);
  const sketch = await page.evaluate(() => window.vonts.sketch);
  expect(sketch.paths).toHaveLength(1);
  expect(sketch.paths[0].anchors.length).toBeGreaterThan(5);
  expect(sketch.paths[0].anchors.every((a) => a.ink! >= 0 && a.ink! <= 1)).toBe(true);
  await expect(page.locator('#pad .wet')).toHaveCount(1);

  await page.getByRole('button', { name: 'Generate now' }).click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  await expect(page.getByTestId('status')).toContainText('3 takes on each');
  await expect(page.getByTestId('species-blurb')).toContainText('Your scribble grew into');
  await expect(page.locator('[data-trait="entropy"] b')).toContainText('bits');
  const family = await page.getByTestId('specimen').getAttribute('data-live-font');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.wordmark')!).fontFamily)).toContain(family);

  await page.getByRole('button', { name: 'Clear' }).click();
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.wordmark')!).fontFamily)).not.toContain('VontsLive');
});

test('the litter previews every species of the same scribble and lets you pick', async ({ page }) => {
  await page.locator('[data-preset="spiral"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  await expect(page.locator('.mutant')).toHaveCount(16); // auto, fourteen species, chimera
  await expect(page.locator('.mutant.empty')).toHaveCount(0);
  await expect(page.locator('[data-species="auto"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.mutant.grown')).toHaveAttribute('data-species', 'eclipse');

  const before = await page.locator('.cell[data-char="a"] .glyph').getAttribute('d');
  await page.locator('[data-species="melt"]').click();
  await expect.poll(() => generatedCount(page)).toBe(2);
  await expect(page.getByTestId('species-blurb')).toContainText('Melt');
  expect(await page.evaluate(() => window.vonts.result!.species)).toBe('melt');
  expect(await page.locator('.cell[data-char="a"] .glyph').getAttribute('d')).not.toBe(before);
});

test('picking a species wakes up a tame font', async ({ page }) => {
  await tame(page);
  await expect(page.getByTestId('feral-value')).toHaveText('tame');
  await page.locator('[data-preset="loop"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  expect(await page.evaluate(() => window.vonts.result!.species)).toBeNull();
  await page.locator('[data-species="web"]').click();
  await expect.poll(() => generatedCount(page)).toBe(2);
  await expect(page.getByTestId('feral-value')).toHaveText('80');
  expect(await page.evaluate(() => window.vonts.result!.species)).toBe('web');
});

test('the font rolls its own dice: doubled letters differ in the browser', async ({ page }) => {
  await page.evaluate(() => window.vonts.setFeral(0.8, 'shard'));
  await page.locator('[data-preset="rage"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  const difference = await page.evaluate(() => {
    const family = document.querySelector<HTMLElement>('#waterfall')!.dataset.liveFont!;
    const advance = window.vonts.result!.glyphs.find((g) => g.char === 'O')!.advance / 10;
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 160;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.font = `100px ${family}`;
    /** Ink that differs between the first and second letter of "OO", in pixels. */
    const compare = (second: () => void): number => {
      const grab = (draw: () => void) => {
        ctx.clearRect(0, 0, 400, 160);
        draw();
        return ctx.getImageData(0, 0, 400, 160).data;
      };
      const a = grab(() => ctx.fillText('O', 60, 110));
      const b = grab(second);
      let n = 0;
      // Compare only the middle of the letter, clear of its neighbour.
      for (let y = 0; y < 160; y++)
        for (let x = Math.ceil(60 + advance * 0.25); x < 60 + advance * 0.75; x++) if (Math.abs(a[(y * 400 + x) * 4 + 3] - b[(y * 400 + x) * 4 + 3]) > 128) n++;
      return n;
    };
    return {
      doubled: compare(() => ctx.fillText('OO', 60 - advance, 110)),
      single: compare(() => ctx.fillText('O', 60, 110)),
    };
  });
  expect(difference.single).toBe(0);
  expect(difference.doubled).toBeGreaterThan(80);
});

test('boil flicks the specimen between takes', async ({ page }) => {
  await page.locator('[data-preset="claws"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  const boil = page.getByRole('button', { name: 'Boil' });
  await boil.click();
  await expect(boil).toHaveAttribute('aria-pressed', 'true');
  // Look at every frame: the loop takes 0.42 s, so looking now and then can keep missing the same take.
  const { settings, widths } = await page.locator('.w1').evaluate(async (el) => {
    const settings = new Set<string>();
    const widths = new Set<number>();
    const text = document.createRange();
    text.selectNodeContents(el);
    for (const start = performance.now(); performance.now() - start < 1500; ) {
      await new Promise(requestAnimationFrame);
      settings.add(getComputedStyle(el).fontFeatureSettings);
      widths.add(Math.round(text.getBoundingClientRect().width));
    }
    return { settings: [...settings], widths: [...widths] };
  });
  expect(settings).toHaveLength(3);
  expect(widths).toHaveLength(1); // takes share one advance width, so the text never jumps
  await boil.click();
  await expect(page.locator('#waterfall')).not.toHaveClass(/boil/);
});

test('the inspector shows every take of a letter', async ({ page }) => {
  await page.locator('[data-preset="claws"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  await page.locator('.cell[data-char="k"]').click();
  const takes = page.locator('.inspector-takes button');
  await expect(takes).toHaveCount(3);
  const first = await page.locator('.inspector-glyph .outline').getAttribute('d');
  await takes.nth(2).click();
  await expect(takes.nth(2)).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('.inspector-glyph .outline').getAttribute('d')).not.toBe(first);
});

test('stylistic sets win from calt, so a whole text really is one take', async ({ page }) => {
  await page.evaluate(() => window.vonts.setFeral(0.8, 'thorn'));
  await page.locator('[data-preset="claws"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  const render = async (features: string) => {
    await page.evaluate((features) => {
      document.querySelector('#probe')?.remove();
      const p = document.createElement('p');
      p.id = 'probe';
      p.textContent = 'zzzz Ooo 77';
      const family = document.querySelector<HTMLElement>('#waterfall')!.dataset.liveFont!;
      p.style.cssText = `position:fixed;inset:0 auto auto 0;z-index:99;margin:0;padding:40px;background:#fff;color:#000;font:90px/1.3 ${family}`;
      p.style.fontFeatureSettings = features;
      document.body.append(p);
    }, features);
    return (await page.locator('#probe').screenshot()).toString('base64');
  };
  const mixed = await render('normal');
  for (const set of ['ss01', 'ss02']) {
    const pure = await render(`"calt" 0, "${set}" 1`);
    expect(pure).not.toBe(mixed);
    expect((await render(`"${set}" 1`)) === pure, `${set} with calt left on`).toBe(true);
  }
});

test('a second finger on the pad cannot hijack the stroke', async ({ page }) => {
  await page.getByTestId('pad').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const px = await padPoint(page);
  const at = (id: number, x: number, y: number) => {
    const [left, top] = px(x, y);
    return { id, x: left, y: top };
  };
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: ReturnType<typeof at>[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const paths = () => page.evaluate(() => window.vonts.sketch.paths);
  await page.getByTestId('pad').evaluate((el) => {
    const log: string[] = ((window as unknown as { ups: string[] }).ups = []);
    for (const type of ['pointerdown', 'pointerup']) el.addEventListener(type, () => log.push(type));
  });

  // The first finger draws a line along the top, the second one taps and wiggles at the bottom.
  await touch('touchStart', at(1, 200, 200));
  for (let x = 240; x <= 500; x += 20) await touch('touchMove', at(1, x, 200));
  await touch('touchStart', at(1, 500, 200), at(2, 300, 800));
  for (let i = 1; i <= 8; i++) await touch('touchMove', at(1, 500, 200), at(2, 300 + 20 * i, 800));
  await touch('touchEnd', at(2, 460, 800)); // lifts only the second finger
  expect(await page.evaluate(() => (window as unknown as { ups: string[] }).ups)).toEqual(['pointerdown', 'pointerdown', 'pointerup']);
  expect(await paths()).toHaveLength(0); // nothing is committed yet: the first finger is still drawing
  for (let x = 540; x <= 800; x += 20) await touch('touchMove', at(1, x, 200));
  await touch('touchEnd');

  const sketch = await paths();
  expect(sketch).toHaveLength(1);
  const xs = sketch[0].anchors.map((a) => a.x);
  for (const a of sketch[0].anchors) expect(Math.abs(a.y - 200)).toBeLessThan(15);
  expect(Math.min(...xs)).toBeLessThan(215);
  expect(Math.max(...xs)).toBeGreaterThan(785);

  // The pad is free again afterwards.
  await touch('touchStart', at(3, 200, 600));
  for (let x = 240; x <= 600; x += 20) await touch('touchMove', at(3, x, 600));
  await touch('touchEnd');
  expect(await paths()).toHaveLength(2);
});

test('a finger draws in the dish and scrolls the page beside it', async ({ page }) => {
  const pad = await padTools(page, 'Scribble');
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (x: number, from: number, to: number) => {
    for (let i = 0; i <= 10; i++) {
      const [left, top] = pad.at(x, from + ((to - from) * i) / 10);
      await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x: left, y: top }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const state = () => page.evaluate(() => ({ y: Math.round(scrollY), paths: window.vonts.sketch.paths.length }));
  const { y } = await state();
  await swipe(500, 200, 700);
  expect(await state()).toEqual({ y, paths: 1 });
  await swipe(-80, -80, 420);
  const after = await state();
  expect(after.paths).toBe(1);
  expect(after.y).not.toBe(y);
});

test('streaking the pad grows mold, and Boil lets it age', async ({ page }) => {
  await page.locator('[data-preset="streak"]').click();
  await expect.poll(() => generatedCount(page)).toBe(1);
  expect(await page.evaluate(() => window.vonts.result!.species)).toBe('mold');
  const family = (await page.locator('#waterfall').getAttribute('data-live-font'))!;
  expect(await page.evaluate((f) => document.fonts.check(`40px ${f}`), family)).toBe(true);
  // Share of black pixels in one word, on day one, three and seven.
  const ink = (features: string) =>
    page.evaluate(
      ([family, features]) => {
        const canvas = document.createElement('canvas');
        canvas.width = 900;
        canvas.height = 300;
        canvas.style.fontFeatureSettings = features;
        document.body.append(canvas);
        const ctx = canvas.getContext('2d')!;
        ctx.font = `150px ${family}`;
        ctx.fillText('mold', 60, 200);
        const { data } = ctx.getImageData(0, 0, 900, 300);
        canvas.remove();
        let n = 0;
        for (let i = 3; i < data.length; i += 4) n += data[i];
        return n;
      },
      [family, features],
    );
  const days = [await ink('"calt" 0, "ss02"'), await ink('"calt" 0'), await ink('"calt" 0, "ss01"')];
  expect(days[0]).toBeGreaterThan(0);
  expect(days[1]).toBeGreaterThan(days[0] * 1.3);
  expect(days[2]).toBeGreaterThan(days[1] * 1.1);
});

/** Threads and colonies that got out of the dish. */
const loose = (page: Page) =>
  page.evaluate(
    () => document.querySelectorAll('.mold .thread.on').length + [...document.querySelectorAll('.mold .colony')].filter((c) => !c.getAttribute('transform')!.endsWith('scale(0.000)')).length,
  );

test('mold gets out of the dish as the font goes feral, and Clear disinfects the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const at = async (feral: number) => {
    const n = await generatedCount(page);
    await page.evaluate((f) => window.vonts.setFeral(f), feral);
    await expect.poll(() => generatedCount(page), { timeout: 15_000 }).toBeGreaterThan(n);
    await page.waitForTimeout(400);
    return loose(page);
  };
  expect(await loose(page)).toBe(0);
  await page.evaluate(() => window.vonts.loadPreset('rage'));
  expect(await at(0)).toBe(0);
  const some = await at(0.8);
  expect(some).toBeGreaterThan(50);
  await expect(page.getByTestId('tape')).toContainText('crossings');
  expect(await at(1)).toBeGreaterThan(some * 1.5);
  await expect(page.getByTestId('tape')).toContainText('containment failed');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect.poll(() => loose(page)).toBe(0);
});

test('the mold creeps instead of appearing all at once', async ({ page }) => {
  await page.evaluate(() => window.vonts.loadPreset('rage'));
  await expect.poll(() => loose(page), { timeout: 15_000 }).toBeGreaterThan(5);
  const early = await loose(page);
  await expect.poll(() => loose(page), { timeout: 5000 }).toBeGreaterThan(early + 50);
});

for (const width of [1280, 390])
  test(`mold stays off controls and small text, and lets clicks through (${width}px wide)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => {
      window.vonts.loadPreset('streak');
      window.vonts.setFeral(1);
    });
    await expect.poll(() => loose(page), { timeout: 20_000 }).toBeGreaterThan(100);
    await expect.poll(() => page.locator('.mutant.empty').count(), { timeout: 15_000 }).toBe(0);
    await page.waitForTimeout(500);
    const { points, hits, sideways } = await page.evaluate(() => {
      const points: DOMPoint[] = [];
      for (const path of document.querySelectorAll<SVGPathElement>('.mold .thread, .mold .head, .mold .zone-0')) {
        const m = path.getScreenCTM()!;
        for (const [, x, y] of path.getAttribute('d')!.matchAll(/([-\d.]+) ([-\d.]+)/g)) points.push(new DOMPoint(+x, +y).matrixTransform(m));
      }
      const off = 'button:not(.mutant, .cell), input, output, label, .hint, .tagline, #status, #prediction, .traits li, .credit p, .tape, .caption';
      const hits = [...document.querySelectorAll(off)].filter((el) => {
        // The tape is tilted, so its box has empty corners.
        const air = el.classList.contains('tape') ? 12 : 0;
        const r = el.getBoundingClientRect();
        return points.some((p) => p.x > r.left + air && p.x < r.right - air && p.y > r.top + air && p.y < r.bottom - air);
      });
      return { points: points.length, hits: hits.map((h) => h.outerHTML.slice(0, 80)), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(points).toBeGreaterThan(3000);
    expect(hits).toEqual([]);
    expect(sideways).toBe(0);

    // Right through a colony that sits on a tile.
    const target = await page.evaluate(() => {
      document.querySelector('.litter')!.scrollIntoView({ block: 'center', behavior: 'instant' });
      const tiles = [...document.querySelectorAll<HTMLElement>('.mutant[aria-pressed="false"]')];
      for (const c of document.querySelectorAll('.mutations .mold .colony'))
        for (const tile of tiles) {
          const r = c.getBoundingClientRect();
          const t = tile.getBoundingClientRect();
          // A few pixels in from the edge, because a tile moves when it is pressed.
          const x = Math.min(Math.max(r.x + r.width / 2, t.left + 4), t.right - 4);
          const y = Math.min(Math.max(r.y + r.height / 2, t.top + 4), t.bottom - 4);
          if (x > r.left && x < r.right && y > r.top && y < r.bottom) return { x, y, species: tile.dataset.species! };
        }
      return null;
    });
    expect(target).not.toBeNull();
    await page.mouse.click(target!.x, target!.y);
    await expect(page.locator(`.mutant[data-species="${target!.species}"]`)).toHaveAttribute('aria-pressed', 'true');
  });
