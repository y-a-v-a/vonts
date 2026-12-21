import type { Specimen } from '../generator';
import { SPECIES_IDS, SPECIES_INFO, type SpeciesChoice, type SpeciesId } from '../feral/catalog';
import { contoursToSvgD } from '../geometry/svgPath';
import { el, svgEl } from './svg';

const TOP = 960;
const BOTTOM = -300;

const CHOICES: { id: SpeciesChoice; name: string }[] = [
  { id: 'auto', name: 'Auto' },
  ...SPECIES_IDS.map((id) => ({ id, name: SPECIES_INFO[id].name })),
  { id: 'chimera', name: 'Chimera' },
];

/** The same scribble grown into every species, as a strip of cards to pick from. */
export class LitterStrip {
  private readonly cards = new Map<SpeciesChoice, { button: HTMLButtonElement; svg: SVGSVGElement }>();

  constructor(root: HTMLElement, onPick: (id: SpeciesChoice) => void) {
    for (const { id, name } of CHOICES) {
      const button = el('button', { type: 'button', class: 'mutant empty', 'data-species': id, 'aria-pressed': 'false' }, root);
      const svg = svgEl('svg', { 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet' }, button);
      el('span', { text: name }, button);
      button.addEventListener('click', () => onPick(id));
      this.cards.set(id, { button, svg });
    }
  }

  /** `grown` is what the scribble actually turned into; it differs from the choice in auto mode. */
  select(choice: SpeciesChoice, grown: SpeciesId | 'chimera' | null = null): void {
    for (const [id, { button }] of this.cards) {
      button.setAttribute('aria-pressed', String(id === choice));
      button.classList.toggle('grown', choice === 'auto' && id === grown);
    }
  }

  update(litter: Specimen[], auto: SpeciesId | 'chimera' | null): void {
    const by = new Map(litter.map((s) => [s.species, s.glyphs]));
    // A chimera is one letter each from two species that look nothing alike.
    const mixed = [by.get('melt')?.[0], by.get('echo')?.[1]].filter((g) => g !== undefined);
    for (const [id, { button, svg }] of this.cards) {
      const glyphs = id === 'chimera' ? mixed : id === 'auto' ? (auto && auto !== 'chimera' ? by.get(auto) : mixed) : by.get(id);
      if (!glyphs?.length) continue;
      svg.replaceChildren();
      let x = 0;
      for (const g of glyphs) {
        svgEl('path', { transform: `translate(${x} 0) scale(1 -1)`, d: contoursToSvgD(g.contours) }, svg);
        x += g.advance;
      }
      svg.setAttribute('viewBox', `-60 ${-TOP} ${x + 120} ${TOP - BOTTOM}`);
      button.classList.remove('empty');
    }
  }

  clear(): void {
    for (const { button, svg } of this.cards.values()) {
      svg.replaceChildren();
      button.classList.add('empty');
      button.classList.remove('grown');
    }
  }
}
