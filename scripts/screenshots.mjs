/**
 * Captures the README screenshots into screenshots/.
 *   npm run screenshots              (builds, serves dist/ on :4175, drives Chromium)
 *   node scripts/screenshots.mjs hero ladder   (only these, against the existing dist/)
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { apng } from './apng.mjs';

const PORT = 4175;
const URL_ = `http://localhost:${PORT}/`;
const OUT = new URL('../screenshots/', import.meta.url).pathname;
const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
if (!only.length) for (const f of readdirSync(OUT)) if (f.endsWith('.png')) rmSync(OUT + f);

const vite = new URL('../node_modules/vite/bin/vite.js', import.meta.url).pathname;
const server = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(URL_)).ok) break;
  } catch {}
  await sleep(200);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function open({ width = 1280, height = 900, dark = false, scale = 2 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(URL_);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** Runs something that triggers a generation and waits for the letters, and optionally the litter, to land. */
async function grow(page, act, arg, { litter = false } = {}) {
  const n = await page.evaluate(() => Number(document.body.dataset.generated ?? 0));
  await page.evaluate(act, arg);
  await page.waitForFunction((n) => Number(document.body.dataset.generated ?? 0) > n, n);
  if (litter) await page.waitForFunction(() => !document.querySelector('.mutant.empty'));
  await page.evaluate(() => document.fonts.ready);
  await sleep(400); // the mold measures the page once it has settled
}

const preset = (page, id, opts) => grow(page, (id) => window.vonts.loadPreset(id), id, opts);
const feral = (page, f, species) => grow(page, ([f, species]) => window.vonts.setFeral(f, species), [f, species]);

async function setText(page, texts) {
  for (const [sel, t] of Object.entries(texts))
    await page.locator(sel).evaluate((el, t) => {
      el.textContent = t;
      el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    }, t);
  await sleep(150);
}

/** One line of type in the live font, on transparency. */
async function word(page, text, size = 150, features = 'normal') {
  await page.evaluate(
    ([text, size, features]) => {
      document.querySelector('#shot')?.remove();
      const p = document.createElement('p');
      p.id = 'shot';
      p.textContent = text;
      const family = document.querySelector('#waterfall').dataset.liveFont;
      p.style.cssText = `position:absolute;left:0;top:0;z-index:99;margin:0;padding:${size * 0.5}px ${size * 0.5}px;white-space:pre;font:${size}px/1.15 ${family};font-feature-settings:${features};color:#171512;`;
      document.body.append(p);
      for (const el of document.body.children) if (el !== p) el.style.visibility = 'hidden';
      document.documentElement.style.background = document.body.style.background = 'none';
    },
    [text, size, features],
  );
  const png = await page.locator('#shot').screenshot({ omitBackground: true });
  return page.evaluate(trim, `data:image/png;base64,${png.toString('base64')}`);
}

/** Runs in the page: crops an image to its ink. */
async function trim(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = new OffscreenCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, img.width, img.height);
  let [x0, y0, x1, y1] = [img.width, img.height, 0, 0];
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      if (data[(y * img.width + x) * 4 + 3] > 40) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x + 1);
        y1 = Math.max(y1, y + 1);
      }
  const out = document.createElement('canvas');
  out.width = x1 - x0;
  out.height = y1 - y0;
  out.getContext('2d').drawImage(canvas, -x0, -y0);
  return out.toDataURL();
}

const thumb = (page, id) => page.locator(`[data-preset="${id}"] svg`).evaluate((s) => s.outerHTML);
const dressed = (svg, size, color = '#171512') => {
  const style = `width:${size}px;height:${size}px;display:block`;
  return svg.replace('<svg', `<svg style="${style};fill:none;stroke:${color};stroke-width:22;stroke-linecap:round;stroke-linejoin:round"`);
};

async function poster(page, name, body, width = 1320) {
  await page.setContent(`<!doctype html><html><head><style>
    body { margin: 0; background: #f3efe6 radial-gradient(#d9d2c3 1.2px, transparent 1.3px) 0 0 / 22px 22px; color: #171512; font: 13px ui-monospace, monospace; }
    #poster { width: ${width}px; box-sizing: border-box; padding: 26px; }
    .card { background: #fffdf8; border: 2px solid #171512; border-radius: 14px; box-shadow: 5px 5px 0 #171512; }
    img { display: block; min-width: 0; object-fit: contain; }
    small { font-size: 12px; color: #6f6a60; }
  </style></head><body><div id="poster">${body}</div></body></html>`);
  await page.locator('#poster').screenshot({ path: `${OUT}${name}.png` });
}

const SCRIBBLES = ['claws', 'spiral', 'rage', 'nest', 'swell', 'curls', 'pulse', 'hail'];

/** Rooms of one page, two by two. Each is ready when it shows the element it is listed with. */
async function rooms(name, number, ready) {
  const page = await open({ height: 800, scale: 1 });
  await page.goto(`${URL_}${name}.html`);
  const pictures = [];
  for (const [selector, sign] of Object.entries(ready)) {
    const room = page.locator(`.room${selector}`).first();
    await room.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await room.locator(sign).first().waitFor();
    await sleep(300);
    pictures.push(await room.screenshot());
  }
  const sheet = await open({ height: 800, scale: 1 });
  await sheet.setContent(
    `<body style="margin:0;width:1280px;display:grid;grid-template-columns:1fr 1fr">${pictures.map((png) => `<img style="display:block;width:100%" src="data:image/png;base64,${png.toString('base64')}">`).join('')}</body>`,
  );
  await sheet.locator('body').screenshot({ path: `${OUT}${number}-${name}.png` });
}

const shots = {
  /** Eight scribbles, what each one grew into, one word. */
  async gallery() {
    const page = await open();
    const tiles = [];
    for (const id of SCRIBBLES) {
      await preset(page, id);
      const species = await page.evaluate(() => window.vonts.result.species);
      tiles.push({ id, species, svg: await thumb(page, id), img: await word(page, 'Vonts', 190) });
    }
    await poster(
      page,
      '00-gallery',
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">${tiles
        .map(
          (t, i) => `<div class="card" style="display:grid;grid-template-columns:112px 1fr;align-items:center;gap:22px;padding:14px 20px 30px 16px;height:236px;box-sizing:border-box;transform:rotate(${[-0.6, 0.5, 0.4, -0.5][i % 4]}deg)">
            <div style="background:#171512;border-radius:10px;padding:8px">${dressed(t.svg, 96, '#fffdf8')}</div>
            <img src="${t.img}" style="width:100%;height:184px"/>
            <small style="position:absolute;left:14px;bottom:8px">${t.id}</small><small style="position:absolute;right:14px;bottom:8px;color:#ff5a36">${t.species}</small></div>`,
        )
        .join('')}</div>`,
    );
  },

  /** The top of the page, dressed in the font it just grew. */
  async hero() {
    const page = await open({ height: 1560 });
    await preset(page, 'claws', { litter: true });
    await page.screenshot({ path: `${OUT}01-hero.png` });
  },

  /** A real mouse, mid-tantrum. */
  async scribble() {
    const page = await open({ height: 1100 });
    const pad = page.getByTestId('pad');
    await page.locator('.studio').evaluate((el) => window.scrollTo({ top: el.offsetTop - 20, behavior: 'instant' }));
    const m = await pad.evaluate((el) => {
      const { a, d, e, f } = el.getScreenCTM();
      return { a, d, e, f };
    });
    const at = (t) => {
      const a = t * 38;
      const r = 90 + 250 * t + 70 * Math.sin(a * 0.37);
      return [m.a * (500 + r * Math.cos(a) * 1.15) + m.e, m.d * (500 + r * Math.sin(a * 1.07)) + m.f];
    };
    await page.mouse.move(...at(0));
    await page.mouse.down();
    for (let i = 1; i <= 220; i++) {
      await page.mouse.move(...at(i / 220));
      if (i % 3 === 0) await sleep(i % 40 < 14 ? 14 : 3); // slow passages leave more ink
    }
    // The section with the margin around it.
    const height = await page.locator('.studio').evaluate((el) => el.getBoundingClientRect().bottom);
    await page.screenshot({ path: `${OUT}02-scribble.png`, clip: { x: 0, y: 0, width: 1280, height } });
    await page.mouse.up();
  },

  /** One scribble, every species. */
  async litter() {
    const page = await open();
    await preset(page, 'curls');
    const cells = [];
    const names = await page.locator('.mutant').evaluateAll((els) => els.map((el) => ({ id: el.dataset.species, name: el.textContent.trim() })));
    const svg = await thumb(page, 'curls');
    for (const { id, name } of names) {
      if (id === 'auto') continue;
      await feral(page, 0.8, id);
      cells.push({ name, img: await word(page, 'Rage', 150) });
    }
    const card = (inner, dark) => `<div class="card" style="position:relative;height:178px;box-sizing:border-box;padding:12px 12px 26px;display:grid;place-items:center;${dark ? 'background:#171512' : ''}">${inner}</div>`;
    const label = (t, color) => `<small style="position:absolute;left:14px;bottom:8px;color:${color}">${t}</small>`;
    await poster(
      page,
      '03-species',
      `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px">${card(dressed(svg, 128, '#fffdf8') + label('one scribble', '#d8e04a'), true)}${cells
        .map((c) => card(`<img src="${c.img}" style="width:100%;height:136px"/>${label(c.name, '#ff5a36')}`))
        .join('')}</div>`,
    );
  },

  /** The specimen as a comics page. */
  async comic() {
    const page = await open({ height: 1300 });
    await preset(page, 'rage');
    await setText(page, { '.w1': 'Shatter', '.w4': 'KRAKK', '.w5': 'no 88' });
    await page.locator('.waterfall').screenshot({ path: `${OUT}04-comic-shard.png` });
  },

  /** All 62, tangled. */
  async alphabet() {
    const page = await open({ height: 1300 });
    await preset(page, 'curls');
    await page.locator('#grid').screenshot({ path: `${OUT}05-alphabet-tangle.png` });
  },

  async inspector() {
    const page = await open({ height: 900 });
    await preset(page, 'spiral');
    await page.locator('.cell[data-char="g"]').click();
    await sleep(200);
    await page.screenshot({ path: `${OUT}06-inspector.png` });
  },

  async dark() {
    const page = await open({ height: 1560, dark: true });
    await preset(page, 'swell', { litter: true });
    await page.screenshot({ path: `${OUT}07-dark.png` });
  },

  async phone() {
    const page = await open({ width: 390, height: 1560 });
    await preset(page, 'nest', { litter: true });
    await page.screenshot({ path: `${OUT}08-phone.png` });
  },

  /** One scribble, more and more in charge. */
  async ladder() {
    const page = await open();
    await preset(page, 'claws');
    const rows = [];
    for (const f of [0, 0.2, 0.5, 0.8, 0.95, 1]) {
      await feral(page, f, 'auto');
      rows.push({ f, img: await word(page, 'Domesticated 42', 120) });
    }
    await poster(
      page,
      '09-feral',
      `<div style="display:grid;gap:16px">${rows
        .map(
          (r) => `<div class="card" style="display:grid;grid-template-columns:120px 1fr;align-items:center;gap:18px;padding:12px 18px">
          <div><div style="height:10px;border-radius:5px;background:#e3ddd0;overflow:hidden"><div style="height:100%;width:${r.f * 100}%;background:repeating-linear-gradient(-45deg,#ff5a36 0 8px,#d8e04a 8px 16px)"></div></div>
          <div style="margin-top:6px">${r.f ? `feral ${Math.round(r.f * 100)}` : 'tame'}</div></div>
          <img src="${r.img}" style="width:100%;height:132px;object-position:left"/></div>`,
        )
        .join('')}</div>`,
    );
  },

  /** Line boil: the same text in take one, two and three. */
  async boil() {
    const page = await open({ width: 1000, height: 900 });
    await preset(page, 'claws');
    await setText(page, { '.w1': 'Alive', '.w4': 'BZZZT', '.w5': 'grrr' });
    await page.evaluate(() => document.querySelectorAll('.w2, .w3').forEach((el) => el.remove()));
    await sleep(400);
    const frames = [];
    for (const features of ['normal', '"ss01"', '"ss02"']) {
      await page.locator('.waterfall').evaluate((el, f) => el.querySelectorAll('.panel').forEach((p) => (p.style.fontFeatureSettings = f)), features);
      await sleep(100);
      frames.push(await page.locator('.waterfall').screenshot());
    }
    writeFileSync(`${OUT}10-boil.png`, apng(frames, 140));
  },

  /** One dish, three days. */
  async mold() {
    const page = await open();
    await preset(page, 'streak');
    const svg = await thumb(page, 'streak');
    const days = [];
    for (const [day, features] of [[1, '"ss02"'], [3, '"calt" 0'], [7, '"ss01"']]) {
      days.push({ day, img: await word(page, 'Culture', 210, features) });
    }
    await poster(
      page,
      '11-mold',
      `<div style="display:grid;grid-template-columns:300px 1fr;gap:20px"><div class="card" style="background:#171512;display:grid;place-items:center">
        <div style="border-radius:50%;background:#fffdf8;padding:22px;box-shadow:0 0 0 7px #171512,0 0 0 9px #fffdf8">${dressed(svg, 190)}</div></div>
        <div style="display:grid;gap:16px">${days
          .map((d) => `<div class="card" style="position:relative;padding:16px 24px"><small style="position:absolute;left:18px;top:14px;color:#ff5a36">day ${d.day}</small><img src="${d.img}" style="width:100%;height:220px"/></div>`)
          .join('')}</div></div>`,
    );
  },

  /** The specimen left out of the fridge: what the Boil button shows for mold. */
  async incubation() {
    const page = await open({ width: 1000, height: 900 });
    await preset(page, 'streak');
    await setText(page, { '.w1': 'Spore', '.w4': 'FUZZ', '.w5': 'day 7' });
    await page.evaluate(() => document.querySelectorAll('.w2, .w3').forEach((el) => el.remove()));
    await sleep(400);
    const frames = [];
    for (const features of ['"ss02"', '"calt" 0', '"ss01"']) {
      await page.locator('.waterfall').evaluate((el, f) => el.querySelectorAll('.panel').forEach((p) => (p.style.fontFeatureSettings = f)), features);
      await sleep(100);
      frames.push(await page.locator('.waterfall').screenshot());
    }
    writeFileSync(`${OUT}12-incubation.png`, apng(frames, 700));
  },

  /** The three-second wait, with the clock in hand: fresh ink, day two, day three, and labeled. */
  async dish() {
    const page = await open({ height: 1100 });
    await preset(page, 'curls');
    const doc = await page.evaluate(() => window.vonts.sketch);
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    await page.clock.install();
    await page.evaluate((doc) => window.vonts.loadSketch(doc), doc);
    // The masthead changes height along the way, so every frame gets the same whole-pixel crop.
    const shoot = async () => {
      const box = await page.locator('.pad-frame').evaluate((el) => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const { x, y, width } = el.getBoundingClientRect();
        return { x: Math.round(x), y: Math.round(y), width: Math.floor(width), height: Math.floor(width) };
      });
      return page.screenshot({ clip: box });
    };
    const frames = [];
    for (const day of [1, 2, 3]) {
      await page.clock.runFor(day === 1 ? 500 : 1000);
      await page.locator('.tape', { hasText: `day ${day}` }).waitFor();
      frames.push(await shoot());
    }
    await page.clock.runFor(600);
    await page.clock.resume();
    await page.locator('.tape', { hasText: 'crossing' }).waitFor();
    frames.push(await shoot());
    writeFileSync(`${OUT}13-dish.png`, apng(frames, 900));
  },

  /** The same page while the feral slider goes up. */
  async contamination() {
    const page = await open({ height: 1420, scale: 1 });
    await preset(page, 'spiral', { litter: true });
    const frames = [];
    for (const f of [0.3, 0.6, 0.8, 1]) {
      await feral(page, f, 'auto');
      await sleep(2500); // the species strip follows after the letters
      await page.locator('.pad-frame').evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 70, behavior: 'instant' }));
      frames.push(await page.screenshot());
    }
    writeFileSync(`${OUT}14-contamination.png`, apng(frames, 900));
  },

  /** Four of the rooms on the About page. */
  async about() {
    await rooms('about', 15, {
      '.red': 'h1',
      '.sun': '.giant path',
      '.teal': '.giant path',
      '.black': '.giant path',
    });
  },

  /** And four on the Making of page. */
  async making() {
    await rooms('making', 16, { '#brain': '.guesses li', '#bones': '[data-stage=grown] path', '#species': '.litter .winner', '#mold': '.feast .thread' });
  },
};

try {
  // A few pages at a time: each one keeps its own pool of workers busy.
  const queue = Object.entries(shots).filter(([name]) => !only.length || only.includes(name));
  await Promise.all(
    [0, 1].map(async () => {
      for (let job; (job = queue.shift()); ) await job[1]();
    }),
  );
} finally {
  await browser.close();
  server.kill();
}
console.log('screenshots written to', OUT);
