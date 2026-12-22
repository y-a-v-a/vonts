import './style.css';
import { type SketchDoc, emptyDoc, isDocEmpty, isSketchDoc, cloneDoc } from './sketch/model';
import { History } from './sketch/history';
import { ToolController, type Tool } from './sketch/tools';
import { Contamination } from './ui/contamination';
import { Dish } from './ui/dish';
import { SketchView } from './ui/sketchView';
import { GlyphGrid } from './ui/glyphGrid';
import { Inspector } from './ui/inspector';
import { LiveFont } from './ui/liveFont';
import { sketchThumb } from './ui/thumb';
import { PRESETS, SCRIBBLES, type Preset } from './sketch/presets';
import { RABID, SPECIES_INFO, type SpeciesChoice } from './feral/catalog';
import { LitterStrip } from './ui/litter';
import { fillText, fitText } from './ui/fit';
import clawUrl from './assets/fonts/vonts-claw.otf?url';
import slabUrl from './assets/fonts/vonts-slab.otf?url';
import { IdleTimer } from './idle';
import { Engine } from './engine';
import type { GenerationResult } from './generator';
import { el } from './ui/svg';
import { temperatureLevel } from './style/temperature';

/** How long the pad has to be left alone before glyphs are generated. */
const IDLE_MS = 3000;

const $ = <T extends Element>(sel: string): T => {
  const node = document.querySelector<T>(sel);
  if (!node) throw new Error(`Missing ${sel}`);
  return node;
};

const padEl = $<SVGSVGElement>('#pad');
const gridEl = $<HTMLElement>('#grid');
const statusEl = $<HTMLElement>('#status');
const predictionEl = $<HTMLElement>('#prediction');
const traitsEl = $<HTMLElement>('#traits');
const tapeName = $<HTMLElement>('#tape b');
const tapeNote = $<HTMLElement>('#tape span');
const weightEl = $<HTMLInputElement>('#weight');
const weightOut = $<HTMLOutputElement>('#weight-value');
const exportBtn = $<HTMLButtonElement>('#export');
const temperatureEl = $<HTMLInputElement>('#temperature');
const temperatureOut = $<HTMLOutputElement>('#temperature-value');
const feralEl = $<HTMLInputElement>('#feral');
const feralOut = $<HTMLOutputElement>('#feral-value');
const blurbEl = $<HTMLElement>('#species-blurb');
const boilBtn = $<HTMLButtonElement>('#boil');
const wordmarkEl = $<HTMLElement>('.wordmark');
const waterfallEl = $<HTMLElement>('#waterfall');
const rerollBtn = $<HTMLButtonElement>('#reroll');
const familyEl = $<HTMLInputElement>('#family');
const undoBtn = $<HTMLButtonElement>('#undo');
const redoBtn = $<HTMLButtonElement>('#redo');
const toolBtns = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];

const history = new History(emptyDoc());
const engine = new Engine();
const inspector = new Inspector($<HTMLDialogElement>('#inspector'));
const grid = new GlyphGrid(gridEl, (ch) => inspector.open(ch));
const litter = new LitterStrip($<HTMLElement>('#litter'), (id) => pickSpecies(id));
const liveFont = new LiveFont(waterfallEl, document.documentElement);
const padHint = $<HTMLElement>('#pad-hint');
/** What the house font on the masthead was grown from. */
const CLAWS = SCRIBBLES.find((p) => p.id === 'claws')!.doc;
let latest: GenerationResult | null = null;
/** Sampling seed; Reroll picks a new one. */
let seed = 1;
let species: SpeciesChoice = 'auto';
/** The drawing changed since the glyphs on screen were generated. */
let dirty = false;
/** The pen has rested long enough (or was told to): the culture in the dish is full-grown. */
let ripe = false;

const tools = new ToolController(emptyDoc(), 14, {
  onChange: () => {
    view.requestRender();
    syncHint();
  },
  onCommit: (doc) => {
    if (history.push(doc)) docChanged();
    else if (dirty && !isDocEmpty(doc)) idle.poke();
    syncButtons();
  },
});
const dish = new Dish(padEl);
const contamination = new Contamination(document.querySelectorAll<HTMLElement>('.masthead, main > section'), padEl);
const view = new SketchView(padEl, tools);
const idle = new IdleTimer(IDLE_MS, () => void run());

/** The invitation leaves as soon as the pen touches down. */
function syncHint(): void {
  padHint.classList.toggle('gone', tools.trail !== null || tools.doc.paths.length > 0);
}

function docChanged(): void {
  dirty = true;
  ripe = false;
  syncHint();
  dish.plant(tools.doc);
  if (isDocEmpty(tools.doc)) {
    idle.hold();
    showEmpty();
  } else {
    idle.poke();
    setStatus('Keep drawing, or pause for three seconds…');
  }
}

function showEmpty(): void {
  latest = null;
  dirty = false;
  grid.clear();
  liveFont.clear();
  litter.clear();
  showBlurb(null);
  dressWordmark(false);
  traitsEl.replaceChildren();
  predictionEl.textContent = '';
  exportBtn.disabled = true;
  setStatus('Scribble something: a letter, a knot, a tantrum.');
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function familyName(): string {
  return familyEl.value.trim() || 'Vonts Sketch';
}

function weight(): number {
  return Number(weightEl.value);
}

function temperature(): number {
  return Number(temperatureEl.value) / 100;
}

function syncTemperature(): void {
  const t = temperature();
  temperatureOut.textContent = t > 0 ? `${t.toFixed(2)} ${temperatureLevel(t)}` : 'exact';
  const f = feral();
  feralOut.textContent = f === 0 ? 'tame' : `${Math.round(f * 100)}${f > RABID ? ' rabid' : ''}`;
  rerollBtn.disabled = t === 0 && f === 0;
}

function feral(): number {
  return Number(feralEl.value) / 100;
}

function options() {
  return { weight: weight(), temperature: temperature(), seed, feral: feral(), species };
}

const BLURB_IDLE = 'One scribble, fourteen species. Auto lets the drawing decide.';

function showBlurb(r: GenerationResult | null): void {
  if (!r) blurbEl.textContent = BLURB_IDLE;
  else if (!r.species) blurbEl.textContent = 'Feral is at 0, so these letters only measured your drawing. Pick a species or push the slider to let it loose.';
  else if (r.species === 'chimera') blurbEl.textContent = 'Every letter, and every take of every letter, grew into something else.';
  else {
    const { name, blurb } = SPECIES_INFO[r.species];
    blurbEl.replaceChildren(species === 'auto' ? 'Your scribble grew into ' : '', el('b', { text: name }), `. ${blurb}`);
  }
}

/** The masthead wears whatever was grown last. */
function dressWordmark(live: boolean): void {
  wordmarkEl.classList.toggle('live', live);
  $<HTMLElement>('#credit-text').hidden = live;
  $<HTMLElement>('#credit-live').hidden = !live;
  $<HTMLElement>('#credit-thumb').replaceChildren(sketchThumb(live ? tools.doc : CLAWS));
  wordmarkEl.style.fontSize = '';
  if (!live) return;
  const width = wordmarkEl.getBoundingClientRect().width;
  const room = Math.min(1180, document.documentElement.clientWidth - 48);
  const size = parseFloat(getComputedStyle(wordmarkEl).fontSize);
  if (width > 0) wordmarkEl.style.fontSize = `${Math.min(190, (size * room) / width)}px`;
}

function fitPanels(): void {
  if (!latest) return;
  for (const [sel, min, max] of [['.w1', 60, 420], ['.w4', 40, 300], ['.w5', 40, 260]] as const) fitText($<HTMLElement>(sel), min, max);
  // The two text panels share a row: the small print grows until it fills the space the other one takes.
  const small = $<HTMLElement>('.w3');
  small.style.fontSize = '';
  if (small.offsetTop === $<HTMLElement>('.w2').offsetTop) fillText(small, 22, 64);
}

function pickSpecies(id: SpeciesChoice): void {
  species = id;
  // Choosing a species is asking for one: don't leave the letters tame.
  if (feral() === 0) feralEl.value = '80';
  syncTemperature();
  litter.select(species, latest?.species ?? null);
  if (!isDocEmpty(tools.doc)) idle.flush();
}

async function run(): Promise<void> {
  const doc = cloneDoc(tools.doc);
  if (isDocEmpty(doc)) return showEmpty();
  ripe = true;
  gridEl.classList.add('busy');
  setStatus('Generating…');
  try {
    const result = await engine.generate(doc, options());
    if (!result) return; // superseded by a newer request
    latest = result;
    dirty = false;
    grid.update(result.glyphs);
    inspector.update(result.glyphs, result.style.xHeight);
    showResult(result);
    exportBtn.disabled = false;
    const takes = 1 + (result.glyphs[0].alternates?.length ?? 0);
    setStatus(`Generated ${result.glyphs.length} glyphs${takes > 1 ? `, ${takes} takes on each,` : ''} in ${Math.round(result.ms)} ms.`);
    void showLitter(doc);
    await liveFont.install(result.glyphs, { familyName: familyName(), space: result.space });
    if (latest !== result) {
      if (!latest) liveFont.clear();
      return;
    }
    dressWordmark(true);
    fitPanels();
    contamination.infect(doc);
    document.body.dataset.generated = String(Number(document.body.dataset.generated ?? 0) + 1);
  } catch (err) {
    setStatus(`Generation failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    gridEl.classList.remove('busy');
  }
}

async function showLitter(doc: SketchDoc): Promise<void> {
  const grown = latest?.species ?? null;
  try {
    const specimens = await engine.litter(doc, { ...options(), text: 'Rg' });
    if (specimens && latest) litter.update(specimens, species === 'auto' ? grown : null);
  } catch (err) {
    console.warn('No species previews:', err);
  }
}

const pct = (p: number) => `${Math.round(p * 100)}%`;

function showResult(r: GenerationResult): void {
  const [best, ...others] = r.predictions;
  const rest = others.filter((p) => p.p >= 0.01);
  predictionEl.replaceChildren();
  if (best && r.anchor)
    predictionEl.append(
      'Looks like ',
      el('span', { class: 'char', text: best.char }),
      ` (${pct(best.p)}): your drawing fills that slot, the rest follow its lead.` +
        (rest.length ? ` Also: ${rest.map((p) => `${p.char} ${pct(p.p)}`).join(', ')}.` : ''),
    );
  else if (best && r.species)
    predictionEl.textContent =
      best.p >= 0.8
        ? `The network swears this is a “${best.char}” (${pct(best.p)}). It is not drawn like one. Good. It goes in raw.`
        : `No letter I know (nearest guess: ${best.char}, ${pct(best.p)}). Good. It goes in raw.`;
  else if (best)
    predictionEl.textContent = `Not sure which character this is (${r.predictions.map((p) => `${p.char} ${pct(p.p)}`).join(' · ')}), so it's treated as a pure style sample.`;

  showBlurb(r);
  litter.select(species, r.species);

  const s = r.style;
  const bowls = s.facets ? `${s.facets}-sided` : s.roundness < 1.7 ? 'pointed' : s.roundness > 2.8 ? 'squarish' : 'round';
  const traits: [string, string][] = [];
  if (r.vitals)
    traits.push(
      ['entropy', `${r.vitals.entropy.toFixed(2)} bits/turn`],
      ['chaos', pct(r.vitals.chaos)],
      ['crossings', String(r.vitals.crossings)],
      ['coils', r.vitals.coil.toFixed(1)],
    );
  traits.push(
    ['bowls', s.facets ? bowls : `${bowls} (n=${s.roundness.toFixed(1)})`],
    ['pen', s.nibShape === 'square' ? 'chisel' : 'round'],
    ['contrast', s.contrast > 0.02 ? `${pct(s.contrast)} at ${Math.round(s.nibAngle)}°` : 'none'],
    ['slant', `${Math.round(s.slant)}°`],
    ...(r.vitals ? [] : ([['terminals', s.terminal]] as [string, string][])),
    ['wobble', s.jitter > 0.5 ? s.jitter.toFixed(0) : 'none'],
    ['width', `×${s.widthFactor.toFixed(2)}`],
    ['x-height', String(s.xHeight)],
    ['waist', pct(s.waist)],
  );
  if (r.temperature > 0) traits.push(['temperature', `${temperatureLevel(r.temperature)} ${r.temperature.toFixed(2)} · #${r.seed}`]);
  traitsEl.replaceChildren(
    ...traits.map(([k, v]) => {
      const li = el('li', { 'data-trait': k });
      li.append(`${k} `, el('b', { text: v }));
      return li;
    }),
  );
}

function syncButtons(): void {
  undoBtn.disabled = !history.canUndo;
  redoBtn.disabled = !history.canRedo;
  for (const b of toolBtns) b.setAttribute('aria-pressed', String(b.dataset.tool === tools.tool));
}

function loadDoc(doc: SketchDoc): void {
  tools.setDoc(doc);
  docChanged();
  syncButtons();
}

function undo(): void {
  tools.finishPath();
  const doc = history.undo();
  if (doc) loadDoc(doc);
}

function redo(): void {
  const doc = history.redo();
  if (doc) loadDoc(doc);
}

// ------------------------------------------------------------------ wiring

padEl.addEventListener('pointerdown', () => idle.hold(), { capture: true });

for (const b of toolBtns)
  b.addEventListener('click', () => {
    tools.setTool(b.dataset.tool as Tool);
    syncButtons();
  });
undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);
$<HTMLButtonElement>('#clear').addEventListener('click', () => tools.clear());
$<HTMLButtonElement>('#generate').addEventListener('click', () => idle.flush());

let sliderTimer: ReturnType<typeof setTimeout> | undefined;
function sliderMoved(): void {
  if (isDocEmpty(tools.doc)) return;
  clearTimeout(sliderTimer);
  sliderTimer = setTimeout(() => void run(), 120);
}
for (const slider of [temperatureEl, feralEl])
  slider.addEventListener('input', () => {
    syncTemperature();
    sliderMoved();
  });
rerollBtn.addEventListener('click', () => {
  seed = (Math.random() * 0xffffffff) >>> 0 || 1;
  if (!isDocEmpty(tools.doc)) void run();
});

weightEl.addEventListener('input', () => {
  weightOut.textContent = weightEl.value;
  sliderMoved();
});

boilBtn.addEventListener('click', () => {
  const on = !waterfallEl.classList.contains('boil');
  waterfallEl.classList.toggle('boil', on);
  boilBtn.setAttribute('aria-pressed', String(on));
});
for (const panel of waterfallEl.querySelectorAll<HTMLElement>('.w1, .w4, .w5')) panel.addEventListener('input', fitPanels);
let resizeTimer: ReturnType<typeof setTimeout> | undefined;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!latest) return;
    dressWordmark(true);
    fitPanels();
  }, 150);
});

exportBtn.addEventListener('click', async () => {
  if (!latest) return;
  const { fontToArrayBuffer, fontFileName } = await import('./export/otf');
  const family = familyName();
  const blob = new Blob([fontToArrayBuffer(latest.glyphs, { familyName: family, space: latest.space })], { type: 'font/otf' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: fontFileName(family) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
});

window.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
  if (document.querySelector('dialog[open]')) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
    return;
  }
  if (mod || e.altKey) return;
  if (tools.key(e.key)) {
    e.preventDefault();
    syncButtons();
  }
});

// The countdown: a culture grows over the drawing while the pen rests, and withers when it comes back.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let ticked = performance.now();
(function tick(now = ticked) {
  const target = idle.pending ? 1 - idle.progress() : ripe && !tools.isDragging ? 1 : 0;
  dish.tend(target, Math.max(0, now - ticked), calm.matches ? 3 : 0);
  contamination.tend(latest ? feral() : 0, Math.max(0, now - ticked), calm.matches);
  labelTape(target);
  ticked = now;
  requestAnimationFrame(tick);
})();

/** The strip of tape on the lid: three seconds of rest are three days in the dish. */
function labelTape(grown: number): void {
  let name = 'unlabeled';
  let note = 'handle with bare hands';
  if (ripe && !dirty && latest) {
    const { species: kind, vitals } = latest;
    name = !kind ? 'Tame' : kind === 'chimera' ? 'Chimera' : SPECIES_INFO[kind].name;
    note = feral() > RABID && kind ? 'containment failed' : vitals ? `${vitals.entropy.toFixed(2)} bits, ${vitals.crossings} crossing${vitals.crossings === 1 ? '' : 's'}` : 'measured, not grown';
  } else if (!isDocEmpty(tools.doc)) {
    name = ripe || idle.pending ? `day ${1 + Math.min(2, Math.floor((ripe ? 1 : grown) * 3))}` : 'day 0';
    note = 'do not open';
  }
  if (tapeName.textContent !== name) tapeName.textContent = name;
  if (tapeNote.textContent !== note) tapeNote.textContent = note;
}

function loadPreset(p: Preset): void {
  weightEl.value = String(p.weight);
  weightOut.textContent = String(p.weight);
  history.push(p.doc);
  loadDoc(cloneDoc(p.doc));
  idle.flush();
}

for (const [row, list] of [['scribbles', SCRIBBLES], ['tidy', PRESETS]] as const) {
  const rowEl = $<HTMLElement>(`[data-row="${row}"]`);
  for (const p of list) {
    const b = el('button', { type: 'button', class: 'preset', 'data-preset': p.id, title: `Load the “${p.name}” sketch` }, rowEl);
    b.append(sketchThumb(p.doc), p.name);
    b.addEventListener('click', () => loadPreset(p));
  }
}

$<HTMLElement>('#credit-thumb').append(sketchThumb(CLAWS));
$<HTMLAnchorElement>('#claw-download').href = clawUrl;
$<HTMLAnchorElement>('#slab-download').href = slabUrl;

tools.setTool('scribble');
litter.select(species);
syncButtons();
syncTemperature();

/** Small scripting hook (used by the e2e tests, handy in the console). */
declare global {
  interface Window {
    vonts: {
      loadSketch(doc: unknown): void;
      readonly sketch: SketchDoc;
      readonly result: GenerationResult | null;
      generateNow(): void;
      loadPreset(id: string): void;
      setTemperature(t: number, seed?: number): void;
      setFeral(f: number, species?: SpeciesChoice): void;
    };
  }
}
window.vonts = {
  loadSketch(doc: unknown) {
    if (!isSketchDoc(doc)) throw new Error('Not a sketch document');
    history.push(doc);
    loadDoc(cloneDoc(doc));
  },
  get sketch() {
    return cloneDoc(tools.doc);
  },
  get result() {
    return latest;
  },
  generateNow: () => idle.flush(),
  setTemperature(t: number, s?: number) {
    temperatureEl.value = String(Math.round(Math.max(0, Math.min(1, t)) * 100));
    if (s !== undefined) seed = s >>> 0;
    syncTemperature();
    if (!isDocEmpty(tools.doc)) idle.flush();
  },
  setFeral(f: number, id: SpeciesChoice = species) {
    feralEl.value = String(Math.round(Math.max(0, Math.min(1, f)) * 100));
    species = id;
    litter.select(species, latest?.species ?? null);
    syncTemperature();
    if (!isDocEmpty(tools.doc)) idle.flush();
  },
  loadPreset(id: string) {
    const p = [...SCRIBBLES, ...PRESETS].find((x) => x.id === id);
    if (!p) throw new Error(`Unknown preset ${id}`);
    loadPreset(p);
  },
};
