import { type Polyline, type Vec, bbox, clamp, dist, sub, len, cross, dot } from '../geometry/vec';
import { type SketchDoc, PAD_SIZE, pathToInk } from '../sketch/model';

/** Samples in one gesture. */
export const GESTURE_N = 96;
const RHYTHM_N = 32;
const SWAY_N = 48;
export const FIELD_N = 18;

/** An inked line with pressure (0..1) at each point. */
export interface InkLine {
  pts: Polyline;
  ink: number[];
}

export interface Spore {
  p: Vec;
  size: number;
}

/**
 * What the feral species feed on. `SketchFeatures` boils a drawing down to a dozen averages; the
 * genome keeps the drawing itself, reshaped so it can be spliced into letters.
 */
export interface Genome {
  /**
   * The longest stroke with its straight-line progress removed: how far the hand strayed, and
   * where to, at each moment. Starts and ends at (0,0), farthest point at distance 1. Adding it to
   * a letter's stem makes the stem perform the scribble.
   */
  gesture: Vec[];
  gestureInk: number[];
  /** All ink, stretched to fill a unit box (y up). */
  ink: InkLine[];
  /** How violently the hand turned over time, 0..1. Paces barbs, rings, drips and bands. */
  rhythm: number[];
  /** Mean sideways offset of the ink at each height (bottom to top), -1..1. */
  sway: number[];
  /** Direction of the nearest ink over the unit box, mean removed; bends letters like a magnet. */
  field: Vec[];
  /**
   * Cumulative ink across the box, left to right and bottom to top (0..1 in, 0..1 out). Used as a
   * cartogram: letters swell where the drawing is dense and shrink where it is empty.
   */
  spread: { x: number[]; y: number[] };
  /** Straightest long moves as lines through the unit box, longest first. */
  cuts: [Vec, Vec][];
  /** Places in the unit box where the hand lingered or kept coming back, most visited first; `size` 0..1. */
  spores: Spore[];
  /** Shannon entropy of the hand's turns, bits per step (0 = a straight line or perfect circle). */
  entropy: number;
  /** Entropy, crossings and density combined, 0..1. */
  chaos: number;
  /** How often the ink crosses itself. */
  crossings: number;
  /** Full turns made by the longest stroke. */
  coil: number;
  /** Share of the turning that happens in sharp corners, 0..1. */
  angular: number;
  /** Bounding box width / height. */
  aspect: number;
  strokes: number;
}

const up = (p: Vec): Vec => ({ x: p.x, y: PAD_SIZE - p.y });

export function readGenome(doc: SketchDoc): Genome | null {
  const lines: InkLine[] = doc.paths
    .filter((p) => p.anchors.length > 1)
    .map((p) => {
      const { pts, ink } = pathToInk(p, 5);
      return { pts: pts.map(up), ink };
    })
    .filter((l) => span(l.pts) > 1);
  const box = bbox(lines.map((l) => l.pts));
  if (!box) return null;
  const bw = Math.max(1, box.maxX - box.minX);
  const bh = Math.max(1, box.maxY - box.minY);
  const diag = Math.hypot(bw, bh);

  const longest = longestOf(lines);
  // Flat drawings stay flat: only stretch an axis that has something to stretch.
  const sx = Math.max(bw, diag * 0.12);
  const sy = Math.max(bh, diag * 0.12);
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const unit = (p: Vec): Vec => ({ x: 0.5 + (p.x - cx) / sx, y: 0.5 + (p.y - cy) / sy });
  const ink = lines.map((l) => ({ pts: l.pts.map(unit), ink: l.ink }));

  const step = diag * 0.05;
  const turns = lines.flatMap((l) => turnsAt(l, step));
  const crossings = countCrossings(lines.map((l) => resample(l, Math.min(120, Math.max(8, Math.round(span(l.pts) / (diag * 0.04))))).pts));
  const inkLength = lines.reduce((s, l) => s + span(l.pts), 0);
  const entropy = turnEntropy(turns);
  const total = turns.reduce((s, t) => s + Math.abs(t), 0);
  const sharp = turns.reduce((s, t) => s + (Math.abs(t) > 50 ? Math.abs(t) : 0), 0);

  return {
    ...gestureOf(longest),
    ink,
    rhythm: rhythmOf(lines, step),
    sway: swayOf(ink),
    field: fieldOf(ink),
    spread: { x: spreadOf(ink, 'x'), y: spreadOf(ink, 'y') },
    cuts: cutsOf(ink),
    spores: sporesOf(ink),
    entropy,
    chaos: clamp(0.62 * (entropy / 3.2) + 0.23 * Math.min(1, crossings / 14) + 0.15 * Math.min(1, inkLength / (diag * 7)), 0, 1),
    crossings,
    coil: turnsAt(longest, step).reduce((s, t) => s + Math.abs(t), 0) / 360,
    angular: total > 0 ? sharp / total : lines.every((l) => l.pts.length <= 3) ? 1 : 0,
    aspect: bw / bh,
    strokes: lines.length,
  };
}

export type Gesture = Pick<Genome, 'gesture' | 'gestureInk'>;

export const longestOf = (lines: InkLine[]): InkLine => lines.reduce((a, b) => (span(b.pts) > span(a.pts) ? b : a));

/** The gesture of one line (y up). */
export function gestureOf(line: InkLine): Gesture {
  const { pts, ink } = resample(line, GESTURE_N);
  return { gesture: detrend(pts), gestureInk: ink };
}

/** The gesture at any moment, as a loop: 0 and 1 are both at rest. */
export function gestureAt(g: Gesture, t: number): Vec & { ink: number } {
  const u = (((t % 1) + 1) % 1) * (GESTURE_N - 1);
  const i = Math.min(GESTURE_N - 2, Math.floor(u));
  const f = u - i;
  const mix = (a: number, b: number) => a + (b - a) * f;
  return {
    x: mix(g.gesture[i].x, g.gesture[i + 1].x),
    y: mix(g.gesture[i].y, g.gesture[i + 1].y),
    ink: mix(g.gestureInk[i], g.gestureInk[i + 1]),
  };
}

export function span(pts: Polyline): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  return s;
}

/** n points evenly spaced along the line, ends included. */
export function resample(line: InkLine, n: number): InkLine {
  const { pts, ink } = line;
  const total = span(pts);
  const out: InkLine = { pts: [], ink: [] };
  let seg = 1;
  let before = 0;
  for (let i = 0; i < n; i++) {
    const at = (total * i) / (n - 1);
    while (seg < pts.length - 1 && before + dist(pts[seg - 1], pts[seg]) < at) before += dist(pts[seg - 1], pts[seg++]);
    const l = dist(pts[seg - 1], pts[seg]);
    const f = l > 0 ? clamp((at - before) / l, 0, 1) : 0;
    out.pts.push({ x: pts[seg - 1].x + (pts[seg].x - pts[seg - 1].x) * f, y: pts[seg - 1].y + (pts[seg].y - pts[seg - 1].y) * f });
    out.ink.push(ink[seg - 1] + (ink[seg] - ink[seg - 1]) * f);
  }
  return out;
}

function detrend(pts: Polyline): Vec[] {
  const a = pts[0];
  const b = pts[pts.length - 1];
  const d = pts.map((p, i) => {
    const t = i / (pts.length - 1);
    return { x: p.x - (a.x + (b.x - a.x) * t), y: p.y - (a.y + (b.y - a.y) * t) };
  });
  const reach = Math.max(...d.map(len));
  const size = Math.max(...pts.map((p) => dist(p, a)));
  // A ruler-straight stroke has no gesture; don't blow its tremor up to full size.
  const k = 1 / Math.max(reach, size * 0.12);
  // Express it in the frame of the stroke's own direction, so "sideways" means sideways to the letter too.
  const chord = sub(b, a);
  const l = len(chord);
  const ux = l > size * 0.25 ? chord.x / l : 1;
  const uy = l > size * 0.25 ? chord.y / l : 0;
  return d.map((v) => ({ x: (v.x * ux + v.y * uy) * k, y: (-v.x * uy + v.y * ux) * k }));
}

/** Turning angle (degrees) at evenly spaced steps along a line. */
function turnsAt(line: InkLine, step: number): number[] {
  const n = Math.max(2, Math.round(span(line.pts) / step) + 1);
  const { pts } = resample(line, n);
  const out: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const u = sub(pts[i], pts[i - 1]);
    const v = sub(pts[i + 1], pts[i]);
    out.push((Math.atan2(cross(u, v), dot(u, v)) * 180) / Math.PI);
  }
  return out;
}

function turnEntropy(turns: number[]): number {
  if (!turns.length) return 0;
  const bins = new Map<number, number>();
  for (const t of turns) {
    const b = Math.round(t / 18);
    bins.set(b, (bins.get(b) ?? 0) + 1);
  }
  let h = 0;
  for (const c of bins.values()) h -= (c / turns.length) * Math.log2(c / turns.length);
  return Math.abs(h);
}

function rhythmOf(lines: InkLine[], step: number): number[] {
  const turns = lines.flatMap((l) => turnsAt(l, step).map(Math.abs));
  if (!turns.length) return new Array<number>(RHYTHM_N).fill(0.5);
  const max = Math.max(20, ...turns);
  return Array.from({ length: RHYTHM_N }, (_, i) => {
    const from = Math.floor((i * turns.length) / RHYTHM_N);
    const to = Math.max(from + 1, Math.floor(((i + 1) * turns.length) / RHYTHM_N));
    return Math.sqrt(Math.max(...turns.slice(from, to)) / max);
  });
}

function swayOf(ink: InkLine[]): number[] {
  const sum = new Array<number>(SWAY_N).fill(0);
  const n = new Array<number>(SWAY_N).fill(0);
  for (const l of ink)
    for (const p of resample(l, 200).pts) {
      const b = clamp(Math.floor(p.y * SWAY_N), 0, SWAY_N - 1);
      sum[b] += (p.x - 0.5) * 2;
      n[b]++;
    }
  let last = 0;
  const raw = sum.map((s, i) => (last = n[i] ? s / n[i] : last));
  return raw.map((_, i) => (raw[Math.max(0, i - 1)] + raw[i] + raw[Math.min(SWAY_N - 1, i + 1)]) / 3);
}

const SPREAD_N = 24;

function spreadOf(ink: InkLine[], axis: 'x' | 'y'): number[] {
  // Start from an even floor so no part of a letter collapses completely.
  const bins = new Array<number>(SPREAD_N).fill(0);
  let n = 0;
  for (const l of ink)
    for (const p of resample(l, 240).pts) {
      bins[clamp(Math.floor(p[axis] * SPREAD_N), 0, SPREAD_N - 1)]++;
      n++;
    }
  const soft = bins.map((_, i) => {
    let s = 0;
    for (let k = -3; k <= 3; k++) s += bins[clamp(i + k, 0, SPREAD_N - 1)] / 7;
    return s / n + 0.35 / SPREAD_N;
  });
  const total = soft.reduce((a, b) => a + b, 0);
  const out = [0];
  for (const v of soft) out.push(out[out.length - 1] + v / total);
  return out;
}

/** Piecewise-linear lookup in a cumulative table. */
export function spreadAt(table: number[], u: number): number {
  const x = clamp(u, 0, 1) * (table.length - 1);
  const i = Math.min(table.length - 2, Math.floor(x));
  return table[i] + (table[i + 1] - table[i]) * (x - i);
}

function fieldOf(ink: InkLine[]): Vec[] {
  const pts: { p: Vec; t: Vec }[] = [];
  for (const l of ink) {
    const r = resample(l, Math.min(90, Math.max(6, Math.round(span(l.pts) * 24)))).pts;
    for (let i = 1; i < r.length; i++) {
      const t = sub(r[i], r[i - 1]);
      const m = len(t) || 1;
      pts.push({ p: r[i], t: { x: t.x / m, y: t.y / m } });
    }
  }
  const out: Vec[] = [];
  for (let gy = 0; gy < FIELD_N; gy++)
    for (let gx = 0; gx < FIELD_N; gx++) {
      const c = { x: gx / (FIELD_N - 1), y: gy / (FIELD_N - 1) };
      let x = 0;
      let y = 0;
      let w = 1e-6;
      for (const { p, t } of pts) {
        const k = Math.exp(-((p.x - c.x) ** 2 + (p.y - c.y) ** 2) / (2 * 0.13 * 0.13));
        x += t.x * k;
        y += t.y * k;
        w += k;
      }
      out.push({ x: x / w, y: y / w });
    }
  const mx = out.reduce((s, v) => s + v.x, 0) / out.length;
  const my = out.reduce((s, v) => s + v.y, 0) / out.length;
  return out.map((v) => ({ x: v.x - mx, y: v.y - my }));
}

/** Bilinear lookup in the field; u, v in 0..1 (clamped). */
export function sampleField(field: Vec[], u: number, v: number): Vec {
  const x = clamp(u, 0, 1) * (FIELD_N - 1);
  const y = clamp(v, 0, 1) * (FIELD_N - 1);
  const i = Math.min(FIELD_N - 2, Math.floor(x));
  const j = Math.min(FIELD_N - 2, Math.floor(y));
  const f = x - i;
  const g = y - j;
  const at = (a: number, b: number) => field[b * FIELD_N + a];
  const mix = (k: 'x' | 'y') =>
    (at(i, j)[k] * (1 - f) + at(i + 1, j)[k] * f) * (1 - g) + (at(i, j + 1)[k] * (1 - f) + at(i + 1, j + 1)[k] * f) * g;
  return { x: mix('x'), y: mix('y') };
}

function cutsOf(ink: InkLine[]): [Vec, Vec][] {
  const out: { seg: [Vec, Vec]; l: number }[] = [];
  for (const l of ink) {
    const r = resample(l, Math.min(160, Math.max(4, Math.round(span(l.pts) / 0.045)))).pts;
    let from = 0;
    for (let i = 2; i <= r.length; i++) {
      // Extend the current move while it stays straight.
      const bent =
        i === r.length ||
        r.slice(from + 1, i).some((p) => Math.abs(cross(sub(r[i], r[from]), sub(p, r[from]))) > 0.05 * dist(r[from], r[i]));
      if (!bent) continue;
      const seg: [Vec, Vec] = [r[from], r[i - 1]];
      out.push({ seg, l: dist(...seg) });
      from = i - 1;
    }
  }
  return out
    .filter((c) => c.l > 0.08)
    .sort((a, b) => b.l - a.l)
    .slice(0, 14)
    .map((c) => c.seg);
}

/** At most `most` items, picked evenly. */
export function thin<T>(items: T[], most: number): T[] {
  const every = Math.ceil(items.length / most);
  return every > 1 ? items.filter((_, i) => i % every === 0) : items;
}

/**
 * Expects ink scaled to about one unit across. Every dot is compared with every other one, so cap
 * their number where a big drawing must not take long.
 */
export function sporesOf(ink: InkLine[], cap = Infinity): Spore[] {
  const dots = thin(
    ink.flatMap((l) => {
      const r = resample(l, clamp(Math.round(span(l.pts) / 0.03), 4, 220));
      return r.pts.map((p, i) => ({ p, w: r.ink[i] ** 2 }));
    }),
    cap,
  );
  const NEAR = 0.07;
  const seen = dots.map(({ p }) => dots.reduce((s, q) => (dist(p, q.p) < NEAR ? s + q.w : s), 0));
  const most = Math.max(...seen, 1e-6);
  const order = seen.map((_, i) => i).sort((a, b) => seen[b] - seen[a]);
  const out: Spore[] = [];
  for (const i of order) {
    if (out.length === 9) break;
    if (out.every((s) => dist(s.p, dots[i].p) > 0.2)) out.push({ p: dots[i].p, size: seen[i] / most });
  }
  return out;
}

function countCrossings(lines: Polyline[]): number {
  const segs = lines.flatMap((pl, k) => pl.slice(1).map((p, i) => ({ a: pl[i], b: p, k, i })));
  let n = 0;
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i];
      const t = segs[j];
      if (s.k === t.k && Math.abs(s.i - t.i) < 2) continue;
      const d1 = cross(sub(s.b, s.a), sub(t.a, s.a));
      const d2 = cross(sub(s.b, s.a), sub(t.b, s.a));
      const d3 = cross(sub(t.b, t.a), sub(s.a, t.a));
      const d4 = cross(sub(t.b, t.a), sub(s.b, t.a));
      if (d1 * d2 < 0 && d3 * d4 < 0) n++;
    }
  return n;
}
