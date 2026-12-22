import { CHARSET } from '../glyphs/charset';
import type { GlyphData } from '../glyphs/glyph';
import { contoursToSvgD } from '../geometry/svgPath';
import { el, svgEl } from './svg';

/** Visible vertical window for glyph cells, in font units (y-up). */
const TOP = 960;
const BOTTOM = -340;

export class GlyphGrid {
  private readonly cells = new Map<string, { fig: HTMLElement; svg: SVGSVGElement; path: SVGPathElement; takes: string[] }>();
  private boiling: ReturnType<typeof setInterval> | undefined;

  constructor(root: HTMLElement, onPick?: (char: string) => void) {
    CHARSET.forEach((ch, i) => {
      const fig = el('button', { type: 'button', class: 'cell empty', 'data-char': ch, 'data-testid': 'glyph-cell', 'aria-label': `Glyph ${ch}` }, root);
      fig.style.setProperty('--i', String(i));
      fig.addEventListener('click', () => !fig.classList.contains('empty') && onPick?.(ch));
      const svg = svgEl('svg', { viewBox: `0 ${-TOP} 1000 ${TOP - BOTTOM}`, 'aria-hidden': 'true' }, fig);
      svgEl('line', { x1: -2000, x2: 3000, y1: 0, y2: 0, class: 'baseline' }, svg);
      const path = svgEl('path', { transform: 'scale(1 -1)', class: 'glyph' }, svg);
      el('span', { class: 'caption', text: ch }, fig);
      this.cells.set(ch, { fig, svg, path, takes: [] });
      fig.addEventListener('pointerenter', () => this.boil(ch));
      fig.addEventListener('pointerleave', () => this.settle(ch));
    });
  }

  /** Flick through a letter's takes, like the line boil of a hand-drawn cartoon. */
  private boil(ch: string): void {
    clearInterval(this.boiling);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let i = 0;
    this.boiling = setInterval(() => {
      const { path, takes } = this.cells.get(ch)!;
      if (takes.length > 1) path.setAttribute('d', takes[++i % takes.length]);
    }, 130);
  }

  private settle(ch: string): void {
    clearInterval(this.boiling);
    const { path, takes } = this.cells.get(ch)!;
    if (takes.length) path.setAttribute('d', takes[0]);
  }

  clear(): void {
    for (const cell of this.cells.values()) {
      const { fig, path } = cell;
      cell.takes = [];
      path.removeAttribute('d');
      fig.classList.add('empty');
      fig.classList.remove('from-sketch');
    }
  }

  update(glyphs: GlyphData[]): void {
    for (const g of glyphs) {
      const cell = this.cells.get(g.char);
      if (!cell) continue;
      const width = Math.max(1000, g.advance + 100);
      cell.svg.setAttribute('viewBox', `${(g.advance - width) / 2} ${-TOP} ${width} ${TOP - BOTTOM}`);
      cell.takes = [g, ...(g.alternates ?? [])].map((take) => contoursToSvgD(take.contours));
      cell.path.setAttribute('d', cell.takes[0]);
      cell.fig.classList.remove('empty');
      cell.fig.classList.toggle('from-sketch', !!g.fromSketch);
      cell.fig.title = g.fromSketch ? `${g.char}: your drawing` : g.char;
    }
  }
}
