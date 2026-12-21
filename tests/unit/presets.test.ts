import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'opentype.js';
import { PRESETS, QUILL, SCRIBBLES, SLAB } from '../../src/sketch/presets';
import { isSketchDoc } from '../../src/sketch/model';
import { generate } from '../../src/generator';

describe('presets', () => {
  it('are valid, uniquely named sketches', () => {
    const all = [...PRESETS, ...SCRIBBLES];
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const p of all) expect(isSketchDoc(p.doc), p.id).toBe(true);
    expect(PRESETS).toContain(QUILL);
    expect(PRESETS).toContain(SLAB);
  });

  it('each produce a distinct style', () => {
    const styles = PRESETS.map((p) => JSON.stringify({ ...generate(p.doc, { weight: p.weight }).style, seed: 0 }));
    expect(new Set(styles).size).toBe(PRESETS.length);
  });
});

describe('house fonts', () => {
  it.each([
    ['vonts-quill.otf', 64],
    ['vonts-slab.otf', 64],
    ['vonts-claw.otf', 2 + 62 * 3],
  ])('%s is a complete generated font', (file, glyphs) => {
    const buf = readFileSync(new URL(`../../src/assets/fonts/${file}`, import.meta.url));
    const font = parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    expect(font.numGlyphs).toBe(glyphs);
    for (const ch of 'vonts') expect(font.charToGlyph(ch).path.commands.length).toBeGreaterThan(3);
  });
});
