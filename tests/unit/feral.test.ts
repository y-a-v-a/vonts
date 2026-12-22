import { describe, it, expect } from 'vitest';
import { affinities, rankSpecies, speciesFor } from '../../src/feral/pick';
import { SPECIES_IDS } from '../../src/feral/catalog';
import { mutate } from '../../src/feral/mutate';
import { GESTURE_N, readGenome } from '../../src/feral/genome';
import { ALTERNATES, generate, likeness, litter, padToFont } from '../../src/generator';
import { DEFAULT_STYLE } from '../../src/glyphs/style';
import { CHARSET } from '../../src/glyphs/charset';
import { PRESETS, SCRIBBLES } from '../../src/sketch/presets';
import { docToPolylines, emptyDoc } from '../../src/sketch/model';
import { bbox, signedArea } from '../../src/geometry/vec';
import { circleDoc, polyDoc } from './fixtures';

const scribble = (id: string) => SCRIBBLES.find((p) => p.id === id)!.doc;
const stub = (char: string, p: number) => ({ classify: () => [{ char, p }] });

describe('genome', () => {
  it('has nothing to read on an empty pad', () => {
    expect(readGenome(emptyDoc())).toBeNull();
  });

  it('turns the longest stroke into a unit gesture that starts and ends at rest', () => {
    const g = readGenome(scribble('spiral'))!;
    expect(g.gesture).toHaveLength(GESTURE_N);
    for (const end of [g.gesture[0], g.gesture[GESTURE_N - 1]]) expect(Math.hypot(end.x, end.y)).toBeLessThan(1e-6);
    expect(Math.max(...g.gesture.map((v) => Math.hypot(v.x, v.y)))).toBeCloseTo(1);
  });

  it('measures more disorder in a tantrum than in a circle or a line', () => {
    const line = readGenome(polyDoc([[100, 100], [900, 100]]))!;
    const circle = readGenome(circleDoc())!;
    const nest = readGenome(scribble('nest'))!;
    expect(line.entropy).toBe(0);
    expect(circle.entropy).toBeLessThan(nest.entropy);
    expect(circle.chaos).toBeLessThan(nest.chaos);
    expect(circle.crossings).toBe(0);
    expect(nest.crossings).toBeGreaterThan(20);
    expect(circle.coil).toBeCloseTo(1, 0);
  });

  it('finds spores where the hand kept coming back', () => {
    // Up, to the right, and then a knot of short strokes in the top right corner.
    const knot = Array.from({ length: 12 }, (_, i): [number, number] => [780 + (i % 2) * 40, 100 + (i % 3) * 20]);
    const { spores } = readGenome(polyDoc([[100, 900], [100, 100], [780, 100], ...knot]))!;
    expect(spores[0].size).toBe(1);
    expect(spores[0].p.x).toBeGreaterThan(0.85);
    expect(spores[0].p.y).toBeGreaterThan(0.85);
    expect(spores.length).toBeGreaterThan(3);
    for (const s of spores.slice(1)) expect(s.size).toBeLessThan(0.5);
  });

  it('reads heavily drawn parts as wide parts (cartogram tables rise from 0 to 1)', () => {
    for (const p of SCRIBBLES) {
      const { spread } = readGenome(p.doc)!;
      for (const table of [spread.x, spread.y]) {
        expect(table[0]).toBe(0);
        expect(table[table.length - 1]).toBeCloseTo(1);
        for (let i = 1; i < table.length; i++) expect(table[i]).toBeGreaterThan(table[i - 1]);
      }
    }
  });
});

describe('picking a species', () => {
  it.each([
    ['claws', 'thorn'],
    ['spiral', 'eclipse'],
    ['rage', 'shard'],
    ['nest', 'gouge'],
    ['swell', 'signal'],
    ['pulse', 'glitch'],
    ['curls', 'tangle'],
    ['hail', 'swarm'],
    ['streak', 'mold'],
  ])('%s grows into %s', (id, species) => {
    expect(generate(scribble(id), { weight: 70, feral: 0.8, chars: ['a'], alternates: 0 }).species).toBe(species);
  });

  it('every affinity stays within 0..1', () => {
    for (const p of [...SCRIBBLES, ...PRESETS])
      for (const [id, v] of Object.entries(affinities(readGenome(p.doc)!))) {
        expect(v, `${p.id}/${id}`).toBeGreaterThanOrEqual(0);
        expect(v, `${p.id}/${id}`).toBeLessThanOrEqual(1);
      }
  });

  it('letters only catch another species near full strength, and never in a signal', () => {
    const count = (ranked: typeof SPECIES_IDS, rabid: number) => CHARSET.filter((ch) => speciesFor(ch, 0, ranked, false, rabid, 9) !== ranked[0]).length;
    const ranked = rankSpecies(readGenome(scribble('claws'))!, 1);
    expect(count(ranked, 0)).toBe(0);
    expect(count(ranked, 1)).toBeGreaterThan(3);
    expect(count(ranked, 1)).toBeLessThan(30);
    expect(count(['signal', 'thorn'], 1)).toBe(0);
  });

  it('mold gets everywhere, even when the drawing has no taste for it', () => {
    const ranked = rankSpecies(readGenome(scribble('claws'))!, 1);
    expect(ranked.slice(0, 3)).not.toContain('mold');
    const moldy = (rabid: number) => CHARSET.filter((ch) => speciesFor(ch, 0, ranked, false, rabid, 9) === 'mold').length;
    expect(moldy(0)).toBe(0);
    expect(moldy(1)).toBeGreaterThan(2);
  });
});

describe('species', () => {
  const docs = ['claws', 'spiral', 'nest', 'hail'].map((id) => [id, readGenome(scribble(id))!] as const);

  it.each(SPECIES_IDS)('%s grows finite ink of a sane size from any scribble, at any strength', (species) => {
    for (const [id, g] of docs)
      for (const k of [0.15, 1])
        for (const ch of ['i', 'g', 'W', '8']) {
          const m = mutate(ch, DEFAULT_STYLE, g, species, k, 5);
          const what = `${species} ${id} ${ch} k=${k}`;
          expect(m.contours.length, what).toBeGreaterThan(0);
          expect(m.contours.flat().every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), what).toBe(true);
          expect(m.contours.reduce((s, c) => s + signedArea(c), 0), what).toBeGreaterThan(500);
          expect(m.advance, what).toBeGreaterThan(40);
          const box = bbox(m.contours)!;
          expect(box.maxY, what).toBeLessThan(1700);
          expect(box.minY, what).toBeGreaterThan(-1100);
        }
  });

  it('the same letter comes out different for different scribbles', () => {
    for (const species of SPECIES_IDS) {
      const shapes = docs.map(([, g]) => JSON.stringify(mutate('a', DEFAULT_STYLE, g, species, 0.8, 5).contours));
      expect(new Set(shapes).size, species).toBe(docs.length);
    }
  });

  it('alternates differ in shape but share the advance width', () => {
    const g = docs[0][1];
    for (const species of SPECIES_IDS) {
      const takes = [0, 1, 2].map((v) => mutate('e', DEFAULT_STYLE, g, species, 0.8, 5, v));
      expect(new Set(takes.map((t) => t.advance)).size, species).toBe(1);
      expect(new Set(takes.map((t) => JSON.stringify(t.contours))).size, species).toBe(3);
    }
  });

  it('the takes of mold are one colony at three ages', () => {
    for (const [id, g] of docs) {
      const [older, old, young] = [0, 1, 2].map((v) => mutate('e', DEFAULT_STYLE, g, 'mold', 0.8, 5, v));
      const reach = (m: typeof older) => bbox(m.contours)!.maxY - bbox(m.contours)!.minY;
      const ink = (m: typeof older) => m.contours.reduce((s, c) => s + signedArea(c), 0);
      expect(older.strokes, id).toEqual(young.strokes);
      expect(older.strokes, id).toEqual(old.strokes);
      expect(ink(older), id).toBeGreaterThan(ink(young) * 1.5);
      expect(ink(old), id).toBeGreaterThan(ink(older) * 1.2);
      expect(reach(old), id).toBeGreaterThan(reach(young));
    }
  });

  it('signal lines meet at the seams, so words read as one weave', () => {
    const g = readGenome(scribble('swell'))!;
    const edges = (ch: string, at: 'left' | 'right') => {
      const m = mutate(ch, DEFAULT_STYLE, g, 'signal', 0.8, 5);
      const x = at === 'left' ? 0 : m.advance;
      return new Set(m.contours.flat().filter((p) => Math.abs(p.x - x) < 4).map((p) => Math.round(p.y / 40)));
    };
    for (const row of edges('n', 'right')) expect(edges(' ', 'left').has(row)).toBe(true);
    expect(edges('n', 'right').size).toBeGreaterThan(20);
  });
});

describe('feral generation', () => {
  it('stays completely tame at 0', () => {
    const doc = scribble('rage');
    const plain = generate(doc, { weight: 70 });
    const zero = generate(doc, { weight: 70, feral: 0, species: 'melt' });
    expect(zero.glyphs).toEqual(plain.glyphs);
    expect(zero.species).toBeNull();
    expect(zero.glyphs.every((g) => !g.alternates)).toBe(true);
  });

  it('keeps getting wilder up to the end of the slider, even for a calm drawing', () => {
    const doc = scribble('claws');
    const at = (feral: number) => generate(doc, { weight: 70, feral, species: 'thorn', alternates: 0 }).glyphs;
    const height = (g: { strokes: { x: number; y: number }[][] }) => bbox(g.strokes)!.maxY - bbox(g.strokes)!.minY;
    const capitals = [...'EFHIKLMNTXZ'];
    const spread = (feral: number) => {
      const hs = at(feral).filter((g) => capitals.includes(g.char)).map(height);
      return Math.max(...hs) / Math.min(...hs);
    };
    expect(spread(0.8)).toBeLessThan(1.3); // one family, however rough
    expect(spread(1)).toBeGreaterThan(1.4); // out of scale and out of line
    // Same species requested, yet some letters caught something else: benday dots, hairs, …
    const parts = at(1).map((g) => g.contours.length);
    expect(parts.filter((n) => n > 40).length).toBeGreaterThan(5);
    expect(at(0.8).filter((g) => g.contours.length > 40)).toEqual([]);
  });

  it('seats takes from different species in the middle of the letter they stand in for', () => {
    const r = generate(scribble('claws'), { weight: 70, feral: 0.8, species: 'chimera', chars: [...'aemoOXH8'] });
    const middle = (contours: { x: number; y: number }[][]) => (bbox(contours)!.minX + bbox(contours)!.maxX) / 2;
    for (const g of r.glyphs)
      for (const take of [g, ...g.alternates!]) expect(Math.abs(middle(take.contours) - g.advance / 2), g.char).toBeLessThan(g.advance * 0.2);
  });

  it('is deterministic, and a reroll changes the letters', () => {
    const run = (seed: number) => generate(scribble('claws'), { weight: 70, feral: 0.8, seed, chars: ['a', 'R'] }).glyphs;
    expect(run(3)).toEqual(run(3));
    expect(run(3)).not.toEqual(run(4));
  });

  it('gives every letter its alternates', () => {
    const r = generate(scribble('claws'), { weight: 70, feral: 0.8, chars: ['a', 'Z', '4'] });
    expect(r.glyphs.map((g) => g.char)).toEqual(['a', 'Z', '4']);
    for (const g of r.glyphs) expect(g.alternates).toHaveLength(ALTERNATES);
  });

  it('a chimera mixes species', () => {
    const doc = scribble('claws');
    const r = generate(doc, { weight: 70, feral: 0.8, species: 'chimera', alternates: 0 });
    const pure = generate(doc, { weight: 70, feral: 0.8, species: 'thorn', alternates: 0 });
    expect(r.species).toBe('chimera');
    const same = r.glyphs.filter((g, i) => JSON.stringify(g.contours) === JSON.stringify(pure.glyphs[i].contours)).length;
    expect(same).toBeLessThan(20);
  });

  it('does not mistake a tantrum for a letter, however sure the classifier is', () => {
    const wild = { weight: 70, feral: 0.8, chars: ['w', 'o'], alternates: 0 };
    expect(generate(scribble('nest'), { ...wild, classifier: stub('w', 0.99) }).anchor).toBeNull();
    const o = generate(circleDoc(), { ...wild, classifier: stub('o', 0.6) });
    expect(o.anchor).toBe('o');
    expect(o.glyphs.find((g) => g.char === 'o')!.fromSketch).toBe(true);
  });

  it('likeness is small for the real letter and large for a scribble', () => {
    const at = (doc: Parameters<typeof docToPolylines>[0], ch: string) => likeness(ch, padToFont(docToPolylines(doc, 4)), DEFAULT_STYLE);
    expect(at(circleDoc(), 'o')).toBeLessThan(0.02);
    expect(at(scribble('nest'), 'w')).toBeGreaterThan(0.045);
  });

  it('a litter shows every species once', () => {
    const l = litter(scribble('spiral'), { weight: 70, text: 'Rg' });
    expect(l.map((s) => s.species)).toEqual(SPECIES_IDS);
    for (const s of l) expect(s.glyphs).toHaveLength(2);
    expect(litter(emptyDoc(), { weight: 70, text: 'Rg' })).toEqual([]);
  });
});
