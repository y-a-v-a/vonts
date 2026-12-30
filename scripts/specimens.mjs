/**
 * Draws the type specimens, to docs/.
 *   npm run specimens                  all seven
 *   npm run specimens -- thorn mold    only these
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { FONTS, H, W } from '../specimens/fonts.ts';
import { indexed } from './indexed-png.mjs';

const PORT = 4177;
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ALL = Object.keys(FONTS);

const asked = process.argv.slice(2);
const unknown = asked.find((p) => !ALL.includes(p));
if (unknown) {
  console.error(`There is no poster called "${unknown}". There are: ${ALL.join(', ')}.`);
  process.exit(1);
}

const server = await createServer({
  configFile: false,
  root: `${ROOT}specimens`,
  cacheDir: `${ROOT}node_modules/.vite-specimens`,
  logLevel: 'error',
  optimizeDeps: { include: ['clipper-lib', 'opentype.js'] },
  server: { port: PORT, strictPort: true, hmr: false, fs: { allow: [ROOT] } },
});
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
mkdirSync(`${ROOT}docs`, { recursive: true });

async function draw(poster) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2, colorScheme: 'light' });
  const broken = new Promise((_, reject) => page.on('pageerror', reject));
  await page.goto(`http://localhost:${PORT}/#${poster}`);
  await Promise.race([page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 120_000 }), broken]);
  const file = `docs/specimen-${ALL.indexOf(poster) + 1}-${poster}.png`;
  writeFileSync(ROOT + file, indexed(await page.screenshot()));
  await page.close();
  console.log(file);
}

// Growing five weights of a font keeps one core busy for a while, so a few posters are drawn at a time.
const queue = [...(asked.length ? asked : ALL)];
const hands = Math.min(4, Math.max(1, availableParallelism() - 1));
try {
  await Promise.all(Array.from({ length: hands }, async () => {
    for (let poster; (poster = queue.shift()); ) await draw(poster);
  }));
} finally {
  await browser.close();
  await server.close();
}
