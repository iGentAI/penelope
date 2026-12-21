// How a page is painted. The rows of the Cloth say of every pick what it wrote and what had been there before, and the picture lies in memory
// like everything else. So the picks of a moment that wrote to it are enough to lead it back to how it was at any of them, and forth again:
// whatever is taken out of the picture is put where the other came from. And they say of every dot who painted it.
const STRIDE = 4096, // dots to a row of the screen
  WIDE = [8, 4, 2, 1], // bytes written, by the code kept above the address
  SLATE = [0x6b5f5c, 176], // everything that is not meant fades towards this, by so many parts of 256
  GOLD = 0x4fb3e5,
  HOT = 14; // for so many pictures what has just been painted glows
export class Painting {
  constructor(most) {
    this.n = 0; // so many writes there were
    this.p = 0; // the picture is as it was when the first p of them had been made
    this.most = most;
    this.full = false; // there were more than anybody wants to keep
    this.grow(1 << 18);
  }
  grow(room) {
    for (const k of ['T', 'at', 'lo', 'hi']) {
      const a = new Uint32Array(room);
      if (this[k]) a.set(this[k]);
      this[k] = a;
    }
    this.room = room;
  }
  // pick T wrote `wide` bytes at byte `a` of the screen, where lo and hi had been
  note(T, a, wide, lo, hi) {
    if (this.full) return;
    if (this.n === this.room) {
      if (this.n >= this.most) {
        this.full = true;
        this.n = 0;
        this.T = this.at = this.lo = this.hi = new Uint32Array(1);
        return;
      }
      this.grow(2 * this.room);
    }
    const j = this.n++;
    this.T[j] = T;
    this.at[j] = a | ((wide === 8 ? 0 : wide === 4 ? 1 : wide === 2 ? 2 : 3) << 28);
    this.lo[j] = lo;
    this.hi[j] = hi;
  }
  // the picture as it is after all of them: a copy of the screen, and how much of it can be seen
  begin(bytes, w, h) {
    this.u8 = bytes;
    this.u32 = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length >> 2);
    this.w = w;
    this.h = h;
    this.p = this.n;
    this.out = new Uint32Array(w * h);
    this.mark = new Uint8Array(w * h);
    this.box = null;
  }
  // the first write that was not made before pick t
  first(t) {
    let a = 0,
      b = this.n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.T[m] < t) a = m + 1;
      else b = m;
    }
    return a;
  }
  swap(j) {
    const c = this.at[j],
      a = c & 0xfffffff,
      i = a >> 2;
    if (c >>> 28 < 2) {
      let v = this.u32[i];
      this.u32[i] = this.lo[j];
      this.lo[j] = v;
      if (c >>> 28) return;
      v = this.u32[i + 1];
      this.u32[i + 1] = this.hi[j];
      this.hi[j] = v;
      return;
    }
    for (let k = 0, n = WIDE[c >>> 28]; k < n; k++) {
      const v = this.u8[a + k],
        s = 8 * k;
      this.u8[a + k] = this.lo[j] >>> s;
      this.lo[j] = (this.lo[j] & ~(255 << s)) | (v << s);
    }
  }
  // the picture becomes what it was just before pick t. With `glow` what is painted on the way is marked
  go(t, glow = false) {
    const p = this.first(t);
    while (this.p > p) this.swap(--this.p);
    while (this.p < p) {
      if (glow) this.touch(this.p, HOT);
      this.swap(this.p++);
    }
  }
  touch(j, v) {
    const c = this.at[j],
      i = (c & 0xfffffff) >> 2,
      x = i % STRIDE,
      y = (i - x) / STRIDE;
    if (y >= this.h) return;
    if (x < this.w) this.mark[y * this.w + x] = v;
    if (c >>> 28 === 0 && x + 1 < this.w) this.mark[y * this.w + x + 1] = v;
  }
  // marks what the picks from .. upto - 1 have painted, as far as it can be seen in the picture as it is now
  light(from, upto) {
    this.mark.fill(0);
    for (let j = this.first(from); j < this.p; j++) this.touch(j, this.T[j] < upto ? 1 : 0);
  }
  // the pick that painted a dot, as it is in the end; -1: none of these
  who(x, y) {
    const a = 4 * (y * STRIDE + x);
    for (let j = this.n - 1; j >= 0; j--) {
      const c = this.at[j],
        d = a + 3 - (c & 0xfffffff);
      if (d >= 0 && d < WIDE[c >>> 28] + 3) return this.T[j];
    }
    return -1;
  }
  // the picture for the eye. how: 0 as it is; 1 all that is not marked fades, and `box` says where the rest lies; 2 what is marked glows, and cools
  paint(how) {
    const { w, h, u32, out, mark } = this,
      [slate, k] = SLATE,
      rb = (slate & 0xff00ff) * k,
      g = (slate & 0xff00) * k;
    let x0 = w,
      x1 = -1,
      y0 = h,
      y1 = -1,
      n = 0;
    for (let y = 0, o = 0; y < h; y++)
      for (let x = 0, i = y * STRIDE; x < w; x++, i++, o++) {
        const v = u32[i],
          m = mark[o];
        if (how === 1) {
          if (m) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            y1 = y;
            n++;
            out[o] = v | 0xff000000;
          } else
            out[o] =
              ((((v & 0xff00ff) * (256 - k) + rb) / 256) & 0xff00ff)
              | ((((v & 0xff00) * (256 - k) + g) / 256) & 0xff00)
              | 0xff000000;
        } else if (how === 2 && m) {
          const q = 12 * m;
          out[o] =
            ((((v & 0xff00ff) * (256 - q) + (GOLD & 0xff00ff) * q) / 256) & 0xff00ff)
            | ((((v & 0xff00) * (256 - q) + (GOLD & 0xff00) * q) / 256) & 0xff00)
            | 0xff000000;
          mark[o] = m - 1;
        } else out[o] = v | 0xff000000;
      }
    this.box = n ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n } : null;
    return this.out;
  }
}
