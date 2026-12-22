import type { Vec } from '../geometry/vec';
import { type SketchDoc, type SketchPath, pathToInk, pathToSvgD } from '../sketch/model';
import { type Sample, smoothTrail } from '../sketch/freehand';
import { brush } from '../geometry/brush';
import { contoursToSvgD } from '../geometry/svgPath';
import type { ToolController } from '../sketch/tools';
import { DISH, PAD_GUIDES } from '../sketch/pad';
import { svgEl } from './svg';

const f = (n: number) => Math.round(n * 10) / 10;

/** Freehand ink on the pad: slow is thick, fast is thin. */
const inkWidth = (ink: number) => 1.6 + 7.5 * ink * ink + 2 * ink;

/** Renders the sketch document and tool overlays into the pad SVG, on top of the dish, and forwards pointer input. */
export class SketchView {
  private readonly guides: SVGGElement;
  private readonly ink: SVGGElement;
  private readonly overlay: SVGGElement;
  private frame = 0;
  /** The finger, pen or mouse that is drawing. Others are ignored until it lets go. */
  private pointer: number | null = null;

  constructor(
    private readonly svg: SVGSVGElement,
    private readonly tools: ToolController,
  ) {
    svg.setAttribute('viewBox', `${DISH.min} ${DISH.min} ${DISH.size} ${DISH.size}`);
    this.guides = svgEl('g', { class: 'guides' }, svg);
    this.ink = svgEl('g', { class: 'ink' }, svg);
    this.overlay = svgEl('g', { class: 'overlay' }, svg);
    this.drawGuides();
    this.bindPointer();
    new ResizeObserver(() => this.updateHitRadius()).observe(svg);
    this.updateHitRadius();
    this.render();
  }

  /** Coalesce renders to one per frame. */
  requestRender(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private updateHitRadius(): void {
    this.tools.hitRadius = 9 * this.unitsPerPx;
  }

  private get unitsPerPx(): number {
    return DISH.size / (this.svg.getBoundingClientRect().width || DISH.size);
  }

  private toDoc(e: PointerEvent): Vec {
    const r = this.svg.getBoundingClientRect();
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      x: round(DISH.min + ((e.clientX - r.left) / r.width) * DISH.size),
      y: round(DISH.min + ((e.clientY - r.top) / r.height) * DISH.size),
    };
  }

  /** All pointer samples behind an event; browsers batch them up between frames. */
  private trailOf(e: PointerEvent): Sample[] {
    const batch = e.getCoalescedEvents?.() ?? [];
    return (batch.length ? batch : [e]).map((c) => ({
      ...this.toDoc(c),
      t: c.timeStamp,
      pressure: e.pointerType === 'pen' ? c.pressure : undefined,
    }));
  }

  private bindPointer(): void {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (this.pointer !== null) return;
      this.pointer = e.pointerId;
      svg.setPointerCapture(e.pointerId);
      this.tools.pointerDown(this.toDoc(e), { alt: e.altKey, shift: e.shiftKey, trail: this.trailOf(e) });
    });
    const stranger = (e: PointerEvent) => this.pointer !== null && e.pointerId !== this.pointer;
    svg.addEventListener('pointermove', (e) => {
      if (stranger(e)) return;
      this.tools.pointerMove(this.toDoc(e), { alt: e.altKey, shift: e.shiftKey, trail: this.tools.trail ? this.trailOf(e) : undefined });
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.pointer) return;
      this.pointer = null;
      if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
      if (this.tools.isDragging || e.type === 'pointerup') this.tools.pointerUp(this.toDoc(e));
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    // Capture always ends with the stroke. Should the browser skip the other two, the pad must not stay locked.
    svg.addEventListener('lostpointercapture', up);
    svg.addEventListener('pointerleave', (e) => {
      if (!stranger(e)) this.tools.pointerLeave();
    });
    svg.addEventListener('dblclick', (e) => {
      e.preventDefault();
      if (this.tools.tool === 'pen') this.tools.key('Enter');
    });
  }

  private drawGuides(): void {
    const lines: [keyof typeof PAD_GUIDES, string][] = [
      ['ascender', 'ascender'],
      ['capHeight', 'cap height'],
      ['xHeight', 'x-height'],
      ['baseline', 'baseline'],
      ['descender', 'descender'],
    ];
    for (const [key, label] of lines) {
      const y = PAD_GUIDES[key];
      const chord = (at: number) => Math.sqrt(DISH.agar ** 2 - (at - DISH.center) ** 2);
      const half = chord(y);
      svgEl('line', { x1: DISH.center - half, x2: DISH.center + half, y1: y, y2: y, class: `guide guide-${key}` }, this.guides);
      const t = svgEl('text', { x: DISH.center - Math.min(half, chord(y - 28)) + 22, y: y - 8, class: 'guide-label' }, this.guides);
      t.textContent = label;
    }
  }

  private wet(pts: Vec[], ink: number[]): void {
    svgEl('path', { d: contoursToSvgD(brush(pts, (k) => inkWidth(ink[k]), true, 0.25)), class: 'wet' }, this.ink);
  }

  render(): void {
    const { doc, tool, activePath, selection, hover } = this.tools;
    this.ink.replaceChildren();
    this.overlay.replaceChildren();
    const u = this.unitsPerPx;

    doc.paths.forEach((path, i) => {
      const freehand = path.anchors.some((a) => a.ink !== undefined);
      svgEl('path', { d: pathToSvgD(path), class: freehand ? 'stroke spine' : 'stroke', 'data-path': i }, this.ink);
      if (freehand) {
        const { pts, ink } = pathToInk(path);
        this.wet(pts, ink);
      }
    });
    const trail = this.tools.trail;
    if (trail && trail.length > 1) {
      const { pts, ink } = smoothTrail(trail);
      this.wet(pts, ink);
    }

    // Rubber band for the next pen segment.
    if (tool === 'pen' && activePath !== null && hover && !this.tools.isDragging) {
      const path = doc.paths[activePath];
      const last = path?.anchors[path.anchors.length - 1];
      if (last) {
        const c1 = last.hout ?? last;
        svgEl(
          'path',
          { d: `M${f(last.x)} ${f(last.y)} C${f(c1.x)} ${f(c1.y)} ${f(hover.x)} ${f(hover.y)} ${f(hover.x)} ${f(hover.y)}`, class: 'rubber' },
          this.overlay,
        );
        const first = path.anchors[0];
        if (path.anchors.length > 1 && Math.hypot(hover.x - first.x, hover.y - first.y) <= this.tools.hitRadius)
          svgEl('circle', { cx: first.x, cy: first.y, r: 9 * u, class: 'close-hint' }, this.overlay);
      }
    }

    const showPath = (path: SketchPath, pi: number, withHandles: boolean) => {
      path.anchors.forEach((a, ai) => {
        const selected = selection?.pathIndex === pi && selection.anchorIndex === ai;
        if (withHandles)
          for (const h of [a.hin, a.hout])
            if (h && Math.hypot(h.x - a.x, h.y - a.y) > 0.5) {
              svgEl('line', { x1: a.x, y1: a.y, x2: h.x, y2: h.y, class: 'handle-line' }, this.overlay);
              svgEl('circle', { cx: h.x, cy: h.y, r: 4 * u, class: 'handle' }, this.overlay);
            }
        const s = (selected ? 5 : 4) * u;
        svgEl(
          'rect',
          { x: a.x - s, y: a.y - s, width: 2 * s, height: 2 * s, class: selected ? 'anchor selected' : 'anchor' },
          this.overlay,
        );
      });
    };

    if (tool === 'pen' && activePath !== null && doc.paths[activePath]) showPath(doc.paths[activePath], activePath, true);
    if (tool === 'select') {
      doc.paths.forEach((p, i) => {
        const isSel = selection?.pathIndex === i;
        if (isSel) showPath(p, i, true);
        else
          p.anchors.forEach((a) =>
            svgEl('rect', { x: a.x - 3 * u, y: a.y - 3 * u, width: 6 * u, height: 6 * u, class: 'anchor faint' }, this.overlay),
          );
      });
      if (selection && selection.anchorIndex === null) {
        const inkPath = this.ink.querySelector(`[data-path="${selection.pathIndex}"]`);
        inkPath?.classList.add('selected');
      }
    }
    this.svg.dataset.tool = tool;
  }

  static docIsEmpty(doc: SketchDoc): boolean {
    return !doc.paths.some((p) => p.anchors.length > 1);
  }
}
