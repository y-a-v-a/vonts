import { type Polyline, type Vec, bbox, clamp, dist } from '../geometry/vec';
import { rng } from '../glyphs/build';
import { type Spot, colonize, territories } from '../feral/colony';
import { type Gesture, type InkLine, gestureAt, gestureOf, longestOf, resample, span, sporesOf, thin } from '../feral/genome';
import { docSeed } from '../style/features';
import { type SketchDoc, pathToInk } from './model';
import { DISH } from './pad';

/** Mold, ready to be drawn. In pad units. */
export interface Culture {
  colonies: Colony[];
  /** Threads by the round they grew in, as steps from one cell to the next. */
  rounds: [Vec, Vec][][];
  /** Loose heads of spores, by the round they ripen in. */
  heads: Vec[][];
}

export interface Colony {
  p: Vec;
  /** The rim first, then growth rings inward. */
  outlines: Polyline[];
  /** 0..1: small colonies start later. */
  late: number;
  /** Which mold it is, 0..3. The first is by far the most common. */
  kind: number;
}

export const ROUNDS = 24;

/** This runs on the main thread after every edit, so a big drawing is sampled more coarsely instead of taking longer. */
const SAMPLES = 800;

const inDish = (p: Vec, margin: number) => Math.hypot(p.x - DISH.center, p.y - DISH.center) < DISH.agar - margin;

const inkOf = (doc: SketchDoc): InkLine[] =>
  doc.paths
    .filter((p) => p.anchors.length > 1)
    .map((p) => pathToInk(p, 5))
    .filter((l) => span(l.pts) > 1);

/** The gesture behind a drawing. It shapes the rims and bends the threads of whatever grows from it. */
export function handOf(doc: SketchDoc, lines = inkOf(doc)): Gesture | null {
  if (!lines.length) return null;
  const longest = longestOf(lines);
  return gestureOf({ ...longest, pts: longest.pts.map((p) => ({ x: p.x, y: -p.y })) });
}

/** What grows in the dish while the pen rests: the drawing as a streak on a plate. Null when there is nothing on the agar to grow from. */
export function inoculate(doc: SketchDoc): Culture | null {
  const lines = inkOf(doc);
  const hand = handOf(doc, lines);
  if (!hand) return null;
  const box = bbox(lines.map((l) => l.pts))!;
  const rand = rng(docSeed(doc));
  const total = lines.reduce((s, l) => s + span(l.pts), 0);

  // The biggest colonies start where the hand lingered, smaller ones along the rest of the line.
  const across = Math.max(box.maxX - box.minX, box.maxY - box.minY, 80);
  const spots: Spot[] = [];
  const land = (p: Vec, r: number, room: number) => {
    if (spots.length < 34 && inDish(p, r * 1.1) && spots.every((s) => dist(s.p, p) > room)) spots.push({ p, r, at: rand() });
  };
  const small = lines.map((l) => ({ ...l, pts: l.pts.map((p) => ({ x: (p.x - box.minX) / across, y: (p.y - box.minY) / across })) }));
  for (const { p, size } of sporesOf(small, SAMPLES)) land({ x: box.minX + p.x * across, y: box.minY + p.y * across }, 22 + 44 * size * rand() ** 0.5, 74);
  const walk = thin(lines.flatMap((l) => resample(l, Math.max(2, Math.round((span(l.pts) / total) * clamp(total / 11, 40, 620)))).pts), SAMPLES);
  for (const p of walk) land(p, 13 + 22 * rand() ** 2, 58 + 70 * rand());
  if (!spots.length) return null;

  // Threads only feed on agar: whatever was drawn over the rim stays clean.
  const food: Vec[] = [];
  for (const p of walk)
    for (let q = 0; q < 3; q++) {
      const a = rand() * Math.PI * 2;
      const far = 14 + 96 * rand() ** 1.7;
      const crumb = { x: p.x + Math.cos(a) * far, y: p.y + Math.sin(a) * far };
      if (inDish(crumb, 10)) food.push(crumb);
    }
  return cultivate(spots, food, hand, rand, ROUNDS);
}

/** Every spot swells into a colony and sends out threads that look for the food. */
export function cultivate(spots: Spot[], food: Vec[], hand: Gesture, rand: () => number, days: number, open?: (p: Vec) => boolean): Culture {
  const cells = colonize(food, spots.map((s) => s.p), {
    step: 11,
    reach: 80,
    eat: 12,
    rounds: days,
    open,
    drift: (c, i) => gestureAt(hand, c.born / 24 + (i % 5) / 5).y * 0.6,
  });
  const rounds: Culture['rounds'] = Array.from({ length: days }, () => []);
  const heads: Vec[][] = Array.from({ length: days }, () => []);
  const fed = new Set(cells.map((c) => c.parent));
  cells.forEach((c, i) => {
    if (c.parent < 0) return;
    rounds[c.born - 1].push([cells[c.parent].p, c.p]);
    if (!fed.has(i) && rand() < 0.45) heads[Math.min(days - 1, c.born + 5)].push(c.p);
  });

  const rim = territories(spots, (t) => 0.2 * gestureAt(hand, t).y, 6);
  const colonies = spots.map(({ p, r }, i): Colony => {
    const kind = i === 0 || rand() < 0.5 ? 0 : 1 + Math.floor(rand() * 3);
    return { p, kind, late: clamp(1 - r / 66, 0, 1) * 0.6, outlines: [1, ...(r > 24 ? [0.68] : []), ...(r > 40 ? [0.36] : [])].map((f) => rim(i, f)) };
  });
  return { colonies, rounds, heads };
}
