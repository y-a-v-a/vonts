import { describe, it, expect } from 'vitest';
import { type Host, type Shape, gapTo, outbreak } from '../../src/sketch/outbreak';
import { handOf } from '../../src/sketch/culture';
import { SCRIBBLES } from '../../src/sketch/presets';
import { emptyDoc } from '../../src/sketch/model';

const hand = handOf(SCRIBBLES[2].doc)!;
const page: Shape = { x: 0, y: 0, w: 2000, h: 1500 };
const card = (id: number, x: number, y: number, more: Partial<Host> = {}): Host => ({
  id,
  shape: { x, y, w: 300, h: 200 },
  inset: 15,
  patches: 3,
  size: 1,
  from: 0.5,
  to: 0.95,
  ...more,
});
const plate = card(9, 0, 0, { shape: { x: 900, y: 200, w: 900, h: 900, round: true }, inset: 40, patches: 8, size: 1.4 });
const hosts = [card(1, 20, 100), card(2, 340, 100), card(3, 20, 320), card(4, 340, 320), plate];
const sign: Shape = { x: 100, y: 540, w: 700, h: 60 };

describe('gapTo', () => {
  it('measures to the edge of a box, negative inside', () => {
    const box = { x: 10, y: 10, w: 100, h: 50 };
    expect(gapTo(box, { x: 130, y: 30 })).toBeCloseTo(20);
    expect(gapTo(box, { x: 113, y: 64 })).toBeCloseTo(5);
    expect(gapTo(box, { x: 60, y: 20 })).toBeCloseTo(-10);
  });
  it('measures to the edge of a circle', () => {
    const disc = { x: 0, y: 0, w: 100, h: 100, round: true };
    expect(gapTo(disc, { x: 50, y: 50 })).toBeCloseTo(-50);
    expect(gapTo(disc, { x: 130, y: 50 })).toBeCloseTo(30);
  });
});

describe('outbreak', () => {
  const patches = outbreak(hosts, [sign], page, hand, 7);

  it('needs a drawing to spread from', () => {
    expect(handOf(emptyDoc())).toBeNull();
  });

  it('grows on the edges, and never over what has to stay clean', () => {
    expect(patches.length).toBeGreaterThan(12);
    const insides = hosts.map(({ shape: s, inset: i }) => ({ ...s, x: s.x + i, y: s.y + i, w: s.w - 2 * i, h: s.h - 2 * i }));
    for (const { culture } of patches) {
      expect(culture.colonies.length).toBeGreaterThan(0);
      for (const p of [...culture.colonies.flatMap((c) => c.outlines.flat()), ...culture.rounds.flat(2), ...culture.heads.flat()]) {
        for (const s of [sign, ...insides]) expect(gapTo(s, p)).toBeGreaterThan(0);
        expect(gapTo(page, p)).toBeLessThan(0);
      }
    }
  });

  it('wakes up patch by patch, and leaves out the ones that never would', () => {
    for (const { at } of patches) {
      expect(at).toBeGreaterThanOrEqual(0.5);
      expect(at).toBeLessThan(1);
    }
    expect(patches.some((p) => p.at < 0.7)).toBe(true);
    expect(patches.some((p) => p.at > 0.85)).toBe(true);
    expect(outbreak([card(1, 500, 500, { from: 1.1, to: 1.5 })], [], page, hand, 7)).toEqual([]);
  });

  it('lets the colonies settle before they send out threads', () => {
    for (const { culture } of patches) {
      expect(culture.colonies.every((c) => c.late === 0)).toBe(true);
      expect(culture.rounds.slice(0, 2)).toEqual([[], []]);
      expect(culture.heads).toHaveLength(culture.rounds.length);
    }
    expect(patches.every((p) => p.culture.rounds[2].length > 0)).toBe(true);
  });

  it('is the same every time for the same drawing, and different for another', () => {
    expect(outbreak(hosts, [sign], page, hand, 7)).toEqual(patches);
    expect(outbreak(hosts, [sign], page, hand, 8)).not.toEqual(patches);
  });

  it('does not change a card when something far away moves', () => {
    const alone = outbreak([hosts[0]], [], page, hand, 7);
    const company = outbreak([hosts[0], card(5, 1500, 1200)], [], page, hand, 7);
    expect(company.slice(0, alone.length)).toEqual(alone);
  });
});
