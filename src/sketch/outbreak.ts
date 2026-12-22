import { type Vec, clamp, dist } from '../geometry/vec';
import { rng } from '../glyphs/build';
import { type Spot } from '../feral/colony';
import type { Gesture } from '../feral/genome';
import { type Culture, cultivate } from './culture';

/** A rectangle, or the circle that fits in it. Pad units, so the mold is as big as in the dish. */
export interface Shape {
  x: number;
  y: number;
  w: number;
  h: number;
  round?: boolean;
}

/** Something on the page that mold grows from the edge of. */
export interface Host {
  id: number;
  shape: Shape;
  /** How far over the edge the mold may creep inward. */
  inset: number;
  patches: number;
  /** 1 is as big as it gets on a card. */
  size: number;
  /** The first patch wakes up at this feral setting (0..1), the last one at `to`. Past 1 it never does. */
  from: number;
  to: number;
}

export interface Patch {
  /** The feral setting at which it starts to grow. */
  at: number;
  culture: Culture;
}

/** Days it takes a patch to grow, after a head start for its colonies. */
const DAYS = 11;
const HEAD_START = 2;
/** Half a thread, and a little air. */
const AIR = 8;
/** How far a rim strays past its radius, at most. */
const WAVE = 1.2;

/** Distance from the edge of a shape, negative inside. */
export function gapTo({ x, y, w, h, round }: Shape, p: Vec): number {
  const dx = Math.abs(p.x - (x + w / 2));
  const dy = Math.abs(p.y - (y + h / 2));
  if (round) return Math.hypot(dx, dy) - Math.min(w, h) / 2;
  const ox = dx - w / 2;
  const oy = dy - h / 2;
  return Math.hypot(Math.max(ox, 0), Math.max(oy, 0)) + Math.min(Math.max(ox, oy), 0);
}

const shrink = (s: Shape, by: number): Shape => ({ ...s, x: s.x + by, y: s.y + by, w: s.w - 2 * by, h: s.h - 2 * by });
const around = ({ w, h, round }: Shape) => (round ? Math.PI * Math.min(w, h) : 2 * (w + h));

/** A point on the edge, `s` units clockwise from the top left (or from three o'clock), and the way out. */
function edge(shape: Shape, s: number): { p: Vec; out: Vec } {
  const { x, y, w, h, round } = shape;
  const total = around(shape);
  let t = ((s % total) + total) % total;
  if (round) {
    const r = Math.min(w, h) / 2;
    const out = { x: Math.cos(t / r), y: Math.sin(t / r) };
    return { p: { x: x + w / 2 + out.x * r, y: y + h / 2 + out.y * r }, out };
  }
  if (t < w) return { p: { x: x + t, y }, out: { x: 0, y: -1 } };
  if ((t -= w) < h) return { p: { x: x + w, y: y + t }, out: { x: 1, y: 0 } };
  if ((t -= h) < w) return { p: { x: x + w - t, y: y + h }, out: { x: 0, y: 1 } };
  return { p: { x, y: y + h - (t - w) }, out: { x: -1, y: 0 } };
}

/**
 * Mold that got out of the dish. It settles on the edges of the hosts, in their corners if it can,
 * and creeps from there. It never enters a `clean` shape, the inside of a host, or anything beyond `page`.
 */
export function outbreak(hosts: Host[], clean: Shape[], page: Shape, hand: Gesture, seed: number): Patch[] {
  const walls = [...clean, ...hosts.map((h) => shrink(h.shape, h.inset))];
  const settled: Spot[] = [];
  const patches: Patch[] = [];
  for (const { id, shape, inset, patches: n, size: usual, from, to } of hosts) {
    const rand = rng((seed ^ Math.imul(id + 1, 0x9e3779b1)) >>> 0);
    const total = around(shape);
    const first = rand();
    for (let k = 0; k < n; k++) {
      // Most patches wake up late, and those are the big ones.
      const rank = ((k + rand()) / n) ** 0.7;
      const at = from + (to - from) * rank;
      const size = usual * (0.7 + 0.8 * rank);
      const corner = [0, shape.w, shape.w + shape.h, 2 * shape.w + shape.h][Math.floor(rand() * 4)];
      // Around a circle, every next patch lands a golden angle further, so they spread out.
      const start = shape.round
        ? total * (first + k * 0.618)
        : rand() < 0.25
          ? total * rand()
          : corner + (rand() - 0.5) * 0.4 * Math.min(shape.w, shape.h);
      if (at >= 1) continue;

      const reach = 130 * size;
      const origin = edge(shape, start).p;
      const near = walls.filter((s) => gapTo(s, origin) < reach * 2.5);
      const room = (p: Vec) => near.reduce((r, s) => Math.min(r, gapTo(s, p)), -gapTo(page, p));

      const spots: Spot[] = [];
      for (let q = 0; q < 4 + 14 * size; q++) {
        const e = edge(shape, start + (q ? (rand() - rand()) * reach * 0.9 : 0));
        const wish = q ? 9 + 30 * size * rand() ** 2 : 26 + 28 * size * rand();
        // A big colony bulges outward. Where there is no room for that, it stays small and sits on the edge.
        const at = (off: number) => ({ x: e.p.x + e.out.x * off, y: e.p.y + e.out.y * off });
        const bulge = at(Math.max(16 * size * rand(), WAVE * wish + 2 - inset));
        const p = room(bulge) > WAVE * wish ? bulge : at(0);
        const r = Math.min(wish, (room(p) - 2) / WAVE);
        if (r > 7 && settled.every((s) => dist(s.p, p) > (s.r + r) * 0.8 + 3)) {
          const spot = { p, r, at: rand() };
          spots.push(spot);
          settled.push(spot);
        }
      }
      if (!spots.length) continue;

      const food: Vec[] = [];
      for (let q = 0; q < 90 * size; q++) {
        const e = edge(shape, start + (rand() - rand()) * reach);
        const far = rand() < 0.3 ? -inset * rand() : 8 + reach * rand() ** 1.7;
        const crumb = { x: e.p.x + e.out.x * far, y: e.p.y + e.out.y * far };
        if (room(crumb) > AIR) food.push(crumb);
      }
      const culture = cultivate(spots, food, hand, rand, DAYS, (p) => room(p) > AIR);
      // Out here the colonies get a head start, or their first threads would lie about in loose pieces.
      for (const c of culture.colonies) c.late = 0;
      for (const days of [culture.rounds, culture.heads]) days.unshift(...Array.from({ length: HEAD_START }, () => []));
      patches.push({ at: clamp(at, 0, 1), culture });
    }
  }
  return patches;
}
