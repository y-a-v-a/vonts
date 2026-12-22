import { describe, it, expect } from 'vitest';
import { fitFreehand, smoothTrail, type Sample } from '../../src/sketch/freehand';
import { ToolController } from '../../src/sketch/tools';
import { emptyDoc, isSketchDoc, pathToInk, pathToPolyline } from '../../src/sketch/model';
import { SCRIBBLES } from '../../src/sketch/presets';
import { distToSegment, type Vec } from '../../src/geometry/vec';

const trail = (f: (t: number) => [number, number], n = 120, ms = 8): Sample[] =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: f(i / n)[0], y: f(i / n)[1], t: i * ms }));
const asPath = (anchors: ReturnType<typeof fitFreehand>) => ({ id: 'x', closed: false, anchors });
const distance = (p: Vec, line: Vec[]) => Math.min(...line.slice(1).map((q, i) => distToSegment(p, line[i], q)));

describe('freehand fitting', () => {
  it('follows the hand closely with few anchors', () => {
    const wave = trail((t) => [100 + 800 * t, 500 + 200 * Math.sin(t * 9)]);
    const anchors = fitFreehand(wave);
    expect(anchors.length).toBeLessThan(12);
    const line = pathToPolyline(asPath(anchors), 4);
    for (const s of wave) expect(distance(s, line)).toBeLessThan(8);
  });

  it('keeps sharp corners sharp', () => {
    const vee = trail((t) => (t < 0.5 ? [200 + 400 * t, 200 + 1000 * t] : [400 + 400 * (t - 0.5), 700 - 1000 * (t - 0.5)]));
    const line = pathToPolyline(asPath(fitFreehand(vee)), 4);
    expect(distance({ x: 400, y: 700 }, line)).toBeLessThan(9);
  });

  it('remembers speed as ink: slow is heavy, fast is light', () => {
    const rush = trail((t) => [100 + 800 * t * t * t, 500]);
    const { ink } = pathToInk(asPath(fitFreehand(rush)));
    expect(ink[0]).toBeGreaterThan(ink[ink.length - 1]);
  });

  it('draws sparse samples of a fast hand as a curve, not a polygon', () => {
    const lap = trail((t) => [500 + 300 * Math.cos(t * 6.28), 500 + 300 * Math.sin(t * 6.28)], 16);
    const { pts, ink } = smoothTrail(lap);
    expect(ink).toHaveLength(pts.length);
    expect(pts.length).toBeGreaterThan(150);
    const inner = pts.slice(20, -20); // the ends have only one neighbour to bend towards
    for (const p of inner) expect(Math.abs(Math.hypot(p.x - 500, p.y - 500) - 300)).toBeLessThan(2);
    expect(smoothTrail([]).pts).toEqual([]);
  });

  it('prefers stylus pressure when there is any', () => {
    const pressed = trail((t) => [100 + 800 * t, 500]).map((s, i) => ({ ...s, pressure: i / 120 }));
    const anchors = fitFreehand(pressed);
    expect(anchors[0].ink!).toBeLessThan(0.1);
    expect(anchors[anchors.length - 1].ink!).toBeGreaterThan(0.9);
  });

  it('a tap leaves nothing behind', () => {
    expect(fitFreehand([{ x: 5, y: 5, t: 0 }])).toEqual([]);
    expect(fitFreehand([])).toEqual([]);
  });

  it('example scribbles are valid documents with ink', () => {
    for (const p of SCRIBBLES) {
      expect(isSketchDoc(p.doc), p.id).toBe(true);
      expect(p.doc.paths.every((q) => q.anchors.every((a) => a.ink !== undefined)), p.id).toBe(true);
    }
  });
});

describe('scribble tool', () => {
  it('turns a drag into one fitted stroke and commits it once', () => {
    let commits = 0;
    const t = new ToolController(emptyDoc(), 14, { onCommit: () => commits++ });
    t.setTool('scribble');
    const pts = trail((u) => [200 + 500 * u, 500 + 100 * Math.sin(u * 7)], 40);
    t.pointerDown(pts[0], { trail: [pts[0]] });
    expect(t.isDragging).toBe(true);
    for (const p of pts.slice(1)) t.pointerMove(p, { trail: [p] });
    t.pointerUp(pts[40]);
    expect(t.isDragging).toBe(false);
    expect(t.doc.paths).toHaveLength(1);
    expect(t.doc.paths[0].closed).toBe(false);
    expect(commits).toBe(1);
  });

  it('ignores taps, and B selects it', () => {
    const t = new ToolController(emptyDoc());
    expect(t.key('b')).toBe(true);
    expect(t.tool).toBe('scribble');
    t.pointerDown({ x: 10, y: 10 });
    t.pointerUp({ x: 10, y: 10 });
    expect(t.doc.paths).toHaveLength(0);
  });
});
