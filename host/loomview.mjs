// The Loom from afar. It is a fabric: every bit is a warp thread, every band of gates a weft thread, and where a gate asks a bit or
// turns it over there is a knot. All knots are where the plan says; only the colours are chosen: one for every register, one for
// every part of the work.
import { PITCH, FIRST, PASS, DOOR } from '../loom/fabric.mjs';
import { PIXEL } from '../loom/world.mjs';
const WARP = [
  '#b9925a',
  '#2e4a7d',
  '#a63a28',
  '#6e8a5e',
  '#d9a93a',
  '#74487e',
  '#c2506a',
  '#4c7f8c',
  '#8a5a3c',
  '#5b6bb0',
  '#9c8f3c',
  '#7d3f4e',
].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const TH = 512; // passes to a tile, at the finest level
export class LoomView {
  constructor(gl) {
    this.gl = gl;
    this.tiles = new Map();
    this.world = null;
  }
  attach(w) {
    if (this.world === w) return;
    this.world = w;
    const F = (this.F = w.F),
      u = w.u;
    this.n = F.loops;
    this.x0 = (w.lx + FIRST - 4) / PIXEL;
    this.w = (this.n * PITCH) / PIXEL;
    this.h = F.height / PIXEL;
    // registers: neighbours whose names differ only in their number
    this.regs = [];
    let last = '';
    for (let l = 0; l < this.n; l++) {
      const nm = l < u.names.length ? u.names[l].replace(/\d+$/, '') : 'services';
      if (nm !== last) {
        this.regs.push({ name: nm, from: l, to: l + 1 });
        last = nm;
      } else this.regs[this.regs.length - 1].to = l + 1;
    }
    this.warp = new Float32Array(3 * this.n);
    this.regs.forEach((r, i) => {
      for (let l = r.from; l < r.to; l++) {
        const k = 0.8 + 0.2 * (((l - r.from) >> 3) & 1);
        for (let c = 0; c < 3; c++) this.warp[3 * l + c] = WARP[(i * 5) % WARP.length][c] * k;
      }
    });
    // parts of the work, from the labels of the microcode
    const cuts = u.labels
      .filter(([, n]) => !n.startsWith('end of'))
      .map(([o, n]) => ({ name: n, band: F.bandOf[o] }))
      .filter(s => s.band >= 0)
      .sort((a, b) => a.band - b.band);
    this.parts = [];
    for (const s of cuts) if (!this.parts.length || s.band > this.parts[this.parts.length - 1].band) this.parts.push(s);
    if (!this.parts.length || this.parts[0].band > 0) this.parts.unshift({ name: '', band: 0 });
    this.parts.push({ name: 'harbour', band: F.inland });
    this.parts.forEach((s, i) => {
      s.y0 = F.y0[s.band] / PIXEL;
      const e = this.parts[i + 1];
      s.y1 = (e ? F.y0[e.band] : F.height) / PIXEL;
      s.c = WARP[(i * 7 + 3) % WARP.length];
    });
  }
  partAt(band) {
    let lo = 0,
      hi = this.parts.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.parts[m].band <= band) lo = m;
      else hi = m - 1;
    }
    return this.parts[lo];
  }
  // level k: a texel is one thread wide and 2^k passes tall
  tile(k, j) {
    const key = `${k},${j}`,
      old = this.tiles.get(key);
    if (old) return old;
    if (this.budget-- <= 0) return null;
    const F = this.F,
      W = this.n,
      step = PASS * 2 ** k,
      top = j * TH * step;
    if (top >= F.height) return null;
    const px = new Uint8Array(4 * W * TH),
      knots = new Float32Array(W * TH),
      calls = new Float32Array(W * TH),
      weft = new Float32Array(3 * TH),
      reach = new Float32Array(TH),
      rows = Math.min(TH, Math.ceil((F.height - top) / step)),
      cnt = new Float32Array(TH);
    let i = F.opAt(top);
    for (; i < F.n && F.y0[i] < top + TH * step; i++) {
      const c = this.partAt(i).c,
        P = F.passes[i];
      if (!P) continue;
      let far = 0;
      F.crosspoints(i, (l, y, q) => {
        const r = Math.floor((y - top) / step);
        if (r >= 0 && r < TH) {
          (q ? calls : knots)[r * W + l]++;
          if (l > far) far = l;
        }
      });
      for (let p = 0; p < P; p++) {
        const r = Math.floor((F.y0[i] + PASS * p - top) / step);
        if (r >= 0 && r < TH) {
          for (let q = 0; q < 3; q++) weft[3 * r + q] += c[q];
          reach[r] += F.kind[i] >= DOOR ? W : far;
          cnt[r]++;
        }
      }
    }
    const deep = 1 / Math.sqrt(2 ** k);
    for (let r = 0; r < rows; r++) {
      const n = cnt[r] || 1,
        f = reach[r] / n;
      for (let l = 0; l < W; l++) {
        const o = 4 * (r * W + l),
          a = Math.min(1, knots[r * W + l] * deep),
          b = Math.min(1, calls[r * W + l] * deep * 1.4),
          w = l <= f ? 0.34 : 0.1,
          v = l & 1 ? 0.36 : 0.28;
        for (let q = 0; q < 3; q++) {
          const t = this.warp[3 * l + q] * v + (weft[3 * r + q] / n) * w;
          px[o + q] = Math.min(
            255,
            t * (1 - b) * (1 - a * 0.6) + a * 0.6 * (150 + 60 * (q === 2)) + b * [255, 214, 120][q],
          );
        }
        px[o + 3] = 255;
      }
    }
    const gl = this.gl,
      tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [x, y] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, x, y);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, TH, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t = { tex, rows };
    this.tiles.set(key, t);
    if (this.tiles.size > 90) {
      const f = this.tiles.keys().next().value;
      gl.deleteTexture(this.tiles.get(f).tex);
      this.tiles.delete(f);
    }
    return t;
  }
  seen(lens) {
    const c = lens.cam,
      W = lens.c.width,
      H = lens.c.height;
    return c.x < 0 && c.x + W / c.s > -40 && c.y + H / c.s > 0;
  }
  draw(lens) {
    if (!this.world) return false;
    const c = lens.cam,
      H = lens.c.height,
      W = lens.c.width,
      z = c.s / PIXEL,
      fade = Math.max(0, Math.min(1, (2.1 - z) / 0.9));
    if (fade <= 0 || (this.x0 + this.w - c.x) * c.s < 0 || (this.x0 - c.x) * c.s > W) return false;
    this.budget = 2;
    let k = Math.max(0, Math.min(12, Math.floor(Math.log2(1 / (z * PASS)) + 0.4)));
    const span = k => (TH * PASS * 2 ** k) / PIXEL,
      j0 = Math.max(0, Math.floor(c.y / span(k))),
      j1 = Math.min(Math.ceil(this.h / span(k)) - 1, Math.floor((c.y + H / c.s) / span(k)));
    for (let j = j0; j <= j1; j++) {
      let t = this.tile(k, j),
        q = k,
        i = j;
      for (let up = 1; !t && up < 5; up++) t = this.tiles.get(`${(q = k + up)},${(i = j >> up)}`);
      if (t) {
        const y = (Math.max(i * span(q), 0) - c.y) * c.s,
          h = (span(q) * c.s * t.rows) / TH;
        lens.quad(t.tex, (this.x0 - c.x) * c.s, y, this.w * c.s, h, 0, 0, 1, t.rows / TH, 0.16 + 0.84 * fade);
      }
    }
    return true;
  }
}
