import type { GlyphData } from '../glyphs/glyph';
import type { FontInfo } from '../export/otf';

/**
 * Installs the latest generated alphabet as a real web font (via the FontFace API)
 * so the specimen is live, editable text rather than a picture of text.
 */
export class LiveFont {
  private face: FontFace | null = null;
  private n = 0;
  /** The OTF bytes of the installed font, reused for export. */
  buffer: ArrayBuffer | null = null;

  constructor(
    private readonly target: HTMLElement,
    /** Where the family is published as a CSS variable. */
    private readonly scope: HTMLElement = target,
  ) {}

  async install(glyphs: GlyphData[], info: FontInfo): Promise<string> {
    const { fontToArrayBuffer } = await import('../export/otf');
    const buffer = fontToArrayBuffer(glyphs, info);
    const family = `VontsLive${++this.n}`;
    const face = new FontFace(family, buffer.slice(0));
    await face.load();
    document.fonts.add(face);
    if (this.face) document.fonts.delete(this.face);
    this.face = face;
    this.buffer = buffer;
    this.scope.style.setProperty('--live-font', `"${family}"`);
    this.target.dataset.liveFont = family;
    return family;
  }

  clear(): void {
    if (this.face) document.fonts.delete(this.face);
    this.face = null;
    this.buffer = null;
    this.scope.style.removeProperty('--live-font');
    delete this.target.dataset.liveFont;
  }
}
