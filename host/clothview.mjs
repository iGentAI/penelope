// The Cloth as the lens shows it: strips eight pixels wide and 4096 picks tall, one beside the other. Near, a pixel is one of the
// eight words of a row; far, a thread has the colour of the function that wove it. Pictures are made by replaying the past, a
// little in every frame.
import { CLOTH_X, PIXEL, SHED } from '../loom/world.mjs';
import { Cells } from '../loom/world.mjs';
export const CLOTH_PX = CLOTH_X / PIXEL,
  TOP = 9; // where it begins, in pixels of the plane; the coarsest level
export class ClothView {
  constructor(gl, past, symbols) {
    this.gl = gl;
    this.past = past;
    this.sym = symbols;
    this.tiles = new Map();
    this.jobs = [];
    this.dye = null;
    this.near = new Map();
    this.asked = [];
    this.thread = null;
  }
  // colours for every word of program memory
  dyes() {
    const S = this.sym;
    S.refresh();
    const now = `${S.turn || 0},${S.n}`;
    if (this.dye && this.dyed === now) return this.dye;
    const d = (this.dye = this.dye || new Uint32Array(0xc00000 >> 2).fill(0xff3a3632));
    this.dyed = now;
    for (const f of S.list) {
      const c = S.dye(f);
      d.fill(((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0, f.addr >> 2, (f.addr >> 2) + f.size);
    }
    return d;
  }
  // the picture of level l, column i: 256 texels wide, 4096 / 2^l tall; null while it is not begun
  tile(l, i, now) {
    const key = `${l},${i}`;
    let t = this.tiles.get(key);
    const first = i * 32 * 2 ** l * SHED,
      last = (i + 1) * 32 * 2 ** l * SHED,
      end = this.past.end,
      live = last > end;
    if (t && (t.end === end || !live) && t.branch === this.past.c.cur) return t;
    if (last <= this.past.c.baseT || first >= end) return null;
    if (t && t.job) return t;
    if (!t) {
      const gl = this.gl,
        tex = gl.createTexture(),
        h = Math.max(1, SHED >> l);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [a, b] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, a, b);
      t = { tex, h, px: new Uint32Array(256 * h), l, i };
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.tiles.set(key, t);
      if (this.tiles.size > 90) {
        const k = this.tiles.keys().next().value,
          o = this.tiles.get(k);
        gl.deleteTexture(o.tex);
        this.tiles.delete(k);
      }
    }
    t.end = end;
    t.branch = this.past.c.cur;
    t.job = this.make(t, first, last);
    t.want = now;
    this.jobs.push(t);
    return t;
  }
  // makes a picture strip by strip; yields often
  *make(t, first, last) {
    const P = this.past,
      l = t.l,
      px = t.px,
      st = 1 << l,
      skip = l > 3 ? 2 ** (l - 3) : 1,
      per = l < 3 ? 8 >> l : 1,
      dye = this.dyes();
    let k0 = Math.max(0, Math.ceil((P.c.baseT - first) / SHED));
    k0 -= k0 % skip;
    const strips = 32 * st;
    for (let s = k0; s < strips; s += skip) {
      const T = first + s * SHED;
      if (T >= P.end) break;
      let from = Math.max(T, P.c.baseT);
      if (!P.approach(from, 5000)) continue;
      let done = 0;
      const x = l < 3 ? s * per : s / skip;
      while (done < SHED) {
        const r = P.take(Math.min(SHED - done + Math.max(0, T + done - P.twin.m.T), 60000));
        if (!r) break;
        const a = r.rows,
          n = r.n;
        for (let y = Math.ceil(Math.max(r.T - T, 0) / st) * st; y < SHED; y += st) {
          const o = 8 * (T + y - r.T);
          if (o < 0) continue;
          if (o >= 8 * n) break;
          const q = (y >> l) * 256 + x;
          if (l < 3) for (let f = 0; f < per; f++) px[q + f] = a[o + (f << l)] | 0xff000000;
          else {
            const c = dye[a[o] >> 2],
              d = 200 + ((((a[o + 1] >> 3) & 31) * 1.8) | 0);
            px[q] =
              0xff000000
              | (((((c >> 16) & 255) * d) >> 8) << 16)
              | (((((c >> 8) & 255) * d) >> 8) << 8)
              | (((c & 255) * d) >> 8);
          }
        }
        done = r.T + n - T;
      }
      if (((s / skip) & 3) === 3) yield;
    }
  }
  upload(t) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, t.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(t.px.buffer));
  }
  // give it some time; pictures asked for last come first
  work(ms, now) {
    const end = performance.now() + ms;
    if ((this.asked.length || this.jobs.length) && !this.past.ready()) {
      this.asked.length = this.jobs.length = 0; // nobody can weave it again
      return false;
    }
    if (this.asked.length) {
      const k = this.asked.pop();
      this.near.set(k, this.past.rows(k * 256, 256));
      if (this.near.size > 400) this.near.delete(this.near.keys().next().value);
      this.fresh = true;
    }
    while (this.jobs.length && performance.now() < end) {
      this.jobs = this.jobs.filter(t => now - t.want < 700 || ((t.job = null), (t.end = -1), false));
      let t = this.jobs[0];
      if (!t) break;
      for (const q of this.jobs) if (q.want > t.want) t = q;
      let d;
      do {
        d = t.job.next().done;
      } while (!d && performance.now() < end);
      this.upload(t);
      if (d) {
        t.job = null;
        this.jobs.splice(this.jobs.indexOf(t), 1);
      }
    }
    return this.jobs.length > 0;
  }
  // one bit of the Cloth, for the matter level: 0 until it has been looked up
  bit(T, k) {
    if (this.thread !== this.past.c.cur) {
      this.thread = this.past.c.cur;
      this.near.clear();
      this.asked.length = 0;
      this.dyed = '';
    }
    if (T < this.past.c.baseT || T >= this.past.end) return 0;
    const c = Math.floor(T / 256),
      r = this.near.get(c);
    if (r === undefined) {
      if (!this.asked.includes(c)) this.asked.push(c);
      return 0;
    }
    if (!r) return 0;
    const o = 8 * (T % 256);
    return (r[o + (k >> 5)] >>> (k & 31)) & 1;
  }
  row(T) {
    this.bit(T, 0);
    const r = this.near.get(Math.floor(T / 256));
    return r ? r.subarray(8 * (T % 256), 8 * (T % 256) + 8) : null;
  }
  draw(lens, now) {
    const c = lens.cam,
      W = lens.c.width,
      H = lens.c.height,
      l = Math.max(0, Math.min(TOP, Math.floor(Math.log2(1 / c.s) + 0.35))),
      w = 256 * 2 ** l;
    if ((CLOTH_PX - c.x) * c.s > W || (SHED - c.y) * c.s < 0 || -c.y * c.s > H) return false;
    const i0 = Math.max(0, Math.floor((c.x - CLOTH_PX) / w)),
      i1 = Math.floor((c.x + W / c.s - CLOTH_PX) / w),
      last = Math.floor(this.past.end / SHED / 32 / 2 ** l);
    for (let i = i0; i <= Math.min(i1, last); i++) {
      const t = this.tile(l, i, now);
      if (t) {
        if (t.job) t.want = now;
        lens.quad(t.tex, (CLOTH_PX + i * w - c.x) * c.s, -c.y * c.s, w * c.s, SHED * c.s, 0, 0, 1, 1, 1, 1);
      }
    }
    return true;
  }
}
