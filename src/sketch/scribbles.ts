import { rng } from '../glyphs/build';
import { fitFreehand, type Sample } from './freehand';
import type { SketchDoc } from './model';

/**
 * Example scribbles. Each one is a small simulation of a hand: a path over time that goes
 * through the same freehand fitter as real pointer input.
 */
type Hand = (t: number) => [number, number];

/** Sample a hand movement at ~8 ms intervals with a slight tremor. */
function trail(hand: Hand, ms: number, seed: number, tremor = 1.5): Sample[] {
  const rand = rng(seed);
  const n = Math.round(ms / 8);
  return Array.from({ length: n + 1 }, (_, i) => {
    const [x, y] = hand(i / n);
    return { x: x + (rand() - 0.5) * tremor, y: y + (rand() - 0.5) * tremor, t: i * 8 };
  });
}

const doc = (...strokes: Sample[][]): SketchDoc => ({
  paths: strokes.map((s, i) => ({ id: `s${i}`, closed: false, anchors: fitFreehand(s) })),
});

const TAU = Math.PI * 2;

/** Straight dashes from point to point with eased speed, like an angry hand. */
const jab =
  (pts: [number, number][]): Hand =>
  (t) => {
    const u = Math.min(pts.length - 1.0001, t * (pts.length - 1));
    const i = Math.floor(u);
    const f = u - i;
    const e = f * f * (3 - 2 * f);
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * e, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * e];
  };

export const rage = (): SketchDoc =>
  doc(
    trail(
      jab([
        [180, 640], [330, 230], [300, 700], [470, 190], [420, 760], [600, 260], [540, 720], [760, 200], [660, 780], [850, 330], [240, 560], [830, 600],
      ]),
      1500,
      3,
      5,
    ),
  );

export const spiral = (): SketchDoc =>
  doc(trail((t) => [500 + 290 * t * Math.cos(t * TAU * 3.6), 480 + 290 * t * Math.sin(t * TAU * 3.6)], 2200, 5));

export const curls = (): SketchDoc =>
  doc(trail((t) => [150 + 640 * t - 95 * Math.sin(t * TAU * 5), 500 - 170 * Math.cos(t * TAU * 5) * (0.6 + 0.5 * t)], 2200, 7));

export const nest = (): SketchDoc =>
  doc(
    trail(
      (t) => [
        500 + 300 * Math.sin(t * TAU * 5.13 + 0.4) * (0.7 + 0.3 * Math.sin(t * TAU * 1.7)),
        490 + 250 * Math.sin(t * TAU * 6.31) * (0.75 + 0.25 * Math.cos(t * TAU * 2.3)),
      ],
      3200,
      11,
      4,
    ),
  );

export const claws = (): SketchDoc =>
  doc(
    trail((t) => [260 + 150 * t + 60 * Math.sin(t * 2.4), 200 + 560 * t * t], 420, 13),
    trail((t) => [430 + 140 * t + 60 * Math.sin(t * 2.4), 170 + 620 * t * t], 400, 14),
    trail((t) => [600 + 130 * t + 60 * Math.sin(t * 2.4), 200 + 540 * t * t], 380, 15),
  );

export const pulse = (): SketchDoc =>
  doc(
    trail(
      jab([
        [100, 500], [300, 500], [340, 440], [380, 520], [430, 180], [500, 800], [550, 470], [600, 530], [640, 500], [900, 500],
      ]),
      1300,
      17,
      2,
    ),
  );

export const swell = (): SketchDoc =>
  doc(trail((t) => [110 + 780 * t, 500 + 190 * Math.sin(t * TAU * 1.5) * (0.35 + 0.8 * t)], 1500, 19));

/** How a microbiologist streaks a dish: rub, turn the dish, rub again through the end of the last streak. */
export const streak = (): SketchDoc => {
  const rub = (x: number, y: number, dx: number, dy: number, wide: number, times: number): Hand => {
    const l = Math.hypot(dx, dy);
    return (t) => {
      const s = Math.sin(t * TAU * times) * wide * (0.75 + 0.25 * Math.sin(t * 9));
      return [x + dx * t - (dy / l) * s, y + dy * t + (dx / l) * s];
    };
  };
  return doc(
    trail(rub(200, 270, 470, -30, 95, 5), 1500, 41, 3),
    trail(rub(720, 190, 40, 420, 120, 4), 1300, 42, 3),
    trail(rub(760, 700, -400, 50, 90, 3), 1100, 43, 3),
    trail(rub(300, 720, 130, -280, 80, 2), 900, 44, 3),
  );
};

export const hail = (): SketchDoc => {
  const rand = rng(23);
  return doc(
    ...Array.from({ length: 13 }, (_, i) => {
      const x = 220 + (i % 5) * 135 + rand() * 60;
      const y = 250 + Math.floor(i / 5) * 190 + rand() * 60;
      const a = -0.9 + rand() * 0.7;
      const l = 60 + rand() * 90;
      return trail((t) => [x + Math.cos(a) * l * t, y + Math.sin(a) * l * t + 14 * Math.sin(t * 3)], 130, 30 + i);
    }),
  );
};
