/**
 * Renders the film: a vertical video that shows off vonts. Needs ffmpeg.
 *   npm run film                 the whole film, to film/out/vonts-film.mp4
 *   npm run film -- 14.7 21.5    only these moments (in seconds), as PNG, to try out a change
 */
import { chromium, type Browser } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { FONTS, FPS, H, T, W } from '../film/screenplay';
import { soundtrack } from '../film/soundtrack';
import { loadClassifier } from '../src/classifier/classifier';
import { fontToArrayBuffer } from '../src/export/otf';
import { generate } from '../src/generator';
import { SCRIBBLES } from '../src/sketch/presets';

const PORT = 4176;
/** What social platforms play at. Louder gets turned down. */
const LUFS = -14;
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = `${ROOT}film/out/`;
const FILE = `${OUT}vonts-film.mp4`;

const stills = process.argv.slice(2).map(Number);
if (stills.some((t) => !(t >= 0 && t < T.stop))) fail(`Moments are seconds, from 0 up to ${T.stop}.`);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Runs ffmpeg and returns what it had to say. */
function ffmpeg(...args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const run = spawn('ffmpeg', ['-hide_banner', '-y', ...args], { cwd: OUT });
    let log = '';
    run.stderr.on('data', (chunk) => (log += chunk));
    run.on('error', reject);
    run.on('close', (code) => (code ? reject(new Error(log)) : resolve(log)));
  });
}

async function growFonts(): Promise<void> {
  const classifier = await loadClassifier();
  for (const font of FONTS) {
    const [id, feral] = font.split('-');
    const preset = SCRIBBLES.find((p) => p.id === id);
    if (!preset) fail(`There is no scribble called "${id}".`);
    const { glyphs, space } = generate(preset.doc, { classifier, weight: preset.weight, temperature: 0, seed: 1, feral: Number(feral) / 100, species: 'auto' });
    writeFileSync(`${OUT}fonts/${font}.otf`, Buffer.from(fontToArrayBuffer(glyphs, { familyName: `Film ${font}`, space })));
  }
}

async function openStage(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, colorScheme: 'light' });
  let broken = '';
  page.on('pageerror', (e) => (broken ||= e.message));
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60_000 }).catch((e) => fail(broken || String(e)));
  return page;
}

const launch = () => chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

/** Every frame stands on its own, so a few browsers each take a stretch of the film. */
async function renderFrames(): Promise<void> {
  const total = Math.round(T.stop * FPS);
  const hands = Math.min(4, Math.max(1, availableParallelism() - 1));
  await Promise.all(
    Array.from({ length: hands }, async (_, hand) => {
      const browser = await launch();
      const page = await openStage(browser);
      for (let i = Math.floor((total * hand) / hands); i < Math.floor((total * (hand + 1)) / hands); i++) {
        await page.evaluate((t) => window.seek(t), i / FPS);
        await page.screenshot({ path: `${OUT}frames/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 97 });
      }
      await browser.close();
    }),
  );
}

async function encode(): Promise<void> {
  const heard = await ffmpeg('-i', 'track.wav', '-af', 'ebur128', '-f', 'null', '-');
  const loudness = Number([...heard.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)![1]);
  await ffmpeg(
    ...['-framerate', String(FPS), '-i', 'frames/%05d.jpg', '-i', 'track.wav', '-t', String(T.stop)],
    ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
    ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high'],
    ...['-af', `volume=${(LUFS - loudness).toFixed(2)}dB,aresample=48000`, '-c:a', 'aac', '-b:a', '256k'],
    ...['-movflags', '+faststart', FILE],
  );
}

for (const dir of ['fonts', 'frames']) {
  rmSync(OUT + dir, { recursive: true, force: true });
  mkdirSync(OUT + dir, { recursive: true });
}
if (!stills.length) await ffmpeg('-version').catch(() => fail('This needs ffmpeg: "brew install ffmpeg" or "sudo apt install ffmpeg".'));

console.log(`Growing ${FONTS.length} fonts…`);
await growFonts();

const server = await createServer({
  configFile: false,
  root: `${ROOT}film`,
  cacheDir: `${ROOT}node_modules/.vite-film`,
  logLevel: 'error',
  server: { port: PORT, strictPort: true, hmr: false, fs: { allow: [ROOT] } },
});
await server.listen();

if (stills.length) {
  const browser = await launch();
  const page = await openStage(browser);
  for (const t of stills) {
    await page.evaluate((t) => window.seek(t), t);
    await page.screenshot({ path: `${OUT}still-${t}.png` });
    console.log(`film/out/still-${t}.png`);
  }
  await browser.close();
} else {
  console.log(`Rendering ${Math.round(T.stop * FPS)} frames…`);
  await renderFrames();
  console.log('Recording the soundtrack…');
  writeFileSync(`${OUT}track.wav`, soundtrack());
  console.log('Encoding…');
  await encode();
  rmSync(`${OUT}frames`, { recursive: true });
  console.log(`film/out/vonts-film.mp4: ${T.stop} s, ${W}×${H}`);
}
await server.close();
