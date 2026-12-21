// The deep levels of the lens: vanes, mirrors, forks, and the photon at work. Nothing here is decoration: every cell comes from
// World.at, and the photon is a Light that follows the law, executing the pick at which the machine stands.
import { weavePick, getWord, setWord, GATE } from '../loom/micro.mjs';
import { World, Light, PIXEL, CLOTH_X, Cells } from '../loom/world.mjs';
import { TABLE } from '../loom/law.mjs';
import { NAME, STACK_BASE } from './isa.mjs';
import { width } from './past.mjs';
export const CELLS = PIXEL; // cells to a pixel of the plane
const T = 64; // cells to the side of a tile
const VS = `#version 300 es
in vec2 p; out vec2 v; uniform vec4 dst; uniform float n; void main() { v = p * n; vec2 q = dst.xy + p * dst.zw; gl_Position = vec4(q.x * 2. - 1., 1. - q.y * 2., 0, 1); }`;
const FS = `#version 300 es
precision highp float; precision highp usampler2D; in vec2 v; out vec4 o; uniform usampler2D t; uniform float z, night, a;
vec2 way(uint h) { return h == 0u ? vec2(0, -1) : h == 1u ? vec2(1, 0) : h == 2u ? vec2(0, 1) : vec2(-1, 0); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a, q = p - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
void main() {
  ivec2 c = ivec2(floor(v)); uint m = texelFetch(t, c, 0).r; bool one = (m & 128u) != 0u, stored = (m & 64u) != 0u; m &= 63u; vec2 p = fract(v) - .5; float px = 1. / z, w = max(px, .07); vec3 col = vec3(.035, .04, .06);
  float grid = z > 13. ? smoothstep(.5 - px, .5, max(abs(p.x), abs(p.y))) * .055 : 0.; col += grid;
  if (m == 1u || m == 2u) { vec2 q = m == 1u ? vec2(p.x, -p.y) : p; float d = abs(q.x - q.y) * .7071, e = max(abs(p.x), abs(p.y)); float k = smoothstep(w + px, w - px * .3, d) * step(e, .46); col = mix(col, vec3(.62, .72, .88), k); }
  else if (m > 2u) {
    uint h = (m - 3u) >> 1, s = (m - 3u) & 1u; vec2 head = way(h), to = way((h + (s == 0u ? 1u : 3u)) & 3u); vec3 gold = stored ? (one ? vec3(1., .86, .45) : vec3(.55, .62, .78)) : vec3(.80, .57, .28);
    if (stored) col += vec3(.05, .05, .06) + (one ? vec3(.10, .07, .01) : vec3(0.)); float stem = seg(p, -head * .42, head * .42); col = mix(col, vec3(.36, .33, .34), smoothstep(w * .7 + px, w * .7 - px * .3, stem)); float knob = length(p - head * .36); col = mix(col, vec3(.72, .66, .60), smoothstep(.10 + px, .10 - px * .3, knob));
    float along = dot(p, to), across = abs(dot(p, head)); float arrow = max(-along, across - .30 * (1. - along / .44)); arrow = max(arrow, along - .44); col = mix(col, gold, smoothstep(px, -px * .4, arrow)); }
  col = mix(col, col * vec3(.6, .72, 1.1), night); o = vec4(col, a); }`;
// a row of the Cloth, bit by bit, as eight words
const words = r => {
  const a = new Uint32Array(8);
  if (r) for (let k = 0; k < 256; k++) if (r[k]) a[k >> 5] |= 1 << (k & 31);
  return a;
};
// speeds: encounters a second, walked one by one and drawn as a glide; from RUN on several to a picture; the last one takes the shortcuts
export const SPEEDS = [0.5, 1.5, 4, 12, 40, 200, 2000, 20000, Infinity],
  RUN = 5;
export class Matter {
  constructor(gl, cosmos) {
    this.gl = gl;
    this.cosmos = cosmos;
    this.tiles = new Map();
    this.trail = [];
    this.gear = 3;
    this.acc = 0;
    this.follow = false;
    this.paused = false;
    this.err = null;
    this.pos = [0, 0];
    this.version = 0;
    this.rush = null;
    this.verdict = null;
    this.twin = null;
    this.been = new Set();
    this.hands = false;
    this.begun = false; // it was turned round in the middle of the pick it is in
    this.edge = null; // why the light should not go back any further, if there is a reason
    this.rested = -1e9;
  } // been: the parts of the Loom it has been through in this pick; hands: show always what it has in its hands; rested: when it last came to the end of a rush
  build() {
    if (this.world) return;
    const t = performance.now(),
      m = this.cosmos.m,
      u = (this.u = weavePick()),
      bits = (this.bits = new Uint8Array(u.names.length));
    this.changes = new Map();
    this.woven = new Map();
    this.world = new World(
      u,
      {
        get: (a, b) => ((m.u8[a] >> b) & 1) ^ (this.changes.get(a * 8 + b) || 0),
        flip: (a, b) => {
          const k = a * 8 + b;
          if (this.changes.get(k)) this.changes.delete(k);
          else this.changes.set(k, 1);
        },
        row: (T, k) => {
          const r = this.woven.get(T);
          return r ? r[k] : this.past && T < this.T0 ? this.past(T, k) : 0;
        },
        // (a row from before the light began has been fetched, whole, before it comes there: see `fetchRow`)
        weave: (T, k) => {
          let r = this.woven.get(T);
          if (!r) this.woven.set(T, (r = new Uint8Array(256)));
          r[k] ^= 1;
        },
      },
      bits,
    );
    const gl = this.gl,
      sh = (t, s) => {
        const x = gl.createShader(t);
        gl.shaderSource(x, s);
        gl.compileShader(x);
        if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
        return x;
      },
      p = (this.pr = gl.createProgram());
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    this.loc = {};
    for (const n of ['dst', 'n', 'z', 'night', 'a', 't']) this.loc[n] = gl.getUniformLocation(p, n);
    this.reset();
    this.buildMs = performance.now() - t;
  }
  // the light stands at the beginning of the pick the machine is about to do
  reset() {
    const { u, bits } = this,
      m = this.cosmos.m;
    bits.fill(0);
    setWord(bits, u.PC, m.pc >>> 0);
    setWord(bits, u.FP, m.fp >>> 0);
    setWord(bits, u.T, m.T);
    this.T0 = m.T;
    /* from here on the Cloth is empty */ this.rush = this.verdict = null;
    this.changes.clear();
    this.woven.clear();
    this.been.clear();
    this.beenIn = 0;
    while (this.world.forks.path.length) this.world.forks.pop();
    this.light = new Light(this.world);
    this.met0 = 0;
    this.begun = this.unjudged = false;
    this.edge = null;
    this.trail.length = 0;
    this.serial = m.T * 4 + m.pc;
    this.err = null;
    this.flight = null;
    this.pos = [this.light.x, this.light.y];
    this.stale();
  }
  stale() {
    this.version++;
  }
  // the memory under the light has changed because the universe went on: begin again where the machine is now
  sync() {
    const m = this.cosmos.m;
    if (this.world && this.serial !== m.T * 4 + m.pc && !this.cosmos.busy) this.reset();
  }
  get speed() {
    return SPEEDS[this.gear];
  }
  // does it run backwards, taken as a whole? (Some parts of the Loom are run through backwards on the way forward.)
  get back() {
    const L = this.light;
    return (L.stack[0] || L.f).back;
  }
  shift(d) {
    this.gear = Math.max(0, Math.min(SPEEDS.length - 1, this.gear + d));
  }
  mark() {
    this.trail.push([this.light.x, this.light.y]);
    if (this.trail.length > 300) this.trail.splice(0, this.trail.length - 300);
  }
  // the light goes on for n encounters, or until it has left a band for which `stop` holds. If that was the last band of a pick, the
  // pick is done, and somebody has to have a look at it
  walk(n, stop = null) {
    const L = this.light,
      F = this.world.F,
      last = F.main - 1;
    return L.go(n, b => {
      if (!L.stack.length && F.kind[b] === GATE) {
        if (this.beenIn !== L.picks) {
          this.been.clear();
          this.beenIn = L.picks;
        }
        this.been.add(this.world.section(b));
      }
      if (L.stack.length) return stop ? stop(b) : false;
      const T = Number(getWord(this.bits, this.u.T));
      if (b === last && !L.f.back) {
        this.verdict = this.check(T - 1);
        this.crossed();
      } else if (b === 0 && L.f.back) {
        this.verdict = this.undone(T); // it has run back to the beginning of a pick
        this.crossed();
        this.edge = this.fetchRow(T - 1);
      }
      return (stop ? stop(b) : false) || !!this.edge;
    });
  }
  // it has come to the border between two picks
  crossed() {
    this.unjudged = !this.verdict;
    if (this.verdict) this.verdict.begun = this.begun;
    this.begun = false;
    this.met0 = this.light.met;
  }
  // The light can undo picks that it has not done itself, if it finds their rows in the Cloth. Gives back why not, if it cannot be.
  fetchRow(T) {
    if (T >= this.T0 || this.woven.has(T)) return null;
    const P = this.twin,
      c = this.cosmos;
    if (P && !P.ready()) return P.noRoom;
    if (!P || P.searching) return 'The past is being looked through for something else just now.';
    if (T < c.baseT)
      return 'What was before this was woven while this universe was being built. That part of the Cloth has not been kept.';
    const k = P.event(T + 1),
      e = k < 0 ? null : c.cur.events[k];
    if (e && e.T0 === T + 1)
      return 'Here the moment began, and something came from outside. The light cannot undo that: it was not the light that did it.';
    const q = P.rows(T, 1);
    if (!q || q.length < 8) return 'This row cannot be found.';
    this.woven.set(
      T,
      Uint8Array.from({ length: 256 }, (_, i) => (q[i >> 5] >>> (i & 31)) & 1),
    );
    return null;
  }
  // to the end of a pick, or, if the light runs backwards, to its beginning
  toEnd() {
    const L = this.light,
      last = this.world.F.main - 1;
    if (this.back && this.edge) return void (this.verdict = null); // the reason is there to be read instead
    this.edge = null;
    this.skip(b => !L.stack.length && (L.f.back ? b === 0 : b === last));
  }
  // What the light has done as pick number T, against what the quick machine did: the row of the Cloth, bit by bit; where the machine
  // stands now; and memory. For memory the instruction is done once more by the plain interpreter, and of a long one the picks to which the
  // light has not come yet are undone by their rows. Every place that the light has written to since it began is looked at, and nothing
  // else may have changed.
  check(T) {
    const P = this.twin;
    if (!P || P.searching || !P.ready()) return null;
    const S = this.state(T);
    if (!S) return null;
    const mine = words(this.woven.get(T));
    let bad = 0;
    for (let i = 0; i < 8; i++) for (let x = (mine[i] ^ S.row[i]) >>> 0; x; x &= x - 1) bad++;
    return this.judge({ T, op: NAME[S.row[2] & 255], waits: S.waits, back: false, bad }, S, T + 1);
  }
  // The light has run back through pick T. Then its row must be gone from the Cloth, and all else be as it was before.
  undone(T) {
    const P = this.twin;
    if (!P || P.searching || !P.ready()) return null;
    const k = P.event(T),
      ev = k < 0 ? null : P.c.cur.events[k],
      q = ev && T < (ev.T1 ?? Infinity) ? P.rows(T, 1) : null;
    let S, op;
    if (!q || !q.length) {
      // it had only waited
      S = { waits: true, next: [0x20, STACK_BASE, 0], truth: a => this.cosmos.m.u8[a] };
      op = 'HALT';
    } else {
      op = NAME[q[2] & 255];
      if (P.begun(T, q) === T) {
        const m = P.exactly(T);
        S = { waits: false, next: [m.pc, m.fp, 0], truth: a => m.u8[a] };
      } else S = this.state(T - 1);
    }
    if (!S) return null;
    const row = this.woven.get(T),
      bad = row ? row.reduce((n, x) => n + x, 0) : 0;
    return this.judge({ T, op, waits: S.waits, back: true, bad }, S, T);
  }
  // Compares the registers, all that is only an aid, and memory with what should be there
  judge(V, S, count) {
    const { u, bits } = this,
      m = this.cosmos.m,
      reg = w => Number(getWord(bits, w)),
      own = new Set([...u.PC, ...u.FP, ...u.PH, ...u.T]);
    const regs = reg(u.PC) === S.next[0] && reg(u.FP) === S.next[1] && reg(u.PH) === S.next[2] && reg(u.T) === count,
      clean = bits.every((x, i) => !x || own.has(i));
    const mem = a => {
        let v = m.u8[a];
        for (let b = 0; b < 8; b++) v ^= (this.changes.get(a * 8 + b) || 0) << b;
        return v;
      },
      seen = new Set();
    let memory = true;
    for (const r of this.woven.values()) {
      const w = words(r),
        f = w[3] >>> 28;
      if (f & 1)
        for (let i = 0, a = w[4]; i < width(f); i++, a++) {
          seen.add(a);
          if (mem(a) !== S.truth(a)) memory = false;
        }
    }
    // and places that no row names (any more), but which are different from what the machine has now
    for (const k of this.changes.keys()) {
      const a = Math.floor(k / 8);
      if (!seen.has(a) && mem(a) !== S.truth(a)) memory = false;
    }
    return {
      ...V,
      regs,
      clean,
      memory,
      ok: !V.bad && regs && clean && memory,
      met: this.light.met,
      ticks: this.light.ticks,
    };
  }
  // How it has to be after pick T: { row: what it has woven, next: where the machine stands, truth(address): what is in memory }
  state(T) {
    const P = this.twin,
      m = this.cosmos.m;
    const k0 = P.event(Math.min(T, this.T0)),
      ev = k0 < 0 ? null : P.c.cur.events[k0],
      waits = !ev || T >= (ev.T1 ?? Infinity),
      at = !waits ? T : ev ? ev.T1 - 1 : -1; // waits: nobody has anything for the machine to do
    let row = Uint32Array.of(0x20, STACK_BASE, m.u32[8], 0, 0, 0, 0, 0),
      next = [0x20, STACK_BASE, 0],
      truth = a => m.u8[a];
    if (at >= 0) {
      const q = P.rows(at, 2);
      if (!q || !q.length) return null;
      const own = q.slice(0, 8),
        later = new Map();
      let end = P.after(at, own);
      const n = end.T - at - 1;
      if (n > 0) {
        const z = P.rows(at + 1, n);
        for (let o = 8 * (n - 1); o >= 0; o -= 8) {
          const f = z[o + 3] >>> 28;
          if (f & 1)
            for (let i = 0; i < width(f); i++) later.set(z[o + 4] + i, (z[o + 6 + (i >> 2)] >>> (8 * (i & 3))) & 255);
        }
        end = P.after(at, own);
      }
      truth = a => later.get(a) ?? end.u8[a];
      if (!waits) {
        row = own;
        next = n ? [q[8], q[9], q[11] & 0xfffffff] : [end.pc, end.fp, 0];
      }
    }
    return { row, next, truth, waits };
  }
  advance(dt) {
    if (!this.world || this.err) return;
    const L = this.light;
    if (this.edge && this.back) return;
    if (!this.rush && performance.now() - this.rested < 4300) return; // what has just been done is still being looked at
    if (this.rush) {
      const end = performance.now() + 22;
      let hit = false;
      L.fast = true;
      while (!hit && !this.err && performance.now() < end) this.err = this.walk(200, b => (hit = !!this.rush(b)));
      L.fast = false;
      this.pos = [L.x, L.y];
      if (hit || this.err || this.edge) {
        this.rush = null;
        this.rested = performance.now();
      }
      return;
    }
    if (this.gear < RUN) {
      // glide: a flight takes longer the longer it is, but not much longer
      if (this.paused) return;
      let left = (dt / 1000) * this.speed;
      while (left > 0 && !this.err) {
        if (!this.flight) {
          this.mark();
          const from = [L.x, L.y];
          L.fast = false;
          this.err = this.walk(1);
          this.flight = {
            from,
            to: [L.x, L.y],
            t: 0,
            len: 1 + 0.22 * Math.log2(1 + Math.hypot(L.x - from[0], L.y - from[1]) / 6),
          };
        }
        const f = this.flight,
          step = Math.min(left, f.len - f.t);
        f.t += step;
        left -= step;
        const e = f.t / f.len,
          k = f.len > 2.2 ? (e < 0.5 ? 4 * e ** 3 : 1 - (2 - 2 * e) ** 3 / 2) : e;
        this.pos = [f.from[0] + (f.to[0] - f.from[0]) * k, f.from[1] + (f.to[1] - f.from[1]) * k];
        if (f.t >= f.len - 1e-9) this.flight = null;
      }
      return;
    }
    if (this.paused) return;
    this.flight = null;
    const end = performance.now() + 10;
    if (this.gear === SPEEDS.length - 1) {
      L.fast = true;
      this.trail.length = 0;
      while (performance.now() < end && !this.err) this.err = this.walk(40);
    } else {
      L.fast = false;
      this.acc += (this.speed * dt) / 1000;
      let n = Math.floor(this.acc);
      this.acc -= n;
      while (n > 0 && performance.now() < end && !this.err) {
        const k = n > 300 ? 100 : 1;
        this.mark();
        this.err = this.walk(k);
        n -= k;
      }
    }
    this.pos = [L.x, L.y];
  }
  // run with shortcuts until the light has left a band for which `stop(band)` holds: some of the way in every picture
  skip(stop) {
    if (!this.light || this.err) return;
    this.flight = null;
    this.trail.length = 0;
    this.rested = -1e9;
    this.rush = stop;
  }
  // how much of the pick is done, as far as that can be told: most of them take between 90 and 150 million encounters
  get part() {
    return Math.min(0.99, (this.light.met - this.met0) / 1.2e8);
  }
  turn() {
    if (this.light) {
      const L = this.light,
        { op, passed, fresh } = L.f,
        ends = [0, this.world.F.main - 1],
        [from, to] = this.back ? ends.reverse() : ends;
      // is it turned at the border between two picks, or has it begun something that will be taken back now?
      this.begun = L.stack.length > 0 || !((passed && op === to) || (fresh && op === from));
      this.flight = null;
      this.rush = this.verdict = null;
      this.rested = -1e9;
      this.mark();
      L.turn();
      this.met0 = this.light.met;
      // it may soon come to what was before it; if it stands at the beginning of all it has done, it is there already
      const no = this.back ? this.fetchRow(this.T0 - 1) : null;
      this.edge =
        this.light.f.passed && this.light.f.op === 0 && Number(getWord(this.bits, this.u.T)) === this.T0 ? no : null;
      this.pos = [this.light.x, this.light.y];
    }
  }
  // what the light is doing, in words
  story() {
    const L = this.light,
      w = this.world,
      u = this.u,
      b = L.stack.length ? L.stack[0].op : L.f.op,
      inner = L.stack.length ? L.f.op : -1,
      ir = Number(getWord(this.bits, u.IR)),
      op = NAME[ir & 255];
    return {
      pick: Number(getWord(this.bits, u.T)),
      pc: Number(getWord(this.bits, u.PC)),
      op: w.section(b) === 'fetch' ? '' : op,
      section: w.section(b),
      inner: inner >= 0 ? w.section(inner) : '',
      does: w.does(L.f.op),
      path: w.forks.path,
    };
  }
  tile(i, j, now, budget) {
    const k = `${i},${j}`;
    let t = this.tiles.get(k);
    const gl = this.gl,
      w = this.world;
    if (t && t.v === this.version && now - t.time < budget.age) return t.tex;
    if (performance.now() > budget.end) return t ? t.tex : null;
    if (!t) {
      t = { tex: gl.createTexture(), time: 0 };
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      for (const [a, b] of [
        [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
        [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, a, b);
      this.tiles.set(k, t);
      if (this.tiles.size > 700) {
        const q = this.tiles.keys().next().value;
        gl.deleteTexture(this.tiles.get(q).tex);
        this.tiles.delete(q);
      }
    }
    const b = this.buf || (this.buf = new Uint8Array(T * T)),
      L = this.light,
      x0 = i * T,
      y0 = j * T;
    w.paint(x0, y0, T, b);
    for (const f of [...L.stack, L.f])
      if (f.turned.count > 3000) {
        for (let y = 0, o = 0; y < T; y++)
          for (let x = 0; x < T; x++, o++) {
            const m = f.turned.get(x0 + x, y0 + y);
            if (m >= 0) b[o] = m;
          }
      } else
        for (const [x, y, m] of f.turned.entries())
          if (x >= x0 && x < x0 + T && y >= y0 && y < y0 + T) {
            const o = (y - y0) * T + x - x0;
            b[o] = b[o] & 64 ? m | 64 | (m === 3 ? 128 : 0) : m;
          }
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, T, T, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, b);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    t.time = now;
    t.v = this.version;
    return t.tex;
  }
  // cam: plane coordinates of the window corner and device pixels per plane pixel
  draw(cam, W, H, now, night) {
    const z = cam.s / CELLS,
      a = Math.min(1, Math.max(0, (z - 1.1) / 1.1));
    if (a <= 0) return;
    this.build();
    const gl = this.gl;
    gl.useProgram(this.pr);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(this.loc.n, T);
    gl.uniform1f(this.loc.z, z);
    gl.uniform1f(this.loc.night, night);
    gl.uniform1f(this.loc.a, a);
    const x0 = cam.x * CELLS,
      y0 = cam.y * CELLS,
      i0 = Math.floor(x0 / T),
      i1 = Math.floor((x0 + W / z) / T),
      j0 = Math.floor(y0 / T),
      j1 = Math.floor((y0 + H / z) / T),
      budget = { end: performance.now() + 9, age: z > 7 ? 70 : 900 };
    const L = this.light,
      li = Math.floor(L.x / T),
      lj = Math.floor(L.y / T);
    if (li >= i0 && li <= i1 && lj >= j0 && lj <= j1) {
      const t = this.tiles.get(`${li},${lj}`);
      if (t) t.time = 0;
    }
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const t = this.tile(i, j, now, budget);
        if (!t) continue;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform4f(this.loc.dst, ((i * T - x0) * z) / W, ((j * T - y0) * z) / H, (T * z) / W, (T * z) / H);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    gl.disable(gl.BLEND);
  }
}
