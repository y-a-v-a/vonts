import '../src/style.css';
import './film.css';
import { Dish } from '../src/ui/dish';
import { Growth } from '../src/ui/growth';
import { el, svgEl } from '../src/ui/svg';
import { DISH } from '../src/sketch/pad';
import { type SketchDoc, pathToInk } from '../src/sketch/model';
import { brush } from '../src/geometry/brush';
import { contoursToSvgD } from '../src/geometry/svgPath';
import { SCRIBBLES } from '../src/sketch/presets';
import { handOf } from '../src/sketch/culture';
import { type Host, type Shape, outbreak } from '../src/sketch/outbreak';
import { rng } from '../src/glyphs/build';
import { CHARSET } from '../src/glyphs/charset';
import { BEAT, COPY, COUNT, FAIL, FONTS, type FontId, H, INK, LAND, LOGOS, PAPER, RED, SHOT, SHOTS, SUN, T, TEAL, W } from './screenplay';

/**
 * The film, run by the real Vonts code. Every frame is a pure function of time: `seek(t)` draws the moment
 * at `t` seconds, in any order. scripts/film.ts calls it once per frame. The words and the timing are in screenplay.ts.
 */

declare global {
  interface Window {
    /** Draws the moment at `t` seconds. */
    seek(t: number): void;
  }
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const inn = (x: number) => x * x * x;
/** Lands with a thud: big to exactly right within 0.13 s, then a small bounce. */
const slam = (t: number, from = 1.7) => (t < 0 ? 0 : t < 0.13 ? from + (1 - from) * inn(t / 0.13) : 1 - 0.05 * Math.exp(-(t - 0.13) * 14) * Math.cos((t - 0.13) * 40));
/** Springs up and wobbles into place. */
const pop = (t: number) => (t < 0 ? 0 : 1 - Math.exp(-t * 16) * Math.cos(t * 26));
const TAKES = ['normal', "'calt' 0, 'ss01' 1", "'calt' 0, 'ss02' 1"];
const boil = (t: number) => TAKES[Math.floor(t / 0.1334 + 1e-6) % 3];
/** Mold has three ages instead: young, grown, old. */
const age = (t: number) => TAKES[t < 0.2 ? 2 : t < 0.4 ? 0 : 1];
const show = (n: HTMLElement | SVGElement, on: boolean) => void (n.style.visibility = on ? 'visible' : 'hidden');
const doc = (id: string) => SCRIBBLES.find((p) => p.id === id)!.doc;

/** The paper under everything, as in the app. */
const DESK = '#f3efe6';
const stage = document.querySelector<HTMLElement>('#stage')!;
const cam = el('div', { class: 'cam' });
stage.append(cam);
const scene = (paper = true) => {
  const s = el('div', { class: 'scene' });
  if (paper) s.append(el('div', { class: 'paper' }));
  cam.append(s);
  return s;
};

await Promise.all([
  ...FONTS.map(async (f) => {
    document.fonts.add(await new FontFace(`Film ${f}`, `url(./out/fonts/${f}.otf)`).load());
  }),
  document.fonts.load('40px "Vonts Slab"'),
]);

/** Text in one of the grown fonts, as large as fits in a box. The box is about the ink, not the line. */
function word(parent: HTMLElement, text: string, font: FontId, box: { x: number; y: number; w: number; h: number }, color: string) {
  const node = el('div', { class: 'word', text });
  node.style.cssText = `font-family:"Film ${font}";color:${color};font-size:200px`;
  parent.append(node);
  const c = document.createElement('canvas').getContext('2d')!;
  c.font = `200px "Film ${font}"`;
  const m = c.measureText(text);
  const [iw, ih] = [m.actualBoundingBoxLeft + m.actualBoundingBoxRight, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent];
  const size = 200 * Math.min(box.w / iw, box.h / ih);
  const k = size / 200;
  const line = node.offsetHeight;
  // Where the baseline sits in a line box of height 1em.
  const base = line / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
  node.style.fontSize = `${size}px`;
  node.style.left = `${box.x + box.w / 2 - k * (iw / 2 - m.actualBoundingBoxLeft)}px`;
  node.style.top = `${box.y + box.h / 2 + k * ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 - base)}px`;
  return node;
}

/** The real dish, with ink that can be drawn halfway. */
class Plate {
  readonly svg = svgEl('svg', { viewBox: `${DISH.min} ${DISH.min} ${DISH.size} ${DISH.size}`, class: 'plate' });
  private readonly dish: Dish;
  private readonly ink: SVGGElement;
  private strokes: { pts: { x: number; y: number }[]; ink: number[] }[] = [];
  private loaded: SketchDoc | null = null;
  constructor(parent: HTMLElement) {
    parent.append(this.svg);
    this.dish = new Dish(this.svg);
    this.ink = svgEl('g', { class: 'ink' }, this.svg);
  }
  /** `drawn` counts strokes: 1.5 is one and a half. */
  show(d: SketchDoc, drawn: number, grown: number, cx: number, cy: number, size: number, turn = 0) {
    if (d !== this.loaded) {
      this.loaded = d;
      this.dish.plant(d);
      this.strokes = d.paths.map((p) => pathToInk(p));
    }
    this.dish.tend(grown, 1e9);
    this.ink.replaceChildren();
    this.strokes.forEach(({ pts, ink }, i) => {
      const n = Math.round(clamp(drawn - i) * pts.length);
      if (n > 1) svgEl('path', { class: 'wet', d: contoursToSvgD(brush(pts.slice(0, n), (k) => (1.6 + 7.5 * ink[k] ** 2 + 2 * ink[k]) * 1.5, true, 0.25)) }, this.ink);
    });
    this.svg.style.cssText = `left:${cx - size / 2}px;top:${cy - size / 2}px;width:${size}px;height:${size}px;transform:rotate(${turn}deg)`;
  }
}

// ---------------------------------------------------------------- 1, 2: scribble, wait
const sDraw = scene();
const plate = new Plate(sDraw);
const head = (parent: HTMLElement, text: string, y: number, size = 150) => {
  const h = el('div', { class: 'head', text });
  h.style.top = `${y}px`;
  h.style.fontSize = `${size}px`;
  parent.append(h);
  return h;
};
const hA = [head(sDraw, COPY.scribble[0], 235, 164), head(sDraw, COPY.scribble[1], 400, 164)];
const hB = [head(sDraw, COPY.wait[0], 235, 156), head(sDraw, COPY.wait[1], 400, 156)];
const count = el('div', { class: 'count' });
sDraw.append(count);
const CLAWS = doc('claws');

function draw(t: number) {
  // Three claws on three beats.
  const strokes = ramp(t, -0.12, 0.3) + ramp(t, 0.8, 1.15) + ramp(t, 1.6, 1.95);
  const grown = ramp(t, COUNT, COUNT + 3);
  const zoom = 1 + 5 * inn(ramp(t, T.slam - 0.45, T.slam));
  const nerves = ramp(t, T.slam - 0.8, T.slam - 0.2) * 9;
  const j = rng(Math.floor(t * 30) + 7);
  plate.show(CLAWS, strokes, grown, 540 + (j() - 0.5) * nerves * 2, 1090 + (j() - 0.5) * nerves * 2, 1010 * zoom, (j() - 0.5) * nerves * 0.4);
  const second = t >= T.wait;
  hA.forEach((h, i) => (show(h, !second), (h.style.transform = `rotate(${i ? 1.2 : -1.6}deg)`)));
  hB.forEach((h, i) => {
    const s = slam(t - T.wait - i * 0.1, 1.5);
    show(h, second && s > 0 && t < T.slam - 0.3);
    h.style.transform = `scale(${s}) rotate(${i ? -1.4 : 1.3}deg)`;
  });
  const n = clamp(Math.floor(t - COUNT), 0, 3);
  show(count, t >= COUNT && t < T.slam - 0.45);
  count.textContent = String(3 - n);
  const s = slam(t - COUNT - n, 1.6);
  count.style.transform = `scale(${s}) rotate(${[-9, 7, -5, 12][n]}deg)`;
}

// ---------------------------------------------------------------- 3: it grows letters
const sSlam = scene(false);
sSlam.style.background = PAPER;
const panels = (
  [
    [COPY.slam[0], -60, 800, INK, PAPER, { x: 170, y: 190, w: 860, h: 520 }, -1.6],
    [COPY.slam[1], 760, 500, RED, INK, { x: 110, y: 60, w: 980, h: 360 }, 1.2],
    [COPY.slam[2], 1280, 760, TEAL, INK, { x: 110, y: 50, w: 980, h: 400 }, -1],
  ] as const
).map(([text, top, height, bg, fg, box, turn]) => {
  const p = el('div', { class: 'panel3' });
  p.style.cssText = `top:${top}px;height:${height}px;background:${bg}`;
  sSlam.append(p);
  return { p, turn, w: word(p, text, 'claws-80', box, fg) };
});
function slams(t: number) {
  panels.forEach(({ p, turn, w }, i) => {
    const u = t - i * BEAT;
    show(p, u >= 0);
    show(w, u >= 0);
    const s = slam(u, 1.35);
    p.style.transform = `translate(${(1 - ramp(u, 0, 0.1)) * (i % 2 ? 900 : -900)}px) rotate(${turn}deg)`;
    w.style.transform = `scale(${s})`;
    w.style.fontFeatureSettings = boil(t + i * 0.05);
  });
}

// ---------------------------------------------------------------- 4: the alphabet
const sAbc = scene(false);
const cells = el('div', { class: 'cells' });
sAbc.append(cells);
const dice = rng(5);
const letters = [...CHARSET, ''].map((ch, i) => {
  const c = el('div', { text: ch });
  c.style.fontFamily = '"Film claws-80"';
  if (!ch) c.style.background = RED;
  cells.append(c);
  return { c, at: ((i % 7) + Math.floor(i / 7)) * 0.03, flip: Math.floor(dice() * 9), hue: [INK, RED, TEAL, SUN][Math.floor(dice() * 4)] };
});
const tag = (parent: HTMLElement, lines: [string, string][], x: number, y: number) => {
  const n = el('div', { class: 'tag' });
  for (const [text, font] of lines) {
    const d = el('div', { text });
    d.style.font = font;
    n.append(d);
  }
  parent.append(n);
  n.style.left = `${x - n.offsetWidth / 2}px`;
  n.style.top = `${y - n.offsetHeight / 2}px`;
  return n;
};
const tAbc = tag(sAbc, [[COPY.glyphs[0], '400 122px/1.05 var(--slab)'], [COPY.glyphs[1], '700 50px/1.4 "Inter Display"']], 540, 960);
function abc(t: number) {
  const beat = Math.floor(t / BEAT + 1e-6);
  letters.forEach(({ c, at, flip, hue }, i) => {
    const u = t - at;
    const hot = i < 62 && (flip + beat) % 9 === 0;
    c.style.visibility = u > 0 ? 'visible' : 'hidden';
    c.style.transform = `scale(${u > 0 ? pop(u * 1.6) : 0})`;
    if (i < 62) {
      c.style.background = hot ? hue : PAPER;
      c.style.color = hot && hue === INK ? PAPER : INK;
    }
    c.style.fontFeatureSettings = TAKES[(Math.floor(t / 0.1334) + flip) % 3];
  });
  const s = slam(t - BEAT, 1.8);
  show(tAbc, t >= BEAT);
  tAbc.style.transform = `scale(${s}) rotate(-5deg)`;
}

// ---------------------------------------------------------------- 5: every scribble
const sEach = scene(false);
const plate2 = new Plate(sEach);
const hE = [head(sEach, COPY.each[0], 215, 104), head(sEach, COPY.each[1], 322, 84)];
const shots = SHOTS.map((s, i) => ({
  ...s,
  d: doc(s.id),
  w: word(sEach, s.text, s.font, { x: 90, y: 1215, w: 900, h: 370 }, s.fg),
  tape: tag(sEach, [[s.name, '400 76px/1 var(--slab)']], 800, 1090),
  turn: i % 2 ? 3 : -3,
}));
function each(t: number) {
  const n = clamp(Math.floor(t / SHOT + 1e-6), 0, SHOTS.length - 1);
  const u = t - n * SHOT;
  const cur = shots[n];
  sEach.style.background = cur.bg;
  sEach.style.color = cur.fg;
  hE.forEach((h) => (h.style.color = cur.fg));
  const drawn = cur.d.paths.length * ramp(u, -0.04, 0.36);
  plate2.show(cur.d, drawn, ramp(u, 0.12, 0.75), 540, 800, 770 * (1 + 0.06 * Math.exp(-u * 12)), cur.turn * Math.exp(-u * 9));
  shots.forEach((s, i) => {
    const on = i === n && u >= BEAT;
    show(s.w, on);
    show(s.tape, on);
    if (!on) return;
    s.w.style.transform = `scale(${slam(u - BEAT, 1.6)}) rotate(${-s.turn * 0.6}deg)`;
    s.w.style.fontFeatureSettings = s.id === 'streak' ? age(u - BEAT) : boil(u);
    s.tape.style.transform = `scale(${slam(u - BEAT - 0.06, 1.6)}) rotate(-7deg)`;
  });
}

// ---------------------------------------------------------------- 6: feral, and 7: the end
const STREAK = doc('streak');
const UNIT = 0.78;
const hand = handOf(STREAK)!;
/** Everything that grew out of a set of boxes, in stage pixels. */
class Mold {
  private readonly patches: { at: number; growth: Growth }[];
  constructor(parent: HTMLElement, hosts: (Omit<Host, 'id' | 'shape' | 'inset'> & { box: [number, number, number, number]; inset: number })[], clean: [number, number, number, number][], seed: number) {
    const shape = ([x, y, w, h]: readonly number[]): Shape => ({ x: x / UNIT, y: y / UNIT, w: w / UNIT, h: h / UNIT });
    const layer = svgEl('g', { transform: `scale(${UNIT})` }, svgEl('svg', { class: 'mold' }, parent));
    const threads = svgEl('g', { class: 'threads' }, layer);
    const colonies = svgEl('g', {}, layer);
    this.patches = outbreak(hosts.map(({ box, inset, ...h }, id) => ({ ...h, id, shape: shape(box), inset: inset / UNIT })), clean.map(shape), shape([-60, -60, W + 120, H + 120]), hand, seed)
      .map(({ at, culture }) => ({ at, growth: new Growth(svgEl('g', {}, threads), colonies, culture, true) }));
  }
  show(v: number) {
    for (const { at, growth } of this.patches) growth.show(clamp((v - at) / 0.14));
  }
}
const edges = (from: number, to: number, n: number, size: number) =>
  ([[-400, -300, 400, H + 600], [W, -300, 400, H + 600], [-300, -400, W + 600, 400], [-300, H, W + 600, 400]] as [number, number, number, number][]).map((box, i) => ({ box, inset: 4, patches: i < 2 ? n * 2 : n, size, from, to }));

const sFeral = scene();
const hF = [head(sFeral, COPY.feral[0], 215, 118), head(sFeral, COPY.feral[1], 338, 176)];
const card = el('div', { class: 'card' });
card.style.cssText = 'left:70px;top:590px;width:940px;height:560px;';
sFeral.append(card);
const STEPS: FontId[] = ['streak-0', 'streak-20', 'streak-40', 'streak-60', 'streak-80', 'streak-100'];
const wild = STEPS.map((f) => word(sFeral, COPY.feral[1], f, { x: 125, y: 640, w: 830, h: 460 }, INK));
const track = el('div', { class: 'track' }), fill = el('div', { class: 'fill' }), knob = el('div', { class: 'knob' }), val = el('div', { class: 'val' });
sFeral.append(track, fill, knob, val);
const [X0, X1, Y] = [100, 720, 1330];
track.style.cssText = `left:${X0}px;width:${X1 - X0}px;top:${Y - 13}px`;
const mF = new Mold(
  sFeral,
  [
    { box: [70, 590, 940, 560], inset: 30, patches: 26, size: 1.6, from: 0.12, to: 0.95 },
    { box: [340, 345, 400, 165], inset: 8, patches: 3, size: 1, from: 0.6, to: 0.9 },
    ...edges(0.35, 0.95, 11, 2.4),
  ],
  [[205, 215, 670, 105], [355, 345, 370, 160], [70, 1262, 960, 136], [215, 1445, 650, 175]],
  11,
);
const fail = tag(sFeral, [[COPY.fail, '400 62px/1.1 var(--slab)']], 540, 1530);
const feralAt = (t: number) => {
  const x = ramp(t, 0.4, 3.5);
  return x * x * (3 - 2 * x);
};
function feral(t: number) {
  const f = feralAt(t);
  hF.forEach((h, i) => {
    h.style.transform = `scale(${slam(t - i * 0.1, 1.4)}) rotate(${i ? 1.2 : -1.2}deg)`;
    show(h, t >= i * 0.1);
  });
  const step = Math.min(5, Math.floor(f * 5 + 0.02));
  wild.forEach((w, i) => {
    show(w, i === step);
    // Mold's takes are its ages, so the letters get older as the slider goes up. Rabid ones boil.
    w.style.fontFeatureSettings = i === 5 ? boil(t) : [TAKES[0], TAKES[2], TAKES[0], TAKES[0], TAKES[1]][i];
    const j = rng(Math.floor(t * 15) + 3);
    w.style.transform = `translate(${(j() - 0.5) * f * 16}px,${(j() - 0.5) * f * 16}px) rotate(${(j() - 0.5) * f * 2.4}deg)`;
  });
  const x = X0 + (X1 - X0) * f;
  fill.style.cssText = `left:${X0}px;width:${x - X0}px;top:${Y - 13}px`;
  knob.style.cssText = `left:${x - 46}px;top:${Y - 46}px;transform:scale(${1 + 0.25 * f})`;
  val.textContent = String(Math.round(f * 100));
  val.style.cssText = `left:810px;top:${Y - 62}px;color:${f > 0.88 ? '#e23c17' : INK}`;
  mF.show(f * 0.96 + 0.2 * ramp(t, 3.3, 4.3));
  const u = t - (FAIL - T.feral);
  show(fail, u >= 0);
  fail.style.transform = `scale(${slam(u, 1.9)}) rotate(-4deg)`;
}

const sEnd = scene();
const logos = LOGOS.map((f) => word(sEnd, 'vonts', f, { x: 90, y: 400, w: 900, h: 500 }, INK));
const hG = [head(sEnd, COPY.end[0], 1000, 112), head(sEnd, COPY.end[1], 1120, 112)];
const tEnd = tag(sEnd, [[COPY.url, '800 64px/1.2 "Inter Display"']], 540, 1370);
const small = el('div', { class: 'url', text: COPY.small });
small.style.cssText = 'top:1490px;font-size:40px;font-weight:600';
sEnd.append(small);
const mG = new Mold(sEnd, edges(0.02, 0.8, 13, 2.4), [[90, 380, 900, 540], [120, 985, 840, 265], [140, 1290, 800, 260]], 23);
function end(t: number) {
  const turn = Math.min(LOGOS.length - 1, Math.floor(t / (BEAT / 2) + 1e-6));
  logos.forEach((l, i) => {
    show(l, i === turn);
    const last = i === LOGOS.length - 1;
    l.style.transform = `scale(${i === 0 ? slam(t, 1.8) : last ? slam(t - i * (BEAT / 2), 1.5) : 1}) rotate(${last ? 0 : (i % 2 ? 2 : -2)}deg)`;
    l.style.fontFeatureSettings = last && t > 2.6 ? 'normal' : boil(t);
  });
  mG.show(0.5 + 0.5 * ramp(t, 0, 2));
  hG.forEach((h, i) => {
    const u = t - BEAT * (1 + i);
    show(h, u >= 0);
    h.style.transform = `scale(${slam(u, 1.4)}) rotate(${i ? 1 : -1}deg)`;
  });
  const u = t - (LAND - T.end);
  show(tEnd, u >= 0);
  tEnd.style.transform = `scale(${slam(u, 1.6)}) rotate(-2.5deg)`;
  show(small, u >= BEAT);
}

// ---------------------------------------------------------------- cuts and camera
const SCENES: [number, HTMLElement, (t: number) => void][] = [
  [0, sDraw, draw],
  [T.slam, sSlam, (t) => slams(t - T.slam)],
  [T.abc, sAbc, (t) => abc(t - T.abc)],
  [T.each, sEach, (t) => each(t - T.each)],
  [T.feral, sFeral, (t) => feral(t - T.feral)],
  [T.end, sEnd, (t) => end(t - T.end)],
];
/** Moments that shake the camera, and how hard. */
const HITS: [number, number][] = [
  [T.slam, 26], [T.slam + BEAT, 26], [T.slam + 2 * BEAT, 34], [T.abc + BEAT, 16],
  ...SHOTS.map((_, i): [number, number] => [T.each + i * SHOT + BEAT, 18]),
  [FAIL, 36], [T.end, 32], [LAND, 26],
];
window.seek = (t: number) => {
  const now = SCENES.filter(([at]) => t >= at - 1e-6).length - 1;
  SCENES.forEach(([, s], i) => (s.style.display = i === now ? 'block' : 'none'));
  SCENES[now][2](t);
  // The camera shakes past the edges of the scene.
  stage.style.backgroundColor = [DESK, PAPER, INK, sEach.style.backgroundColor, DESK, DESK][now];
  let [x, y, r] = [0, 0, 0];
  const j = rng(Math.floor(t * 30) * 13 + 1);
  for (const [at, power] of HITS) {
    const u = t - at - 0.1;
    if (u < 0 || u > 0.4) continue;
    const k = power * Math.exp(-u * 11);
    x += (j() - 0.5) * 2 * k;
    y += (j() - 0.5) * 2 * k;
    r += (j() - 0.5) * 0.05 * k;
  }
  cam.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(3)}deg) scale(${1 + Math.min(0.03, (Math.abs(x) + Math.abs(y)) / 1200)})`;
};
window.seek(0);
document.body.dataset.ready = '1';
