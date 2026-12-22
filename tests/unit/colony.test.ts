import { describe, it, expect } from 'vitest';
import { colonize, threads, type Climate } from '../../src/feral/colony';
import { rng } from '../../src/glyphs/build';
import { type Vec, dist } from '../../src/geometry/vec';

const climate: Climate = { step: 10, reach: 70, eat: 11, rounds: 60 };
const dish = (n: number, size: number, seed = 1): Vec[] => {
  const rand = rng(seed);
  return Array.from({ length: n }, () => ({ x: rand() * size, y: rand() * size }));
};

describe('colony', () => {
  const food = dish(400, 300);
  const cells = colonize(food, [{ x: 150, y: 150 }], climate);

  it('grows one step at a time from cells that were there before', () => {
    expect(cells.length).toBeGreaterThan(100);
    cells.forEach((c, i) => {
      if (c.parent < 0) return;
      expect(c.parent).toBeLessThan(i);
      expect(c.born).toBeGreaterThan(cells[c.parent].born);
      expect(dist(c.p, cells[c.parent].p)).toBeCloseTo(climate.step);
    });
  });

  it('finds nearly all the food, however thinly it is spread', () => {
    const missed = food.filter((f) => cells.every((c) => dist(c.p, f) > climate.eat));
    expect(missed.length).toBeLessThan(food.length * 0.05);
  });

  it('never grows toward food it cannot smell', () => {
    expect(colonize([{ x: 500, y: 0 }], [{ x: 0, y: 0 }], climate)).toHaveLength(1);
    expect(colonize(food, [], climate)).toEqual([]);
  });

  it('forks when food lies on two sides', () => {
    const fork = colonize([{ x: 50, y: 30 }, { x: 50, y: -30 }], [{ x: 0, y: 0 }], climate);
    const children = new Map<number, number>();
    for (const c of fork) children.set(c.parent, (children.get(c.parent) ?? 0) + 1);
    children.delete(-1);
    expect(Math.max(...children.values())).toBe(2);
  });

  it('does not get stuck between two equally tempting crumbs', () => {
    const torn = colonize([{ x: -40, y: 0 }, { x: 40, y: 0 }], [{ x: 0, y: 0 }], { ...climate, rounds: 5000 });
    expect(torn.length).toBeLessThan(20);
    for (const x of [-40, 40]) expect(torn.some((c) => dist(c.p, { x, y: 0 }) < climate.eat)).toBe(true);
  });

  it('a younger colony is the start of the older one', () => {
    const young = colonize(food, [{ x: 150, y: 150 }], { ...climate, rounds: 6 });
    expect(young.length).toBeLessThan(cells.length);
    expect(cells.slice(0, young.length)).toEqual(young);
  });

  it('threads cover every cell once, longest first, and hang on to where they forked off', () => {
    const lines = threads(cells);
    const inked = new Set<number>();
    lines.forEach((l, i) => {
      if (i) expect(l.length).toBeLessThanOrEqual(lines[i - 1].length);
      if (i) expect(inked.has(l[0])).toBe(true);
      l.forEach((cell, q) => {
        if (!q) return;
        expect(cells[cell].parent).toBe(l[q - 1]);
        expect(inked.has(cell)).toBe(false);
        inked.add(cell);
      });
      inked.add(l[0]);
    });
    expect(inked.size).toBe(cells.length);
  });
});
