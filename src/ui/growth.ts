import type { Culture } from '../sketch/culture';
import type { Polyline, Vec } from '../geometry/vec';
import { svgEl } from './svg';

const f = (n: number) => Math.round(n * 10) / 10;
const closed = (pl: Polyline, o: Vec) => 'M' + pl.map((p) => `${f(p.x - o.x)} ${f(p.y - o.y)}`).join('L') + 'Z';

/** A culture on the page. It is drawn once; `show` says how far it has grown. */
export class Growth {
  private readonly stages: SVGPathElement[][];
  private readonly spots: { g: SVGGElement; p: Vec; late: number }[];
  private shown = -1;

  /** Threads are drawn in `under`, colonies in `over`. `cased` gives the threads an outline, so they stand out on any background. */
  constructor(under: SVGElement, over: SVGElement, { colonies, rounds, heads }: Culture, cased = false) {
    this.stages = rounds.map(() => []);
    const threads = rounds.map((steps) => steps.map(([a, b]) => `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`).join(''));
    const tips = heads.map((ps) => ps.map((p) => `M${f(p.x)} ${f(p.y)}h0`).join(''));
    const lay = (ds: string[], name: string, width: (i: number) => number) =>
      ds.forEach((d, i) => this.stages[i].push(svgEl('path', { d, class: name, 'stroke-width': f(width(i)) }, under)));
    const thread = (i: number) => 6.2 - (3.6 * i) / rounds.length;
    if (cased) {
      lay(threads, 'casing', (i) => thread(i) + 5);
      lay(tips, 'casing', () => 16);
    }
    lay(threads, 'thread', thread);
    lay(tips, 'head', () => 11);
    this.spots = colonies.map(({ p, late, kind, outlines }) => {
      const g = svgEl('g', { class: `colony kind-${kind}` }, over);
      outlines.forEach((o, i) => svgEl('path', { d: closed(o, p), class: `zone-${i}` }, g));
      return { g, p, late };
    });
  }

  /** 0 is nothing yet, 1 is full-grown. */
  show(grown: number): void {
    if (grown === this.shown) return;
    this.shown = grown;
    const round = grown * this.stages.length;
    this.stages.forEach((paths, i) => paths.forEach((p) => p.classList.toggle('on', i < round)));
    for (const { g, p, late } of this.spots) {
      const t = Math.max(0, (grown - late) / (1 - late));
      const scale = 1 - (1 - t) ** 2.2;
      g.setAttribute('transform', `translate(${f(p.x)} ${f(p.y)}) scale(${scale.toFixed(3)})`);
    }
  }
}
