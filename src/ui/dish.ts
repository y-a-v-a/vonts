import { type SketchDoc } from '../sketch/model';
import { inoculate } from '../sketch/culture';
import { DISH } from '../sketch/pad';
import type { Vec } from '../geometry/vec';
import { Growth } from './growth';
import { svgEl } from './svg';

const f = (n: number) => Math.round(n * 10) / 10;
const { center: C, agar, wall, rim } = DISH;

const at = (r: number, deg: number): Vec => ({ x: C + r * Math.cos((deg * Math.PI) / 180), y: C + r * Math.sin((deg * Math.PI) / 180) });
const arc = (r: number, from: number, to: number) => {
  const [a, b] = [at(r, from), at(r, to)];
  return `M${f(a.x)} ${f(a.y)}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${f(b.x)} ${f(b.y)}`;
};
const ring = (r: number, dx = 0, dy = 0) => `M${C + dx - r} ${C + dy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** Time to bloom from nothing when there is no countdown to follow, and to wither once the pen is back. */
const BLOOM_MS = 900;
const WITHER_MS = 260;

/** The glass, the agar, and what grows on it. */
export class Dish {
  private readonly layer: SVGGElement;
  private growth: Growth | null = null;
  /** How far the culture has grown, 0..1. */
  private grown = 0;

  constructor(svg: SVGSVGElement) {
    const glass = svgEl('g', { class: 'dish', 'aria-hidden': 'true' }, svg);
    const defs = svgEl('defs', {}, glass);
    svgEl('path', { d: ring(agar) }, svgEl('clipPath', { id: 'agar-edge' }, defs));
    const dots = svgEl('pattern', { id: 'agar-dots', width: 17, height: 17, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(32)' }, defs);
    svgEl('circle', { cx: 8, cy: 8, r: 4.6, class: 'dish-dot' }, dots);
    svgEl('path', { id: 'rim-text', d: arc(rim - 28, 152, 28) }, defs);

    svgEl('path', { d: ring(rim, 12, 14), class: 'dish-cast' }, glass);
    svgEl('path', { d: ring(rim), class: 'dish-rim dish-hit' }, glass);
    svgEl('path', { d: ring(wall), class: 'dish-wall' }, glass);
    svgEl('path', { d: ring(agar), class: 'dish-agar' }, glass);
    // Shade in newsprint dots: the sliver of agar that the light from the top left misses.
    svgEl('path', { d: ring(agar) + ring(agar, -34, -40), 'fill-rule': 'evenodd', 'clip-path': 'url(#agar-edge)', class: 'dish-shade' }, glass);
    const mid = (wall + rim) / 2;
    svgEl('path', { d: arc(mid, 196, 238) + arc(mid, 245, 252), class: 'dish-shine' }, glass);
    svgEl('path', { d: Array.from({ length: 9 }, (_, i) => `M${f(at(wall + 7, -22 + i * 3.4).x)} ${f(at(wall + 7, -22 + i * 3.4).y)}L${f(at(rim - 8, -20 + i * 3.4).x)} ${f(at(rim - 8, -20 + i * 3.4).y)}`).join(''), class: 'dish-hatch' }, glass);
    const text = svgEl('text', { class: 'dish-text', dy: 7 }, glass);
    svgEl('textPath', { href: '#rim-text', startOffset: '50%', 'text-anchor': 'middle' }, text).textContent = 'STERILE UNTIL SCRIBBLED';
    this.layer = svgEl('g', { class: 'culture', 'aria-hidden': 'true' }, svg);
  }

  /** Streaks the plate with a new drawing. Nothing shows until it is given time to grow. */
  plant(doc: SketchDoc): void {
    this.layer.replaceChildren();
    this.grown = 0;
    const culture = inoculate(doc);
    this.growth = culture && new Growth(svgEl('g', { class: 'threads' }, this.layer), this.layer, culture);
  }

  /**
   * Moves the culture along by `dt` milliseconds. `target` is how far it should be: a countdown is
   * followed exactly, a jump is animated. With `steps`, growth is only shown in that many stills.
   */
  tend(target: number, dt: number, steps = 0): void {
    const pace = target > this.grown ? dt / BLOOM_MS : -dt / WITHER_MS;
    this.grown = pace > 0 ? Math.min(target, this.grown + pace) : Math.max(target, this.grown + pace);
    this.growth?.show(steps ? Math.floor(target * steps + 1e-6) / steps : this.grown);
  }
}
