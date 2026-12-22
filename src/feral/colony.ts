import { type Polyline, type Vec, clamp, dist } from '../geometry/vec';

/** One cell of a colony. Cells are listed in the order they grew, so parents always come first. */
export interface Cell {
  p: Vec;
  /** Index of the cell it grew from, -1 for a spore. */
  parent: number;
  /** The round it was born in; spores are 0. */
  born: number;
}

export interface Climate {
  /** Length of one cell. */
  step: number;
  /** How far a cell can smell food. */
  reach: number;
  /** Food this close to a cell is eaten. At least half a step, or cells would leap over it for ever. */
  eat: number;
  rounds: number;
  /** Turns the direction of growth by this many radians, so threads wander on their way to food. */
  drift?: (cell: Cell, index: number) => number;
  /** Where threads may go. Without it, everywhere. */
  open?: (p: Vec) => boolean;
}

/**
 * Space colonization (Runions et al.): every crumb of food pulls at the nearest cell, cells that are
 * pulled grow one step toward the average pull, and eaten food stops pulling. Threads fork where
 * food lies on two sides and stop where another colony has been before them.
 */
export function colonize(food: readonly Vec[], spores: readonly Vec[], { step, reach, eat, rounds, drift, open }: Climate): Cell[] {
  const cells: Cell[] = [];
  const alive = food.map(() => true);
  const nearest = new Int32Array(food.length).fill(-1);
  /** Squared distance to that cell. */
  const gap = new Float64Array(food.length).fill(reach * reach);

  const key = (x: number, y: number) => x * 65536 + y;
  const at = (v: number) => Math.floor(v / reach);
  const grid = new Map<number, number[]>();
  food.forEach((f, i) => {
    const k = key(at(f.x), at(f.y));
    const cell = grid.get(k);
    if (cell) cell.push(i);
    else grid.set(k, [i]);
  });

  /** Adds a cell, unless it is not allowed there or would not come any closer to any food. */
  const settle = (cell: Cell): boolean => {
    if (open && cell.parent >= 0 && !open(cell.p)) return false;
    const index = cells.length;
    let useful = false;
    for (let gx = -1; gx <= 1; gx++)
      for (let gy = -1; gy <= 1; gy++)
        for (const i of grid.get(key(at(cell.p.x) + gx, at(cell.p.y) + gy)) ?? []) {
          if (!alive[i]) continue;
          const d = (food[i].x - cell.p.x) ** 2 + (food[i].y - cell.p.y) ** 2;
          if (d >= gap[i]) continue;
          useful = true;
          gap[i] = d;
          nearest[i] = index;
          if (d < eat * eat) alive[i] = false;
        }
    if (useful || cell.parent < 0) cells.push(cell);
    return useful;
  };
  for (const p of spores) settle({ p, parent: -1, born: 0 });

  for (let born = 1; born <= rounds; born++) {
    const pull = new Map<number, { x: number; y: number; closest: number }>();
    food.forEach((f, i) => {
      if (!alive[i] || nearest[i] < 0) return;
      const n = nearest[i];
      const sum = pull.get(n) ?? { x: 0, y: 0, closest: i };
      const d = Math.sqrt(gap[i]) || 1;
      sum.x += (f.x - cells[n].p.x) / d;
      sum.y += (f.y - cells[n].p.y) / d;
      if (gap[i] < gap[sum.closest]) sum.closest = i;
      pull.set(n, sum);
    });
    if (!pull.size) break;
    for (const [parent, { x, y, closest }] of pull) {
      const { p } = cells[parent];
      const grow = (a: number) => settle({ p: { x: p.x + Math.cos(a) * step, y: p.y + Math.sin(a) * step }, parent, born });
      // Pulled from all sides at once and getting nowhere: go straight for the closest crumb.
      if (!grow(Math.atan2(y, x) + (drift?.(cells[parent], parent) ?? 0))) grow(Math.atan2(food[closest].y - p.y, food[closest].x - p.x));
    }
  }
  return cells;
}

/**
 * The colony as lines to ink: the longest thread first, each next one from its tip back to where it
 * forked off. Forks are included, so the pieces stay connected.
 */
export function threads(cells: readonly Cell[]): number[][] {
  const depth = new Int32Array(cells.length);
  const heir = new Int32Array(cells.length).fill(-1);
  for (let i = cells.length - 1; i >= 0; i--) {
    const { parent } = cells[i];
    if (parent < 0 || depth[parent] > depth[i]) continue;
    depth[parent] = depth[i] + 1;
    heir[parent] = i;
  }
  const out: number[][] = [];
  cells.forEach((c, i) => {
    if (c.parent >= 0 && heir[c.parent] === i) return;
    const line = c.parent >= 0 ? [c.parent] : [];
    for (let at = i; at >= 0; at = heir[at]) line.push(at);
    if (line.length > 1) out.push(line);
  });
  return out.sort((a, b) => b.length - a.length);
}

export interface Spot {
  p: Vec;
  r: number;
  /** Where along the wave its rim starts, 0..1. */
  at: number;
}

/**
 * Outlines for colonies that crowd each other. The rim follows `wave`, a loop over 0..1 that says how
 * far it strays as a share of the radius. Where two colonies meet, neither gives way: both stop at a
 * straight border with a `gap` between them. `scale` shrinks an outline toward its center, for growth
 * rings; `clip` off gives the outline the colony would have had to itself.
 */
export function territories(spots: readonly Spot[], wave: (t: number) => number, gap = 7) {
  const borders = spots.map(({ p, r }, i) =>
    spots.flatMap((o, j) => {
      const d = dist(o.p, p);
      const both = r + o.r;
      return j === i || d > both * 1.35 ? [] : [{ angle: Math.atan2(o.p.y - p.y, o.p.x - p.x), at: (d * r) / both - gap / 2 }];
    }),
  );
  return (i: number, scale = 1, clip = true): Polyline => {
    const { p, r: radius, at } = spots[i];
    const n = clamp(Math.round(radius * scale * 0.8), 9, 44);
    return Array.from({ length: n }, (_, q) => {
      const a = (q / n) * Math.PI * 2;
      let r = radius * (1 + wave(q / n + at));
      if (clip)
        for (const border of borders[i]) {
          const toward = Math.cos(a - border.angle);
          if (toward > 0.05) r = Math.min(r, border.at / toward);
        }
      r = Math.max(2, r * scale);
      return { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
    });
  };
}
