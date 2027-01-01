import { rng } from '../glyphs/build';

/** The slice of opentype.js's GSUB model this file writes. */
interface Coverage {
  format: 1;
  glyphs: number[];
}
interface Lookup {
  lookupType: number;
  lookupFlag: number;
  subtables: object[];
}
export interface GsubTable {
  version: number;
  scripts: { tag: string; script: { defaultLangSys: { reserved: 0; reqFeatureIndex: number; featureIndexes: number[] }; langSysRecords: [] } }[];
  features: { tag: string; feature: { params: 0; lookupListIndexes: number[] } }[];
  lookups: Lookup[];
}

/** Glyph ids in the exported font: .notdef, space, the letters, then each set of alternates. */
export const SPACE_ID = 1;
export const FIRST_LETTER_ID = 2;

/**
 * Which take should follow a given glyph (0 = the default). This is the transition table of a small
 * Markov chain: the next letter's shape depends on the letter before it *and* on which take that
 * was, so the pattern takes a long time to repeat. The only rule is that a glyph never asks for its
 * own take, which guarantees that doubled letters ("oo", "tt") always differ.
 */
export function restlessTransitions(letters: number, takes: number, seed: number): number[] {
  const rand = rng(seed);
  const next: number[] = [0, Math.floor(rand() * (takes + 1))];
  for (let take = 0; take <= takes; take++)
    for (let i = 0; i < letters; i++) next.push((take + 1 + Math.floor(rand() * takes)) % (takes + 1));
  return next;
}

/** Every font throws its own dice. The letters' widths decide which ones. */
export const restlessSeed = (glyphs: readonly { advance: number }[]): number => glyphs.reduce((h, g) => (h * 31 + g.advance) >>> 0, 7);

/** Which take `calt` gives every character of a text. `chars` are the letters of the font in order; anything else counts as a space. */
export function rollTakes(text: string, chars: readonly string[], takes: number, seed: number): number[] {
  const next = restlessTransitions(chars.length, takes, seed);
  let before = 0;
  return [...text].map((ch) => {
    const i = chars.indexOf(ch);
    const take = i < 0 ? 0 : next[before];
    before = i < 0 ? SPACE_ID : FIRST_LETTER_ID + i + take * chars.length;
    return take;
  });
}

/**
 * Entropy that ships inside the font file. `calt` (on by default in browsers and most design apps)
 * swaps letters for alternates while you type; `ss01`, `ss02`, … switch a whole text to one take.
 */
export function restlessGsub(letters: number, takes: number, seed: number): GsubTable {
  const next = restlessTransitions(letters, takes, seed);
  const coverage = (glyphs: number[]): Coverage => ({ format: 1, glyphs });
  const range = (from: number) => Array.from({ length: letters }, (_, i) => from + i);
  const defaults = coverage(range(FIRST_LETTER_ID));
  const everything = coverage(Array.from({ length: letters * (takes + 1) }, (_, i) => FIRST_LETTER_ID + i));
  const sets = Array.from({ length: takes }, (_, t) => t + 1);

  const lookups: Lookup[] = [
    {
      lookupType: 6,
      lookupFlag: 0,
      subtables: sets
        .map((take) => ({ take, before: next.flatMap((t, id) => (id > 0 && t === take ? [id] : [])) }))
        .filter(({ before }) => before.length > 0)
        .map(({ take, before }) => ({
          substFormat: 3,
          backtrackCoverage: [coverage(before)],
          inputCoverage: [defaults],
          lookaheadCoverage: [],
          lookupRecords: [{ sequenceIndex: 0, lookupListIndex: take }],
        })),
    },
    ...sets.map((take) => ({
      lookupType: 1,
      lookupFlag: 0,
      subtables: [{ substFormat: 2, coverage: defaults, substitute: range(FIRST_LETTER_ID + take * letters) }],
    })),
    // Lookups run in this order, so by the time a stylistic set gets its turn, calt has already moved
    // letters to other takes. The sets therefore cover every take, not just the default letters.
    ...sets.map((take) => ({
      lookupType: 1,
      lookupFlag: 0,
      subtables: [
        { substFormat: 2, coverage: everything, substitute: Array.from({ length: takes + 1 }, () => range(FIRST_LETTER_ID + take * letters)).flat() },
      ],
    })),
  ];
  const features = [
    { tag: 'calt', feature: { params: 0 as const, lookupListIndexes: [0] } },
    ...sets.map((take) => ({ tag: `ss${String(take).padStart(2, '0')}`, feature: { params: 0 as const, lookupListIndexes: [takes + take] } })),
  ];
  const script = () => ({
    defaultLangSys: { reserved: 0 as const, reqFeatureIndex: 0xffff, featureIndexes: features.map((_, i) => i) },
    langSysRecords: [] as [],
  });
  return { version: 1, scripts: ['DFLT', 'latn'].map((tag) => ({ tag, script: script() })), features, lookups };
}
