// Memory as a tree of forks. Every fork is the same small machine, asleep until a photon reaches it:
//   * light on lane U or F wakes a sleeping fork and tells it which way to point (U right, F left), looks in on the next
//     fork, and comes back on lane K. So the first photon sets the first fork, the second is led on to the second, and so on.
//   * at a waking fork every lane simply goes on to the side it points to.
//   * at the end of the path there is a bit: one single vane. Light on A comes back on Z (the vane points left: 0) or
//     U (right: 1). Light sent in on the side the vane does not point to comes back on F and leaves the vane turned over.
// Everything can be run backwards: light sent down lane K puts the last fork of the path to sleep again.
//
// Lanes carry light both ways. A fork is drawn once, for children on the left and on the right; forks with children above
// and below are its reflection in the diagonal. Two loops hold its state: L (awake, points left) and R (awake, points right).
import { SLASH as A_, BACK as B_, vane } from './law.mjs';
import { TEST, CALL, mirrorX } from './gadgets.mjs';
const JOIN = mirrorX(TEST),
  CALLW = mirrorX(CALL);
export const flip = m =>
  m < 3
    ? m
    : (() => {
        const t = (m - 3) >> 1,
          s = (m - 3) & 1;
        return vane(3 - t, s ^ 1);
      })(); // across the diagonal
export const LANES = ['A', 'Z', 'U', 'F', 'K', 'P'],
  CELL_W = 40,
  CELL_H = 80; // cells per bit
export const LX = -4,
  RX = 3,
  V0 = 12; // columns of the two loops; row numbers below are written from V0
// which gadget, on which loop, on which line
const POINTS = [
  [TEST, 'L', 0],
  [JOIN, 'R', 4],
  [JOIN, 'R', 9],
  [JOIN, 'L', 10],
  [JOIN, 'R', 14],
  [JOIN, 'L', 15],
  [CALL, 'R', 17],
  [TEST, 'L', 21],
  [TEST, 'R', 22],
  [CALLW, 'L', 24],
];
const MIRRORS = [
  [0, -2, A_],
  [0, -3, B_],
  [0, 2, B_],
  [0, 0, A_],
  [0, 7, B_],
  [0, 6, A_],
  [0, 12, B_],
  [0, 11, A_],
  [0, 19, A_],
  [0, 18, B_],
  [LX - 3, 16, A_],
  [LX - 3, 17, B_],
  [RX + 4, 23, B_],
  [RX + 4, 24, A_],
  [LX, -4, A_],
  [LX + 3, -4, B_],
  [LX, 27, B_],
  [LX + 3, 27, A_],
  [RX, -1, A_],
  [RX + 3, -1, B_],
  [RX, 25, B_],
  [RX + 3, 25, A_],
];
export const LINE = { A: 4, Z: 0, U: 14, F: 21, K: 9, P: 11 },
  INTO = { A: 3, K: 3, U: 3, F: 1, Z: 1, P: 1 }; // the row where a lane enters, and in which direction
export const OUT0 = { Z: -3, A: 5, K: 8, U: 13, F: 18, P: 24 },
  OUT1 = { A: 0, Z: 1, K: 6, U: 11, P: 17, F: 20 }; // rows on which lanes leave to the left and to the right child
export const TRUNK = { F: -8, Z: -9, P: -10, U: 8, K: 9, A: 10 }; // columns on which lanes come from the parent (the order is found by `wiring`)
export const corner = (d, e) =>
  (d ^ 1) === e
    ? A_
    : 3 - d === e
      ? B_
      : (() => {
          throw new Error(`no mirror turns ${d} to ${e}`);
        })();
// the pieces of one fork around its centre: [x, y, matter in state 0, in state 1, whose state]
export function box() {
  const out = [];
  for (const [g, loop, r] of POINTS) {
    const x0 = (loop === 'L' ? LX : RX) - g.col,
      y0 = r - V0 - g.row,
      call = g === CALL || g === CALLW;
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++)
        if (g.cells[0][y][x])
          out.push([x0 + x, y0 + y, g.cells[0][y][x], call ? g.cells[0][y][x] : g.cells[1][y][x], call ? '' : loop]);
  }
  for (const [x, y, m] of MIRRORS) out.push([x, y - V0, m, m, '']);
  return out;
}
// two bits hang on the lowest fork, 20 cells to its left and right, all vanes with their heads up
export function leaves() {
  const h = CELL_W / 2,
    out = [],
    put = (x, y, m) => out.push([x, y, m, m, '']),
    r0 = l => OUT0[l] - V0,
    r1 = l => OUT1[l] - V0,
    v = 1;
  let x = -h;
  out.push([x, v, vane(0, 1), vane(0, 0), '0']);
  put(x, r0('A'), A_);
  put(x, r0('F'), B_);
  put(x - 1, r0('Z'), A_);
  put(x - 1, v, B_);
  put(x + 2, r0('P'), B_);
  put(x + 2, r0('K'), A_);
  x = h;
  out.push([x, v, vane(0, 1), vane(0, 0), '1']);
  put(x, r1('A'), B_);
  put(x, r1('F'), A_);
  put(x - 1, r1('Z'), B_);
  put(x - 1, v, B_);
  put(x + 1, r1('U'), B_);
  put(x + 1, v, A_);
  put(x - 3, r1('P'), A_);
  put(x - 3, r1('K'), B_);
  return out;
}
// Wires from a fork to a reflected child at distance D: out on the fork's row, a jog just before the child, along its trunk row, and in.
const JOG = 17;
export function wiring() {
  // find trunk columns and jog orders so that no wire meets a mirror of another
  const perms = a =>
      a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])),
    P6 = perms(LANES);
  const test = (T, order, side) => {
    // measured from the child's centre towards the parent (u grows towards the parent)
    const c = [],
      w = LANES.map(l => {
        const rho = (side ? OUT1 : OUT0)[l] - V0,
          k = T[l],
          j = JOG + order.indexOf(l),
          e = side ? -(LINE[l] - V0) : LINE[l] - V0;
        c.push([j, rho, l], [j, k, l], [e, k, l]);
        return [l, rho, k, j, e];
      });
    for (const [l, rho, k, j, e] of w)
      for (const [x, y, o] of c) {
        if (o === l) continue;
        if (y === rho && x >= j) return false;
        if (y === k && x >= Math.min(e, j) && x <= Math.max(e, j)) return false;
        if (x === j && y >= Math.min(rho, k) && y <= Math.max(rho, k)) return false;
      }
    return true;
  };
  for (const a of perms(['F', 'Z', 'P']))
    for (const b of perms(['U', 'K', 'A'])) {
      const T = {};
      a.forEach((l, i) => (T[l] = -8 - i));
      b.forEach((l, i) => (T[l] = 8 + i));
      const o0 = P6.find(o => test(T, o, 0)),
        o1 = P6.find(o => test(T, o, 1));
      if (o0 && o1) return { T, o0, o1 };
    }
  return null;
}

// ---- layers: all forks of one height, a pattern repeated nx by ny times with periods px, py. (cx, cy) is the centre of the first.
export class Layer {
  constructor(kind, cx, cy, px, py, nx, ny, pieces, offx = px / 2, offy = py / 2) {
    Object.assign(this, { kind, cx, cy, px, py, nx, ny, offx, offy });
    this.rows = new Map();
    this.cols = new Map();
    const add = (m, k, e) => {
      let a = m.get(k);
      if (!a) m.set(k, (a = []));
      a.push(e);
    };
    for (const [x, y, m0, m1, role] of pieces) {
      add(this.rows, y, [x, m0, m1, role]);
      add(this.cols, x, [y, m0, m1, role]);
    }
    for (const M of [this.rows, this.cols])
      for (const a of M.values()) {
        a.sort((p, q) => p[0] - q[0]);
        for (let i = 1; i < a.length; i++)
          if (a[i][0] === a[i - 1][0]) throw new Error(`two pieces in one cell of a fork (${kind}, ${a[i][0]})`);
      }
  }
  find(x, y) {
    const X = x - this.cx + this.offx,
      i = Math.floor(X / this.px);
    if (i < 0 || i >= this.nx) return null;
    const Y = y - this.cy + this.offy,
      j = Math.floor(Y / this.py);
    if (j < 0 || j >= this.ny) return null;
    const row = this.rows.get(Y - j * this.py - this.offy);
    if (!row) return null;
    const dx = X - i * this.px - this.offx;
    for (const e of row)
      if (e[0] === dx) {
        this.i = i;
        this.j = j;
        return e;
      }
    return null;
  }
  // distance to the next piece of this layer from (x, y) in direction d, or Infinity
  ahead(x, y, d) {
    const h = d & 1,
      s = d === 1 || d === 2 ? 1 : -1,
      [c, off, p, n, c2, off2, p2, n2, lists] = h
        ? [x - this.cx, this.offx, this.px, this.nx, y - this.cy, this.offy, this.py, this.ny, this.rows]
        : [y - this.cy, this.offy, this.py, this.ny, x - this.cx, this.offx, this.px, this.nx, this.cols];
    const j = Math.floor((c2 + off2) / p2);
    if (j < 0 || j >= n2) return Infinity;
    const a = lists.get(c2 - j * p2);
    if (!a) return Infinity;
    let i = Math.floor((c + off) / p);
    const v = c - i * p;
    if (i >= 0 && i < n) {
      if (s > 0) {
        for (let q = 0; q < a.length; q++) if (a[q][0] > v) return a[q][0] - v;
      } else for (let q = a.length - 1; q >= 0; q--) if (a[q][0] < v) return v - a[q][0];
    }
    if (s > 0) {
      const k = Math.max(0, i + 1);
      return k < n ? k * p + a[0][0] - c : Infinity;
    }
    const k = Math.min(n - 1, i - 1);
    return k >= 0 ? c - k * p - a[a.length - 1][0] : Infinity;
  }
}
const transpose = ps => ps.map(([x, y, a, b, r]) => [y, x, flip(a), flip(b), r]),
  turnT = d => 3 - d; // across the diagonal E <-> S, W <-> N
const same = (x, y, m) => [x, y, m, m, ''];
// wires from a fork to its two reflected children, `D` cells to the left and right
function childWires(D) {
  const out = [];
  for (const s of [0, 1])
    for (const [k, l] of LANES.entries()) {
      const rho = (s ? OUT1 : OUT0)[l] - V0,
        t = TRUNK[l],
        c = s ? D : -D,
        xj = s ? c - JOG - k : c + JOG + k,
        away = s ? 1 : 3,
        v = t > rho ? 2 : 0;
      out.push(
        same(xj, rho, corner(away, v)),
        same(xj, t, corner(v, away)),
        same(c + LINE[l] - V0, t, corner(away, turnT(INTO[l]))),
      );
    }
  return out;
}
// the forks of a square of bits: 2^ceil(n/2) columns, 2^floor(n/2) rows, repeated `reps` times to the right; heights n .. 1
export function square(x0, y0, n, reps = 1) {
  const out = [];
  for (let h = n; h > 0; h--) {
    const xk = h & 1,
      px = CELL_W * 2 ** (xk ? (h + 1) / 2 : h / 2),
      py = xk ? px : 2 * px,
      W = CELL_W * 2 ** Math.ceil(n / 2),
      H = CELL_H * 2 ** Math.floor(n / 2),
      ps = [...box(), ...(h === 1 ? leaves() : childWires(px / (xk ? 4 : 2)))];
    const L = new Layer(
      xk ? 'x' : 'y',
      x0 + px / 2,
      y0 + py / 2,
      px,
      py,
      (reps * W) / px,
      H / py,
      xk ? ps : transpose(ps),
    );
    L.h = h;
    out.push(L);
  }
  return out;
}
// The skewed tree over 2^n squares in a row: bit b of a square's number is a jump of 2^b squares to the right or none. y1: the top
// of the squares, W: their width, yc: the row of their roots.
export const STEP = 24,
  LIFT = 44;
export function row(x0, y1, n, W, yc) {
  const out = [];
  for (let b = n - 1; b >= 0; b--) {
    const cx = x0 + STEP * (b + 1),
      cy = y1 - LIFT * (b + 1),
      ps = box();
    for (const s of [0, 1])
      for (const l of LANES) {
        const r = (s ? OUT1 : OUT0)[l] - V0,
          x = (s ? 2 ** b * W : 0) - STEP + TRUNK[l],
          away = s ? 1 : 3;
        ps.push(same(x, r, corner(away, 2)));
        if (b) ps.push(same(x, LIFT + LINE[l] - V0, corner(2, INTO[l])));
        else {
          const y = yc - cy + TRUNK[l];
          ps.push(
            same(x, y, corner(2, 1)),
            same((s ? W : 0) - STEP + W / 2 + LINE[l] - V0, y, corner(1, turnT(INTO[l]))),
          );
        }
      }
    const L = new Layer('x', cx, cy, 2 ** (b + 1) * W, 1e15, 2 ** (n - 1 - b), 1, ps, 40, 4e14);
    L.b = b;
    out.push(L);
  }
  return out;
}
// A path of waking forks through a list of layers. data(column, row) is a stored bit.
export class Tree {
  constructor(layers, data) {
    this.layers = layers;
    this.data = data;
    this.path = [];
    this.awake = [];
  }
  push(d) {
    const n = this.path.length,
      L = this.layers[n],
      p = this.awake[n - 1];
    if (!L) throw new Error('the path is complete');
    const at = p ? this.child(p, this.layers[n - 1]) : [0, 0];
    this.path.push(d);
    this.awake.push([at[0], at[1], d]);
  }
  child([i, j, d], L) {
    return L.kind === 'x' ? [2 * i + d, j] : [i, 2 * j + d];
  }
  pop() {
    this.awake.pop();
    return this.path.pop();
  }
  leaf() {
    const n = this.layers.length;
    return this.path.length === n ? this.child(this.awake[n - 1], this.layers[n - 1]) : null;
  }
  at(x, y) {
    for (let k = 0; k < this.layers.length; k++) {
      const L = this.layers[k],
        e = L.find(x, y);
      if (e) {
        const r = e[3];
        if (r === '') return e[1];
        if (r === 'L' || r === 'R') {
          const a = this.awake[k];
          return a && a[0] === L.i && a[1] === L.j && a[2] === (r === 'L' ? 0 : 1) ? e[2] : e[1];
        }
        return this.data(2 * L.i + (r === '1' ? 1 : 0), L.j) ? e[2] : e[1];
      }
    }
    return 0;
  }
  ahead(x, y, d) {
    let m = Infinity;
    for (const L of this.layers) {
      const q = L.ahead(x, y, d);
      if (q < m) m = q;
    }
    return m;
  }
}
