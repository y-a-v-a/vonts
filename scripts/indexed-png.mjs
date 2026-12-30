import { deflateSync, inflateSync } from 'node:zlib';
import { SIGNATURE, chunk, chunks } from './apng.mjs';

/** The raw pixels of a screenshot: 8-bit RGB, 3 bytes each. */
function decode(png) {
  const parts = [...chunks(png)];
  const header = parts.find((c) => c.type === 'IHDR').data;
  const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  if (header[8] !== 8 || header[9] !== 2 || header[12] !== 0) throw new Error('Only plain 8-bit RGB images can be reduced');
  const raw = inflateSync(Buffer.concat(parts.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const stride = width * 3;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const at = y * stride + i;
      const left = i >= 3 ? px[at - 3] : 0;
      const up = y ? px[at - stride] : 0;
      const corner = y && i >= 3 ? px[at - stride - 3] : 0;
      let guess = [0, left, up, (left + up) >> 1][filter];
      if (filter === 4) {
        const [l, u, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        guess = l <= u && l <= c ? left : u <= c ? up : corner;
      }
      px[at] = raw[y * (stride + 1) + 1 + i] + guess;
    }
  }
  return { width, height, px };
}

/**
 * Stores a screenshot with at most 256 colors, which makes flat artwork several times smaller.
 * Flat colors stay exactly what they were. Shades along the edges move to the nearest one that is left.
 */
export function indexed(png) {
  const { width, height, px } = decode(png);
  const counts = new Map();
  const color = (at) => (px[at] << 16) | (px[at + 1] << 8) | px[at + 2];
  for (let at = 0; at < px.length; at += 3) counts.set(color(at), (counts.get(color(at)) ?? 0) + 1);
  const common = [...counts].sort((a, b) => b[1] - a[1]).map(([c]) => [c >> 16, (c >> 8) & 255, c & 255]);
  const apart = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // The most common colors, minus those that hardly differ from one that is in already.
  let palette = common;
  for (let gap = 1; palette.length > 256; gap *= 1.15) {
    palette = [];
    for (const c of common) if (palette.length <= 256 && palette.every((p) => apart(p, c) >= gap)) palette.push(c);
  }
  const nearest = new Map(common.map((c) => {
    const far = palette.map((p) => apart(p, c));
    return [(c[0] << 16) | (c[1] << 8) | c[2], far.indexOf(Math.min(...far))];
  }));
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows[y * (width + 1) + 1 + x] = nearest.get(color((y * width + x) * 3));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 3], 8); // 8 bits per pixel, indexed
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('PLTE', Buffer.from(palette.flat())), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
