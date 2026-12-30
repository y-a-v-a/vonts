import { crc32 } from 'node:zlib';

export const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function* chunks(png) {
  for (let i = SIGNATURE.length; i < png.length; ) {
    const length = png.readUInt32BE(i);
    yield { type: png.toString('latin1', i + 4, i + 8), data: png.subarray(i + 8, i + 8 + length) };
    i += length + 12;
  }
}

export function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** Joins same-sized PNG buffers into one looping animated PNG. Viewers without APNG support show the first frame. */
export function apng(frames, delayMs) {
  const header = [...chunks(frames[0])].find((c) => c.type === 'IHDR').data;
  const u32 = (...values) => {
    const b = Buffer.alloc(values.length * 4);
    values.forEach((v, i) => b.writeUInt32BE(v, i * 4));
    return b;
  };
  const out = [SIGNATURE, chunk('IHDR', header), chunk('acTL', u32(frames.length, 0))];
  let sequence = 0;
  frames.forEach((png, frame) => {
    const parts = [...chunks(png)];
    if (!parts.find((c) => c.type === 'IHDR').data.equals(header)) throw new Error('APNG frames must share one size and color type');
    const timing = Buffer.alloc(6); // numerator, denominator, dispose: none, blend: source
    timing.writeUInt16BE(delayMs, 0);
    timing.writeUInt16BE(1000, 2);
    out.push(chunk('fcTL', Buffer.concat([u32(sequence++, header.readUInt32BE(0), header.readUInt32BE(4), 0, 0), timing])));
    for (const { type, data } of parts) {
      if (type !== 'IDAT') continue;
      out.push(frame === 0 ? chunk('IDAT', data) : chunk('fdAT', Buffer.concat([u32(sequence++), data])));
    }
  });
  out.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(out);
}
