// Folding: before a universe is packed, everything alive in its heap is laid side by side, so that it takes less room and
// wakes faster. Nothing else about it changes. Only possible while it waits: then no program holds an address in its hands.
// But some have one in their text: where a program prints a list or the like, it names the description of its type (LDC).
import { CODE_BASE, OP, ilen } from '../host/isa.mjs';
const H0 = 0x3000000,
  H1 = 0xf800000,
  TAG = 0x7eed;
export function fold(u) {
  u.event(24); // the dead are gone
  const m = u.m,
    w = m.u32,
    len = p => {
      const n = w[(p >> 2) + 1],
        k = m.u8[p + 1];
      return k === 1 ? 8 + ((n + 7) & -8) : k === 3 ? 8 + n : 8 + 8 * n;
    };
  const to = new Int32Array((H1 - H0) >> 3),
    START = -1;
  let total = 0,
    count = 0;
  for (let p = H0; p < H1; p += len(p))
    if (m.u8[p + 1] !== 3) {
      to[(p - H0) >> 3] = START;
      count++;
    }
  const is = i =>
    w[2 * i + 1] >>> 16 === TAG
    && w[2 * i] >= H0
    && w[2 * i] < H1
    && (w[2 * i] & 7) === 0
    && to[(w[2 * i] - H0) >> 3] !== 0; // word i holds the address of an object
  // give out new places in the order in which things are reached from the roots, near things near each other
  const order = [],
    stack = [];
  let at = H0;
  const visit = a => {
    stack.push(a);
    while (stack.length) {
      const p = stack.pop(),
        q = (p - H0) >> 3;
      if (to[q] !== START) continue;
      to[q] = at;
      order.push(p);
      at += len(p);
      if (m.u8[p + 1] === 0)
        for (let i = (p >> 3) + w[(p >> 2) + 1]; i > p >> 3; i--)
          if (is(i) && to[(w[2 * i] - H0) >> 3] === START) stack.push(w[2 * i]);
    }
  };
  const named = [];
  for (let p = CODE_BASE, top = w[0x60 >> 2]; p < top;) {
    const end = p + 8 + 4 * (w[(p >> 2) + 1] & 0xffffff);
    for (let pc = p + 8; pc < end; pc += ilen(m.i32, pc)) {
      const q = pc >> 2;
      if ((w[q] & 255) === OP.LDC && w[q + 2] === (TAG << 16) >>> 0 && w[q + 1] >= H0 && w[q + 1] < H1) {
        if (w[q + 1] & 7 || !to[(w[q + 1] - H0) >> 3])
          throw new Error(`the program at 0x${pc.toString(16)} names something that is not there`);
        named.push(q + 1);
      }
    }
    p = (end + 7) & ~7;
  }
  const roots = [
    [0x40, 0x400],
    [0x2800000, w[0x68 >> 2]],
  ];
  for (const [a, b] of roots) for (let i = a >> 3; i < b >> 3; i++) if (is(i)) visit(w[2 * i]);
  for (const q of named) visit(w[q]);
  // copy, and tell everybody where things are now
  const out = new Uint32Array((at - H0) >> 2);
  for (const p of order) {
    const n = len(p) >> 2,
      o = (to[(p - H0) >> 3] - H0) >> 2,
      a = p >> 2;
    out.set(w.subarray(a, a + n), o);
    if (m.u8[p + 1] === 0)
      for (let i = 1; i < n >> 1; i++) if (is((p >> 3) + i)) out[o + 2 * i] = to[(w[a + 2 * i] - H0) >> 3];
  }
  for (const [a, b] of roots) for (let i = a >> 3; i < b >> 3; i++) if (is(i)) w[2 * i] = to[(w[2 * i] - H0) >> 3];
  for (const q of named) w[q] = to[(w[q] - H0) >> 3];
  if (named.length) m.cut(); // these programs have to be translated anew
  w.fill(0, H0 >> 2, H1 >> 2);
  w.set(out, H0 >> 2);
  w[at >> 2] = 0x3ff;
  w[(at >> 2) + 1] = H1 - at - 8; // one hole: all the rest
  m.i64[0xa0 >> 3] = BigInt(at);
  m.i64[0xa8 >> 3] = BigInt(at);
  m.i64[0x80 >> 3] = 0n;
  m.i64[0x88 >> 3] = 0n;
  total = at - H0;
  return { total, count, moved: order.length, named: named.length };
}
