import { type Polyline, clamp, densify, bbox } from '../geometry/vec';
import { applyTiltLift, rng, styledStrokes } from '../glyphs/build';
import { FONT, type StyleParams } from '../glyphs/style';
import { strokesToOutline } from '../render/outline';
import { type Genome, sampleField, spreadAt } from './genome';
import { finish } from './shapes';
import type { SpeciesId } from './catalog';
import { SPECIES, type Body } from './species';

export interface Mutant {
  advance: number;
  contours: Polyline[];
  strokes: Polyline[];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Push the family's proportions far past what a type designer would sign off on. */
export function feralStyle(style: StyleParams, genome: Genome, k: number): StyleParams {
  const wide = clamp(Math.pow(genome.aspect / 0.85, 0.75), 0.5, 1.9);
  return {
    ...style,
    widthFactor: clamp(lerp(style.widthFactor, wide, k), 0.5, 1.9),
    xHeight: Math.round(clamp(style.xHeight + (style.xHeight - 490) * 1.4 * k, 400, 610)),
    slant: clamp(style.slant * (1 + 0.7 * k), -26, 26),
    waist: clamp(0.5 + (style.waist - 0.5) * (1 + 3.5 * k), 0.24, 0.76),
    terminal: 'plain',
  };
}

/**
 * Reshape centerlines by the drawing. First a cartogram: parts of the letter where the scribble was
 * dense swell, empty parts shrink. Then a magnet: strokes lean along the nearest ink.
 */
export function bend(strokes: Polyline[], genome: Genome, k: number, pull = 1): Polyline[] {
  const box = bbox(strokes);
  if (!box || k <= 0) return strokes;
  const w = Math.max(1, box.maxX - box.minX);
  const H = FONT.capHeight;
  return strokes.map((s) =>
    densify(s, 22).map((p) => {
      const u = (p.x - box.minX) / w;
      const v = p.y / H;
      const f = sampleField(genome.field, u, (p.y + 210) / 950);
      const x = box.minX + w * lerp(u, spreadAt(genome.spread.x, u), 0.75 * k);
      const y = v > 0 && v < 1 ? H * lerp(v, spreadAt(genome.spread.y, v), 0.6 * k) : p.y;
      return { x: x + f.x * 95 * k * pull, y: y + f.y * 80 * k * pull };
    }),
  );
}

/**
 * Grow one letter. `variant` 0 is the letter itself; higher numbers are alternates, which share
 * its advance width but nothing else (in mold they share the colony too, at another age). `drawn` replaces the skeleton with the user's own strokes,
 * which are inked by the species but never bent out of shape. `rabid` (0..1) makes letters jump out
 * of line and out of scale.
 */
export function mutate(
  char: string,
  style: StyleParams,
  genome: Genome,
  species: SpeciesId,
  k: number,
  seed: number,
  variant = 0,
  drawn?: Polyline[],
  rabid = 0,
): Mutant {
  // The takes of a culture are one and the same colony on different days, so nothing but its age may differ.
  const age = [0.5, 1, 0][variant % 3];
  const take = species === 'mold' ? 0 : variant;
  const letterSeed = (seed ^ Math.imul(char.codePointAt(0)! + 7 + take * 131, 0x9e3779b1)) >>> 0;
  const rand = rng(letterSeed);
  const pull = (take ? lerp(-0.7, 1.4, rand()) : 1) * (1 + 0.6 * rabid);
  const tilt = (rand() - 0.5) * (take ? 13 : 6) * k * (1 + 1.6 * rabid);
  const lift = (rand() - 0.5) * (take ? 60 : 24) * k * (1 + 1.6 * rabid);
  // One size for all takes of a letter, or they could not share an advance width.
  const size = 1 + rabid * (rng(seed ^ Math.imul(char.codePointAt(0)! + 3, 0xc2b2ae35))() - 0.4) * 0.7;
  const straight = (o: Partial<StyleParams>) =>
    drawn ?? (char === ' ' ? [] : styledStrokes(char, { ...style, ...o }).strokes.map((s) => s.map((p) => ({ x: p.x * size, y: p.y * size }))));
  const bones = (o: Partial<StyleParams> = {}) => applyTiltLift(drawn ?? bend(straight(o), genome, k, pull), tilt, lift);
  const body: Body = {
    char,
    k,
    weight: style.weight,
    genome,
    rand,
    age,
    bones,
    fat: (weight, nibShape = style.nibShape) =>
      strokesToOutline(bones({ weight }), { weight, contrast: clamp(style.contrast * 0.5, 0, 0.4), nibAngle: style.nibAngle, nibShape }),
    frame: (weight) => {
      const b = bbox(straight({ weight: Math.min(weight, 260) }));
      return b ? { min: b.minX - weight / 2, max: b.maxX + weight / 2 } : { min: 0, max: 240 };
    },
  };
  const { ink, core, bearing, tolerance } = SPECIES[species](body);
  const dx = bearing - core.min;
  const shift = (pls: Polyline[]) => pls.map((pl) => pl.map((p) => ({ x: p.x + dx, y: p.y })));
  return { advance: Math.round(core.max - core.min + 2 * bearing), contours: shift(finish(ink, tolerance)), strokes: shift(bones()) };
}
