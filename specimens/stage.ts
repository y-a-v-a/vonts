import '../src/style.css';
import './specimens.css';
import { loadClassifier } from '../src/classifier/classifier';
import { fontToArrayBuffer } from '../src/export/otf';
import { SPECIES_INFO } from '../src/feral/catalog';
import { generate } from '../src/generator';
import { SCRIBBLES } from '../src/sketch/presets';
import { el, svgEl } from '../src/ui/svg';
import { sketchThumb } from '../src/ui/thumb';
import { FERAL, FONTS, H, type Poster, W, WEIGHTS, type Weight } from './fonts';

/** What every poster is made of: the fonts, lines of text, and the parts borrowed from the page. */

/** The colors of the page. */
export const [PAPER, INK, RED, SUN, TEAL, PINK] = ['--panel', '--ink', '--accent', '--sun', '--spore', '--rot'].map((name) => `var(${name})`);

export const stage = document.querySelector<HTMLElement>('#stage')!;
export const scribble = (poster: Poster) => SCRIBBLES.find((p) => p.id === FONTS[poster])!.doc;
export const family = (weight: Weight) => `Specimen ${weight}`;

/** Grows the poster's font in every weight. */
export async function growFonts(poster: Poster): Promise<void> {
  const classifier = await loadClassifier();
  for (const weight of WEIGHTS) {
    const { glyphs, space } = generate(scribble(poster), { classifier, weight, temperature: 0, seed: 1, feral: FERAL, species: poster });
    document.fonts.add(await new FontFace(family(weight), fontToArrayBuffer(glyphs, { familyName: family(weight), space })).load());
  }
  await document.fonts.load('29px "Vonts Slab"');
}

/** The size that text is measured at. */
const EM = 200;
const canvas = document.createElement('canvas').getContext('2d')!;
/** The ink of a line at 1px. `air` is extra space between words, in em. */
export function measure(text: string, weight: Weight, air = 0) {
  canvas.font = `${EM}px "${family(weight)}"`;
  canvas.wordSpacing = `${air * EM}px`;
  const m = canvas.measureText(text);
  const [left, right, up, down] = [m.actualBoundingBoxLeft, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent].map((n) => n / EM);
  /** Where the baseline is in a line box of 1em, from the top. */
  const baseline = 0.5 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / EM / 2;
  return { left, up, down, width: left + right, height: up + down, advance: m.width / EM, baseline };
}

interface Place {
  /** The left of the ink, or its middle if the line has a fixed `size`. */
  x: number;
  /** Makes the ink this wide, unless it gets higher than `h`. */
  w?: number;
  h?: number;
  size?: number;
  /** Exactly one of these: the top of the ink, its middle, or the baseline. */
  top?: number;
  mid?: number;
  base?: number;
  color?: string;
  /** One of the three takes for every letter, instead of taking turns. */
  take?: string;
  air?: number;
}

/** Sets a line of text. The font has letters, digits and a space, so that is all the text can have. */
export function word(parent: Element, text: string, weight: Weight, { x, w, h, size, top, mid, base, color = INK, take, air = 0 }: Place) {
  if (/[^a-zA-Z0-9 ]/.test(text)) throw new Error(`"${text}" has characters that are not in the font.`);
  const m = measure(text, weight, air);
  const px = size ?? Math.min(w! / m.width, (h ?? Infinity) / m.height);
  const y = base ?? (mid === undefined ? top! + px * m.up : mid + (px * (m.up - m.down)) / 2);
  const left = x + ((w ?? 0) - px * m.width) / 2;
  const node = el('div', { class: 'word', text });
  node.style.cssText = `font-family:"${family(weight)}";font-size:${px}px;color:${color};word-spacing:${air}em;left:${left + px * m.left}px;top:${y - px * m.baseline}px`;
  if (take) node.style.fontFeatureSettings = take;
  parent.append(node);
  return { size: px, base: y, top: y - px * m.up, bottom: y + px * m.down };
}

/** The weight of a line, in the red circle that numbers the steps on the page. */
export function badge(weight: Weight, x: number, y: number, turn = -6, size = 62): void {
  const node = el('div', { class: 'badge', text: String(weight) });
  node.style.cssText = `left:${x - 31}px;top:${y - 31}px;transform:rotate(${turn}deg) scale(${size / 62})`;
  stage.append(node);
}

export function block(x: number, y: number, w: number, h: number, color: string): HTMLElement {
  const node = el('div', {});
  node.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${color}`;
  stage.append(node);
  return node;
}

/** A drawing as large as the poster. */
export const sheet = () => svgEl('svg', { class: 'sheet', viewBox: `0 0 ${W} ${H}` }, stage);

/** The card from the masthead of the page, and the name on a strip of tape, as on the lid of the dish. */
export function sign(poster: Poster, weight: Weight = 78): void {
  const { name } = SPECIES_INFO[poster];
  const card = el('div', { class: 'colophon' });
  const text = el('div', {});
  text.innerHTML = `<b>${name}</b> grew from the scribble on the left.<br>Numbers are weights. <b>y-a-v-a.github.io/vonts</b>`;
  card.append(sketchThumb(scribble(poster)), text);
  const tape = el('div', { class: 'name' });
  stage.append(card, tape);
  word(tape, name, weight, { x: 42, w: 236, h: 84, mid: 62 });
}
