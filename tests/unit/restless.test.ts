import { describe, it, expect } from 'vitest';
import { parse } from 'opentype.js';
import { FIRST_LETTER_ID, SPACE_ID, restlessGsub, restlessTransitions, rollTakes } from '../../src/export/gsub';
import { fontToArrayBuffer } from '../../src/export/otf';
import { generate } from '../../src/generator';
import { SCRIBBLES } from '../../src/sketch/presets';
import { CHARSET } from '../../src/glyphs/charset';

/** What a shaper does with the calt lookup: each letter's take is decided by the glyph before it. */
function shape(text: string, next: number[], letters: number): number[] {
  let before: number | null = null;
  return [...text].map((ch) => {
    const i = CHARSET.indexOf(ch);
    const id: number = i < 0 ? SPACE_ID : FIRST_LETTER_ID + i + (before === null ? 0 : next[before]) * letters;
    before = id;
    return id;
  });
}

/** Runs the font's own GSUB table the way a shaper does: every lookup of the active features, in lookup order. */
function applyGsub(text: string, features: string[]): number[] {
  const table = restlessGsub(CHARSET.length, 2, 7);
  const ids = [...text].map((ch) => (CHARSET.includes(ch) ? FIRST_LETTER_ID + CHARSET.indexOf(ch) : SPACE_ID));
  type Single = { coverage: { glyphs: number[] }; substitute: number[] };
  type Chained = { backtrackCoverage: { glyphs: number[] }[]; inputCoverage: { glyphs: number[] }[]; lookupRecords: { lookupListIndex: number }[] };
  const single = (index: number, i: number) => {
    const { coverage, substitute } = table.lookups[index].subtables[0] as Single;
    const at = coverage.glyphs.indexOf(ids[i]);
    if (at >= 0) ids[i] = substitute[at];
  };
  const active = table.features.filter((f) => features.includes(f.tag)).flatMap((f) => f.feature.lookupListIndexes);
  for (const index of [...new Set(active)].sort((a, b) => a - b))
    for (let i = 0; i < ids.length; i++) {
      if (table.lookups[index].lookupType === 1) single(index, i);
      else {
        const hit = (table.lookups[index].subtables as Chained[]).find(
          (s) => i > 0 && s.backtrackCoverage[0].glyphs.includes(ids[i - 1]) && s.inputCoverage[0].glyphs.includes(ids[i]),
        );
        if (hit) single(hit.lookupRecords[0].lookupListIndex, i);
      }
    }
  return ids;
}

describe('entropy inside the font', () => {
  const letters = CHARSET.length;

  it('the takes shown on the Making of page are the ones the font picks', () => {
    const text = 'Sphinx of black quartz judge my vow zzz 0011';
    const takes = applyGsub(text, ['calt']).map((id) => (id === SPACE_ID ? 0 : Math.floor((id - FIRST_LETTER_ID) / letters)));
    expect(rollTakes(text, CHARSET, 2, 7)).toEqual(takes);
  });

  it('a stylistic set puts every letter in one take, also while calt is on', () => {
    const text = 'Sphinx of black quartz judge my vow zzz 0011';
    const takes = (features: string[]) =>
      new Set(applyGsub(text, features).filter((id) => id !== SPACE_ID).map((id) => Math.floor((id - FIRST_LETTER_ID) / letters)));
    expect(takes([])).toEqual(new Set([0]));
    expect(takes(['calt'])).toEqual(new Set([0, 1, 2]));
    for (const calt of [[], ['calt']]) {
      expect(takes([...calt, 'ss01'])).toEqual(new Set([1]));
      expect(takes([...calt, 'ss02'])).toEqual(new Set([2]));
    }
    expect(applyGsub(text, ['calt'])).toEqual(shape(text, restlessTransitions(letters, 2, 7), letters));
  });

  it('coverage tables are sorted, as the format demands', () => {
    for (const l of restlessGsub(letters, 2, 7).lookups)
      for (const s of l.subtables as { coverage?: { glyphs: number[] } }[])
        if (s.coverage) expect(s.coverage.glyphs).toEqual([...s.coverage.glyphs].sort((a, b) => a - b));
  });

  it('never repeats a take on doubled letters', () => {
    for (const seed of [1, 2, 3, 4]) {
      const next = restlessTransitions(letters, 2, seed);
      for (const ch of CHARSET) {
        const ids = shape(ch.repeat(12), next, letters);
        for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
      }
    }
  });

  it('uses all takes in running text', () => {
    const next = restlessTransitions(letters, 2, 7);
    const takes = shape('Sphinx of black quartz judge my vow', next, letters)
      .filter((id) => id !== SPACE_ID)
      .map((id) => Math.floor((id - FIRST_LETTER_ID) / letters));
    expect(new Set(takes)).toEqual(new Set([0, 1, 2]));
  });

  it('writes alternates and features that survive a round trip through a parser', () => {
    const r = generate(SCRIBBLES[0].doc, { weight: 70, feral: 0.8 });
    const font = parse(fontToArrayBuffer(r.glyphs, { familyName: 'Beast' }));
    expect(font.numGlyphs).toBe(2 + 62 * 3);
    const gsub = (font.tables as unknown as { gsub: { features: { tag: string }[]; lookups: { lookupType: number }[] } }).gsub;
    expect([...new Set(gsub.features.map((f) => f.tag))]).toEqual(['calt', 'ss01', 'ss02']);
    expect(gsub.lookups.map((l) => l.lookupType)).toEqual([6, 1, 1, 1, 1]);
    const base = font.glyphs.get(FIRST_LETTER_ID);
    const alt = font.glyphs.get(FIRST_LETTER_ID + 62);
    expect(alt.name).toBe('a.alt1');
    expect(alt.advanceWidth).toBe(base.advanceWidth);
    expect(alt.path.commands).not.toEqual(base.path.commands);
  });

  it('inks the space of a signal font, so lines run on between words', () => {
    const swell = SCRIBBLES.find((p) => p.id === 'swell')!;
    const r = generate(swell.doc, { weight: 70, feral: 0.8, species: 'signal', alternates: 0 });
    const font = parse(fontToArrayBuffer(r.glyphs, { space: r.space }));
    expect(font.charToGlyph(' ').path.commands.length).toBeGreaterThan(50);
  });
});
