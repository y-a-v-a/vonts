import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import weights from '../../src/classifier/weights.json';
import { SPECIES_IDS } from '../../src/feral/catalog';
import { CHARSET } from '../../src/glyphs/charset';

const page = readFileSync(new URL('../../making.html', import.meta.url), 'utf8');

/** Fails when the model is trained again and the page still tells the old story. */
describe('the numbers on the Making of page', () => {
  const bytes = Object.values(weights.tensors).reduce((sum, t) => sum + Buffer.from(t.data, 'base64').length, 0);

  it('describe the model that ships', () => {
    expect(page.split(`${bytes.toLocaleString('en-US')} numbers`).length).toBe(3);
    expect(page).toContain(`${weights.hidden} neurons`);
    expect(page).toContain(`${weights.output} answers`);
    expect(page).toContain(`right ${Math.round(weights.meta.testTop1 * 100)} times out of 100`);
    expect(page).toContain(`${(parseInt(weights.meta.trainedOn) * weights.output).toLocaleString('en-US')} letters that vonts drew`);
    // A floppy disk held 1.44 MB.
    expect(Math.floor((1440 * 1024) / bytes)).toBe(24);
    expect(page).toContain('Two dozen of them');
  });

  it('count the letters and the species', () => {
    expect(CHARSET).toHaveLength(62);
    expect(page).toContain('Sixty-two skeletons');
    expect(SPECIES_IDS).toHaveLength(14);
    expect(page).toContain('Fourteen ways to go wrong');
  });
});
