/**
 * The soundtrack of the film. Everything is synthesized here, so there is no music license to worry about.
 * It reads the same timing as the picture (screenplay.ts), so every hit lands on its cut.
 */
import { BEAT, COUNT, FAIL, LAND, SHOT, SHOTS, T } from './screenplay';

/** Twice the usual rate, so the distortion has room above what you can hear. */
const RATE = 96000;
const N = Math.round(RATE * T.stop);
const left = new Float32Array(N);
const right = new Float32Array(N);

let state = 1234567;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const noise = () => random() * 2 - 1;

/** Adds a sound of `length` seconds at time `at`. `pan` runs from -1 to 1. */
function play(at: number, length: number, gain: number, pan: number, sound: (t: number, i: number) => number): void {
  const start = Math.round(at * RATE);
  const angle = ((pan + 1) * Math.PI) / 4;
  const [l, r] = [gain * Math.cos(angle) * 1.414, gain * Math.sin(angle) * 1.414];
  for (let i = 0; i < Math.round(length * RATE) && start + i < N; i++) {
    const x = sound(i / RATE, i);
    if (start + i < 0) continue;
    left[start + i] += x * l;
    right[start + i] += x * r;
  }
}

/** A state variable filter. */
function filter(): (x: number, hz: number, damping: number, out: 'low' | 'band' | 'high') => number {
  let [low, band] = [0, 0];
  return (x, hz, damping, out) => {
    const c = 2 * Math.sin((Math.PI * Math.min(hz, RATE / 7)) / RATE);
    low += c * band;
    const high = x - low - damping * band;
    band += c * high;
    return out === 'low' ? low : out === 'high' ? high : band;
  };
}

function lowpass(hz: number): (x: number) => number {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  let y = 0;
  return (x) => (y += k * (x - y));
}

/** The phase of a tone, whose pitch may change over time. */
function phase(): (hz: number) => number {
  let p = 0;
  return (hz) => (p += (2 * Math.PI * hz) / RATE);
}

/** The same for a sawtooth, from 0 to 1. */
function saw(p = 0): (hz: number) => number {
  return (hz) => (p = (p + hz / RATE) % 1);
}

// ---------------------------------------------------------------- drums

function kick(at: number, gain = 1): void {
  const p = phase();
  play(at, 0.32, gain, 0, (t) => Math.tanh(2.2 * Math.sin(p(46 + 150 * Math.exp(-t * 42)))) * Math.exp(-t * 11) + (t < 0.004 ? noise() * 0.5 : 0));
}

function snare(at: number, gain = 1): void {
  const [p, body, wires] = [phase(), filter(), filter()];
  play(at, 0.26, gain, 0.05, (t) => {
    const drum = 0.7 * Math.sin(p(185 + 90 * Math.exp(-t * 60))) * Math.exp(-t * 24);
    const n = noise();
    return Math.tanh(1.6 * (drum + (body(n, 2400, 0.9, 'band') * 0.6 + wires(n, 5200, 1, 'high') * 0.32) * Math.exp(-t * 17)));
  });
}

function hat(at: number, gain = 1): void {
  const f = filter();
  play(at, 0.12, gain * 0.32, 0.35, (t) => f(noise(), 8500, 0.8, 'high') * Math.exp(-t * 55));
}

function crash(at: number, gain = 1): void {
  for (const pan of [-0.6, 0.6]) {
    const f = filter();
    play(at, 1.5, gain * 0.24, pan, (t) => f(noise(), 5600, 0.7, 'high') * Math.exp(-t * 3.2));
  }
}

function boom(at: number, gain = 1): void {
  const p = phase();
  play(at, 0.9, gain, 0, (t) => Math.tanh(1.8 * Math.sin(p(34 + 80 * Math.exp(-t * 16)))) * Math.exp(-t * 4.2));
}

// ---------------------------------------------------------------- strings

const NOTES = { E: 82.41, G: 98, A: 110, B: 123.47, C: 130.81, D: 146.83 };
type Note = keyof typeof NOTES;

/** A power chord through a cranked amp, once on each side. `dirt` is 0..1. `mute` is how hard the palm damps it. */
function chord(at: number, note: Note, length: number, gain = 1, dirt = 0.4, mute = 0): void {
  for (const side of [-1, 1]) {
    const strings = [1, 1.4983, 2, 0.5].map((ratio, i) => ({
      hz: NOTES[note] * ratio * (1 + side * 0.0025 * (i + 1)),
      level: [1, 0.8, 0.5, 0.6][i],
      p: saw(random()),
    }));
    const [cabinet, speaker, mids, rumble] = [lowpass(4200), lowpass(5200), filter(), lowpass(70)];
    play(at, length + 0.03, gain * 0.3, side * 0.75, (t) => {
      let x = 0;
      for (const { hz, level, p } of strings) x += (2 * p(hz * (1 + dirt * 0.006 * Math.sin(t * 37 + side))) - 1) * level;
      const release = t > length ? Math.max(0, 1 - (t - length) / 0.03) : 1;
      const swell = Math.min(1, t / 0.002) * (mute ? Math.exp(-t * mute) : 1) * release;
      const hot = Math.tanh(x * swell * (3 + 14 * dirt));
      const y = speaker(cabinet(Math.tanh(1.5 * (hot - rumble(hot)))));
      return (y + 0.7 * mids(y, 1700, 0.8, 'band')) * Math.min(1, swell * 3);
    });
  }
}

function bass(at: number, note: Note, length: number, gain = 1): void {
  const [p, f] = [saw(), lowpass(900)];
  play(at, length, gain * 0.42, 0, (t) => {
    const x = p(NOTES[note] / 2);
    return f(Math.tanh(3 * (2 * x - 1) + Math.sin(2 * Math.PI * x))) * Math.min(1, t / 0.003) * Math.min(1, (length - t) / 0.02);
  });
}

// ---------------------------------------------------------------- the lab

/** A pen on agar: dry noise that follows the speed of the hand. */
function scratch(at: number, length: number, gain = 1, from = 1500, to = 4200): void {
  const [tip, air] = [filter(), filter()];
  let grain = 0;
  play(at, length, gain * 0.9, -0.15, (t, i) => {
    const x = t / length;
    if (i % 260 === 0) grain = 0.35 + 0.65 * random();
    const hz = from + (to - from) * Math.sin(Math.PI * x * 0.8);
    return (tip(noise(), hz, 0.35, 'band') * 0.5 + air(noise(), hz * 2.1, 0.5, 'band') * 0.25) * grain * Math.sin(Math.PI * Math.min(1, x * 1.02)) ** 0.5;
  });
}

function bell(at: number, hz: number, gain = 1): void {
  const p = phase();
  play(at, 0.5, gain * 0.6, 0, (t) => {
    const x = p(hz);
    const ring = Math.sin(x) + 0.5 * Math.sin(2.76 * x) * Math.exp(-t * 20) + 0.3 * Math.sin(5.4 * x) * Math.exp(-t * 40);
    return ring * Math.exp(-t * 9) + (t < 0.003 ? noise() : 0);
  });
}

/** A spore pops open. */
function spore(at: number, gain: number, pan: number): void {
  const hz = 260 + 900 * random() ** 2;
  const rise = 2 + 3 * random();
  const p = phase();
  play(at, 0.07, gain, pan, (t) => Math.sin(p(hz * (1 + rise * t * 14))) * Math.sin((Math.PI * t) / 0.07) ** 2);
}

/** The whole band, chugging along in half beats. Takes one note per beat. */
function band(from: number, beats: number, notes: Note[], dirt = 0.4, busy = false): void {
  for (let i = 0; i < beats * 2; i++) {
    const at = from + (i * BEAT) / 2;
    const note = notes[Math.floor(i / 2) % notes.length];
    hat(at, i % 2 ? 0.7 : 1);
    if (i % 4 === 0 || i % 8 === 5 || (busy && i % 2 === 1)) kick(at, 0.95);
    if (i % 4 === 2) snare(at);
    chord(at, note, 0.17, 0.95, dirt, i % 2 ? 9 : 5);
    bass(at, note, 0.18, 0.95);
  }
}

// ---------------------------------------------------------------- the score

function score(): void {
  // Scribble something: three claws.
  scratch(T.draw - 0.1, 0.42, 1);
  scratch(T.draw + 2 * BEAT, 0.36, 1, 1800, 4800);
  scratch(T.draw + 4 * BEAT, 0.36, 1.05, 2000, 5200);
  for (const beat of [0, 2, 4]) kick(T.draw + beat * BEAT, 0.55);

  // Wait three seconds: a bell for each, more and more spores, and a riser.
  kick(T.wait, 0.8);
  snare(T.wait, 0.5);
  [523, 587, 659].forEach((hz, second) => {
    bell(COUNT + second, hz, 0.8);
    kick(COUNT + second, 0.5);
  });
  for (let t = COUNT + 0.1; t < T.slam - 0.25; t += 0.24 * (1 - 0.86 * ((t - COUNT - 0.1) / 3.25)) * (0.5 + random()))
    spore(t, 0.12 + 0.12 * random(), noise() * 0.8);
  const [wind, engine] = [filter(), saw()];
  play(T.slam - 3.2, 3, 0.55, 0, (t) => {
    const x = t / 3;
    return wind(noise(), 300 + 5200 * x * x, 0.3, 'band') * x ** 2.4 * 0.7 * Math.min(1, (3 - t) / 0.03);
  });
  play(T.slam - 2, 1.8, 0.2, 0, (t) => Math.tanh(4 * (2 * engine(82 * 2 ** ((t / 1.8) * 2)) - 1)) * (t / 1.8) ** 2 * 0.5);
  for (let i = 0; i < 6; i++) snare(T.slam - 0.6 + i * 0.066, 0.18 + i * 0.06);

  // It, grows, letters. Then the whole alphabet.
  (['E', 'G', 'A'] as const).forEach((note, i) => {
    const at = T.slam + i * BEAT;
    boom(at, 0.7);
    kick(at);
    crash(at, i ? 0.6 : 1);
    chord(at, note, 0.36, 1.1);
    bass(at, note, 0.36);
  });
  band(T.slam + 3 * BEAT, 3, ['A', 'A', 'G']);
  band(T.abc, 4, ['E', 'E', 'G', 'D']);
  crash(T.abc, 0.7);
  snare(T.abc + BEAT, 0.6);
  boom(T.abc + BEAT, 0.4);

  // The montage: the band holds its breath while the pen draws.
  SHOTS.forEach((_, i) => {
    const at = T.each + i * SHOT;
    const note = (['E', 'G', 'A', 'C', 'D', 'B'] as const)[i % 6];
    scratch(at - 0.02, 0.38, 1.1, 1500 + 200 * i, 4000 + 300 * i);
    hat(at);
    hat(at + 0.2);
    hat(at + 0.3, 0.7);
    if (i) kick(at, 0.6);
    const word = at + BEAT;
    boom(word, 0.45);
    kick(word);
    crash(word, 0.65);
    chord(word, note, 0.38, 1.1, 0.45);
    bass(word, note, 0.38);
    hat(word + 0.2);
    kick(word + 0.2, 0.7);
    snare(word + BEAT);
    chord(word + BEAT, note, 0.17, 1, 0.45, 5);
    chord(word + BEAT + 0.2, note, 0.17, 0.95, 0.45, 9);
    bass(word + BEAT, note, 0.38);
    hat(word + BEAT + 0.2);
    for (let k = 0; k < 5; k++) spore(at + 0.15 + random() * 0.5, 0.1, noise() * 0.8);
  });

  // Feral: the second bar is dirtier than the first, a siren climbs, and then the alarm goes off.
  band(T.feral, 4, ['E', 'E', 'G', 'G'], 0.1);
  band(T.feral + 4 * BEAT, 4, ['A', 'A', 'C', 'D'], 0.45, true);
  crash(T.feral, 0.7);
  const [siren, horn] = [saw(), lowpass(5000)];
  play(T.feral + BEAT, 2.8, 0.13, 0, (t) => {
    const x = t / 2.8;
    const hz = 165 * 2 ** (x * 2.6) * (1 + 0.02 * Math.sin(t * 40) * x);
    return horn(Math.tanh(6 * Math.sin(2 * Math.PI * siren(hz)))) * x * Math.min(1, (2.8 - t) / 0.04);
  });
  for (let t = T.feral + 0.6; t < T.end - 0.1; t += 0.03 + 0.12 * random()) spore(t, 0.05 + 0.1 * Math.min(1, (t - T.feral - BEAT) / 3), noise() * 0.9);
  boom(FAIL, 0.9);
  crash(FAIL);
  band(FAIL, 3, ['E'], 1, true);
  for (let i = 0; i < 6; i++) {
    const [p, f] = [saw(), lowpass(3500)];
    play(FAIL + i * 0.2, 0.19, 0.12, 0, (t) => f(p(i % 2 ? 622 : 880) < 0.5 ? 1 : -1) * Math.min(1, t / 0.004, (0.19 - t) / 0.01));
  }
  for (let i = 0; i < 8; i++) snare(T.end - BEAT + i * 0.05, 0.35 + i * 0.07);

  // The end: the name stutters through the species, and lands on a chord that rings out.
  crash(T.end);
  boom(T.end, 0.7);
  (['E', 'G', 'E', 'A', 'E', 'C'] as const).forEach((note, i) => {
    const at = T.end + (i * BEAT) / 2;
    chord(at, note, 0.15, 1.05, 0.6);
    bass(at, note, 0.16);
    kick(at, 0.9);
    if (i % 2) snare(at, 0.8);
    hat(at);
  });
  boom(LAND);
  kick(LAND);
  snare(LAND, 0.9);
  crash(LAND, 1.2);
  const before = [left.slice(), right.slice()];
  chord(LAND, 'E', 2, 1.25, 0.55);
  bass(LAND, 'E', 2, 1.1);
  [left, right].forEach((channel, c) => {
    for (let i = Math.round(LAND * RATE); i < N; i++) {
      const fade = Math.max(0, 1 - (i / RATE - LAND) / 1.95) ** 1.6;
      channel[i] = before[c][i] + (channel[i] - before[c][i]) * fade;
    }
  });
  for (let i = 0; i < 9; i++) spore(LAND + 0.4 + random() * 1.2, 0.07, noise() * 0.8);
}

/** A little room around it, then a soft limiter. */
function master(): void {
  for (const channel of [left, right]) {
    const dry = channel.slice();
    [0.0297, 0.0371, 0.0411, 0.0437].forEach((seconds, i) => {
      const delay = Math.round(seconds * RATE);
      const [echo, f] = [new Float32Array(N), lowpass(3200)];
      for (let n = delay; n < N; n++) {
        echo[n] = f(dry[n - delay] + echo[n - delay] * 0.62);
        channel[n] += echo[n] * 0.045 * (i % 2 ? -1 : 1);
      }
    });
    for (let i = 0; i < N; i++) channel[i] = Math.tanh(channel[i] * 0.85) * Math.min(1, (N - i) / 1200);
  }
}

/** The whole track, as a WAV file with 32-bit float samples. */
export function soundtrack(): Buffer {
  score();
  master();
  const wav = Buffer.alloc(44 + N * 8);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + N * 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(3, 20); // float
  wav.writeUInt16LE(2, 22); // stereo
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 8, 28);
  wav.writeUInt16LE(8, 32);
  wav.writeUInt16LE(32, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(N * 8, 40);
  for (let i = 0; i < N; i++) {
    wav.writeFloatLE(left[i], 44 + i * 8);
    wav.writeFloatLE(right[i], 48 + i * 8);
  }
  return wav;
}
