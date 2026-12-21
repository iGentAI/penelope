import zlib from 'node:zlib';
import fs from 'node:fs';
const crcT = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = b => {
  let c = 0xffffffff;
  for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
export function savePNG(file, w, h, get) {
  // get(x, y) -> [r,g,b]
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0, o = 0; y < h; y++) {
    raw[o++] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = get(x, y);
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
    }
  }
  const ch = (t, d) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    const b = Buffer.concat([Buffer.from(t), d]),
      c = Buffer.alloc(4);
    c.writeUInt32BE(crc(b));
    return Buffer.concat([l, b, c]);
  };
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(w, 0);
  ih.writeUInt32BE(h, 4);
  ih[8] = 8;
  ih[9] = 2;
  fs.writeFileSync(
    file,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      ch('IHDR', ih),
      ch('IDAT', zlib.deflateSync(raw, { level: 6 })),
      ch('IEND', Buffer.alloc(0)),
    ]),
  );
}
export function rgbaPNG(w, h, px) {
  // px: Uint8Array of RGBA -> Buffer
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ch = (t, d) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    const b = Buffer.concat([Buffer.from(t), d]),
      c = Buffer.alloc(4);
    c.writeUInt32BE(crc(b));
    return Buffer.concat([l, b, c]);
  };
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(w, 0);
  ih.writeUInt32BE(h, 4);
  ih[8] = 8;
  ih[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    ch('IHDR', ih),
    ch('IDAT', zlib.deflateSync(raw, { level: 9 })),
    ch('IEND', Buffer.alloc(0)),
  ]);
}
export const shot = (m, file, x0 = 0, y0 = 0, w = Number(m.i64[0x200 >> 3]), h = Number(m.i64[0x208 >> 3])) =>
  savePNG(file, w, h, (x, y) => {
    const a = 0x01000000 + 4 * ((y + y0) * 4096 + x + x0);
    return [m.u8[a], m.u8[a + 1], m.u8[a + 2]];
  });
