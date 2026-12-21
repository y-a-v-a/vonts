import { describe, it, expect } from 'vitest';
import { parse } from 'opentype.js';
import { FIRST_LETTER_ID, SPACE_ID, restlessTransitions } from '../../src/export/gsub';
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

describe('entropy inside the font', () => {
  const letters = CHARSET.length;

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
    expect(gsub.lookups.map((l) => l.lookupType)).toEqual([6, 1, 1]);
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
