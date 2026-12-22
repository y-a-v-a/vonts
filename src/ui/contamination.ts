import type { SketchDoc } from '../sketch/model';
import { handOf } from '../sketch/culture';
import { type Host, type Shape, outbreak } from '../sketch/outbreak';
import { DISH } from '../sketch/pad';
import { docSeed } from '../style/features';
import type { Gesture } from '../feral/genome';
import { clamp } from '../geometry/vec';
import { Growth } from './growth';
import { svgEl } from './svg';

/** Where mold grows, the closest to the dish first. Insets are in CSS pixels. */
const HOSTS: { on: string; inset: number; patches: number; size: number; from: number; to: number; round?: boolean }[] = [
  { on: '.pad-frame', inset: 30, patches: 13, size: 1.4, from: 0.3, to: 0.95, round: true },
  { on: '.credit', inset: 8, patches: 3, size: 0.9, from: 0.6, to: 0.95 },
  { on: '.mutant', inset: 8, patches: 1, size: 0.85, from: 0.6, to: 1.02 },
  { on: '.cell', inset: 5, patches: 1, size: 0.5, from: 0.72, to: 1.3 },
  { on: '.panel', inset: 15, patches: 5, size: 1.15, from: 0.66, to: 0.96 },
  { on: '.step .num', inset: 6, patches: 1, size: 0.8, from: 0.76, to: 0.94, round: true },
  { on: '.step', inset: 4, patches: 2, size: 0.8, from: 0.8, to: 0.95 },
];

/** Whatever has to stay legible or clickable. */
const CLEAN = `button:not(.mutant, .cell), input, output, label, .presets, .toolbar, .actions, .tagline, .hint,
  .reading > *, .credit p, .credit-thumb, .tape, .caption, .empty-note`;

/** Air between the edge of the pad and the rim of the dish. */
const AIR = DISH.center - DISH.rim - DISH.min;

/** How much further the slider has to go for a patch to be full-grown. */
const SPREAD = 0.14;
/** Time to creep over the whole page, and to retreat. */
const CREEP_MS = 3200;
const RETREAT_MS = 1100;

interface Site {
  el: HTMLElement;
  svg: SVGSVGElement;
  /** What the page looked like when this was grown. */
  lay: string;
  patches: { at: number; growth: Growth }[];
  timer?: ReturnType<typeof setTimeout>;
}

/** What gets out of the dish and onto the page. The feral slider sets how far. */
export class Contamination {
  private readonly sites: Site[];
  private strain: { hand: Gesture; seed: number } | null = null;
  /** The feral setting the mold has crept up to by now. */
  private grown = 0;
  /** Sections to measure again. They take turns, one per frame, to keep the page smooth. */
  private readonly due = new Set<Site>();

  constructor(
    sections: Iterable<HTMLElement>,
    private readonly pad: Element,
  ) {
    this.sites = [...sections].map((el) => ({ el, svg: svgEl('svg', { class: 'mold', 'aria-hidden': 'true' }, el), lay: '', patches: [] }));
    const watch = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const site = this.sites.find((s) => s.el === target)!;
        clearTimeout(site.timer);
        site.timer = setTimeout(() => this.due.add(site), 120);
      }
    });
    for (const { el } of this.sites) watch.observe(el);
  }

  /** The strain that grew in the dish gets out. A new drawing starts a new outbreak. */
  infect(doc: SketchDoc): void {
    const hand = handOf(doc);
    const seed = docSeed(doc);
    if (!hand) return;
    if (seed !== this.strain?.seed) this.grown = 0;
    this.strain = { hand, seed };
    const home = this.sites.find((s) => s.el.contains(this.pad));
    for (const site of home ? [home, ...this.sites] : this.sites) this.due.add(site);
  }

  /** Moves the mold toward a feral setting by `dt` milliseconds, or all at once when it has to hold still. */
  tend(feral: number, dt: number, still: boolean): void {
    for (const site of this.due) {
      this.due.delete(site);
      this.settle(site);
      break;
    }
    if (feral === this.grown) return;
    if (still) this.grown = feral;
    else this.grown = feral > this.grown ? Math.min(feral, this.grown + dt / CREEP_MS) : Math.max(feral, this.grown - dt / RETREAT_MS);
    for (const site of this.sites) this.show(site);
  }

  private show({ patches }: Site): void {
    for (const { at, growth } of patches) growth.show(clamp((this.grown - at) / SPREAD, 0, 1));
  }

  /** Measures a section and grows its mold, unless nothing has moved since the last time. */
  private settle(site: Site): void {
    if (!this.strain) return;
    const { el, svg } = site;
    const { hand, seed } = this.strain;
    const unit = this.pad.getBoundingClientRect().width / DISH.size;
    const from = el.getBoundingClientRect();
    if (!unit || !from.width) return;
    const shape = (r: DOMRect, round?: boolean): Shape => ({
      x: Math.round((r.left - from.left) / unit),
      y: Math.round((r.top - from.top) / unit),
      w: Math.round(r.width / unit),
      h: Math.round(r.height / unit),
      round,
    });
    const hosts: Host[] = [];
    HOSTS.forEach(({ on, inset, round, ...rest }, kind) =>
      el.querySelectorAll(on).forEach((host, i) => {
        let box = shape(on === '.step' ? textBox(host) : host.getBoundingClientRect(), round);
        if (!box.w || !box.h) return;
        if (host.contains(this.pad)) box = { x: box.x + AIR, y: box.y + AIR, w: 2 * DISH.rim, h: 2 * DISH.rim, round };
        hosts.push({ ...rest, id: (this.sites.indexOf(site) * 10 + kind) * 1000 + i, shape: box, inset: inset / unit });
      }),
    );
    const clean = [...el.querySelectorAll(CLEAN)].map((c) => shape(c.getBoundingClientRect())).filter((s) => s.w && s.h);
    // Nothing may stick out of the window, or it would scroll sideways.
    const page = { x: (4 - from.left) / unit, y: -10 / unit, w: (document.documentElement.clientWidth - 8) / unit, h: (from.height + 20) / unit };
    const lay = JSON.stringify([seed, unit, page, hosts, clean]);
    if (lay === site.lay) return;
    site.lay = lay;
    svg.replaceChildren();
    const layer = svgEl('g', { transform: `scale(${unit})` }, svg);
    // Patches run into each other, so every thread lies under every colony.
    const threads = svgEl('g', { class: 'threads' }, layer);
    const colonies = svgEl('g', {}, layer);
    site.patches = outbreak(hosts, clean, page, hand, seed).map(({ at, culture }) => ({
      at,
      growth: new Growth(svgEl('g', {}, threads), colonies, culture, true),
    }));
    this.show(site);
  }
}

/** Just the words of a heading, which may be a lot narrower than its box. */
function textBox(el: Element): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(el.lastChild ?? el);
  return range.getBoundingClientRect();
}
