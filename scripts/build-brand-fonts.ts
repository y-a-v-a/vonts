/**
 * Generates the app's own house fonts with the app's own pipeline:
 *   src/assets/fonts/vonts-claw.otf   (masthead)     from the "claws" scribble, fully feral
 *   src/assets/fonts/vonts-slab.otf   (headings)     from the SLAB sketch, tame
 *   src/assets/fonts/vonts-quill.otf  (small print)  from the QUILL sketch, tame
 *
 *   npm run build:fonts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { generate } from '../src/generator';
import { GlyphClassifier } from '../src/classifier/classifier';
import type { SerializedModel } from '../src/classifier/mlp';
import weights from '../src/classifier/weights.json';
import { fontToArrayBuffer } from '../src/export/otf';
import { QUILL, SCRIBBLES, SLAB } from '../src/sketch/presets';

const classifier = new GlyphClassifier(weights as unknown as SerializedModel);
mkdirSync(new URL('../src/assets/fonts/', import.meta.url), { recursive: true });

const CLAWS = SCRIBBLES.find((p) => p.id === 'claws')!;

for (const [preset, family, file, feral] of [
  [CLAWS, 'Vonts Claw', 'vonts-claw.otf', 0.88],
  [SLAB, 'Vonts Slab', 'vonts-slab.otf', 0],
  [QUILL, 'Vonts Quill', 'vonts-quill.otf', 0],
] as const) {
  const result = generate(preset.doc, { weight: preset.weight, classifier, feral, species: 'thorn' });
  const buf = Buffer.from(fontToArrayBuffer(result.glyphs, { familyName: family }));
  writeFileSync(new URL(`../src/assets/fonts/${file}`, import.meta.url), buf);
  console.log(`${file}: ${buf.length} bytes, anchor ${result.anchor ?? 'none'}`);
}
