// The world: the Loom, the forks with memory and the Cloth at their ends, and the wires between them, as one plane of matter with
// one photon in it.
//
// World coordinates are memory's: the pixel (0, 0) of the plane starts at (0, 0) and is 320 cells wide and tall. The Loom stands to
// the left of memory, the Cloth begins to its right and goes on for ever. Wires are straight flights between corner mirrors; they
// may cross anything that is void, so each only needs rows and columns of its own.
import { TABLE, SLASH, BACK } from './law.mjs';
import { Fabric, HARBOUR, DOOR } from './fabric.mjs';
import {
  Layer,
  square,
  row,
  box,
  corner,
  LANES,
  TRUNK,
  LINE,
  INTO,
  OUT0,
  OUT1,
  V0,
  LIFT,
  CELL_W,
  CELL_H,
} from './tree.mjs';
import { GATE, UNDO, IF, ELSE, FI } from './micro.mjs';
export const PIXEL = 8 * CELL_W,
  SHED = 4096; // cells to a pixel; rows of the Cloth above one another before it goes on further right
export const CLOTH_X = (8192 + 256) * PIXEL,
  CLOTH_W = CELL_W * 2 ** 14;
// a table of cells, for sparse matter anywhere in the plane
export class Cells {
  constructor(n = 1024) {
    this.size = n;
    this.clearAll();
  }
  clearAll() {
    const n = this.size;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.m = new Uint8Array(n);
    this.g = new Uint32Array(n);
    this.now = 1;
    this.used = [];
  }
  slot(x, y) {
    let h = (Math.imul(x | 0, 0x9e3779b1) + Math.imul(y | 0, 0x85ebca6b)) | 0;
    h = (h ^ (h >>> 15)) & (this.size - 1);
    while (this.g[h] === this.now && (this.x[h] !== x || this.y[h] !== y)) h = (h + 1) & (this.size - 1);
    return h;
  }
  get(x, y) {
    const h = this.slot(x, y);
    return this.g[h] === this.now ? this.m[h] : -1;
  }
  set(x, y, m) {
    let h = this.slot(x, y);
    if (this.g[h] !== this.now) {
      if (this.used.length * 2 > this.size) {
        const old = [...this.entries()];
        this.size *= 2;
        this.clearAll();
        for (const [a, b, c] of old) this.set(a, b, c);
        h = this.slot(x, y);
      }
      this.g[h] = this.now;
      this.x[h] = x;
      this.y[h] = y;
      this.used.push(h);
    }
    this.m[h] = m;
  }
  clear() {
    this.now++;
    this.used.length = 0;
  }
  get count() {
    return this.used.length;
  }
  *entries() {
    for (const h of this.used) yield [this.x[h], this.y[h], this.m[h]];
  }
}
// All forks: the first one, memory's 31 levels on its left, the Cloth's 56 on its right, and the path that is awake.
export class Forks {
  // data: { memory(column, row), cloth(column, row) } the stored bits; levels can be reduced for tests
  constructor(data) {
    const M = (this.memory = square(0, 0, 31)),
      C = (this.cloth = [...row(CLOTH_X, 0, 28, CLOTH_W, CELL_H * 2 ** 13), ...square(CLOTH_X, 0, 28, 2 ** 28)]),
      sx = (this.sx = M[0].cx + 40),
      sy = (this.sy = -LIFT * 28 - 120),
      ps = box(),
      put = (x, y, d, e) => {
        const m = corner(d, e);
        ps.push([x - sx, y - sy, m, m, '']);
      };
    for (const l of LANES) {
      for (const [T, out, away] of [
        [M[0], OUT0, 3],
        [C[0], OUT1, 1],
      ]) {
        put(T.cx + TRUNK[l], sy + out[l] - V0, away, 2);
        put(T.cx + TRUNK[l], T.cy + LINE[l] - V0, 2, INTO[l]);
      }
      if (l !== 'P') put(sx + TRUNK[l], sy + LINE[l] - V0, 2, INTO[l]);
    }
    this.first = new Layer('x', sx, sy, 1e15, 1e15, 1, 1, ps);
    this.all = [this.first, ...M, ...C];
    M.forEach(L => {
      L.data = data.memory;
    });
    C.forEach(L => {
      L.data = data.cloth;
    });
    for (const L of this.all) L.awake = null;
    this.path = [];
    this.top = -LIFT * 28 - 20;
    this.bottom = CELL_H * 2 ** 15;
    this.right = CELL_W * 2 ** 16;
    this.hem = CELL_H * 2 ** 14; // the Cloth's lower edge
  }
  layer(n) {
    return n === 0 ? this.first : (this.path[0] ? this.cloth : this.memory)[n - 1];
  }
  child(L) {
    const [i, j, d] = L.awake;
    return L.kind === 'x' ? [2 * i + d, j] : [i, 2 * j + d];
  }
  next() {
    const n = this.path.length;
    return n === 0 ? [0, 0] : n === 1 ? [0, 0] : this.child(this.layer(n - 1));
  }
  push(d) {
    const n = this.path.length,
      L = this.layer(n);
    if (n && !L) throw new Error('the path is complete');
    const [i, j] = this.next();
    this.path.push(d);
    L.awake = [i, j, d];
  }
  pop() {
    const n = this.path.length - 1;
    this.layer(n).awake = null;
    return this.path.pop();
  }
  leaf() {
    const n = this.path.length;
    if (n < 2) return null;
    const L = this.layer(n - 1),
      list = this.path[0] ? this.cloth : this.memory;
    if (n !== list.length + 1) return null;
    const [c, r] = this.child(L);
    return { cloth: this.path[0] === 1, c, r };
  }
  // where light enters fork number n of the path: the corner at the end of lane l, and its direction there (reversed on the way out)
  chain() {
    return 1 + (this.path[0] ? this.cloth : this.memory).length;
  }
  gate(n, l) {
    const L = this.layer(n),
      [i, j] = n < this.path.length ? L.awake : this.next(),
      cx = L.cx + i * L.px,
      cy = L.cy + j * L.py;
    const d = this.heading(n, n ? this.path[n - 1] : 0);
    return L.kind === 'x' ? [cx + TRUNK[l], cy + LINE[l] - V0, d] : [cx + LINE[l] - V0, cy + TRUNK[l], d];
  }
  // the direction in which light arrives at fork n, the left (0) or right (1) child of the one before
  heading(n, d) {
    const L = this.layer(n),
      P = n ? this.layer(n - 1) : null;
    return !P || !P.h ? (L.kind === 'x' ? 2 : 1) : P.kind === 'x' ? (d ? 1 : 3) : d ? 2 : 0;
  }
  // What it costs light on lane l to be led through awake fork n to the entrance of the next: [encounters, ticks]. Measured once by walking.
  toll(n, l, d) {
    const L = this.layer(n),
      key = LANES.indexOf(l) * 2 + d,
      T = L.tolls || (L.tolls = []);
    if (T[key]) return T[key];
    const side = this.path[0],
      M = n ? this.layer(n + 1) : (d ? this.cloth : this.memory)[0],
      save = L.awake;
    L.awake = [0, 0, d];
    const [ci, cj] = n === 0 ? [0, 0] : L.kind === 'x' ? [d, 0] : [0, d],
      goal =
        M.kind === 'x'
          ? [M.cx + ci * M.px + TRUNK[l], M.cy + cj * M.py + LINE[l] - V0]
          : [M.cx + ci * M.px + LINE[l] - V0, M.cy + cj * M.py + TRUNK[l]];
    let [x, y] = L.kind === 'x' ? [L.cx + TRUNK[l], L.cy + LINE[l] - V0] : [L.cx + LINE[l] - V0, L.cy + TRUNK[l]],
      dir = this.heading(n, 0),
      met = 0,
      ticks = 0;
    while (x !== goal[0] || y !== goal[1]) {
      const z = TABLE[this.at(x, y) * 4 + dir];
      dir = z & 3;
      const a = this.ahead(x, y, dir);
      if (a === Infinity || ++met > 200) throw new Error(`no way through fork ${n} on lane ${l}`);
      ticks += a;
      x += dir === 1 ? a : dir === 3 ? -a : 0;
      y += dir === 2 ? a : dir === 0 ? -a : 0;
    }
    L.awake = save;
    return (T[key] = [met, ticks]);
  }
  // What the work at the end of the path costs: light enters fork n on lane l and comes out of it again. n is asleep (waking it) or, with
  // the path complete, the last one, pointing to `d`, with `bit` at its end. Walked once for every level: [encounters, ticks, lane out].
  work(n, l, d, bit) {
    const L = this.layer(n),
      key = `${l}${d}${bit}`,
      T = L.works || (L.works = {});
    if (T[key]) return T[key];
    const [save, data] = [L.awake, L.data];
    L.awake = bit < 0 ? null : [0, 0, d];
    if (bit >= 0) L.data = () => bit;
    const child = bit < 0 && this.layer(n + 1),
      rest = child ? child.awake : null;
    if (child) child.awake = null;
    const turned = new Cells(256);
    let [x, y] = L.kind === 'x' ? [L.cx + TRUNK[l], L.cy + LINE[l] - V0] : [L.cx + LINE[l] - V0, L.cy + TRUNK[l]],
      dir = this.heading(n, 0),
      met = 0,
      ticks = 0,
      out = null;
    while (!out) {
      let m = turned.get(x, y);
      if (m < 0) m = this.at(x, y);
      const z = TABLE[m * 4 + dir];
      if (z >> 2 !== m) turned.set(x, y, z >> 2);
      dir = z & 3;
      const a = this.ahead(x, y, dir);
      if (a === Infinity || ++met > 900) throw new Error(`light does not come back from fork ${n}, lane ${l}`);
      ticks += a;
      x += dir === 1 ? a : dir === 3 ? -a : 0;
      y += dir === 2 ? a : dir === 0 ? -a : 0;
      for (const q of LANES)
        if (
          q !== 'P'
          && dir === INTO_REVERSED(L.kind, q)
          && (L.kind === 'x'
            ? x === L.cx + TRUNK[q] && y === L.cy + LINE[q] - V0
            : x === L.cx + LINE[q] - V0 && y === L.cy + TRUNK[q])
        )
          out = q;
    }
    L.awake = save;
    L.data = data;
    if (child) child.awake = rest;
    return (T[key] = [met, ticks, out]);
  }
  groups(x, y) {
    return y < this.top || x < 0 || y >= this.bottom ? 1 : x < this.right ? (y >= 0 ? 2 : 1) : y < 0 ? 3 : 4;
  }
  look(L, x, y) {
    const e = L.find(x, y);
    if (!e) return 0;
    const r = e[3];
    if (r === '') return e[1];
    if (r === 'L' || r === 'R') {
      const a = L.awake;
      return a && a[0] === L.i && a[1] === L.j && a[2] === (r === 'L' ? 0 : 1) ? e[2] : e[1];
    }
    return L.data(2 * L.i + (r === '1' ? 1 : 0), L.j) ? e[2] : e[1];
  }
  at(x, y) {
    const m = this.look(this.first, x, y);
    if (m) return m;
    const g = this.groups(x, y);
    if (g === 2) {
      for (const L of this.memory) {
        const m = this.look(L, x, y);
        if (m) return m;
      }
    } else if (g >= 3)
      for (const L of this.cloth) {
        const m = this.look(L, x, y);
        if (m) return m;
      }
    return 0;
  }
  ahead(x, y, d) {
    let m = Infinity;
    const go = L => {
      const q = L.ahead(x, y, d);
      if (q < m) m = q;
    };
    go(this.first);
    if (d & 1 ? y >= 0 && y < this.bottom : x >= 0 && x < this.right) for (const L of this.memory) go(L);
    if (d & 1 ? y < this.hem && y >= this.top : x >= CLOTH_X - 60) for (const L of this.cloth) go(L);
    return m;
  }
}
export class World {
  // store: { get(byteAddress, bit), flip(byteAddress, bit), row(T, column), weave(T, column) }: stored bits, and how to turn them over
  constructor(u, store, bits) {
    this.u = u;
    this.bits = bits;
    this.store = store;
    const F = (this.F = new Fabric(u)),
      forks = (this.forks = new Forks({
        memory: (c, r) => {
          const [a, b] = this.where(c, r);
          return store.get(a, b);
        },
        cloth: (c, r) => {
          const [T, k] = this.thread(c, r);
          return store.row(T, k);
        },
      }));
    this.lx = -(F.wide + 400);
    this.bit = l => (l < bits.length ? bits[l] : 0);
    // tracks: rows above everything, rows below the Loom, columns to the right and to the left of the Loom
    const HL = F.height;
    let up = forks.sy - 60,
      down = HL + 6,
      mid = this.lx + F.wide + 8,
      left = this.lx + F.left - 6;
    const A = () => (up -= 2),
      C = () => (down += 2),
      T = () => (mid += 2),
      Lf = () => (left -= 2),
      X = name => this.lx + F.col(10000 + u.services.indexOf(name)),
      le = this.lx - 1,
      line = (b, p, r = 0) => F.row(F.port[b], p) + r;
    this.wires = [];
    const wire = (name, d, ...pts) => this.wires.push({ name, d, pts }),
      lane = l => [[forks.sx + TRUNK[l]], forks.sy + LINE[l] - V0];
    const trunk = (l, a) => [
      [lane(l)[0][0], a],
      [lane(l)[0][0], lane(l)[1]],
    ];
    {
      const x = X('READ'),
        c = C(),
        t = T(),
        a = A();
      wire('ask', 2, [x, HL], [x, c], [t, c], [t, a], ...trunk('A', a));
      const l = Lf(),
        b = A();
      wire('answered', 3, [le, line('READ', 2)], [l, line('READ', 2)], [l, b], [x, b], [x, -1]);
    }
    {
      const x = X('WRITE'),
        c = C(),
        l = Lf();
      wire('change', 2, [x, HL], [x, c], [l, c], [l, line('WRITE', 0)], [le, line('WRITE', 0)]);
      const l2 = Lf(),
        a = A();
      wire('changed', 3, [le, line('WRITE', 1)], [l2, line('WRITE', 1)], [l2, a], [x, a], [x, -1]);
    }
    {
      const x = X('PUSH'),
        c = C(),
        l = Lf();
      wire('wake', 2, [x, HL], [x, c], [l, c], [l, line('PUSH', 0)], [le, line('PUSH', 0)]);
      const a = A(),
        [[kx], ky] = lane('K');
      wire('awake', 0, [kx, ky], [kx, a], [x, a], [x, -1]);
    }
    for (const l of ['Z', 'U', 'F']) {
      const c = Lf(),
        a = A();
      wire(`lane ${l}`, 3, [le, line(l, 0)], [c, line(l, 0)], [c, a], ...trunk(l, a));
    }
    for (const x of u.subs) {
      const col = X(x.name),
        c = C(),
        l = Lf(),
        d = F.row(F.doors[x.name], 0),
        last = F.bandOf[x.to - 1],
        y = F.row(last, F.passes[last] - 1);
      wire(`to ${x.name}`, 2, [col, HL], [col, c], [l, c], [l, d], [this.lx - 3, d]);
      const l2 = Lf(),
        a = A();
      wire(`from ${x.name}`, 3, [le, y], [l2, y], [l2, a], [col, a], [col, -1]);
    }
    {
      const y = F.row(F.main - 1, F.passes[F.main - 1] - 1),
        l = Lf(),
        a = A();
      wire('next pick', 3, [le, y], [l, y], [l, a], [this.lx - 2, a], [this.lx - 2, -1]);
    }
    this.corners = new Cells(1024);
    this.rows = new Map();
    this.cols = new Map();
    const add = (m, k, v) => {
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(v);
      },
      dir = (a, b) => (b[0] > a[0] ? 1 : b[0] < a[0] ? 3 : b[1] > a[1] ? 2 : 0);
    for (const w of this.wires)
      for (let i = 1; i < w.pts.length - 1; i++) {
        const [p, q, r] = [w.pts[i - 1], w.pts[i], w.pts[i + 1]];
        if (this.corners.get(q[0], q[1]) >= 0) throw new Error('two corners in one cell');
        this.corners.set(q[0], q[1], corner(dir(p, q), dir(q, r)));
        add(this.rows, q[1], q[0]);
        add(this.cols, q[0], q[1]);
      }
    for (const m of [this.rows, this.cols]) for (const v of m.values()) v.sort((a, b) => a - b);
    this.box = [left - 4, up - 4, Infinity, down + 4];
    this.rect = { x0: this.lx + F.left - 2, x1: this.lx + F.wide + 2, y0: 0, y1: HL };
  }
  // the bit of memory in column c, row r of the square: which byte is that, which bit? And in the Cloth: which pick, which column?
  where(c, r) {
    const px = c >>> 3,
      py = r >>> 2;
    return [
      ((px & 4095) + (py & 4095) * 4096 + (px >>> 12) * 2 ** 24 + (py >>> 12) * 2 ** 25) * 4 + (r & 3),
      7 - (c & 7),
    ];
  }
  thread(c, r) {
    return [Math.floor(c / 64) * SHED + (r >> 2), (((c % 64) >> 3) << 5) | ((r & 3) << 3) | (7 - (c % 8))];
  }
  at(x, y) {
    const k = this.corners.get(x, y);
    if (k > 0) return k;
    const L = this.rect;
    if (x >= L.x0 && x < L.x1) return y >= L.y0 && y < L.y1 ? this.F.at(x - this.lx, y, this.bit) : 0;
    return x > L.x1 ? this.forks.at(x, y) : 0;
  }
  // the same for a whole square of n x n cells, row by row into `out`; stored bits get 64, and 128 more if they are 1
  paint(x0, y0, n, out) {
    out.fill(0);
    const R = this.rect;
    if (x0 + n > R.x0 && x0 < R.x1 && y0 + n > 0 && y0 < R.y1) {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n + x] = this.at(x0 + x, y0 + y);
      return;
    }
    if (x0 + n > R.x1) {
      const g = new Set([
        1,
        this.forks.groups(x0, y0),
        this.forks.groups(x0 + n - 1, y0),
        this.forks.groups(x0, y0 + n - 1),
        this.forks.groups(x0 + n - 1, y0 + n - 1),
      ]);
      for (const L of this.forks.all) {
        if (
          L !== this.forks.first
          && !(g.has(2) && L.data && !this.forks.cloth.includes(L))
          && !((g.has(3) || g.has(4)) && this.forks.cloth.includes(L))
        )
          continue;
        const i0 = Math.max(0, Math.floor((x0 - L.cx + L.offx) / L.px)),
          i1 = Math.min(L.nx - 1, Math.floor((x0 + n - 1 - L.cx + L.offx) / L.px));
        if (i1 < i0) continue;
        for (let y = 0; y < n; y++) {
          const Y = y0 + y - L.cy + L.offy,
            j = Math.floor(Y / L.py);
          if (j < 0 || j >= L.ny) continue;
          const row = L.rows.get(Y - j * L.py - L.offy);
          if (!row) continue;
          for (let i = i0; i <= i1; i++) {
            const o = L.cx + i * L.px - x0,
              a = L.awake && L.awake[0] === i && L.awake[1] === j ? L.awake[2] : -1;
            for (const e of row) {
              const x = o + e[0];
              if (x < 0 || x >= n) continue;
              const r = e[3];
              out[y * n + x] =
                r === ''
                  ? e[1]
                  : r === 'L'
                    ? a === 0
                      ? e[2]
                      : e[1]
                    : r === 'R'
                      ? a === 1
                        ? e[2]
                        : e[1]
                      : L.data(2 * i + (r === '1' ? 1 : 0), j)
                        ? e[2] | 192
                        : e[1] | 64;
            }
          }
        }
      }
    }
    for (const w of this.wires)
      for (let i = 1; i < w.pts.length - 1; i++) {
        const [x, y] = w.pts[i];
        if (x >= x0 && x < x0 + n && y >= y0 && y < y0 + n) out[(y - y0) * n + x - x0] = this.corners.get(x, y);
      }
  }
  // how far it is to the next matter in direction d
  ahead(x, y, d) {
    const L = this.rect,
      h = d & 1,
      inside = x >= L.x0 && x < L.x1 && y >= L.y0 && y < L.y1;
    let m = Infinity;
    if (inside) {
      m = this.F.ahead(x - this.lx, y, d, this.bit);
      if (m < Infinity) return m;
    }
    const list = h ? this.rows.get(y) : this.cols.get(x),
      c = h ? x : y;
    if (list)
      for (const v of list) {
        const a = d === 1 || d === 2 ? v - c : c - v;
        if (a > 0 && a < m) m = a;
      }
    if (!inside && (h ? y >= L.y0 && y < L.y1 : x >= L.x0 && x < L.x1)) {
      const s = d === 1 ? L.x0 - x : d === 3 ? x - L.x1 + 1 : d === 2 ? L.y0 - y : y - L.y1 + 1;
      if (s > 0 && s - 1 < m) {
        const a =
          s
          - 1
          + this.F.ahead(
            (d === 1 ? L.x0 - 1 : d === 3 ? L.x1 : x) - this.lx,
            d === 2 ? L.y0 - 1 : d === 0 ? L.y1 : y,
            d,
            this.bit,
          );
        if (a < m) m = a;
      }
    }
    if (d !== 3 || x > L.x1) {
      const a = this.forks.ahead(x, y, d);
      if (a < m) m = a;
    }
    return m;
  }
  // what gate `i` (a band of the Loom) does to the state, by the circuit alone, forwards or backwards
  apply(i, back) {
    const { u, bits, forks } = this,
      a = this.F.k1[i],
      b = this.F.k2[i],
      code = u.code[4 * this.F.opOf[i] + 3];
    if (!((a < 0 || bits[a]) && (b < 0 || bits[b]))) return;
    if (code < 10000) {
      bits[code] ^= 1;
      return;
    }
    const s = u.services[(code - 10000) % UNDO],
      undo = code >= 10000 + UNDO !== !!back;
    if (s === 'PUSH') {
      if (undo) {
        if (forks.pop() !== bits[u.q]) throw new Error('a fork was put to sleep that pointed elsewhere');
      } else forks.push(bits[u.q]);
      return;
    }
    if (s !== 'READ' && s !== 'WRITE') return; // a subroutine has done its work itself
    const e = forks.leaf();
    if (!e) throw new Error('no bit at the end of the path');
    const [p, k] = e.cloth ? this.thread(e.c, e.r) : this.where(e.c, e.r);
    if (s === 'READ') bits[u.m] ^= e.cloth ? this.store.row(p, k) : this.store.get(p, k);
    else if (bits[u.m]) {
      if (e.cloth) this.store.weave(p, k);
      else this.store.flip(p, k);
    }
  }
  // no straight piece of wire may meet matter that is not its own corner
  validate() {
    const bad = [];
    for (const w of this.wires)
      for (let i = 0; i + 1 < w.pts.length; i++) {
        const [p, q] = [w.pts[i], w.pts[i + 1]],
          d = q[0] > p[0] ? 1 : q[0] < p[0] ? 3 : q[1] > p[1] ? 2 : 0;
        if (p[0] !== q[0] && p[1] !== q[1]) {
          bad.push(`${w.name}: a slanted piece`);
          continue;
        }
        const a = this.ahead(p[0], p[1], d),
          len = Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]);
        if (a < len) bad.push(`${w.name}: meets matter ${a} cells after ${p}, before ${q}`);
      }
    return bad;
  }
}
// the direction in which light on lane l comes out of a fork, before the corner that turns it into the trunk
const INTO_REVERSED = (kind, l) => {
  const d = INTO[l] ^ 2;
  return kind === 'x' ? d : 3 - d;
};
// One photon in the world. It follows the law from encounter to encounter. Vanes it has turned are kept in `turned` until the band of
// the Loom it works in is finished; then they must be exactly what the circuit says, and the circuit's state takes over.
export class Light {
  constructor(world) {
    this.w = world;
    this.x = world.lx - 2;
    this.y = world.F.row(0, 0);
    this.d = 2;
    this.ticks = 0;
    this.met = 0;
    this.ops = 0;
    this.picks = 0;
    this.fast = false;
    this.stack = [];
    this.f = this.frame(0);
    this.f.fresh = true;
  }
  // A frame: the band the light is in; `back` when it runs that band from its end to its start; `done` when the band's effect is part of the
  // state; `passed` when it has left it; `fresh` when it has only just come to its margin, and nothing of it has been met yet
  frame(op, back = false) {
    return { op, back, done: back, passed: false, fresh: false, turned: new Cells(256) };
  }
  // the column within the Loom, and the band; -1 if it is not beside or in one
  place() {
    const { w } = this,
      F = w.F,
      X = this.x - w.lx;
    return [X, this.y >= 0 && this.y < F.height && X >= F.left - 2 && X < F.wide + 2 ? F.opAt(this.y) : -1];
  }
  // between two bands: whoever comes to the left margin of one is in that one from now on
  arrive(X, b) {
    const f = this.f,
      F = this.w.F;
    if (b < 0 || X >= 0 || F.kind[b] >= HARBOUR || (this.stack.length && b === this.stack[this.stack.length - 1].op))
      return false;
    if (b === 0 && !f.back && f.op === F.main - 1) this.picks++;
    f.op = b;
    f.passed = false;
    f.done = f.back;
    f.fresh = true;
    return true;
  }
  look(x, y) {
    let m = this.f.turned.get(x, y);
    if (m >= 0) return m;
    for (let i = this.stack.length - 1; i >= 0; i--) {
      m = this.stack[i].turned.get(x, y);
      if (m >= 0) return m;
    }
    return this.w.at(x, y);
  }
  move(s, k = 1) {
    this.x += this.d === 1 ? s : this.d === 3 ? -s : 0;
    this.y += this.d === 2 ? s : this.d === 0 ? -s : 0;
    this.ticks += s;
  }
  step() {
    const m = this.look(this.x, this.y),
      z = TABLE[m * 4 + this.d];
    if (z >> 2 !== m) this.f.turned.set(this.x, this.y, z >> 2);
    this.d = z & 3;
    this.met++;
    if (this.fast && !(this.d & 1) && this.run()) return true;
    const a = this.w.ahead(this.x, this.y, this.d),
      y0 = this.y;
    if (a === Infinity) return false;
    this.last = a;
    this.move(a);
    if (this.fast && !(this.d & 1) && (y0 < 0 || y0 >= this.w.F.height)) this.home();
    if (this.fast && this.x > this.w.rect.x1) this.led();
    return true;
  }
  // Among the forks: through all that are awake in one step, the work at the end of the path, and back up to the outside.
  led() {
    const f = this.w.forks,
      X = this.x - f.sx;
    if (this.d !== 2 || this.y > f.sy + 16 || this.y < f.sy - 16) return;
    const l = LANES.find(l => TRUNK[l] === X);
    if (!l || l === 'P' || this.y !== f.sy + LINE[l] - V0) return;
    const n = f.path.length,
      full = n === f.chain() && n > 1,
      { w } = this,
      F = w.F,
      g = this.f,
      s = w.u.services[F.t[g.op] - w.u.names.length];
    if (F.kind[g.op] !== GATE || g.done !== g.back) return;
    if (s === 'PUSH') {
      const undo = !!F.rev[g.op] !== g.back,
        N = undo ? n - 1 : n,
        d = w.bits[w.u.q];
      if (N < 0 || undo !== (l === 'K') || (undo && f.path[N] !== d)) return;
      this.pass(f, l, 0, N, N);
      const [m, t] = f.work(N, d ? 'U' : 'F', d, -1);
      this.met += m;
      this.ticks += t;
      this.pass(f, undo ? (d ? 'U' : 'F') : 'K', 0, N, 0);
      w.apply(g.op, g.back);
      g.done = !g.back;
      return;
    }
    if (!full || (s !== 'READ' && s !== 'WRITE')) return;
    const N = n - 1,
      e = f.leaf(),
      bit = e.cloth ? w.store.row(...w.thread(e.c, e.r)) : w.store.get(...w.where(e.c, e.r)),
      [m, t, out] = f.work(N, l, f.path[N], bit);
    this.pass(f, l, 0, N, N);
    this.met += m;
    this.ticks += t;
    this.pass(f, out, 0, N, 0);
    if (s === 'WRITE') {
      w.apply(g.op, g.back);
      g.done = !g.back;
    }
  }
  pass(f, l, a, b, to) {
    for (let k = a; k < b; k++) {
      const [m, t] = f.toll(k, l, f.path[k]);
      this.met += m;
      this.ticks += t;
    }
    const g = f.gate(to, l);
    this.x = g[0];
    this.y = g[1];
    this.d = to === 0 ? INTO_REVERSED('x', l) : g[2];
    this.last = 0;
  }
  // Shortcuts, exact in encounters and ticks. In a CALL the column meets matter on rows 1 and 2: light going down arrives at row 1 and leaves
  // from row 2, light going up arrives at row 2 and leaves from row 1.
  // Once around a loop (or out through a service column), when the light has just left a CALL along it.
  run() {
    const { w, f } = this,
      F = w.F,
      lx = this.x - w.lx,
      down = this.d === 2;
    if (lx < 0 || lx >= F.right || this.y < 0 || this.y >= F.height || (lx - 4) % 8) return false;
    const l = (lx - 4) / 8;
    if (l >= F.loops) return false;
    const row = this.y - (down ? 2 : 1),
      k = F.seek(l, row),
      a = F.from[l],
      b = F.from[l + 1];
    if (k >= b || F.ck[k] === 0 || F.cy[k] !== row || F.kind[f.op] !== GATE || (!F.isOpen(l) && f.done !== f.back))
      return false;
    const at = F.opAt(this.y);
    if (
      !(F.t[f.op] === l && at === f.op)
      && !(l === w.u.m && at === F.port.READ && F.t[f.op] === w.u.names.length + w.u.services.indexOf('READ'))
    )
      return false; // the gate's own loop, or an answer from memory turning m over in the harbour
    const T = F.sum[w.bit(l)][down ? 0 : 1];
    if (F.isOpen(l)) {
      const from = down ? k + 1 : a,
        to = down ? b : k;
      if (from >= to) return false;
      const y = down ? F.cy[b - 1] + 2 : F.cy[a];
      this.met += T[0][to] - T[0][from];
      this.ticks += Math.abs(y - this.y) + T[1][to] - T[1][from];
      this.y = y;
      const g = w.ahead(this.x, y, this.d);
      if (g === Infinity) return false;
      this.last = g;
      this.move(g);
      return true;
    }
    this.met += T[0][b] - T[0][a] - (T[0][k + 1] - T[0][k]) + 4;
    this.ticks += 2 * (F.bottom[l] - F.top[l]) + 5 + T[1][b] - T[1][a] - (T[1][k + 1] - T[1][k]);
    this.y = row + (down ? 1 : 2);
    w.bits[l] ^= 1;
    f.done = !f.back;
    this.last = 0;
    return true;
  }
  // Home from outside: past all the crosspoints that did not send this light, to the one that did.
  home() {
    const { w } = this,
      F = w.F,
      lx = this.x - w.lx,
      l = (lx - 4) / 8,
      down = this.d === 2;
    if (!(l >= w.u.names.length && l < F.loops) || l % 1) return;
    const f = this.f.passed && this.stack.length ? this.stack[this.stack.length - 1] : this.f;
    if (F.t[f.op] !== l) return;
    const k = F.seek(l, F.y0[f.op]),
      a = F.from[l],
      b = F.from[l + 1],
      from = down ? a : k + 1,
      to = down ? k : b,
      T = F.sum[0][down ? 0 : 1],
      y = F.cy[k] + (down ? 1 : 2);
    if (from >= to) return;
    this.met += T[0][to] - T[0][from];
    this.ticks += Math.abs(y - this.y) + T[1][to] - T[1][from];
    this.y = y;
    this.last = 0;
  }
  // The band is finished: hand over to the circuit, and compare.
  border() {
    const { w, f } = this,
      F = w.F,
      i = f.op;
    if (F.kind[i] === GATE && f.done === f.back) w.apply(i, f.back);
    f.done = !f.back;
    for (const [x, y, m] of f.turned.entries())
      if (w.at(x, y) !== m) return `band ${i}: matter at ${x - w.lx},${y} is not as the circuit says`;
    f.turned.clear();
    this.ops += f.back ? -1 : 1;
    return null;
  }
  // Go on for n encounters (or until `until()` says so at a border). Returns null or a complaint.
  go(n, until) {
    const { w } = this,
      F = w.F,
      end = this.met + n;
    while (this.met < end) {
      let f = this.f,
        i = f.op;
      const lx = this.x - w.lx,
        y = this.y,
        kind = F.kind[i],
        inBand = y >= F.y0[i] && y < F.y0[i + 1];
      if (this.d === 3 && !f.passed) {
        const r0 = F.row(i, 0),
          R = F.row(i, F.passes[i] - 1),
          out = f.back
            ? (inBand && lx < 0 && y <= r0 + 1 && kind !== DOOR) || (kind === DOOR && y === r0 && lx < F.left - 2)
            : F.exits.has(i)
              ? y === R && lx < F.left - 2
              : inBand && lx < 0 && y >= R - 2 && kind !== DOOR;
        if (out) {
          const e = this.border();
          if (e) return e;
          f.passed = true;
          if (until && until(i)) return null;
        }
      }
      const came = lx < F.left - 2; // from the wires
      f.fresh = false;
      if (!this.step()) return `light lost at ${this.x - w.lx},${this.y} going ${'NESW'[this.d]}`;
      f = this.f;
      const [X, b] = this.place();
      if (b < 0) continue;
      if (f.passed) {
        // between two bands, or on the way home from a subroutine
        if (this.arrive(X, b)) continue;
        if (came && this.d === 1 && X >= 0 && b === f.op && F.exits.has(b)) {
          f.passed = false;
          f.done = f.back;
        } // turned around on the wires, back into the band it came from
        else if (came && this.d === 1 && X >= 0 && F.exits.get(b) === '') {
          f.op = b;
          f.passed = false;
          f.done = f.back;
          this.picks--;
        } // backwards into the pick before
        else if (X >= 0 && this.stack.length && F.kind[b] < DOOR) {
          this.f = this.stack.pop();
        }
      } else if (F.kind[f.op] === GATE && F.t[f.op] >= w.u.names.length && b !== f.op) {
        // the light went out through a service column: is this the beginning, or the end, of a subroutine?
        if (!came || this.d !== 1) continue;
        if (F.kind[b] === DOOR && X < 0) {
          this.stack.push(f);
          this.f = this.frame(b, false);
          this.f.passed = true;
        } else if (F.exits.get(b) && X >= 0) {
          this.stack.push(f);
          this.f = this.frame(b, true);
        }
      }
    }
    return null;
  }
  // put a flat mirror in front of the photon
  turn() {
    // turned right at the exit of a band, the light goes back into it: it has not left after all
    const f0 = this.f,
      F = this.w.F;
    if (f0.passed && F.kind[f0.op] !== DOOR && this.y >= F.y0[f0.op] && this.y < F.y0[f0.op + 1]) f0.passed = false;
    // and on the doorstep of a band it has not entered yet: it goes back to where it came from
    else if (f0.fresh) f0.passed = true;
    f0.fresh = false;
    this.d ^= 2;
    for (const f of [...this.stack, this.f]) f.back = !f.back;
    const a = this.w.ahead(this.x, this.y, this.d);
    this.move(a);
    this.last = a;
    if (f0.passed) this.arrive(...this.place());
  }
}
// ---- words for what lies at a place and for what a band of the Loom does
const LANE = {
  A: 'asking',
  Z: 'the answer 0, or turning a 1 over',
  U: 'the answer 1, waking a fork to the right, or turning a 0 over',
  F: 'a bit turned over, or waking a fork to the left',
  K: 'a fork has been woken',
  P: 'looking in on the next fork',
};
const SERVICE = {
  PUSH: ['wake the next fork and point it', 'put the last fork to sleep'],
  READ: ['ask the bit at the end of the path', 'take the answer back'],
  WRITE: ['turn the bit over, if m', 'turn the bit back, if m'],
};
World.prototype.name = function (l) {
  const u = this.u;
  return l < 0 ? '' : u.names[l] || u.services[l - u.names.length];
};
World.prototype.section = function (b) {
  const F = this.F;
  if (b >= F.inland) return 'the harbour';
  let at = F.opOf[b];
  if (at < 0) at = F.opOf[b + 1];
  const L = this.u.labels;
  let lo = 0,
    hi = L.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (L[m][0] <= at) lo = m;
    else hi = m - 1;
  }
  return L[lo][1];
};
World.prototype.does = function (b) {
  const { u, F } = this,
    k = F.kind[b],
    n = l => this.name(l);
  if (k === HARBOUR)
    return {
      PUSH: 'q chooses the lane',
      U: 'lane U: q and m tell whose light this is',
      F: 'lane F: m tells whose light this is',
      Z: 'lane Z: m tells whose light this is',
      READ: 'an answer comes home: 1 turns m over',
      WRITE: 'only if m: out on the side the vane does not point to',
    }[F.harbour[b - F.inland].name];
  if (k === DOOR) return 'a door: here a subroutine begins';
  const a = F.k1[b],
    c = F.k2[b];
  if (k === IF) return `if ${n(a)}`;
  if (k === ELSE) return 'else';
  if (k === FI) return `end of if ${n(a)}`;
  const t = F.t[b],
    s = u.services[t - u.names.length],
    cond = a >= 0 ? `if ${n(a)}${c >= 0 ? ` and ${n(c)}` : ''}: ` : '';
  return (
    cond
    + (t < u.names.length
      ? `turn ${n(t)} over`
      : SERVICE[s]
        ? SERVICE[s][F.rev[b]] + (s === 'PUSH' && !F.rev[b] ? (this.bits[u.q] ? ' right' : ' left') : '')
        : `${F.rev[b] ? 'undo' : 'go to'} "${s}"`)
  );
};
// what the levels of the path decide, for memory and for the Cloth
World.prototype.fork = function (L) {
  const f = this.forks;
  if (L === f.first) return 'the first fork: left to memory, right to the Cloth';
  const cloth = f.cloth.includes(L),
    n = (cloth ? f.cloth : f.memory).indexOf(L) + 1;
  return cloth ? `fork ${n} of 56 on the way into the Cloth` : `fork ${n} of 31 on the way to a bit of memory`;
};
World.prototype.describe = function (x, y) {
  const { u, F, forks } = this;
  if (this.corners.get(x, y) > 0) {
    const w = this.wires.find(w => w.pts.some((p, i) => i && i < w.pts.length - 1 && p[0] === x && p[1] === y));
    return { kind: 'wire', text: `a corner of the wire "${w.name}"` };
  }
  const R = this.rect;
  if (x >= R.x0 && x < R.x1 && y >= 0 && y < R.y1) {
    const b = F.opAt(y),
      X = x - this.lx,
      l = Math.floor((X - 2) / 8);
    return {
      kind: 'loom',
      band: b,
      text: `${this.section(b)}: ${this.does(b)}`,
      loop:
        X < 0
          ? 'the left margin'
          : l < F.loops
            ? `the loop of ${this.name(l)}${l < u.names.length ? ` = ${this.bits[l]}` : ''}`
            : 'the right margin',
    };
  }
  if (x < R.x1) return { kind: 'void', text: 'the void' };
  if (x >= 0 && y >= 0 && x < forks.right && y < forks.bottom) {
    const c = Math.floor(x / CELL_W),
      r = Math.floor(y / CELL_H),
      dx = x - c * CELL_W - CELL_W / 2,
      dy = y - r * CELL_H - CELL_H / 2 - 1;
    if (Math.abs(dx) < 4 && Math.abs(dy) < 5) {
      const [a, b] = this.where(c, r),
        v = this.store.get(a, b);
      return {
        kind: 'bit',
        addr: a,
        bit: b,
        value: v,
        text: `bit ${b} of byte 0x${a.toString(16).padStart(7, '0')}: its vane points ${v ? 'right, 1' : 'left, 0'}`,
      };
    }
  }
  if (x >= CLOTH_X && y >= 0 && y < forks.hem) {
    const c = Math.floor(x / CELL_W - CLOTH_X / CELL_W),
      r = Math.floor(y / CELL_H),
      [T, k] = this.thread(c, r);
    const dx = x - CLOTH_X - c * CELL_W - CELL_W / 2,
      dy = y - r * CELL_H - CELL_H / 2 - 1;
    if (Math.abs(dx) < 4 && Math.abs(dy) < 5)
      return { kind: 'thread', T, column: k, text: `the Cloth: row ${T.toLocaleString('en')}, column ${k}` };
  }
  for (const L of forks.all) {
    const X = x - L.cx + L.offx,
      i = Math.floor(X / L.px),
      Y = y - L.cy + L.offy,
      j = Math.floor(Y / L.py);
    if (i < 0 || j < 0 || i >= L.nx || j >= L.ny) continue;
    const dx = X - i * L.px - L.offx,
      dy = Y - j * L.py - L.offy,
      [a, b] = L.kind === 'x' ? [dx, dy] : [dy, dx];
    if (Math.abs(a) <= 11 && b >= -17 && b <= 16) {
      const w =
        L.awake && L.awake[0] === i && L.awake[1] === j
          ? `awake, pointing ${L.kind === 'x' ? ['left', 'right'][L.awake[2]] : ['up', 'down'][L.awake[2]]}`
          : 'asleep';
      return { kind: 'fork', layer: L, text: `${this.fork(L)}: ${w}` };
    }
  }
  return { kind: 'void', text: 'the void' };
};
