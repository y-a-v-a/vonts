import type { SpeciesId } from '../src/feral/catalog';

/** One poster per species, in this order, and the preset scribble that its font grows from. */
export const FONTS = {
  thorn: 'claws',
  shard: 'rage',
  signal: 'swell',
  melt: 'hail',
  tangle: 'curls',
  eclipse: 'spiral',
  mold: 'streak',
} satisfies Partial<Record<SpeciesId, string>>;
export type Poster = keyof typeof FONTS;

export const WEIGHTS = [24, 50, 78, 110, 150] as const;
export type Weight = (typeof WEIGHTS)[number];
export const FERAL = 0.8;

/** Size of a poster, in CSS pixels. */
export const [W, H] = [1080, 1350];
