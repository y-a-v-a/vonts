import { clamp } from '../geometry/vec';
import { rng } from '../glyphs/build';
import type { Genome } from './genome';
import { SPECIES_IDS, type SpeciesId } from './catalog';

/** 1 inside [lo, hi], fading to 0 over `soft` on either side. */
const near = (x: number, lo: number, hi: number, soft: number): number =>
  x < lo ? clamp(1 - (lo - x) / soft, 0, 1) : x > hi ? clamp(1 - (x - hi) / soft, 0, 1) : 1;

/** How well each species suits a drawing, 0..1. Hand-tuned taste, not a trained model. */
export function affinities(g: Genome): Record<SpeciesId, number> {
  const smooth = 1 - g.angular;
  const many = 1e6;
  return {
    thorn: near(g.strokes, 2, 6, 2) * near(g.crossings, 0, 1, 3) * (0.55 + 0.45 * smooth),
    tangle: near(g.coil, 2.5, many, 1.5) * near(g.aspect, 1.6, many, 0.5) * smooth,
    gouge: near(g.crossings, 18, many, 12) * 0.98,
    eclipse: near(g.coil, 1.8, 7, 1) * near(g.strokes, 1, 2, 2) * near(g.crossings, 0, 10, 10) * near(g.aspect, 0.5, 1.6, 0.4) * smooth,
    shard: g.angular * near(g.crossings, 5, 40, 5),
    glitch: g.angular * near(g.crossings, 0, 2, 4) * near(g.aspect, 1.25, many, 0.5) * near(g.strokes, 1, 1, 2),
    signal: smooth * near(g.crossings, 0, 0, 2) * near(g.coil, 0.4, 2, 0.8) * near(g.aspect, 1.7, many, 0.5),
    echo: smooth * near(g.entropy, 0, 0.9, 0.6) * near(g.coil, 0.7, 1.3, 0.5) * near(g.strokes, 1, 2, 2),
    melt: smooth * near(g.aspect, 0, 0.6, 0.35) * near(g.coil, 0, 2, 1.5) * 0.95,
    fur: near(g.strokes, 2, 9, 2) * near(g.crossings, 1, 9, 2) * near(g.coil, 0, 1.5, 2) * 0.9,
    web: near(g.angular, 0.35, 1, 0.3) * near(g.crossings, 0, 1, 3) * near(g.coil, 0.6, 1.2, 0.6) * near(g.strokes, 1, 1, 2) * 0.95,
    swarm: near(g.strokes, 7, many, 3),
    benday: near(g.entropy, 0, 0.6, 1) * near(g.coil, 0, 0.4, 0.6) * 0.6 + 0.05,
    // Rubbing back and forth from several sides is how you streak a Petri dish.
    mold: near(g.strokes, 3, 7, 1.5) * near(g.coil, 1.5, many, 1),
  };
}

/** Species ranked for this drawing. The seed adds enough noise that a reroll can change the winner. */
export function rankSpecies(g: Genome, seed: number, luck = 0.16): SpeciesId[] {
  const fit = affinities(g);
  const rand = rng(seed ^ 0x51ed27);
  return SPECIES_IDS.map((id) => ({ id, score: fit[id] + (rand() - 0.5) * 2 * luck }))
    .sort((a, b) => b.score - a.score)
    .map((s) => s.id);
}

/**
 * Which species a letter grows into. In a rabid font (0..1) some letters catch the runner-up
 * species, or mold, which gets everywhere; in a chimera every letter, and every alternate, is on its own.
 */
export function speciesFor(char: string, variant: number, ranked: SpeciesId[], chimera: boolean, rabid: number, seed: number): SpeciesId {
  const rand = rng((seed ^ Math.imul(char.codePointAt(0)! + 1 + variant * 977, 0x85ebca6b)) >>> 0);
  // Signal only makes sense in company: its lines have to continue next door.
  const loners = ranked.filter((id) => id !== 'signal');
  if (chimera) return loners[Math.floor(rand() * loners.length)];
  const [host] = ranked;
  if (host === 'signal' || rand() >= 0.4 * rabid) return host;
  if (host !== 'mold' && rand() < 0.35) return 'mold';
  return loners[rand() < 0.65 ? 1 : 2];
}
