/** Words, colors and timing of the film. The picture and the soundtrack both read this, so they stay in sync. */

export const [W, H] = [1080, 1920];
export const FPS = 30;

/** 150 beats per minute. Every cut lands on a beat. */
export const BEAT = 0.4;

/** When each scene starts, in seconds. */
export const T = { draw: 0, wait: 2.4, slam: 6.4, abc: 8.8, each: 10.4, feral: 17.6, end: 22.4, stop: 25.6 };
/** The countdown runs for three real seconds from here. */
export const COUNT = T.wait + BEAT;
/** How long one scribble of the montage is on screen. */
export const SHOT = 3 * BEAT;
/** The feral slider reaches the end, and the tape goes up. */
export const FAIL = T.feral + 8 * BEAT;
/** The name has run through the species and lands. */
export const LAND = T.end + 3 * BEAT;

export const INK = '#171512';
export const PAPER = '#fffdf8';
export const RED = '#ff5a36';
export const TEAL = '#45b79c';
export const SUN = '#d8e04a';
export const PINK = '#ff8fb1';
export const AGAR = '#f1e6a4';

/** The fonts, as preset scribble and feral setting. The film grows them with the real generator. */
export const FONTS = [
  'claws-80',
  'spiral-80',
  'swell-80',
  'nest-80',
  'rage-80',
  'curls-80',
  'streak-0',
  'streak-20',
  'streak-40',
  'streak-60',
  'streak-80',
  'streak-100',
] as const;
export type FontId = (typeof FONTS)[number];

/** The montage: a scribble, a word in the font it grows into, and the name of that species. */
export const SHOTS: { id: string; font: FontId; text: string; name: string; bg: string; fg: string }[] = [
  { id: 'spiral', font: 'spiral-80', text: 'Spin', name: 'Eclipse', bg: SUN, fg: INK },
  { id: 'swell', font: 'swell-80', text: 'Wave', name: 'Signal', bg: INK, fg: PAPER },
  { id: 'nest', font: 'nest-80', text: 'Knot', name: 'Gouge', bg: PINK, fg: INK },
  { id: 'rage', font: 'rage-80', text: 'RIOT', name: 'Shard', bg: RED, fg: INK },
  { id: 'curls', font: 'curls-80', text: 'Loop', name: 'Tangle', bg: AGAR, fg: INK },
  { id: 'streak', font: 'streak-80', text: 'Grow', name: 'Mold', bg: TEAL, fg: INK },
];

/** The name, in one font after the other. It stays in the last one. */
export const LOGOS: FontId[] = ['streak-100', 'nest-80', 'rage-80', 'spiral-80', 'curls-80', 'streak-100', 'claws-80'];

export const COPY = {
  scribble: ['Scribble', 'something'],
  wait: ['Wait three', 'seconds'],
  slam: ['It', 'grows', 'letters'],
  glyphs: ['62 glyphs', 'three takes on each'],
  each: ['Every scribble', 'grows its own type'],
  feral: ['Then turn it', 'feral'],
  fail: 'containment failed',
  end: ['Your scribble', 'is a typeface'],
  url: 'y-a-v-a.github.io/vonts',
  small: 'Free, in your browser. Exports a real .otf',
};
