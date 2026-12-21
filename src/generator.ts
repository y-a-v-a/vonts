import { type Polyline, bbox, clamp, densify, dist } from './geometry/vec';
import { type SketchDoc, docToPolylines } from './sketch/model';
import { extractFeatures, featuresToStyle, docSeed, type SketchFeatures } from './style/features';
import type { StyleParams } from './glyphs/style';
import { CHARSET } from './glyphs/charset';
import { buildSkeleton } from './glyphs/build';
import { makeGlyph, sideBearing, type GlyphData } from './glyphs/glyph';
import { strokesToOutline } from './render/outline';
import type { Prediction } from './classifier/classifier';
import { applyTemperature, glyphStyle } from './style/temperature';
import { padToFont } from './sketch/pad';
import { type Genome, readGenome } from './feral/genome';
import { type Mutant, feralStyle, mutate } from './feral/mutate';
import { rankSpecies, speciesFor } from './feral/pick';
import { SPECIES_IDS, type SpeciesChoice, type SpeciesId } from './feral/catalog';

export { padToFont, PAD_BASELINE, PAD_GUIDES } from './sketch/pad';

export interface Classifier {
  classify(polylines: Polyline[], k?: number): Prediction[];
}

export interface GenerationResult {
  style: StyleParams;
  features: SketchFeatures;
  predictions: Prediction[];
  /** Character slot filled with the user's own drawing, if the classifier was confident. */
  anchor: string | null;
  glyphs: GlyphData[];
  /** Ink of the space character, for species whose pattern runs through the gaps between words. */
  space: Pick<GlyphData, 'advance' | 'contours'> | null;
  /** What the letters turned into; null when feral is 0. */
  species: SpeciesId | 'chimera' | null;
  /** Vital signs of the scribble (see Genome). */
  vitals: Pick<Genome, 'entropy' | 'chaos' | 'crossings' | 'coil'> | null;
  feral: number;
  /** Temperature and seed this result was sampled with. */
  temperature: number;
  seed: number;
  ms: number;
}

export interface GenerateOptions {
  weight: number;
  classifier?: Classifier | null;
  /** 0 = the inferred style exactly; up to 1 = most surprising. */
  temperature?: number;
  /** Sampling seed for temperature and mutations (a "reroll" picks a new one). */
  seed?: number;
  /** 0 = well-behaved letters built from measurements; up to 1 = the scribble itself takes over. */
  feral?: number;
  species?: SpeciesChoice;
  /** Extra versions of every letter, for feral fonts. */
  alternates?: number;
  /** Only generate these characters (used to split work between workers). */
  chars?: readonly string[];
}

/** Minimum classifier probability before the drawing takes over a glyph slot. */
export const ANCHOR_THRESHOLD = 0.5;

/** Mean distance between a drawing and a character's skeleton, both stretched to a unit box (chamfer distance). */
export function likeness(char: string, drawing: Polyline[], style: StyleParams): number {
  const cloud = (lines: Polyline[]) => {
    const b = bbox(lines);
    if (!b) return [];
    // One scale for both axes unless the shape is a sliver, so an "l" is not blown up into a box.
    const w = Math.max(b.maxX - b.minX, (b.maxY - b.minY) * 0.3, 1);
    const h = Math.max(b.maxY - b.minY, (b.maxX - b.minX) * 0.3, 1);
    return lines.flatMap((l) => densify(l, Math.max(w, h) / 40)).map((p) => ({ x: (p.x - (b.minX + b.maxX) / 2) / w, y: (p.y - (b.minY + b.maxY) / 2) / h }));
  };
  const a = cloud(drawing);
  const b = cloud(buildSkeleton(char, style).strokes);
  if (!a.length || !b.length) return Infinity;
  const oneWay = (from: Polyline, to: Polyline) => from.reduce((s, p) => s + Math.min(...to.map((q) => dist(p, q))), 0) / from.length;
  return (oneWay(a, b) + oneWay(b, a)) / 2;
}

/**
 * The classifier has only ever seen letters, so it will call a furious knot a "w" with 99%
 * confidence. Only believe it when the drawing also lies close to that letter's skeleton, or when it
 * is certain about something that isn't a tangle.
 */
function isLetter(best: Prediction, drawing: Polyline[], style: StyleParams, genome: Genome): boolean {
  const d = likeness(best.char, drawing, style);
  return d < 0.045 || (best.p > 0.95 && d < 0.09 && genome.crossings <= 3);
}

/** Above this feral setting letters start to infect each other and jump out of line. */
export const RABID = 0.88;

/** Default number of alternates per letter in a feral font. */
export const ALTERNATES = 2;

/** The user's drawing as centerlines, scaled to the height of that character's skeleton. */
function placeDrawing(char: string, drawing: Polyline[], style: StyleParams): { strokes: Polyline[]; width: number } | null {
  const db = bbox(drawing);
  const target = bbox(buildSkeleton(char, style).strokes);
  if (!db || !target) return null;
  const dh = db.maxY - db.minY;
  if (dh < 1e-3) return null;
  const s = (target.maxY - target.minY) / dh;
  return {
    strokes: drawing.map((pl) => pl.map((p) => ({ x: (p.x - db.minX) * s, y: (p.y - db.minY) * s + target.minY }))),
    width: (db.maxX - db.minX) * s,
  };
}

/** Place the user's drawing into a glyph slot. */
export function sketchGlyph(char: string, drawing: Polyline[], style: StyleParams): GlyphData | null {
  const placed = placeDrawing(char, drawing, style);
  if (!placed) return null;
  const sb = sideBearing(style);
  const h = style.weight / 2;
  const strokes = placed.strokes.map((pl) => pl.map((p) => ({ x: p.x + h + sb, y: p.y })));
  return {
    char,
    unicode: char.codePointAt(0)!,
    advance: Math.round(placed.width + 2 * h + 2 * sb),
    contours: strokesToOutline(strokes, style),
    strokes,
    fromSketch: true,
  };
}

/** Run the whole pipeline: sketch -> features + genome (+ classifier) -> style -> 62 glyphs. */
export function generate(doc: SketchDoc, opts: GenerateOptions): GenerationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const features = extractFeatures(doc);
  const style = featuresToStyle(features, opts.weight, docSeed(doc));
  const drawing = padToFont(docToPolylines(doc, 4));
  const predictions = !features.empty && opts.classifier ? opts.classifier.classify(drawing, 3) : [];
  const best = predictions[0];
  const feral = clamp(opts.feral ?? 0, 0, 1);
  const genome = feral > 0 ? readGenome(doc) : null;
  const confident = best && best.p >= ANCHOR_THRESHOLD ? best.char : null;
  const anchor = confident && (!genome || isLetter(best, drawing, style, genome)) ? confident : null;

  if (anchor) {
    // Match the family's proportions to the recognised letter: drawn aspect vs. skeleton aspect.
    const sk = bbox(buildSkeleton(anchor, style).strokes)!;
    const dr = bbox(drawing)!;
    const skAspect = (sk.maxX - sk.minX) / Math.max(1, sk.maxY - sk.minY);
    const drAspect = (dr.maxX - dr.minX) / Math.max(1, dr.maxY - dr.minY);
    if (skAspect > 0.3) style.widthFactor = clamp((style.widthFactor * drAspect) / skAspect, 0.7, 1.4);
  }

  const temperature = clamp(opts.temperature ?? 0, 0, 1);
  const seed = (opts.seed ?? 1) >>> 0;
  const sampleSeed = (docSeed(doc) ^ Math.imul(seed + 1, 0x9e3779b1)) >>> 0;
  const chars = opts.chars ?? CHARSET;
  const tame = applyTemperature(style, temperature, sampleSeed);
  const base = { features, predictions, anchor, temperature, feral, seed };
  const elapsed = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  if (!genome) {
    const glyphs = chars.map(
      (ch) => (ch === anchor && sketchGlyph(ch, drawing, tame)) || makeGlyph(ch, glyphStyle(tame, ch, temperature, sampleSeed)),
    );
    return { ...base, style: tame, glyphs, space: null, species: null, vitals: null, ms: elapsed() };
  }

  const k = feralStrength(feral, genome);
  const rabid = clamp((feral - RABID) / (1 - RABID), 0, 1);
  const family = feralStyle(tame, genome, k);
  const choice = opts.species ?? 'auto';
  const auto = rankSpecies(genome, sampleSeed);
  const ranked = choice === 'auto' || choice === 'chimera' ? auto : [choice, ...auto.filter((id) => id !== choice)];
  const takes = 1 + Math.max(0, opts.alternates ?? ALTERNATES);

  const glyphs = chars.map((ch): GlyphData => {
    const drawn = ch === anchor ? placeDrawing(ch, drawing, family)?.strokes : undefined;
    const own = glyphStyle(family, ch, temperature, sampleSeed);
    const [first, ...alternates] = Array.from({ length: takes }, (_, v) =>
      mutate(ch, own, genome, speciesFor(ch, v, ranked, choice === 'chimera', rabid, sampleSeed), k, sampleSeed, v, drawn, rabid),
    );
    // All takes live in the first one's slot. A take from another species has its own idea of width, so center it.
    const seat = ({ advance, contours }: Mutant) => {
      const dx = (first.advance - advance) / 2;
      return { contours: dx ? contours.map((c) => c.map((p) => ({ x: p.x + dx, y: p.y }))) : contours };
    };
    return { char: ch, unicode: ch.codePointAt(0)!, ...first, alternates: alternates.map(seat), overlaps: true, ...(drawn && { fromSketch: true }) };
  });
  const species = choice === 'chimera' ? choice : ranked[0];
  return {
    ...base,
    style: family,
    glyphs,
    space: species === 'signal' ? mutate(' ', family, genome, 'signal', k, sampleSeed) : null,
    species,
    vitals: { entropy: genome.entropy, chaos: genome.chaos, crossings: genome.crossings, coil: genome.coil },
    ms: elapsed(),
  };
}

/** Calm drawings make calmer mutants: the same slider position bites harder on a frantic scribble. At 1 nothing is calm. */
const feralStrength = (feral: number, g: Genome): number => {
  const calm = 0.76 + 0.42 * g.chaos;
  return clamp(feral * (calm + (1 - calm) * Math.pow(feral, 8)), 0, 1);
};

export interface Specimen {
  species: SpeciesId;
  glyphs: Pick<GlyphData, 'advance' | 'contours'>[];
}

/** The same drawing run through every species, a few letters each: the contact sheet to pick from. */
export function litter(doc: SketchDoc, opts: GenerateOptions & { text: string; only?: readonly SpeciesId[] }): Specimen[] {
  const genome = readGenome(doc);
  if (!genome) return [];
  const k = feralStrength(Math.max(0.35, opts.feral ?? 0.8), genome);
  const seed = (docSeed(doc) ^ Math.imul((opts.seed ?? 1) + 1, 0x9e3779b1)) >>> 0;
  const style = feralStyle(applyTemperature(featuresToStyle(extractFeatures(doc), opts.weight, docSeed(doc)), opts.temperature ?? 0, seed), genome, k);
  return (opts.only ?? SPECIES_IDS).map((species) => ({
    species,
    glyphs: [...opts.text].map((ch) => {
      const { advance, contours } = mutate(ch, style, genome, species, k, seed);
      return { advance, contours };
    }),
  }));
}
