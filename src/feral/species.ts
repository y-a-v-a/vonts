import { type Polyline, type Vec, bbox, clamp, densify, dist, signedArea } from '../geometry/vec';
import { brush, disc } from '../geometry/brush';
import type { StyleParams } from '../glyphs/style';
import type { SpeciesId } from './catalog';
import { colonize, threads } from './colony';
import { GESTURE_N, type Genome, resample, span } from './genome';
import { type Shape, evenOdd, gooey, inflate, intersect, mapShape, offset, subtract, union, xor } from './shapes';

/** One letter on the operating table. */
export interface Body {
  char: string;
  /** Strength of the mutation, 0..1. */
  k: number;
  /** Stroke weight from the slider. */
  weight: number;
  genome: Genome;
  /** Uniform 0..1, seeded per letter and per alternate. */
  rand: () => number;
  /** How long a culture has been growing: 0 is day one, 1 is far too late. Follows from the take. */
  age: number;
  /** Bent centerlines, optionally rebuilt with other style parameters. */
  bones(o?: Partial<StyleParams>): Polyline[];
  /** Heavy silhouette of the letter. */
  fat(weight: number, nib?: StyleParams['nibShape']): Shape;
  /**
   * Horizontal room the letter takes up at a given weight, before bending. It is the same for every
   * alternate, so swapping one for another never moves the text.
   */
  frame(weight: number): { min: number; max: number };
}

/** What a species returns: ink, and how much of it counts for spacing. */
export interface Growth {
  /** Solid parts wind counter-clockwise, holes clockwise. Solids may overlap (non-zero fill). */
  ink: Polyline[];
  /** Horizontal extent to space by; ornaments may stick out of it. */
  core: { min: number; max: number };
  /** Room on each side of the core. */
  bearing: number;
  /** How far simplification may move an edge, for species whose curves are seen up close. */
  tolerance?: number;
}

export type Species = (b: Body) => Growth;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const extent = (pls: Polyline[], pad = 0) => {
  const b = bbox(pls);
  return b ? { min: b.minX - pad, max: b.maxX + pad } : { min: 0, max: 0 };
};

/** Heavy weight for species that need mass to cut into. */
const mass = (b: Body, factor = 2.7) => clamp(b.weight * factor, 96, 250);

interface Walk {
  pts: Polyline;
  length: number;
  closed: boolean;
  /** Unit tangent at i. */
  tan(i: number): Vec;
}

function walk(line: Polyline, step: number): Walk {
  const length = span(line);
  const n = Math.max(3, Math.round(length / step) + 1);
  const { pts } = resample({ pts: line, ink: line.map(() => 0) }, n);
  const closed = dist(pts[0], pts[pts.length - 1]) < step * 1.5;
  return {
    pts,
    length,
    closed,
    tan(i) {
      const a = pts[clamp(i - 1, 0, pts.length - 1)];
      const b = pts[clamp(i + 1, 0, pts.length - 1)];
      const l = dist(a, b) || 1;
      return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    },
  };
}

const gestureAt = (g: Genome, t: number): Vec & { ink: number } => {
  const u = (((t % 1) + 1) % 1) * (GESTURE_N - 1);
  const i = Math.min(GESTURE_N - 2, Math.floor(u));
  const f = u - i;
  return {
    x: lerp(g.gesture[i].x, g.gesture[i + 1].x, f),
    y: lerp(g.gesture[i].y, g.gesture[i + 1].y, f),
    ink: lerp(g.gestureInk[i], g.gestureInk[i + 1], f),
  };
};

const rhythmAt = (g: Genome, t: number): number => g.rhythm[Math.floor((((t % 1) + 1) % 1) * g.rhythm.length)];

/** A horn: curved, wide at the root, needle at the tip. It starts `sunk` units inside the stroke, so no seam shows. */
function horn(root: Vec, angle: number, length: number, half: number, curl: number, sunk = 0): Polyline[] {
  const n = Math.max(6, Math.round(length / 10));
  const pts: Polyline = [{ x: root.x - Math.cos(angle) * sunk, y: root.y - Math.sin(angle) * sunk }];
  let a = angle;
  for (let i = 1; i <= n; i++) {
    a += curl / n;
    const p = pts[i - 1];
    pts.push({ x: p.x + (Math.cos(a) * length) / n, y: p.y + (Math.sin(a) * length) / n });
  }
  return brush(pts, (i) => half * Math.pow(1 - i / n, 1.25), false, 0.3);
}

/** Takes the corners off a line without moving its ends. */
function relax(line: Polyline, passes: number): Polyline {
  let pts = line;
  for (let q = 0; q < passes; q++)
    pts = pts.map((p, i) =>
      i && i < pts.length - 1 ? { x: (pts[i - 1].x + 2 * p.x + pts[i + 1].x) / 4, y: (pts[i - 1].y + 2 * p.y + pts[i + 1].y) / 4 } : p,
    );
  return pts;
}

// ------------------------------------------------------------------ species

/** Strokes sharpen into needles, root into the ground and sprout barbs where the hand turned hard. */
const thorn: Species = (b) => {
  const { genome: g, k, rand } = b;
  const W = b.weight * 0.95;
  const out: Polyline[] = [];
  const phase = rand();
  b.bones().forEach((bone, si) => {
    const w = walk(relax(walk(bone, 9).pts, 3), 9);
    const n = w.pts.length;
    const half = (i: number): number => {
      const t = w.tan(i);
      const press = 0.2 + 0.8 * Math.pow(Math.abs(t.y * 0.9 + t.x * 0.44), 1.5);
      const u = i / (n - 1);
      const belly = w.closed ? 0.9 : 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * u), 0.8);
      return W * press * belly;
    };
    out.push(...brush(w.pts, half, false, 0.3));
    // The dot on an i has no length for a brush to work with.
    if (w.length < 40) out.push(disc(w.pts[n >> 1], W * 0.62));
    if (!w.closed)
      for (const end of [0, n - 1]) {
        const t = w.tan(end);
        const s = end ? 1 : -1;
        const angle = Math.atan2(t.y * s, t.x * s);
        const r = rhythmAt(g, phase + si * 0.31 + (end ? 0.17 : 0));
        const roots = t.y * s < -0.6 && w.length > 260 ? 1 + Math.round(2 * k * rand()) : 1;
        for (let q = 0; q < roots; q++) {
          const fan = (q - (roots - 1) / 2) * 0.62;
          const length = (120 + 300 * r * (0.35 + rand() * 0.8)) * k * (q ? 0.65 : 1);
          out.push(...horn(w.pts[end], angle + fan, length + 24, half(end) * 1.12, (rand() - 0.5) * 2.2 * k + fan * 1.4, 24));
        }
      }
    let at = 30 + 50 * rand();
    let side = rand() < 0.5 ? 1 : -1;
    while (at < w.length - 24) {
      const i = Math.round((at / w.length) * (n - 1));
      const r = rhythmAt(g, phase + at / 900 + si * 0.21);
      const t = w.tan(i);
      const lean = side * (0.35 + 0.75 * rand());
      const h = half(i);
      if (r > 0.16)
        out.push(...horn(w.pts[i], Math.atan2(t.y, t.x) + lean, h * 1.7 + (70 + 300 * r * rand()) * k, h * 0.72, -lean * (0.7 + 1.2 * rand())));
      at += lerp(180, 58, r * k) * (0.7 + 0.7 * rand());
      side = rand() < 0.75 ? -side : side;
    }
  });
  return { ink: union(...out.map((piece) => union([piece]))), core: b.frame(W * 1.2), bearing: 14, tolerance: 0.4 };
};

/** The pen never lifts: every stem performs the scribble, over and over. */
const tangle: Species = (b) => {
  const { genome: g, k, rand } = b;
  const bones = b.bones();
  const passes = 3 + Math.round(k * (0.6 + g.chaos));
  const nib = b.weight * 0.1 + 1.5;
  const pieces: Polyline[] = [];
  for (let pass = 0; pass < passes; pass++) {
    const line: Polyline = [];
    const ink: number[] = [];
    // First a firm trace of the letter, then ever wilder laps around it.
    const amp = pass === 0 ? 8 : (46 + 112 * k * (pass / (passes - 1))) * (0.75 + 0.5 * rand());
    const back = pass % 2 === 1;
    (back ? bones.slice().reverse() : bones).forEach((bone, si) => {
      const length = span(bone);
      // A loop needs room to read as a loop, so coiled scribbles unroll over a longer stretch.
      const reps = Math.max(0.6, length / (Math.max(230, 88 * g.coil) * (0.85 + 0.5 * rand())));
      const samples = Math.max(length / 11, reps * Math.min(GESTURE_N, 14 + 15 * g.coil));
      const w = walk(back ? bone.slice().reverse() : bone, length / samples);
      const n = w.pts.length;
      const flip = (pass + si) % 2 ? -1 : 1;
      const room = Math.min(1, w.length / 160);
      // The hop from one stroke to the next is a hairline, thrown in an arc.
      const from = line[line.length - 1];
      if (from) {
        const hop = { x: w.pts[0].x - from.x, y: w.pts[0].y - from.y };
        const arc = (rand() < 0.5 ? -1 : 1) * (0.18 + 0.4 * rand());
        ink[ink.length - 1] = -0.3;
        for (let q = 1; q < 14; q++) {
          const u = q / 14;
          const d = arc * Math.sin(Math.PI * u) * (1 + 0.5 * Math.sin(2 * Math.PI * u));
          line.push({ x: from.x + hop.x * u - hop.y * d, y: from.y + hop.y * u + hop.x * d });
          ink.push(-0.3);
        }
      }
      w.pts.forEach((p, i) => {
        const u = i / (n - 1);
        const d = gestureAt(g, u * reps);
        const t = w.tan(i);
        const a = amp * room * Math.min(1, 9 * u, 9 * (1 - u));
        line.push({ x: p.x + (t.x * d.x - t.y * d.y * flip) * a, y: p.y + (t.y * d.x + t.x * d.y * flip) * a });
        ink.push(d.ink);
      });
    });
    const heavy = pass === 0 ? 1.9 : 0.8;
    pieces.push(...brush(line, (i) => nib * heavy * (0.45 + 1.1 * ink[i]), true));
  }
  return { ink: pieces, core: b.frame(b.weight * 0.7), bearing: 26 };
};

/** Place the drawing over a letter: quarter turns and flips keep neighbours from matching. */
function overlay(b: Body, box: { minX: number; minY: number; maxX: number; maxY: number }, over: number): (p: Vec) => Vec {
  const turn = Math.floor(b.rand() * 4);
  const flip = b.rand() < 0.5;
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  return (p) => {
    let u = p.x - 0.5;
    let v = p.y - 0.5;
    if (flip) u = -u;
    for (let i = 0; i < turn; i++) [u, v] = [-v, u];
    return { x: box.minX + w * (0.5 + u * (1 + 2 * over)), y: box.minY + h * (0.5 + v * (1 + 1.4 * over)) };
  };
}

/** A slab of black with the scribble scratched through it; where it leaves the letter it flips to ink. */
const gouge: Species = (b) => {
  const { genome: g, k, rand } = b;
  const M = mass(b, 2.8);
  const body = b.fat(M, 'square');
  const box = bbox(body);
  const core = b.frame(M);
  if (!box) return { ink: body, core, bearing: 20 };
  const place = overlay(b, box, 0.1 + 0.14 * k);
  const total = g.ink.reduce((s, l) => s + span(l.pts), 0);
  // Long drawings are quoted, not squeezed in whole: each letter gets its own passage.
  const quote = Math.min(1, 6.4 / total);
  const nib = (6 + 13 * k) * clamp(4.2 / Math.max(1, total * quote), 0.6, 1.6) * (0.6 + b.weight / 175);
  const scratches = g.ink.flatMap((l) => {
    const r = resample(l, Math.max(8, Math.round(span(l.pts) * 34)));
    const n = Math.max(6, Math.ceil(r.pts.length * quote));
    const from = Math.floor(rand() * (r.pts.length - n + 1));
    const pts = r.pts.slice(from, from + n).map(place);
    return brush(pts, (i) => nib * (0.4 + 1.2 * r.ink[from + i]), true);
  });
  return { ink: xor(body, union(scratches)), core, bearing: 20 };
};

/** The scribble closes into a stained-glass shape and swaps black for white wherever it covers the letter. */
const eclipse: Species = (b) => {
  const { genome: g, k } = b;
  const M = mass(b, 2.2);
  const body = b.fat(M);
  const box = bbox(body);
  const core = b.frame(M);
  if (!box) return { ink: body, core, bearing: 28 };
  const place = overlay(b, box, 0.02 + 0.12 * k);
  const loops = g.ink
    .map((l) => resample(l, Math.max(8, Math.round(span(l.pts) * 30))).pts.map(place))
    .map((pts) => (span(pts) > 3 * dist(pts[0], pts[pts.length - 1]) || pts.length > 30 ? [pts] : brush(pts, () => 26 * k, true)));
  return { ink: xor(body, evenOdd(loops.flat())), core, bearing: 28 };
};

/** Broken along the scribble's straightest lines, and blown apart. */
const shard: Species = (b) => {
  const { genome: g, k, rand } = b;
  const M = mass(b, 2.5);
  const body = b.fat(M, 'square');
  const box = bbox(body);
  const core = b.frame(M);
  if (!box) return { ink: body, core, bearing: 24 };
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const c = { x: box.minX + w / 2, y: box.minY + h / 2 };
  let cells: Polyline[] = [rect(box.minX - 50, box.minY - 50, box.maxX + 50, box.maxY + 50)];
  const cuts = 3 + Math.round(3.4 * k);
  for (let i = 0; i < cuts; i++) {
    const src = g.cuts.length ? g.cuts[(i + Math.floor(rand() * 3)) % g.cuts.length] : ([{ x: 0, y: rand() }, { x: 1, y: rand() }] as [Vec, Vec]);
    const angle = Math.atan2((src[1].y - src[0].y) * h, (src[1].x - src[0].x) * w) + (rand() - 0.5) * 0.5;
    const m = {
      x: box.minX + w * clamp((src[0].x + src[1].x) / 2 + (rand() - 0.5) * 0.6, 0.12, 0.88),
      y: box.minY + h * clamp((src[0].y + src[1].y) / 2 + (rand() - 0.5) * 0.6, 0.12, 0.88),
    };
    const n = { x: -Math.sin(angle), y: Math.cos(angle) };
    cells = cells.flatMap((cell) => splitConvex(cell, m, n));
  }
  const gap = 3 + 5 * k;
  const pieces = cells.flatMap((cell) => {
    const small = offset([cell], -gap, 'miter');
    const bits = small.length ? intersect(body, small) : [];
    if (!bits.length) return [];
    const cc = cell.reduce((s, p) => ({ x: s.x + p.x / cell.length, y: s.y + p.y / cell.length }), { x: 0, y: 0 });
    const push = 20 + 120 * k * Math.pow(rand(), 1.7);
    const spin = (rand() - 0.5) * 0.5 * k;
    const [cs, sn] = [Math.cos(spin), Math.sin(spin)];
    const dx = ((cc.x - c.x) / w) * push * 1.5;
    const dy = ((cc.y - c.y) / h) * push * 1.5;
    return mapShape(bits, (p) => ({
      x: cc.x + (p.x - cc.x) * cs - (p.y - cc.y) * sn + dx,
      y: cc.y + (p.x - cc.x) * sn + (p.y - cc.y) * cs + dy,
    }));
  });
  return { ink: union(pieces), core, bearing: 24 };
};

function splitConvex(cell: Polyline, m: Vec, n: Vec): Polyline[] {
  const side = (p: Vec) => (p.x - m.x) * n.x + (p.y - m.y) * n.y;
  const a: Polyline = [];
  const b: Polyline = [];
  cell.forEach((p, i) => {
    const q = cell[(i + 1) % cell.length];
    const sp = side(p);
    const sq = side(q);
    (sp >= 0 ? a : b).push(p);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      const x = { x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) };
      a.push(x);
      b.push({ ...x });
    }
  });
  return [a, b].filter((c) => c.length > 2);
}

/** Shockwaves: rings leave the letter at the scribble's rhythm and buckle on the way. */
const echo: Species = (b) => {
  const { genome: g, k, rand } = b;
  const bones = b.bones();
  const phase = rand();
  const rings: Polyline[] = [];
  let r = b.weight * 0.22;
  rings.push(...inflate(bones, r));
  const count = 3 + Math.round(2 * k);
  for (let i = 0; i < count; i++) {
    const beat = rhythmAt(g, phase + i * 0.13);
    r += 9 + 11 * (1 - beat) + b.weight * 0.05;
    rings.push(...inflate(bones, r));
    r += 7 + 16 * beat * (1 - i / count) + b.weight * 0.07;
    rings.push(...inflate(bones, r));
  }
  // Ring spacing varies per take, so space by the average radius: takes must share one width.
  const reach = b.weight * 0.22 + count * (22 + b.weight * 0.12);
  const amp = 36 * k;
  const buckle = evenOdd(rings).map((c) =>
    densify([...c, c[0]], 17).map((p) => {
      const d = gestureAt(g, p.y / 520 + phase);
      const e = gestureAt(g, p.x / 610 + phase * 2);
      return { x: p.x + d.y * amp, y: p.y + e.y * amp };
    }),
  );
  return { ink: buckle, core: b.frame(reach * 1.4), bearing: 0 };
};

/** Scanlines torn sideways by the sway of the drawing, with dropouts and smears. */
const glitch: Species = (b) => {
  const { genome: g, k, rand } = b;
  const M = mass(b, 2.05);
  const body = b.fat(M, 'square');
  const box = bbox(body);
  const core = b.frame(M);
  if (!box) return { ink: body, core, bearing: 26 };
  const h = box.maxY - box.minY;
  const out: Polyline[] = [];
  let y = box.minY;
  let i = Math.floor(rand() * 32);
  while (y < box.maxY) {
    const beat = g.rhythm[i++ % g.rhythm.length];
    const band = lerp(96, 12, beat * (0.35 + 0.65 * rand()));
    const top = Math.min(box.maxY, y + band);
    const sway = g.sway[clamp(Math.floor(((y - box.minY) / h) * g.sway.length), 0, g.sway.length - 1)];
    const jump = rand() < 0.34 * k ? (rand() - 0.5) * 300 * k : 0;
    const dx = (sway * 120 + (rand() - 0.5) * 80 * beat) * k + jump;
    const roll = rand();
    const y0 = y + (band > 24 ? 3.5 * k : 0);
    const slice = intersect(body, [rect(box.minX - 10, y0, box.maxX + 10, top)]);
    if (roll < 0.16 * k && band < 46) {
      // Smear: this line got stuck and streaks out.
      for (const s of slice) {
        const e = extent([s]);
        const streak = (rand() < 0.5 ? -1 : 1) * (80 + 280 * rand()) * k;
        out.push(rect(e.min + dx + Math.min(0, streak), y0, e.max + dx + Math.max(0, streak), top));
      }
    } else if (roll > 1 - 0.2 * k) {
      // Dropout: only thin combs of the band survive.
      const comb: Polyline[] = [];
      for (let c = y0; c < top; c += 11) comb.push(rect(box.minX - 10, c, box.maxX + 10, Math.min(top, c + 5)));
      out.push(...mapShape(intersect(body, comb), (p) => ({ x: p.x + dx * 1.6, y: p.y })));
    } else out.push(...mapShape(slice, (p) => ({ x: p.x + dx, y: p.y })));
    y = top;
  }
  return { ink: union(out), core, bearing: 26 };
};

const rect = (x0: number, y0: number, x1: number, y1: number): Polyline => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** Too hot to hold its shape: counters close up and the letter runs. */
const melt: Species = (b) => {
  const { genome: g, k, rand } = b;
  const M = mass(b, 2.0);
  const body = b.fat(M, 'round');
  const box = bbox(body);
  const core = b.frame(M);
  if (!box) return { ink: body, core, bearing: 18 };
  const shift = rand();
  const sagging = body.map((c) =>
    densify([...c, c[0]], 16).map((p) => {
      const v = clamp((p.y - box.minY) / (box.maxY - box.minY), 0, 1);
      const d = gestureAt(g, p.x / 420 + shift);
      return { x: p.x + d.x * 30 * k, y: p.y - 44 * k * (1 - v) * Math.abs(d.y) };
    }),
  );
  const soaked = union(sagging);
  const drops: Polyline[] = [];
  // Drip from every underside, wherever the rhythm lets go.
  const edges = soaked.flatMap((c) => c.map((p, i) => ({ a: p, b: c[(i + 1) % c.length] }))).filter((e) => e.b.x - e.a.x > 0.5);
  for (let x = box.minX + 14 + 20 * rand(); x < box.maxX - 8; x += 34 + 46 * rand()) {
    const under = edges.filter((e) => e.a.x <= x && e.b.x > x).map((e) => lerp(e.a.y, e.b.y, (x - e.a.x) / (e.b.x - e.a.x)));
    for (const y of under) {
      const r = rhythmAt(g, x / 700 + y / 900 + shift);
      if (rand() > 0.35 + 0.5 * r) continue;
      const length = (30 + 360 * r * rand() * rand()) * k + 12;
      const neck = 5 + 8 * rand();
      const bulb = neck * (1.3 + 0.8 * rand());
      const n = Math.max(6, Math.round(length / 9));
      const pts = Array.from({ length: n + 1 }, (_, i) => ({ x: x + Math.sin(i * 0.5 + x) * 1.5, y: y + 26 - ((length + 26) * i) / n }));
      const half = (i: number) => {
        const u = i / n;
        return neck * (1.9 - 1.3 * Math.min(1, u * 2.2)) + (bulb - neck * 0.6) * Math.pow(u, 6);
      };
      drops.push(...brush(pts, half, true));
    }
  }
  return { ink: gooey(union(soaked, drops), 9 + 7 * k, 3), core, bearing: 18 };
};

/** Copies of the scribble crowd along the bones, each facing its own way. */
const swarm: Species = (b) => {
  const { genome: g, k, rand } = b;
  const pieces: Polyline[] = [];
  const nib = 2.6 + b.weight * 0.03;
  const budget = 38;
  const total = g.ink.reduce((s, l) => s + span(l.pts), 0);
  // Intricate scribbles get bigger, fewer copies; otherwise they clot.
  const roomy = clamp(total / g.strokes / 5, 1, 1.9);
  const shapes = g.ink
    .slice()
    .sort((p, q) => span(q.pts) - span(p.pts))
    .slice(0, 6)
    .map((l) => {
      const { pts, ink } = resample(l, Math.round(clamp((span(l.pts) / total) * budget, 6, budget)));
      const box = bbox([pts])!;
      const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
      return { pts: pts.map((p) => ({ x: p.x - c.x, y: p.y - c.y })), ink };
    });
  // A flick of the pen is magnified until it holds its own as a mark.
  const zoom = clamp((0.62 * g.strokes) / total, 1, 4);
  for (const bone of b.bones()) {
    const w = walk(bone, 6);
    let i = 0;
    for (let at = 0; at <= w.length; i++) {
      const j = Math.round((at / w.length) * (w.pts.length - 1));
      const beat = rhythmAt(g, at / 800 + i * 0.07);
      const size = (b.weight * 0.9 + 60) * roomy * (0.75 + 0.75 * beat * rand());
      const stray = ((rand() - 0.5) * 60 * k) / roomy;
      const t = w.tan(j);
      const a = Math.atan2(t.y, t.x) + (rand() - 0.5) * 6 * k;
      const [c, s] = [Math.cos(a) * size, Math.sin(a) * size];
      const o = { x: w.pts[j].x - t.y * stray, y: w.pts[j].y + t.x * stray };
      const shape = shapes[i % shapes.length];
      const pts = shape.pts.map((p) => ({ x: o.x + (p.x * c - p.y * s) * zoom, y: o.y + (p.x * s + p.y * c) * zoom }));
      pieces.push(...brush(pts, (q) => nib * Math.sqrt(zoom) * (0.5 + 1.4 * shape.ink[q]), true));
      at += (size * 0.42) / Math.min(2, shapes.length) + 6;
    }
  }
  return { ink: pieces, core: b.frame(b.weight * 1.5), bearing: 22 };
};

/** Neighbouring letters share one set of lines, so words become a single woven signal. */
const signal: Species = (b) => {
  const { genome: g, k } = b;
  const M = mass(b, 2.2);
  const body = b.char === ' ' ? [] : b.fat(M, 'round');
  const box = bbox(body);
  const f = b.char === ' ' ? { min: 0, max: 210 } : b.frame(M);
  const x0 = f.min - 24;
  const w = f.max + 24 - x0;
  // Coiled gestures need taller rows to read as loops rather than fuzz.
  const pitch = 40 + 7 * clamp(g.coil - 2, 0, 4);
  const thin: Polyline[] = [];
  const thick: Polyline[] = [];
  // Every row starts and ends on its own baseline, so rows meet across letters.
  const reps = Math.max(1, Math.round(w / 560));
  for (let y = -236, row = 0; y <= 772; y += pitch, row++) {
    const n = Math.max(12, Math.round(w / 11), Math.round(reps * Math.min(GESTURE_N, 14 * g.coil)));
    const amp = (14 + 66 * k) * (0.35 + 0.65 * Math.abs(Math.sin(row * 0.7 + 1)));
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      const d = i === n ? { x: 0, y: 0 } : gestureAt(g, u * reps);
      return { x: x0 + w * u + d.x * amp * 0.6, y: y + d.y * amp };
    });
    const beat = 0.62 + 0.66 * rhythmAt(g, row / 27);
    thin.push(...brush(pts, () => 2.8));
    // Most of the time goes into clipping, so leave out rows that pass above or below the letter.
    const heavy = pitch * 0.34 * beat;
    const reach = amp + heavy;
    if (box && y + reach > box.minY && y - reach < box.maxY) thick.push(...intersect(brush(pts, () => heavy, false, 1.1), body));
  }
  return { ink: [...thin, ...thick], core: { min: x0, max: x0 + w }, bearing: 0 };
};

/** String art: the letter's own points tied together by a times table taken from the drawing. */
const web: Species = (b) => {
  const { genome: g, k, rand } = b;
  const bones = b.bones();
  const lengths = bones.map(span);
  const total = lengths.reduce((s, l) => s + l, 0) || 1;
  const N = Math.round(46 + 44 * k);
  const pins: Vec[] = bones.flatMap((bone, i) => resample({ pts: bone, ink: bone.map(() => 0) }, Math.max(2, Math.round((lengths[i] / total) * N))).pts);
  const times = 2 + (Math.round(g.coil + g.crossings) % 4) + rand() * 0.35;
  const threads: Polyline[] = [];
  pins.forEach((p, i) => {
    const q = pins[Math.round(i * times) % pins.length];
    if (dist(p, q) < 20) return;
    // Overshoot the pins: loose ends of thread.
    const over = 0.05 + 0.3 * k * rand() * rhythmAt(g, i / pins.length);
    threads.push(...brush([{ x: lerp(p.x, q.x, -over), y: lerp(p.y, q.y, -over) }, q], () => 2.2 + b.weight * 0.02));
  });
  const core = bones.flatMap((bone) => brush(walk(bone, 10).pts, () => b.weight * 0.2, true));
  return { ink: [...threads, ...core], core: b.frame(50), bearing: 34 };
};

/** Hair stands on end along every stroke, combed by the gesture. */
const fur: Species = (b) => {
  const { genome: g, k, rand } = b;
  const out: Polyline[] = [];
  const phase = rand();
  for (const bone of b.bones()) {
    const w = walk(bone, 8);
    const base = b.weight * 0.26;
    out.push(...brush(w.pts, () => base, true));
    for (let at = 0; at < w.length; at += 7.5) {
      const i = Math.round((at / w.length) * (w.pts.length - 1));
      const t = w.tan(i);
      const comb = gestureAt(g, at / 520 + phase);
      const side = rand() < 0.5 ? 1 : -1;
      const angle = Math.atan2(t.y, t.x) + side * (0.75 + 0.5 * rand()) + comb.y * 1.2 * k;
      const length = (34 + 200 * Math.pow(rand(), 2.2) * (0.35 + rhythmAt(g, at / 700 + phase))) * (0.35 + 0.8 * k) + base;
      out.push(...horn(w.pts[i], angle, length, 5.5 + b.weight * 0.03, comb.x * 2.4 * k - side * 0.5));
    }
  }
  return { ink: out, core: b.frame(b.weight * 0.9), bearing: 34 };
};

/** Cheap newsprint: the letter breaks up into halftone dots that blow away along the drawing. */
const benday: Species = (b) => {
  const { genome: g, k, rand } = b;
  const M = mass(b, 2.1);
  const bones = b.bones({ weight: M });
  const box = bbox(bones);
  const core = b.frame(M);
  if (!box) return { ink: [], core, bearing: 20 };
  const first = g.cuts[0] ?? [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  const wind = Math.atan2(first[1].y - first[0].y, first[1].x - first[0].x);
  const tilt = wind + Math.PI / 4;
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const pitch = 38;
  const segs = bones.flatMap((l) => l.slice(1).map((p, i) => [l[i], p] as const));
  const depth = (p: Vec) => {
    let best = Infinity;
    for (const [q, r] of segs) {
      const dx = r.x - q.x;
      const dy = r.y - q.y;
      const l2 = dx * dx + dy * dy || 1;
      const t = clamp(((p.x - q.x) * dx + (p.y - q.y) * dy) / l2, 0, 1);
      best = Math.min(best, (p.x - q.x - dx * t) ** 2 + (p.y - q.y - dy * t) ** 2);
    }
    return Math.sqrt(best) - M / 2;
  };
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const reach = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 + M;
  const n = Math.ceil((reach + 120) / pitch);
  const dots: Polyline[] = [];
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      const p = { x: cx + (i * c - j * s) * pitch, y: cy + (i * s + j * c) * pitch };
      if (p.x < box.minX - M || p.x > box.maxX + M + 160 || p.y < box.minY - M - 60 || p.y > box.maxY + M) continue;
      const along = ((p.x - cx) * Math.cos(wind) + (p.y - cy) * Math.sin(wind)) / reach;
      // Sample upwind for the shadow, so dots trail off along the drawing's main direction.
      const d = depth(p);
      const blown = depth({ x: p.x - Math.cos(wind) * 70 * k, y: p.y - Math.sin(wind) * 70 * k });
      const solid = clamp(0.62 - d / 34, 0, 1) * (0.47 - 0.2 * k * along);
      const dust = clamp(0.5 - blown / 50, 0, 1) * 0.24 * (0.4 + 0.9 * rhythmAt(g, (i + j) / 32));
      const r = pitch * Math.max(solid, dust) * (1 + (rand() - 0.5) * 0.14);
      if (r > 3.2) dots.push(disc(p, r, r > 12 ? 14 : 9));
    }
  return { ink: dots, core, bearing: 24 };
};

/**
 * The scribble is the inoculation: colonies start where the hand lingered. The bones are the agar.
 * Threads feed their way out from every colony; where two colonies meet, neither gives way.
 */
const mold: Species = (b) => {
  const { genome: g, k, rand, age } = b;
  const bones = b.bones().map((l) => walk(l, 9));
  const box = bbox(bones.map((w) => w.pts));
  const core = b.frame(b.weight * 1.4);
  if (!box) return { ink: [], core, bearing: 34 };
  const phase = rand();
  const heavy = 0.62 + b.weight / 200;

  // Every spore of the drawing lands on the nearest bone, and bare stretches catch smaller ones.
  const colonies: { p: Vec; size: number; at: number }[] = [];
  const land = (p: Vec, size: number, room: number) => {
    if (colonies.every((c) => dist(c.p, p) > room)) colonies.push({ p, size, at: rand() });
  };
  const all = bones.flatMap((w) => w.pts);
  for (const { p, size } of g.spores) {
    const want = { x: lerp(box.minX, box.maxX, p.x), y: lerp(box.minY, box.maxY, p.y) };
    land(all.reduce((best, q) => (dist(q, want) < dist(best, want) ? q : best)), 0.55 + 0.6 * size, 70);
  }
  for (const w of bones)
    w.pts.forEach((p, i) => {
      const beat = rhythmAt(g, (i * 9) / 1100 + phase);
      land(p, 0.3 + 0.45 * beat * rand(), 64 + 50 * beat);
    });

  // Food lies thick around the bones and thins out beyond, further where the hand was wild.
  const food: Vec[] = [];
  for (const w of bones)
    w.pts.forEach((p, i) => {
      const t = w.tan(i);
      const lush = rhythmAt(g, (i * 9) / 900 + phase);
      for (let q = 0; q < 7; q++) {
        const far = (q < 3 ? 58 : 58 + (40 + 190 * k * lush) * rand()) * rand() ** 0.7 * heavy;
        const side = rand() < 0.5 ? far : -far;
        food.push({ x: p.x - t.y * side + (rand() - 0.5) * 9, y: p.y + t.x * side + (rand() - 0.5) * 9 });
      }
    });
  const cells = colonize(food, colonies.map((c) => c.p), {
    step: 10,
    reach: 70,
    eat: 11,
    rounds: Math.round(lerp(4, 28, age ** 1.4)),
    drift: (c, i) => gestureAt(g, c.born / 24 + (i % 5) / 5).y * 0.8 * k,
  });

  // A thread is as thick as what it feeds.
  const load = new Float64Array(cells.length).fill(1);
  for (let i = cells.length - 1; i >= 0; i--) if (cells[i].parent >= 0) load[cells[i].parent] += load[i];
  const lush = lerp(0.9, 1.1, age) * heavy;
  // Kept apart per colony: clipping many small bundles is far quicker than one big one.
  const hair: Polyline[][] = colonies.map(() => []);
  const home = new Int32Array(cells.length);
  cells.forEach((c, i) => (home[i] = c.parent < 0 ? i : home[c.parent]));
  for (const line of threads(cells)) {
    const pts = relax(line.map((i) => cells[i].p), 2);
    hair[home[line[0]]].push(...brush(pts, (i) => lush * Math.min(2.1 + 1.25 * Math.sqrt(load[line[i]] - 1), 9), false, 0.9));
  }
  // Old cultures fruit: stalks rise from the threads, each with a head of spores, and some have already let go.
  if (age > 0.3)
    cells.forEach(({ p, born }, i) => {
      if (born < 4 || load[i] > 2 || rand() > 0.2 * age) return;
      const wind = gestureAt(g, i / 90 + phase);
      const head = lerp(5, 12, rand()) * (0.5 + 0.6 * age);
      const tall = lerp(18, 84, rand() ** 1.5) * age;
      const tip = { x: p.x + wind.x * tall * 0.7, y: p.y + tall };
      const stalk = [0, 0.35, 0.7, 1].map((t) => ({ x: p.x + (tip.x - p.x) * t * t, y: p.y + tall * t }));
      hair[home[i]].push(...brush(stalk, () => 2.3), disc(tip, head, 9));
      if (age > 0.8 && rand() < 0.35) hair[home[i]].push(disc({ x: tip.x + wind.x * 90 * rand(), y: tip.y + 20 + 70 * rand() }, head * 0.55, 7));
    });
  // The streak the needle left behind keeps young letters legible.
  hair.push(inflate(bones.map((w) => w.pts), lerp(5.5, 9, age) * heavy));

  // The rim of a colony is the gesture itself, bent into a ring.
  const radius = colonies.map((c) => lerp(17, 84, age) * c.size * heavy + 3);
  const GAP = 7;
  const borders = colonies.map(({ p }, i) =>
    colonies.flatMap((o, j) => {
      const d = dist(o.p, p);
      const both = radius[i] + radius[j];
      return j === i || d > both * 1.35 ? [] : [{ angle: Math.atan2(o.p.y - p.y, o.p.x - p.x), at: (d * radius[i]) / both - GAP / 2 }];
    }),
  );
  const rim = (i: number, scale: number, clip: boolean): Polyline => {
    const { p, at } = colonies[i];
    const n = clamp(Math.round(radius[i] * scale * 0.8), 9, 44);
    return Array.from({ length: n }, (_, q) => {
      const a = (q / n) * Math.PI * 2;
      let r = radius[i] * (1 + 0.24 * k * gestureAt(g, q / n + at).y);
      if (clip)
        for (const border of borders[i]) {
          const toward = Math.cos(a - border.angle);
          if (toward > 0.05) r = Math.min(r, border.at / toward);
        }
      r = Math.max(2, r * scale);
      return { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
    });
  };
  // Growth rings, one for every few days. Colonies never overlap, so nesting the rims is all it takes.
  const flesh = colonies.flatMap((_, i) => {
    const r = radius[i];
    const at = r > 58 ? [0.8, 0.5] : r > 30 ? [0.68] : [];
    return [rim(i, 1, true), ...at.flatMap((f) => [rim(i, f, true).reverse(), rim(i, f - 5.5 / r, true)])];
  });
  const cleared = colonies.map((_, i) => rim(i, 0.94, false)).map((c) => ({ c, box: bbox([c])! }));
  const outside = hair.flatMap((bundle) => {
    const at = bbox(bundle);
    if (!at) return [];
    const near = cleared.filter(({ box: z }) => z.minX < at.maxX && z.maxX > at.minX && z.minY < at.maxY && z.maxY > at.minY);
    return subtract(bundle, near.map(({ c }) => c)).filter((c) => signedArea(c) > 0 || signedArea(c) < -90);
  });
  return { ink: [...outside, ...flesh], core, bearing: 34 };
};

export const SPECIES: Record<SpeciesId, Species> = { thorn, tangle, gouge, eclipse, shard, glitch, signal, echo, melt, fur, web, swarm, benday, mold };
