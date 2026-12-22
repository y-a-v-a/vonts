/** Names only, no geometry, so the page can list species without loading what grows them. */
export const SPECIES_INFO = {
  thorn: { name: 'Thorn', blurb: 'Strokes sharpen into needles and grow barbs where your hand turned hard.' },
  tangle: { name: 'Tangle', blurb: 'The pen never lifts: every stem performs your scribble, lap after lap.' },
  gouge: { name: 'Gouge', blurb: 'Slabs of black with your scribble scratched straight through.' },
  eclipse: { name: 'Eclipse', blurb: 'Your scribble closes into stained glass and swaps black for white.' },
  shard: { name: 'Shard', blurb: 'Letters break along your straightest lines and blow apart.' },
  glitch: { name: 'Glitch', blurb: 'Scanlines tear sideways, following the sway of the drawing.' },
  signal: { name: 'Signal', blurb: 'Every line repeats your gesture and runs on from letter to letter.' },
  echo: { name: 'Echo', blurb: 'Shockwaves leave each letter at the rhythm of your hand.' },
  melt: { name: 'Melt', blurb: 'Too hot to hold its shape. Drips where the rhythm lets go.' },
  fur: { name: 'Fur', blurb: 'Hair stands on end along every stroke, combed by your gesture.' },
  web: { name: 'Web', blurb: 'String art: the times table comes from your loops and crossings.' },
  swarm: { name: 'Swarm', blurb: 'Letters made of nothing but small copies of your scribble.' },
  benday: { name: 'Ben Day', blurb: 'Cheap newsprint dots, blown away along the drawing.' },
  mold: { name: 'Mold', blurb: 'Colonies spread from where your hand lingered. Three takes, three ages.' },
} satisfies Record<string, { name: string; blurb: string }>;

export type SpeciesId = keyof typeof SPECIES_INFO;
export const SPECIES_IDS = Object.keys(SPECIES_INFO) as SpeciesId[];

/** Above this feral setting letters start to infect each other and jump out of line. */
export const RABID = 0.88;

/** `auto` lets the drawing decide, `chimera` gives every letter a species of its own. */
export type SpeciesChoice = SpeciesId | 'auto' | 'chimera';
