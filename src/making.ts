import './style.css';
import './rooms.css';
import './making.css';
import { GRID, rasterize } from './classifier/raster';
import { type MLPWeights, type SerializedModel, deserialize, forward } from './classifier/mlp';
import { Engine } from './engine';
import { restlessSeed, rollTakes } from './export/gsub';
import { SPECIES_INFO, type SpeciesId } from './feral/catalog';
import { colonize } from './feral/colony';
import { type Genome, FIELD_N, gestureAt, readGenome, spreadAt } from './feral/genome';
import { affinities } from './feral/pick';
import { brush } from './geometry/brush';
import { contoursToSvgD } from './geometry/svgPath';
import { type Polyline, type Vec, bbox, densify, dist } from './geometry/vec';
import { type GenerationResult, generate } from './generator';
import { buildSkeleton, rng, styledStrokes } from './glyphs/build';
import { CHARSET } from './glyphs/charset';
import { type GlyphData, makeGlyph } from './glyphs/glyph';
import { DEFAULT_STYLE, type StyleParams } from './glyphs/style';
import { docToPolylines } from './sketch/model';
import { PAD_BASELINE, padToFont } from './sketch/pad';
import { type Preset, SCRIBBLES } from './sketch/presets';
import { docSeed, extractFeatures, featuresToStyle } from './style/features';
import { LiveFont } from './ui/liveFont';
import { el, svgEl } from './ui/svg';
import { sketchThumb } from './ui/thumb';

const $ = <E extends Element = HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FERAL = 0.8;
const SEED = 1;

/* ------------------------------------------------------------ one scribble, all the way down the page */

interface Subject {
  preset: Preset;
  genome: Genome;
  /** What the first version made of it: measurements only. */
  style: StyleParams;
}

function study(preset: Preset): Subject {
  const { doc, weight } = preset;
  return { preset, genome: readGenome(doc)!, style: featuresToStyle(extractFeatures(doc), weight, docSeed(doc)) };
}

let subject = study(SCRIBBLES.find((p) => p.id === 'rage')!);
let letter = 'R';

const grow = (chars: string, species: SpeciesId | 'auto' = 'auto', feral = FERAL) =>
  generate(subject.preset.doc, { weight: subject.preset.weight, feral, seed: SEED, species, chars: [...new Set(chars)], alternates: 0 });

/** A figure is drawn when it comes near the window, and again whenever its subject changes. */
const waiting = new Map<Element, () => void>();
const live = new Set<() => void>();
const near = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      const draw = waiting.get(target);
      if (!isIntersecting || !draw) continue;
      near.unobserve(target);
      waiting.delete(target);
      live.add(draw);
      draw();
    }
  },
  { rootMargin: '30% 0px' },
);
function figure(room: string, draw: () => void): void {
  waiting.set($(room), draw);
  near.observe($(room));
}
/** In separate tasks, so the page stays responsive. */
const redraw = (draws: Iterable<() => void> = live) => [...draws].forEach((draw) => setTimeout(draw));

/** A row of buttons of which one is pressed. */
function choices<T extends string>(row: HTMLElement, options: readonly T[], chosen: T, face: (o: T, button: HTMLElement) => void, pick: (o: T) => void): (o: T) => void {
  const buttons = options.map((o) => {
    const b = el('button', { type: 'button' }, row);
    face(o, b);
    b.addEventListener('click', () => {
      press(o);
      pick(o);
    });
    return b;
  });
  const press = (o: T) => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i] === o)));
  press(chosen);
  return press;
}

const pressScribble = choices(
  $('#scribbles'),
  SCRIBBLES.map((p) => p.id),
  subject.preset.id,
  (id, b) => {
    const { name, doc } = SCRIBBLES.find((p) => p.id === id)!;
    b.append(sketchThumb(doc));
    b.setAttribute('aria-label', name);
    b.title = name;
  },
  choose,
);
const seeds = [...document.querySelectorAll<HTMLButtonElement>('button.seed')];
function choose(id: string): void {
  subject = study(SCRIBBLES.find((p) => p.id === id)!);
  pressScribble(id);
  for (const s of seeds) {
    s.replaceChildren(sketchThumb(subject.preset.doc));
    s.setAttribute('aria-label', `${subject.preset.name}. Press for another scribble.`);
    s.title = 'Another scribble';
  }
  redraw();
}
const another = () => choose(SCRIBBLES[(SCRIBBLES.indexOf(subject.preset) + 1) % SCRIBBLES.length].id);
for (const s of seeds) s.addEventListener('click', another);

/** Plays a slider from its start to `to` the first time it is seen, unless somebody gets there first. */
function autoplay(input: HTMLInputElement, to: number, show: () => void): void {
  let frame = 0;
  input.addEventListener('input', () => {
    cancelAnimationFrame(frame);
    seen.disconnect();
    show();
  });
  const set = (v: number) => {
    input.value = String(v);
    show();
  };
  const seen = new IntersectionObserver(
    ([{ isIntersecting }]) => {
      if (!isIntersecting) return;
      seen.disconnect();
      if (calm.matches) return set(to);
      const from = Number(input.min);
      let start: number | undefined;
      const tick = (now: number) => {
        start ??= now + 500;
        const t = Math.min(1, Math.max(0, (now - start) / 2600));
        set(Math.round(from + (to - from) * t));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    },
    { threshold: 1 },
  );
  seen.observe(input);
}

const lineD = (l: Polyline, map = (p: Vec) => p) => 'M' + l.map(map).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');
const up = (p: Vec): Vec => ({ x: p.x, y: -p.y });

/* ------------------------------------------------------------ the hand */

const LAYERS = {
  line: { name: 'Line', text: 'Slow is thick and fast is thin. It is stretched to fill a square, because the letters need all of it.' },
  gesture: { name: 'Gesture', text: 'The longest stroke, minus where it was going. Give it a straight stem to follow, and the stem starts to scribble.' },
  pull: { name: 'Pull', text: 'Every spot runs along with the nearest ink, like iron filings around a magnet. This bends the bones of the letters.' },
  map: { name: 'Map', text: 'Where the drawing is crowded the grid swells, where it is empty it shrinks. Letters are stretched in the same way.' },
  cuts: { name: 'Cuts', text: 'The longest straight moves, drawn out to the edge. Shard breaks its letters along them.' },
  spores: { name: 'Spores', text: 'Where the hand lingered, or kept coming back. This is where mold starts.' },
} as const;
type Layer = keyof typeof LAYERS;
let layer: Layer = 'line';

function drawHand(): void {
  const svg = $<SVGSVGElement>('.reading');
  const g = subject.genome;
  // The unit box of the genome, y up.
  const at = (p: Vec): Vec => ({ x: p.x * 1000, y: (1 - p.y) * 1000 });
  const mapped = (p: Vec): Vec => at({ x: spreadAt(g.spread.x, p.x), y: spreadAt(g.spread.y, p.y) });
  const place = layer === 'map' ? mapped : at;
  svg.replaceChildren();
  svg.classList.toggle('studied', layer !== 'line');
  for (const { pts, ink } of g.ink) svgEl('path', { class: 'ink', d: contoursToSvgD(brush(pts.map(place), (i) => 3 + 13 * ink[i])) }, svg);
  const mark = (d: string, name = 'mark') => svgEl('path', { class: name, d }, svg);

  if (layer === 'gesture') {
    const steps = Array.from({ length: 240 }, (_, i) => i / 239);
    mark('M500 1000L500 0', 'bare');
    mark(lineD(steps.map((t) => {
      const { x, y } = gestureAt(g, Math.min(t, 0.9999));
      return { x: 500 - y * 260, y: 1000 - t * 1000 - x * 260 };
    })));
  } else if (layer === 'pull') {
    const most = Math.max(...g.field.map((v) => Math.hypot(v.x, v.y)), 1e-6);
    mark(g.field.map((v, i) => {
      const p = at({ x: (i % FIELD_N) / (FIELD_N - 1), y: Math.floor(i / FIELD_N) / (FIELD_N - 1) });
      const k = 52 / most;
      return `M${p.x.toFixed(0)} ${p.y.toFixed(0)}l${(v.x * k).toFixed(1)} ${(-v.y * k).toFixed(1)}`;
    }).join(''));
  } else if (layer === 'map') {
    const ticks = Array.from({ length: 13 }, (_, i) => i / 12);
    mark(ticks.flatMap((t) => [[{ x: t, y: 0 }, { x: t, y: 1 }], [{ x: 0, y: t }, { x: 1, y: t }]]).map((l) => lineD(l, mapped)).join(''));
  } else if (layer === 'cuts') {
    mark(g.cuts.map(([a, b]) => {
      // Out to where the line leaves the box.
      const d = { x: b.x - a.x, y: b.y - a.y };
      const exits = [d.x && -a.x / d.x, d.x && (1 - a.x) / d.x, d.y && -a.y / d.y, d.y && (1 - a.y) / d.y]
        .filter((t) => [a.x + d.x * t, a.y + d.y * t].every((v) => v > -1e-6 && v < 1 + 1e-6))
        .sort((s, t) => s - t);
      return lineD([exits[0] ?? 0, exits.at(-1) ?? 1].map((t) => at({ x: a.x + d.x * t, y: a.y + d.y * t })));
    }).join(''));
  } else if (layer === 'spores') {
    for (const { p, size } of g.spores) {
      const c = at(p);
      svgEl('circle', { class: 'spot', cx: c.x, cy: c.y, r: 16 + 64 * size }, svg);
    }
  }
  $('#layer-text').textContent = layer === 'cuts' && !g.cuts.length ? 'This one never runs straight, so there is nothing to cut along.' : LAYERS[layer].text;

  const facts = {
    Entropy: `${g.entropy.toFixed(2)} bits for every turn of the hand`,
    Crossings: String(g.crossings),
    Coils: `${g.coil.toFixed(1)} times around`,
  };
  $('#vitals').replaceChildren(...Object.entries(facts).map(([name, value]) => {
    const row = el('div');
    el('dt', { text: name }, row);
    el('dd', { text: value }, row);
    return row;
  }));
}
choices($('#layers'), Object.keys(LAYERS) as Layer[], layer, (l, b) => (b.textContent = LAYERS[l].name), (l) => {
  layer = l;
  drawHand();
});
figure('#hand', drawHand);

/* ------------------------------------------------------------ the brain */

const ROW = 12;

class Brain {
  private model: MLPWeights | null = null;
  private labels: string[] = [];
  private tiles: HTMLCanvasElement[] = [];
  private lines: Polyline[] = [];
  /** The example goes away as soon as somebody starts to draw. */
  private example = true;
  private frame = 0;
  private readonly slate = $<SVGSVGElement>('.slate');

  constructor() {
    let drawing = false;
    const point = (e: PointerEvent): Vec => {
      const box = this.slate.getBoundingClientRect();
      return { x: ((e.clientX - box.left) / box.width) * 1000, y: ((e.clientY - box.top) / box.height) * 1000 };
    };
    this.slate.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.slate.setPointerCapture(e.pointerId);
      if (this.example) this.lines = [];
      this.example = false;
      drawing = true;
      this.lines.push([point(e)]);
      this.look();
    });
    this.slate.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const samples = e.getCoalescedEvents?.() ?? [];
      this.lines.at(-1)!.push(...(samples.length ? samples : [e]).map(point));
      this.look();
    });
    for (const end of ['pointerup', 'pointercancel']) this.slate.addEventListener(end, () => (drawing = false));
    for (const b of document.querySelectorAll<HTMLElement>('[data-show]')) b.addEventListener('click', () => this.show(b.dataset.show!));
  }

  async wake(): Promise<void> {
    const weights = (await import('./classifier/weights.json')).default as unknown as SerializedModel;
    ({ model: this.model, labels: this.labels } = deserialize(weights));
    this.tiles = Array.from({ length: this.model.hidden }, (_, j) => this.portrait(this.model!, j));
    this.show('letter');
  }

  private show(what: string): void {
    this.example = what !== 'nothing';
    const middle = (lines: Polyline[]) => {
      const box = bbox(lines)!;
      const dx = 500 - (box.minX + box.maxX) / 2;
      const dy = 500 - (box.minY + box.maxY) / 2;
      return lines.map((l) => l.map((p) => ({ x: p.x + dx, y: p.y + dy })));
    };
    if (what === 'letter') this.lines = middle(styledStrokes('R', { ...DEFAULT_STYLE, slant: 5, jitter: 16, widthFactor: 1.15 }).strokes.map((l) => l.map((p) => ({ x: p.x, y: PAD_BASELINE - p.y }))));
    else if (what === 'knot') this.lines = middle(docToPolylines(SCRIBBLES.find((p) => p.id === 'nest')!.doc));
    else this.lines = [];
    this.look();
  }

  /** What one neuron wants to see: black where ink excites it, white where ink puts it off. */
  private portrait({ w1, input }: MLPWeights, j: number): HTMLCanvasElement {
    const canvas = el('canvas', { width: String(GRID), height: String(GRID) });
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(GRID, GRID);
    const row = w1.subarray(j * input, j * input + GRID * GRID);
    // Two standard deviations count as full ink, so that a single loud pixel does not drown out the rest.
    const most = 2 * Math.sqrt(row.reduce((s, w) => s + w * w, 0) / row.length);
    row.forEach((w, i) => image.data.set([...(w > 0 ? [0x17, 0x15, 0x12] : [0xff, 0xfd, 0xf8]), Math.min(1, Math.abs(w) / most) * 255], i * 4));
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  /** At most once per frame, however fast the pointer moves. */
  private look(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const strokes = this.lines.map((l) => (l.length > 1 ? l : [l[0], { x: l[0].x + 1, y: l[0].y }]));
      this.slate.replaceChildren(...strokes.map((l) => svgEl('path', { d: lineD(l) })));
      if (this.model) this.think(this.model, padToFont(strokes));
    });
  }

  private think(model: MLPWeights, strokes: Polyline[]): void {
    const seen = rasterize(strokes);
    const fired = new Float32Array(model.hidden);
    const answers = forward(model, seen, fired);

    const retina = $<HTMLCanvasElement>('.retina').getContext('2d')!;
    const image = retina.createImageData(GRID, GRID);
    for (let i = 0; i < GRID * GRID; i++) image.data.set([0x17, 0x15, 0x12, seen[i] * 255], i * 4);
    retina.putImageData(image, 0, 0);

    const canvas = $<HTMLCanvasElement>('.neurons');
    const cell = 64;
    const rows = Math.ceil(model.hidden / ROW);
    canvas.width = canvas.height = ROW * cell;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const most = Math.max(...fired, 1e-6);
    const blank = !strokes.length;
    this.tiles.forEach((tile, j) => {
      ctx.globalAlpha = blank ? 0.2 : 0.2 + 0.8 * (fired[j] / most);
      ctx.drawImage(tile, (j % ROW) * cell, Math.floor(j / ROW) * ((ROW * cell) / rows), cell - 7, cell - 7);
    });

    const best = blank ? [] : [...answers.keys()].sort((a, b) => answers[b] - answers[a]).slice(0, 5);
    $('.guesses').replaceChildren(...best.map((i) => {
      const li = el('li');
      el('b', { text: this.labels[i] }, li);
      el('span', { class: 'bar', style: `--part: ${answers[i].toFixed(3)}` }, li);
      el('span', { text: `${Math.round(answers[i] * 100)}%` }, li);
      return li;
    }));
  }
}
const brain = new Brain();
let awake = false;
figure('#brain', () => {
  if (!awake) void brain.wake();
  awake = true;
});

/* ------------------------------------------------------------ the letters */

/** Draws into a fixed line height, so that sizes can be compared. */
function stage(svg: SVGSVGElement, width: number, paths: [name: string, d: string][]): void {
  svg.setAttribute('viewBox', `-20 -800 ${Math.round(width + 40)} 1060`);
  svg.setAttribute('preserveAspectRatio', 'xMinYMid');
  svg.replaceChildren(...paths.map(([name, d]) => svgEl('path', { class: name, d })));
}
const inked = (contours: Polyline[]) => contoursToSvgD(contours.map((c) => c.map(up)));
const wired = (strokes: Polyline[]) => strokes.map((s) => lineD(s, up)).join('');

function drawBones(): void {
  const at = (name: string) => $<SVGSVGElement>(`[data-stage="${name}"]`);
  const bare = buildSkeleton(letter, DEFAULT_STYLE);
  const measured = makeGlyph(letter, subject.style);
  const { glyphs, species } = grow(letter);
  const [grown] = glyphs;
  stage(at('bones'), bare.width, [['bone', wired(bare.strokes)]]);
  for (const p of bare.strokes.flatMap((s) => [s[0], s.at(-1)!])) svgEl('circle', { class: 'joint', cx: p.x, cy: -p.y, r: 13 }, at('bones'));
  stage(at('measured'), measured.advance, [['shape', inked(measured.contours)], ['bone inside', wired(measured.strokes)]]);
  stage(at('bent'), grown.advance, [['bone', wired(grown.strokes)]]);
  stage(at('grown'), grown.advance, [['shape', inked(grown.contours)]]);
  $('#grown-species').textContent = SPECIES_INFO[species as SpeciesId].name;
}
choices($('#letters'), [...'RagkS58'], letter, (c, b) => (b.textContent = c), (c) => {
  letter = c;
  redraw([drawBones, drawMold, drawSpecies].filter((d) => live.has(d)));
});
figure('#bones', drawBones);

const WORD = 'Polite';
const feral = $<HTMLInputElement>('#feral');
function drawWord(): void {
  const { glyphs } = grow(WORD, 'auto', Number(feral.value) / 100);
  let x = 0;
  const paths = [...WORD].map((c) => {
    const g = glyphs.find((g) => g.char === c)!;
    const d = contoursToSvgD(g.contours.map((l) => l.map((p) => ({ x: p.x + x, y: -p.y }))));
    x += g.advance;
    return svgEl('path', { d });
  });
  const svg = $<SVGSVGElement>('.word');
  svg.setAttribute('viewBox', `0 -820 ${x} 1000`);
  svg.setAttribute('preserveAspectRatio', 'xMinYMid');
  svg.replaceChildren(...paths);
  feral.nextElementSibling!.textContent = feral.value;
}
figure('#polite', drawWord);
autoplay(feral, 80, drawWord);

/* ------------------------------------------------------------ the species */

let pool: Engine | undefined;
/** The same worker threads as on the drawing page. */
const engine = () => (pool ??= new Engine());

async function drawSpecies(): Promise<void> {
  const now = subject;
  const { doc, weight } = now.preset;
  const litter = await engine().litter(doc, { weight, feral: FERAL, seed: SEED, text: letter });
  if (!litter || now !== subject) return;
  const fit = affinities(now.genome);
  const winner = grow(letter).species;
  $('.litter').replaceChildren(...litter.sort((a, b) => Number(b.species === winner) - Number(a.species === winner) || fit[b.species] - fit[a.species]).map(({ species, glyphs: [g] }) => {
    const li = el('li', species === winner ? { class: 'winner' } : {});
    const svg = svgEl('svg', { 'aria-hidden': 'true' }, li);
    const all = bbox(g.contours)!;
    const top = Math.max(all.maxY, 760);
    const low = Math.min(all.minY, -60);
    svg.setAttribute('viewBox', `${all.minX} ${-top} ${all.maxX - all.minX} ${top - low}`);
    svg.setAttribute('preserveAspectRatio', 'xMinYMax');
    svgEl('path', { d: inked(g.contours) }, svg);
    el('span', { class: 'name', text: SPECIES_INFO[species].name }, li);
    const part = Math.max(0, fit[species]);
    el('span', { class: 'bar', role: 'img', 'aria-label': `likes it for ${Math.round(part * 100)}%`, title: `${Math.round(part * 100)}%`, style: `--part: ${part.toFixed(3)}` }, li);
    return li;
  }));
}
figure('#species', () => void drawSpecies());

/* ------------------------------------------------------------ the mold */

const round = $<HTMLInputElement>('#round');

/** The simulation behind the Mold species, with its food in sight. */
function drawMold(): void {
  const rounds = Number(round.max);
  const g = subject.genome;
  const { strokes } = grow(letter, 'mold').glyphs[0];
  const bones = strokes.map((s) => densify(s, 9));
  const all = bones.flat();
  const box = bbox(bones)!;
  const rand = rng(docSeed(subject.preset.doc));
  const spores = g.spores.map(({ p }) => {
    const want = { x: box.minX + (box.maxX - box.minX) * p.x, y: box.minY + (box.maxY - box.minY) * p.y };
    return all.reduce((best, q) => (dist(q, want) < dist(best, want) ? q : best));
  });
  const food = all.flatMap((p) => Array.from({ length: 4 }, () => {
    const a = rand() * Math.PI * 2;
    const far = 12 + 200 * rand() ** 1.5;
    return { x: p.x + Math.cos(a) * far, y: p.y + Math.sin(a) * far };
  }));
  const cells = colonize(food, spores, { step: 11, reach: 75, eat: 12, rounds, drift: (c, i) => gestureAt(g, c.born / 24 + (i % 5) / 5).y * 0.6 });

  const svg = $<SVGSVGElement>('.feast');
  const edge = bbox([food])!;
  svg.setAttribute('viewBox', `${edge.minX - 10} ${-edge.maxY - 10} ${edge.maxX - edge.minX + 20} ${edge.maxY - edge.minY + 20}`);
  svg.replaceChildren();
  const crumbs = svgEl('g', { class: 'food' }, svg);
  for (const f of food) {
    const eater = cells.find((c) => dist(c.p, f) < 12);
    svgEl('circle', { cx: f.x.toFixed(1), cy: (-f.y).toFixed(1), r: 4.5, ...(eater && { 'data-until': eater.born }) }, crumbs);
  }
  svgEl('path', { class: 'bone', d: wired(strokes) }, svg);
  for (let born = 1; born <= rounds; born++) {
    const d = cells.filter((c) => c.born === born).map((c) => lineD([cells[c.parent].p, c.p], up)).join('');
    if (d) svgEl('path', { class: 'thread', d, 'data-from': born }, svg);
  }
  for (const p of spores) svgEl('circle', { class: 'spore', cx: p.x, cy: -p.y, r: 17 }, svg);
  showRound();
}
function showRound(): void {
  const now = Number(round.value);
  for (const c of document.querySelectorAll<SVGElement>('.feast [data-until]')) c.classList.toggle('eaten', Number(c.dataset.until) <= now);
  for (const t of document.querySelectorAll<SVGElement>('.feast [data-from]')) t.classList.toggle('later', Number(t.dataset.from) > now);
  round.nextElementSibling!.textContent = String(now);
}
figure('#mold', drawMold);
autoplay(round, Number(round.max), showRound);

/* ------------------------------------------------------------ a whole font: the dice and the plug */

let font: GenerationResult | null = null;
const typed = $<HTMLInputElement>('#text');
const made = $('.made');
const liveFont = new LiveFont(made);

function drawDice(): void {
  if (!font) return;
  const { glyphs } = font;
  const text = [...typed.value].map((c) => (CHARSET.includes(c) ? c : ' ')).join('');
  const takes = rollTakes(text, CHARSET, 2, restlessSeed(glyphs));
  const svg = $<SVGSVGElement>('.rolls');
  const contours = (g: GlyphData, take: number) => (take ? g.alternates![take - 1].contours : g.contours);
  let x = 0;
  const parts: SVGElement[] = [];
  [...text].forEach((c, i) => {
    const g = glyphs[CHARSET.indexOf(c)];
    if (!g) return (x += 300);
    parts.push(svgEl('path', { class: `take-${takes[i]}`, d: contoursToSvgD(contours(g, takes[i]).map((l) => l.map((p) => ({ x: p.x + x, y: -p.y })))) }));
    const number = svgEl('text', { class: `take-${takes[i]}`, x: x + g.advance / 2, y: 420 });
    number.textContent = String(takes[i] + 1);
    parts.push(number);
    x += g.advance;
  });
  svg.setAttribute('viewBox', `0 -820 ${Math.max(x, 2400)} 1260`);
  svg.setAttribute('preserveAspectRatio', 'xMinYMid');
  svg.setAttribute('aria-label', `“${text}”, set in takes ${[...text].flatMap((c, i) => (c === ' ' ? [] : [takes[i] + 1])).join(' ')}`);
  svg.replaceChildren(...parts);
}
typed.addEventListener('input', drawDice);

async function makeFont(): Promise<void> {
  const now = subject;
  const { name, doc, weight } = now.preset;
  const result = await engine().generate(doc, { weight, feral: FERAL, seed: SEED });
  if (!result || now !== subject) return;
  font = result;
  drawDice();
  await liveFont.install(result.glyphs, { familyName: `Vonts ${name}`, space: result.space });
  const species = SPECIES_INFO[result.species as SpeciesId].name;
  const facts: Record<string, string> = {
    scribble: name,
    species,
    letters: `${result.glyphs.length}, in three takes each`,
    time: `${(result.ms / 1000).toFixed(1)} seconds, on your machine`,
    size: `${Math.round(liveFont.buffer!.byteLength / 1000)} kB`,
  };
  for (const dd of document.querySelectorAll<HTMLElement>('#receipt [data-key]')) dd.textContent = facts[dd.dataset.key!];
  made.classList.add('live');
}
// The dice and the plug share one font, so whichever comes near first makes it.
let asked = false;
const ask = () => {
  if (!asked) live.add(makeFont), void makeFont();
  asked = true;
};
figure('#dice', ask);
figure('#plug', ask);
$('#grow').addEventListener('click', another);

choose(subject.preset.id);
