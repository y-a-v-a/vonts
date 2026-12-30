import { rng } from '../src/glyphs/build';
import { handOf } from '../src/sketch/culture';
import { type Host, type Shape, outbreak } from '../src/sketch/outbreak';
import { DISH } from '../src/sketch/pad';
import { Dish } from '../src/ui/dish';
import { Growth } from '../src/ui/growth';
import { el, svgEl } from '../src/ui/svg';
import { sketchThumb } from '../src/ui/thumb';
import { FONTS, H, type Poster, W, WEIGHTS, type Weight } from './fonts';
import { badge, block, family, growFonts, INK, measure, PAPER, PINK, RED, scribble, sheet, sign, stage, SUN, TEAL, word } from './stage';

/**
 * Seven type specimens, set in fonts that the real generator grows on the spot. `index.html#thorn` shows one.
 * scripts/specimens.ts turns them into images.
 */

const TAKES = ['normal', "'calt' 0, 'ss01' 1", "'calt' 0, 'ss02' 1"];

const POSTERS: Record<Poster, () => void> = {
  // Longer and thinner at the top, shorter and blacker at the bottom, every line as wide as the paper.
  thorn() {
    stage.append(el('div', { class: 'sheet dots' }));
    block(0, 800, W, H, RED).style.borderTop = `6px solid ${INK}`;
    const lines: [string, Weight, number][] = [
      ['Every stroke of it bites back', 24, 22],
      ['Do not pet the letters', 50, 20],
      ['Grown not drawn', 78, 12],
      ['Nettle', 110, 0],
    ];
    let top = 50;
    for (const [text, weight, gap] of lines) {
      const line = word(stage, text, weight, { x: 136, w: 900, top });
      badge(weight, 80, line.base - line.size * 0.3);
      top = line.bottom + gap;
    }
    word(stage, 'BITE', 150, { x: 24, w: 1032, top: 786 });
    badge(150, 1012, 848, 5);
    sign('thorn');
  },

  // A page of comics that someone put a fist through.
  shard() {
    stage.style.background = INK;
    /** Text in a panel leans along with its edges. */
    const panel = (color: string, ...corners: [number, number][]) => {
      const node = el('div', { class: 'sheet' });
      node.style.cssText = `background:${color};clip-path:polygon(${corners.map(([x, y]) => `${x}px ${y}px`).join()})`;
      const text = el('div', { class: 'tilted' });
      text.style.transform = 'rotate(-7.5deg)';
      node.append(text);
      stage.append(node);
      return text;
    };
    const crash = panel(SUN, [20, 20], [664, 20], [580, 329], [20, 403]);
    word(crash, 'CRASH', 78, { x: 6, w: 572, mid: 250 });
    badge(78, 74, 74);
    const glass = panel(PAPER, [684, 20], [1060, 20], [1060, 266], [602, 326]);
    word(glass, 'Mind the', 24, { x: 640, w: 340, top: 176 });
    word(glass, 'glass', 24, { x: 606, w: 320, top: 246 });
    badge(24, 1010, 236, 6);
    const zap = panel(RED, [20, 423], [1060, 286], [1060, 738], [20, 875]);
    word(zap, 'ZAP', 110, { x: -50, w: 1010, mid: 650 });
    badge(110, 1000, 690, 6);
    const alike = panel(PINK, [20, 895], [548, 825], [410, 1330], [20, 1330]);
    word(alike, 'No two', 50, { x: -74, w: 408, top: 938 });
    word(alike, 'letters', 50, { x: -86, w: 395, top: 1032 });
    word(alike, 'crack alike', 50, { x: -96, w: 396, top: 1126 });
    badge(50, 500, 874, 6);
    const broken = panel(PAPER, [569, 823], [1060, 758], [1060, 1330], [431, 1330]);
    word(broken, 'Broken', 50, { x: 444, w: 452, top: 936 });
    badge(50, 1024, 806, 6);
    word(broken, 'on purpose', 24, { x: 424, w: 462, top: 1062 });
    word(broken, 'every time', 24, { x: 406, w: 462, top: 1148 });
    badge(24, 1016, 1158, 6);
    sign('shard', 24);
  },

  // The pattern of this font runs on from letter to letter, and here from edge to edge.
  signal() {
    stage.style.background = INK;
    const waves = (weight: Weight, size: number, top: number, color: string, text = '', x = W / 2) => {
      // Every glyph is as high as the pattern, so any letter will do to measure it.
      const { up, height } = measure('n', weight);
      const wide = text ? measure(text, weight).width * size : 0;
      const pad = ' '.repeat(Math.ceil((W - wide) / 2 / (measure(' ', weight).advance * size)) + 2);
      word(stage, pad + text + pad, weight, { x, size, base: top + size * up, color });
      return top + size * height + 2;
    };
    const lines: [string, Weight, number, number, string][] = [
      ['is anybody out there', 24, 920, 62, PAPER],
      ['all lines are open', 50, 920, 62, PAPER],
      ['say it in waves', 78, 920, 62, PAPER],
      ['louder', 110, 900, 62, SUN],
      ['AHOY', 150, 920, 62, RED],
      ['yo', 24, 640, 180, TEAL],
    ];
    let top = waves(24, 60, -6, PAPER);
    for (const [text, weight, w, left, color] of lines) {
      const size = w / measure(text, weight).width;
      const base = top + size * measure('n', weight).up;
      top = waves(weight, size, top, color, text, w > 800 ? W / 2 + 34 : W / 2);
      badge(weight, left, base - size * 0.3);
    }
    waves(78, 150, top, TEAL);
    sign('signal');
  },

  // Neapolitan, left out of the freezer.
  melt() {
    const svg = sheet();
    const dice = rng(12);
    // From the bottom up, so every flavor runs down over the next one.
    const flavors: [string, number][] = [[INK, 1500], [SUN, 1120], [RED, 745], [PINK, 462], [PAPER, 196]];
    for (const [color, bottom] of flavors) {
      let d = `M${W + 20} -20H-20V${bottom}`;
      for (let x = -20; x < W + 20; ) {
        const drop = 12 + dice() * 18;
        const long = dice() < 0.35 ? 24 + dice() * 46 : dice() * 14;
        const gap = 12 + dice() * 34;
        d += `v${long}a${drop} ${drop} 0 0 0 ${2 * drop} 0v${-long}a${gap} ${gap * 0.7} 0 0 1 ${2 * gap} 0`;
        x += 2 * (drop + gap);
      }
      svgEl('path', { d: `${d}V-20Z`, style: `fill:${color};stroke:${INK}`, 'stroke-width': 5, 'stroke-linejoin': 'round' }, svg);
    }
    const lines: [string, Weight, number][] = [
      ['Ice cream is a deadline', 24, 60],
      ['Lick faster', 50, 288],
      ['Too hot', 110, 562],
      ['MILK', 150, 856],
    ];
    for (const [text, weight, top] of lines) {
      const line = word(stage, text, weight, { x: 136, w: 890, top });
      badge(weight, 80, line.base - line.size * 0.3);
    }
    sign('melt');
  },

  // One sentence, written outward from the scribble until it runs off the paper.
  tangle() {
    stage.style.background = PINK;
    const TEXT =
      'the pen never lifts it only goes round again and what looks like a letter is just the line passing through on its way to the next one ' +
      'because a thought has no full stop and neither does this sentence which began as a loop and will not end before the paper does ' +
      'so follow it round once more and mind the edge';
    const [cx, cy] = [540, 600];
    const START = -2.6;
    const seed = sketchThumb(scribble('tangle'), 'seed');
    seed.style.cssText = `left:${cx - 118}px;top:${cy - 118}px;width:236px;height:236px`;
    stage.append(seed);
    const svg = sheet();

    let angle = START;
    const radius = () => 128 * Math.exp(0.047 * (angle - START));
    /** Moves the pen along the spiral. */
    const move = (length: number) => void (angle += length / radius());
    let weight: Weight | undefined;
    [...TEXT].forEach((char, i) => {
      const size = radius() * 0.27;
      const turns = (angle - START) / (2 * Math.PI);
      const due = WEIGHTS[Math.min(WEIGHTS.length - 1, Math.floor(turns * 0.85))];
      if (weight === undefined || (char === ' ' && due !== weight)) {
        // A bead on the thread, wherever it gets thicker.
        const bead = Math.min(76, Math.max(46, size * 1.1));
        move(bead * 0.62);
        const r = radius() + size * 0.3;
        badge(due, cx + r * Math.cos(angle), cy + r * Math.sin(angle), -6, bead);
        move(bead * (weight ? 0.4 : 0.8));
        weight = due;
      }
      const half = (measure(char, weight).advance * size) / 2;
      move(half);
      const at = `translate(${cx + radius() * Math.cos(angle)} ${cy + radius() * Math.sin(angle)}) rotate(${(angle * 180) / Math.PI + 90})`;
      const style = `font-family:"${family(weight)}";font-feature-settings:${TAKES[i % 3]};fill:${INK}`;
      svgEl('text', { transform: at, 'text-anchor': 'middle', 'font-size': size, style }, svg).textContent = char;
      move(half);
    });
    sign('tangle');
  },

  // A quilt of targets. Nobody can read this font, so there are subtitles.
  eclipse() {
    const tile = (text: string, weight: Weight, [x, y, w, h]: number[], [left, top, right, bottom]: number[], back: string, color = INK) => {
      block(x, y, w, h, back);
      const room = h - top - bottom;
      word(stage, text, weight, { x: x + left, w: w - left - right, h: room, mid: y + top + room / 2, color });
    };
    const subtitle = (text: string, x: number, y: number, turn: number) => {
      const node = el('div', { class: 'subtitle' });
      node.innerHTML = `says <b>${text}</b>`;
      node.style.cssText = `left:${x}px;top:${y}px;transform:rotate(${turn}deg)`;
      stage.append(node);
    };
    stage.style.background = INK;
    tile('O', 150, [0, 0, 798, 798], [20, 20, 20, 20], SUN);
    badge(150, 58, 58);
    subtitle('O', 664, 742, -2);
    tile('e', 24, [798, 0, 282, 266], [18, 34, 44, 12], RED);
    badge(24, 1038, 40, 6);
    tile('y', 50, [798, 266, 282, 266], [18, 18, 44, 18], INK, PAPER);
    badge(50, 1038, 306, 6);
    tile('e', 78, [798, 532, 282, 266], [18, 24, 44, 30], PINK);
    badge(78, 1038, 572, 6);
    subtitle('eye', 940, 748, 2);
    tile('Do not blink', 110, [0, 798, W, 232], [108, 16, 24, 42], TEAL);
    badge(110, 58, 906);
    subtitle('Do not blink', 820, 986, 2);
    tile('You are getting very sleepy', 50, [0, 1030, W, 158], [108, 14, 24, 52], PAPER);
    badge(50, 58, 1086);
    subtitle('You are getting very sleepy', 110, 1140, -1);
    sign('eclipse', 110);
  },

  // Lunch, a week later.
  mold() {
    stage.style.background = TEAL;
    const [cx, cy, size] = [540, 505, 1000];
    const unit = size / DISH.size;
    const plate = svgEl('svg', { viewBox: `${DISH.min} ${DISH.min} ${DISH.size} ${DISH.size}`, class: 'plate' }, stage);
    plate.style.cssText = `left:${cx - size / 2}px;top:${cy - size / 2}px;width:${size}px;height:${size}px`;
    new Dish(plate);

    // Height above or below the middle of the dish, and how much of the agar to cover there.
    const lines: [string, Weight, number, number][] = [
      ['it was bread', 24, -330, 0.86],
      ['on Monday', 50, -215, 0.84],
      ['now it is', 78, -85, 0.72],
      ['Culture', 150, 55, 0.84],
      ['and it has', 110, 215, 0.8],
      ['opinions', 78, 330, 0.74],
    ];
    for (const [text, weight, dy, part] of lines) {
      const w = 2 * Math.sqrt((DISH.agar * unit) ** 2 - (Math.abs(dy) + 30) ** 2) * part;
      word(stage, text, weight, { x: cx - w / 2 + 22, w, mid: cy + dy, air: 0.16 });
      badge(weight, cx - w / 2 - 26, cy + dy);
    }
    // The three takes of a letter are its three ages.
    const ages: [string, string, number][] = [['Day 1', TAKES[2], 96], ['Day 3', TAKES[0], 414], ['Day 7', TAKES[1], 744]];
    for (const [text, take, x] of ages) word(stage, text, 78, { x, w: 236, top: 1066, air: 0.1, take });

    // The mold that gets out: over the rim, and in from the edges of the paper.
    const shape = (x: number, y: number, w: number, h: number, round = false): Shape => ({ x: x / unit, y: y / unit, w: w / unit, h: h / unit, round });
    const rim = DISH.rim * unit;
    const edge = { inset: 4, from: 0, to: 0.7 };
    const hosts: Host[] = [
      { id: 1, shape: shape(cx - rim, cy - rim, 2 * rim, 2 * rim, true), inset: 44, patches: 15, size: 1.5, from: 0, to: 0.7 },
      { ...edge, id: 2, shape: shape(-300, -400, W + 600, 400), patches: 6, size: 1.6 },
      { ...edge, id: 3, shape: shape(W, -300, 400, H + 600), patches: 10, size: 1.8 },
      { ...edge, id: 4, shape: shape(-400, -300, 400, H + 600), patches: 10, size: 1.8 },
    ];
    const layer = svgEl('g', { transform: `scale(${unit})` }, svgEl('svg', { class: 'mold' }, stage));
    const threads = svgEl('g', { class: 'threads' }, layer);
    const colonies = svgEl('g', {}, layer);
    const clean = [shape(70, 1060, 940, 300)];
    for (const { culture } of outbreak(hosts, clean, shape(-60, -60, W + 120, H + 120), handOf(scribble('mold'))!, 5)) {
      new Growth(svgEl('g', {}, threads), colonies, culture, true).show(1);
    }
    sign('mold');
  },
};

const poster = location.hash.slice(1);
if (!(poster in FONTS)) throw new Error(`There is no poster called "${poster}".`);
await growFonts(poster as Poster);
POSTERS[poster as Poster]();
await document.fonts.ready;
document.body.dataset.ready = '1';
