import './style.css';
import './rooms.css';
import './about.css';
import clawUrl from './assets/fonts/vonts-claw.otf?url';
import quillUrl from './assets/fonts/vonts-quill.otf?url';
import slabUrl from './assets/fonts/vonts-slab.otf?url';
import type { SpeciesId } from './feral/catalog';
import { contoursToSvgD } from './geometry/svgPath';
import type { GlyphData } from './glyphs/glyph';
import { SCRIBBLES } from './sketch/presets';
import { el, svgEl } from './ui/svg';
import { sketchThumb } from './ui/thumb';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** One frame of line boil, as on the drawing page. */
const FRAME_MS = 140;

/** A few letters that the real generator grows on the spot, from the preset that the figure names. */
class Giant {
  private readonly button = el('button', { type: 'button' });
  private readonly svg = svgEl('svg', { 'aria-hidden': 'true', preserveAspectRatio: 'xMinYMax' }, this.button);
  private readonly doc;
  private seed = 1;
  private frame = 0;
  private timer?: ReturnType<typeof setInterval>;
  private letters: GlyphData[] = [];

  constructor(private readonly figure: HTMLElement) {
    const { scribble, text } = figure.dataset;
    this.doc = SCRIBBLES.find((p) => p.id === scribble)!.doc;
    this.button.setAttribute('aria-label', `The letter ${text![0]}, grown from a scribble. Press for another one.`);
    this.button.addEventListener('click', () => {
      this.seed++;
      void this.grow();
    });
    this.button.addEventListener('pointerenter', () => this.boil());
    figure.prepend(this.button);
    figure.closest('.room')!.querySelector('.seed')!.append(sketchThumb(this.doc));
  }

  async grow(): Promise<void> {
    const { generate } = await import('./generator');
    const { species, text, weight } = this.figure.dataset;
    const { glyphs } = generate(this.doc, {
      weight: Number(weight),
      feral: 0.8,
      seed: this.seed,
      species: species as SpeciesId,
      chars: [...new Set(text)],
    });
    this.letters = [...text!].map((c) => glyphs.find((g) => g.char === c)!);
    this.draw();
    this.boil();
  }

  /** Flicks through the takes of each letter, and comes to rest where it began. */
  private boil(): void {
    clearInterval(this.timer);
    this.frame = 0;
    if (calm.matches || this.figure.classList.contains('ages')) return this.draw();
    this.timer = setInterval(() => {
      if (++this.frame === 6) clearInterval(this.timer);
      this.draw();
    }, FRAME_MS);
  }

  private draw(): void {
    const ages = this.figure.classList.contains('ages');
    let [x, left, right, top, bottom] = [0, Infinity, -Infinity, Infinity, -Infinity];
    const labels: [number, string][] = [];
    const paths: SVGElement[] = this.letters.map((g, i) => {
      const takes = [g, ...(g.alternates ?? [])].map((t) => t.contours);
      // The box fits every take, so nothing jumps.
      for (const p of takes.flat(2)) {
        left = Math.min(left, x + p.x);
        right = Math.max(right, x + p.x);
        top = Math.min(top, -p.y);
        bottom = Math.max(bottom, -p.y);
      }
      // Mold is youngest in its last take.
      const take = ages ? [2, 0, 1][i] : (i + this.frame) % takes.length;
      if (ages) labels.push([x + Math.min(...takes[2].flat().map((p) => p.x)), `Day ${[1, 3, 7][i]}`]);
      const path = svgEl('path', { transform: `translate(${x} 0) scale(1 -1)`, d: contoursToSvgD(takes[take]) });
      x += g.advance;
      return path;
    });
    for (const [at, text] of labels) {
      const label = svgEl('text', { x: at, y: bottom + 120 });
      label.textContent = text;
      paths.push(label);
    }
    if (ages) bottom += 145;
    this.svg.setAttribute('viewBox', `${left} ${top} ${right - left} ${bottom - top}`);
    this.svg.replaceChildren(...paths);
  }
}

// Every letter starts to grow just before it scrolls into view.
const giants = new Map([...document.querySelectorAll<HTMLElement>('.giant')].map((f) => [f as Element, new Giant(f)]));
const near = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      void giants.get(target)!.grow();
    }
  },
  { rootMargin: '0px 0px 30%' },
);
for (const figure of giants.keys()) near.observe(figure);

for (const figure of document.querySelectorAll('.posters figure')) {
  const name = figure.querySelector('b')!.textContent!;
  el('a', { href: figure.querySelector('img')!.src, download: `vonts-${name.toLowerCase()}.png`, text: 'Save as picture' }, figure.querySelector('figcaption')!);
}

for (const [id, url] of [['claw', clawUrl], ['slab', slabUrl], ['quill', quillUrl]]) document.querySelector<HTMLAnchorElement>(`#${id}-download`)!.href = url;
