import { describe, it, expect } from 'vitest';
import { ROUNDS, inoculate } from '../../src/sketch/culture';
import { PRESETS, SCRIBBLES } from '../../src/sketch/presets';
import { DISH } from '../../src/sketch/pad';
import { anchor, emptyDoc } from '../../src/sketch/model';
import { type Vec, dist } from '../../src/geometry/vec';

const middle = { x: DISH.center, y: DISH.center };
const line = (a: Vec, b: Vec) => ({ paths: [{ id: 'a', closed: false, anchors: [anchor(a.x, a.y), anchor(b.x, b.y)] }] });

describe('culture', () => {
  it('needs something to grow from', () => {
    expect(inoculate(emptyDoc())).toBeNull();
    expect(inoculate({ paths: [{ id: 'dot', closed: false, anchors: [anchor(500, 500)] }] })).toBeNull();
  });

  it.each([...SCRIBBLES, ...PRESETS].map((p) => [p.id, p.doc] as const))('grows from %s, and stays on the agar', (_, doc) => {
    const c = inoculate(doc)!;
    expect(c.colonies.length).toBeGreaterThan(5);
    expect(c.rounds).toHaveLength(ROUNDS);
    expect(c.rounds[0].length).toBeGreaterThan(0);
    for (const p of [...c.colonies.flatMap((x) => x.outlines.flat()), ...c.rounds.flat(2), ...c.heads.flat()]) {
      expect(Number.isFinite(p.x + p.y)).toBe(true);
      expect(dist(p, middle)).toBeLessThan(DISH.wall);
    }
    for (const { late, kind } of c.colonies) {
      expect(late).toBeGreaterThanOrEqual(0);
      expect(late).toBeLessThan(1);
      expect([0, 1, 2, 3]).toContain(kind);
    }
  });

  it('does not freeze the page when the drawing gets big', () => {
    const stroke = (k: number) => ({
      id: `s${k}`,
      closed: false,
      anchors: Array.from({ length: 30 }, (_, i) => anchor(120 + 26 * i, 200 + 2 * k + 40 * Math.sin(i * 0.9 + k))),
    });
    const big = { paths: Array.from({ length: 300 }, (_, k) => stroke(k)) };
    const start = performance.now();
    expect(inoculate(big)!.colonies.length).toBeGreaterThan(20);
    // Takes about 50 ms. It was many seconds when every point was compared with every other one.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('is the same every time for the same drawing', () => {
    expect(inoculate(SCRIBBLES[0].doc)).toEqual(inoculate(SCRIBBLES[0].doc));
  });

  it('leaves whatever was spilled over the rim clean', () => {
    const spilled = inoculate(line({ x: 500, y: 500 }, { x: 1400, y: 500 }))!;
    for (const { p } of spilled.colonies) expect(dist(p, middle)).toBeLessThan(DISH.agar);
    expect(inoculate(line({ x: 1200, y: 0 }, { x: 1300, y: 900 }))).toBeNull();
  });
});
