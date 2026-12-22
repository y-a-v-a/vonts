import { type Vec, add, clamp, dist, dot, len, normalize, scale, sub } from '../geometry/vec';
import { cubicAt } from '../geometry/bezier';
import type { Anchor } from './model';

/** One raw pointer sample. `pressure` is only meaningful for a stylus. */
export interface Sample extends Vec {
  /** Milliseconds. */
  t: number;
  pressure?: number;
}

type Cubic = [Vec, Vec, Vec, Vec];

const MIN_STEP = 2.5;
/** Turning more than this within CORNER_REACH counts as a deliberate corner. */
const CORNER_DEG = 62;
const CORNER_REACH = 16;

/**
 * Turns a freehand pointer trail into a handful of Bézier anchors (Schneider's algorithm, split
 * at sharp corners), so a scribble stays editable with the select tool. The speed of the hand,
 * or the pressure of a stylus, is kept as `ink` on each anchor: slow and heavy is thick.
 */
export function fitFreehand(samples: Sample[], tolerance = 5): Anchor[] {
  const pts = thin(samples);
  if (pts.length < 2) return [];
  const ink = inkProfile(pts);
  const smooth = pts.map((p, i) =>
    i === 0 || i === pts.length - 1
      ? { x: p.x, y: p.y }
      : { x: (pts[i - 1].x + 2 * p.x + pts[i + 1].x) / 4, y: (pts[i - 1].y + 2 * p.y + pts[i + 1].y) / 4 },
  );
  const cuts = [0, ...corners(smooth), smooth.length - 1];
  const anchors: Anchor[] = [];
  for (let c = 1; c < cuts.length; c++) {
    const from = cuts[c - 1];
    const run = smooth.slice(from, cuts[c] + 1);
    const curves: { curve: Cubic; first: number; last: number }[] = [];
    fitRun(run, 0, run.length - 1, tangent(run, 0, 1), tangent(run, run.length - 1, -1), tolerance, curves);
    for (const { curve, first, last } of curves) {
      if (!anchors.length) anchors.push({ x: curve[0].x, y: curve[0].y, hin: null, hout: null, ink: ink[from + first] });
      anchors[anchors.length - 1].hout = curve[1];
      anchors.push({ x: curve[3].x, y: curve[3].y, hin: curve[2], hout: null, ink: ink[from + last] });
    }
  }
  return anchors.map(tidy);
}

/** Two decimals, and no handles that sit on their own anchor. */
function tidy(a: Anchor): Anchor {
  const r = (n: number) => Math.round(n * 100) / 100;
  const h = (p: Vec | null) => (p && dist(p, a) > 0.5 ? { x: r(p.x), y: r(p.y) } : null);
  return { x: r(a.x), y: r(a.y), hin: h(a.hin), hout: h(a.hout), ink: r(a.ink ?? 0.5) };
}

/** Drop samples that barely moved; they only carry jitter. */
function thin(samples: Sample[]): Sample[] {
  const out: Sample[] = [];
  for (const s of samples) if (!out.length || dist(out[out.length - 1], s) >= MIN_STEP) out.push(s);
  const last = samples[samples.length - 1];
  if (out.length > 1 && last && dist(out[out.length - 1], last) > 0.01) out[out.length - 1] = last;
  return out;
}

/** 0..1 per sample, 0.5 = the typical speed of this stroke. */
export function inkProfile(pts: Sample[]): number[] {
  const hasPressure = pts.some((p) => p.pressure !== undefined && p.pressure > 0 && p.pressure !== 0.5);
  if (hasPressure) return blur(pts.map((p) => clamp(p.pressure ?? 0.5, 0, 1)), 2);
  const speed = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    return dist(a, b) / Math.max(1, b.t - a.t);
  });
  const typical = speed.slice().sort((a, b) => a - b)[speed.length >> 1] || 1;
  return blur(speed.map((v) => clamp(0.5 * Math.sqrt(typical / Math.max(v, typical * 0.05)), 0.12, 1)), 3);
}

function blur(xs: number[], r: number): number[] {
  return xs.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(xs.length - 1, i + r); k++) {
      s += xs[k];
      n++;
    }
    return s / n;
  });
}

/** Indices where the trail turns sharply, strongest first within each neighbourhood. */
function corners(pts: Vec[]): number[] {
  const turn = pts.map((_, i) => {
    const a = walk(pts, i, -1);
    const b = walk(pts, i, 1);
    if (!a || !b) return 0;
    const u = sub(pts[i], a);
    const v = sub(b, pts[i]);
    return Math.abs((Math.atan2(u.x * v.y - u.y * v.x, dot(u, v)) * 180) / Math.PI);
  });
  const out: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    if (turn[i] < CORNER_DEG) continue;
    let peak = true;
    for (let k = i - 1; k >= 0 && dist(pts[k], pts[i]) < CORNER_REACH; k--) if (turn[k] >= turn[i]) peak = false;
    for (let k = i + 1; k < pts.length && dist(pts[k], pts[i]) < CORNER_REACH; k++) if (turn[k] > turn[i]) peak = false;
    if (peak) out.push(i);
  }
  return out;
}

function walk(pts: Vec[], from: number, step: 1 | -1): Vec | null {
  for (let k = from + step; k >= 0 && k < pts.length; k += step) if (dist(pts[k], pts[from]) >= CORNER_REACH) return pts[k];
  return null;
}

/** Unit tangent at an end of a run, looking a few samples in for stability. */
function tangent(pts: Vec[], at: number, step: 1 | -1): Vec {
  const far = clamp(at + step * 3, 0, pts.length - 1);
  return normalize(sub(pts[far], pts[at]));
}

function fitRun(
  pts: Vec[],
  first: number,
  last: number,
  t1: Vec,
  t2: Vec,
  tolerance: number,
  out: { curve: Cubic; first: number; last: number }[],
): void {
  if (last - first < 2) {
    const third = dist(pts[first], pts[last]) / 3;
    out.push({ curve: [pts[first], add(pts[first], scale(t1, third)), add(pts[last], scale(t2, third)), pts[last]], first, last });
    return;
  }
  let u = chordParams(pts, first, last);
  let curve = leastSquares(pts, first, last, u, t1, t2);
  let worst = maxError(pts, first, last, curve, u);
  for (let i = 0; i < 4 && worst.error > tolerance && worst.error < tolerance * 6; i++) {
    u = u.map((t, k) => reparam(curve, pts[first + k], t));
    curve = leastSquares(pts, first, last, u, t1, t2);
    worst = maxError(pts, first, last, curve, u);
  }
  if (worst.error <= tolerance) {
    out.push({ curve, first, last });
    return;
  }
  const mid = clamp(worst.index, first + 1, last - 1);
  const tm = normalize(sub(pts[Math.max(first, mid - 2)], pts[Math.min(last, mid + 2)]));
  fitRun(pts, first, mid, t1, tm, tolerance, out);
  fitRun(pts, mid, last, scale(tm, -1), t2, tolerance, out);
}

function chordParams(pts: Vec[], first: number, last: number): number[] {
  const u = [0];
  for (let i = first + 1; i <= last; i++) u.push(u[u.length - 1] + dist(pts[i - 1], pts[i]));
  const total = u[u.length - 1] || 1;
  return u.map((x) => x / total);
}

function leastSquares(pts: Vec[], first: number, last: number, u: number[], t1: Vec, t2: Vec): Cubic {
  const p0 = pts[first];
  const p3 = pts[last];
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  u.forEach((t, k) => {
    const m = 1 - t;
    const b0 = m * m * m;
    const b1 = 3 * t * m * m;
    const b2 = 3 * t * t * m;
    const b3 = t * t * t;
    const a1 = scale(t1, b1);
    const a2 = scale(t2, b2);
    c00 += dot(a1, a1);
    c01 += dot(a1, a2);
    c11 += dot(a2, a2);
    const d = sub(pts[first + k], add(scale(p0, b0 + b1), scale(p3, b2 + b3)));
    x0 += dot(a1, d);
    x1 += dot(a2, d);
  });
  const det = c00 * c11 - c01 * c01;
  const chord = dist(p0, p3);
  let l1 = det ? (x0 * c11 - x1 * c01) / det : 0;
  let l2 = det ? (c00 * x1 - c01 * x0) / det : 0;
  // Degenerate or wildly overshooting handles: fall back to the Wu/Barsky heuristic.
  let path = 0;
  for (let i = first + 1; i <= last; i++) path += dist(pts[i - 1], pts[i]);
  if (!(l1 > chord * 1e-3) || l1 > path * 1.5) l1 = chord / 3;
  if (!(l2 > chord * 1e-3) || l2 > path * 1.5) l2 = chord / 3;
  return [p0, add(p0, scale(t1, l1)), add(p3, scale(t2, l2)), p3];
}

function maxError(pts: Vec[], first: number, last: number, c: Cubic, u: number[]): { error: number; index: number } {
  let error = 0;
  let index = (first + last) >> 1;
  for (let i = first + 1; i < last; i++) {
    const d = dist(cubicAt(...c, u[i - first]), pts[i]);
    if (d > error) {
      error = d;
      index = i;
    }
  }
  return { error, index };
}

/** One Newton step toward the parameter whose curve point is nearest to p. */
function reparam(c: Cubic, p: Vec, t: number): number {
  const m = 1 - t;
  const d1 = add(add(scale(sub(c[1], c[0]), 3 * m * m), scale(sub(c[2], c[1]), 6 * m * t)), scale(sub(c[3], c[2]), 3 * t * t));
  const d2 = add(
    scale(add(sub(c[2], scale(c[1], 2)), c[0]), 6 * m),
    scale(add(sub(c[3], scale(c[2], 2)), c[1]), 6 * t),
  );
  const q = sub(cubicAt(...c, t), p);
  const denominator = dot(d1, d1) + dot(q, d2);
  return Math.abs(denominator) < 1e-9 || len(d1) < 1e-9 ? t : clamp(t - dot(q, d1) / denominator, 0, 1);
}

/** The raw trail as a smooth line (Catmull-Rom through the samples), for drawing it while the pen is still down. */
export function smoothTrail(samples: Sample[], step = 7): { pts: Vec[]; ink: number[] } {
  const src = thin(samples);
  const heavy = inkProfile(src);
  const pts: Vec[] = src.length ? [{ x: src[0].x, y: src[0].y }] : [];
  const ink = heavy.slice(0, 1);
  for (let i = 1; i < src.length; i++) {
    const [a, b, c, d] = [src[Math.max(0, i - 2)], src[i - 1], src[i], src[Math.min(src.length - 1, i + 1)]];
    const n = Math.max(1, Math.round(dist(b, c) / step));
    for (let q = 1; q <= n; q++) {
      const t = q / n;
      const at = (k: 'x' | 'y') =>
        0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      pts.push({ x: at('x'), y: at('y') });
      ink.push(heavy[i - 1] + (heavy[i] - heavy[i - 1]) * t);
    }
  }
  return { pts, ink };
}
