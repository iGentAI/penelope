// From circuit to cloth: where every mirror and vane of the Loom lies.
//
// Bits are closed vertical loops, 8 cells apart. Operations are bands of horizontal lines stacked downwards. A gate sends
// the photon right through TESTs of its controls, once around the target's loop if all hold, and back through the same
// kind of TESTs to rejoin its lines. Services are loops that are open at both ends: light leaves below and comes back from above.
// Behind the main circuit lie the subroutines, each with a door, and the harbour: a few bands where light goes out to the forks and
// comes home. Nothing is stored about cells: `at(x, y)` works out what lies there.
import { TABLE, SLASH, BACK } from './law.mjs';
import { TEST, CALL, mirrorX, shine } from './gadgets.mjs';
import { GATE, IF, ELSE, FI, UNDO } from './micro.mjs';
const CALLW = mirrorX(CALL),
  GADGET = [TEST, CALL, CALLW]; // a CALLW is a CALL for a photon that comes from the right
export const PITCH = 8,
  PASS = 10,
  FIRST = 4,
  DOOR = 4,
  HARBOUR = 5;
// what a pass along the loop costs: [encounters, steps beyond the straight way] for each gadget and state, downwards and upwards
const TOLL = GADGET.map(g =>
  g.cells.map((c, s) =>
    [2, 0].map(d => {
      const [x, y] = g.ports[d === 2 ? 'top' : 'bottom'],
        r = shine(c, x, y, d),
        seen = r.path.filter(([a, b]) => cellAt(c, r.path, a, b)).length;
      return [seen, r.path.length - g.h];
    }),
  ),
);
function cellAt(c, path, x, y) {
  return c[y][x] !== 0;
}
export class Fabric {
  constructor(u) {
    this.u = u;
    this.loops = u.names.length + u.services.length;
    this.right = FIRST + PITCH * this.loops + 4;
    this.col = i => FIRST + PITCH * (i < 10000 ? i : u.names.length + ((i - 10000) % UNDO));
    const L = i => (i < 10000 ? i : u.names.length + ((i - 10000) % UNDO));
    // ---- the order of the bands
    const seq = [];
    for (let i = 0; i < u.main; i++) seq.push(i);
    this.doors = {};
    this.exits = new Map();
    for (const x of u.subs) {
      this.doors[x.name] = seq.length;
      seq.push(-1);
      for (let i = x.from; i < x.to; i++) seq.push(i);
      this.exits.set(seq.length - 1, x.name);
    }
    this.main = u.main;
    this.exits.set(u.main - 1, '');
    this.inland = seq.length;
    // the harbour. points: [bit, pass, line row, kind]; margins: mirrors at the left, [x, pass, row, matter]; the right side is joined below
    const { q, m, v } = u,
      H = (this.harbour = [
        { name: 'PUSH', passes: 1, points: [[q, 0, 0, 0]] }, // light for a fork to be woken: q chooses lane U (right) or F (left)
        {
          name: 'U',
          passes: 1,
          points: [
            [q, 0, 0, 0],
            [m, 0, 1, 0],
          ],
        },
        { name: 'F', passes: 1, points: [[m, 0, 0, 0]] },
        { name: 'Z', passes: 1, points: [[m, 0, 0, 0]] }, // three lanes that serve several purposes: q and m tell which
        {
          name: 'READ',
          passes: 3,
          points: [
            [m, 0, -2, 2],
            [m, 2, 0, 0],
          ],
          margins: [
            [-4, 0, -2, SLASH],
            [-4, 1, -2, BACK],
            [-6, 0, 1, SLASH],
            [-6, 1, 1, BACK],
          ],
        }, // the answer comes in on two lines; one of them turns m over
        {
          name: 'WRITE',
          passes: 2,
          points: [
            [m, 0, 0, 0],
            [v, 0, -2, 0],
            [m, 1, 0, 0],
          ],
        },
      ]); // out only if m; v tells on which side of the vane
    const at = {};
    for (const h of H) {
      at[h.name] = seq.length;
      seq.push(h);
    }
    this.port = at;
    const n = (this.n = seq.length),
      f = () => new Int32Array(n);
    Object.assign(this, {
      opOf: f().fill(-1),
      y0: new Int32Array(n + 1),
      k1: f().fill(-1),
      k2: f().fill(-1),
      t: f().fill(-1),
      kind: f(),
      passes: f(),
      in1: f(),
      in2: f(),
      out1: f(),
      out2: f(),
      rev: new Uint8Array(n),
      bandOf: new Int32Array(u.code.length >> 2),
    });
    let y = 0,
      depth = 0;
    this.maxDepth = 0;
    const st = [];
    for (let i = 0; i < n; i++) {
      const o = seq[i];
      this.y0[i] = y;
      this.in1[i] = this.out1[i] = -2;
      if (o === -1) {
        this.kind[i] = DOOR;
        this.passes[i] = 1;
        y += PASS;
        continue;
      }
      if (typeof o === 'object') {
        this.kind[i] = HARBOUR;
        this.passes[i] = o.passes;
        y += PASS * o.passes;
        continue;
      }
      this.opOf[i] = o;
      this.bandOf[o] = i;
      let [k, a, b, t] = u.code.subarray(4 * o, 4 * o + 4);
      this.kind[i] = k;
      if (k === GATE) {
        if (a < 0) {
          a = b;
          b = -1;
        }
        if (b >= 0 && b < a) [a, b] = [b, a];
        if (a === b) b = -1;
        this.k1[i] = a;
        this.k2[i] = b;
        this.t[i] = L(t);
        const last = b >= 0 ? b : a;
        if (this.t[i] === a || this.t[i] === b) throw new Error('a gate controls itself');
        this.passes[i] = this.t[i] > last ? 2 : 4;
        if (t >= 10000 + UNDO) {
          if (a >= 0) throw new Error('a service cannot be undone under a condition');
          this.rev[i] = 1;
          this.passes[i] = 2;
        }
      } else if (k === IF) {
        this.k1[i] = a;
        this.passes[i] = 2;
        const X = -12 - 4 * depth;
        depth++;
        this.maxDepth = Math.max(this.maxDepth, depth);
        st.push({ i, X, els: -1 });
        this.out2[i] = X;
      } else if (k === ELSE) {
        const s = st[st.length - 1];
        s.els = i;
        this.passes[i] = 0;
        this.k1[i] = a;
      } else {
        const s = st.pop();
        depth--;
        this.k1[i] = a;
        this.passes[i] = 2; // lines into FI: row -2 carries c = 1, row +1 carries c = 0
        if (s.els < 0) {
          this.in1[i] = -2;
          this.in2[i] = s.X;
        } else {
          this.in1[i] = s.X - 2;
          this.in2[i] = -2;
          this.out1[s.els - 1] = s.X - 2;
          if (s.els + 1 < i) this.in1[s.els + 1] = s.X;
          else this.in2[i] = s.X;
        }
      }
      y += PASS * this.passes[i];
    }
    this.y0[n] = y;
    this.height = y;
    this.left = -14 - 4 * this.maxDepth;
    // joints at the right of the harbour: [band, pass, row] to [band, pass, row], each on a column of its own
    this.joints = [
      ['WRITE', 0, -4, 'Z', 0, -2],
      ['WRITE', 0, -1, 'U', 0, -1],
      ['WRITE', 1, -2, 'F', 0, -2],
      ['WRITE', 0, 1, 'WRITE', 1, 1],
      ['READ', 0, 1, 'Z', 0, 1],
      ['READ', 0, -2, 'U', 0, 2],
      ['PUSH', 0, -2, 'U', 0, -2],
      ['PUSH', 0, 1, 'F', 0, 1],
      ['READ', 1, -2, 'READ', 2, -2],
      ['READ', 1, 1, 'READ', 2, 1],
    ];
    this.edge = new Map();
    const put = (x, y, m) => {
      let c = this.edge.get(x);
      if (!c) this.edge.set(x, (c = new Map()));
      if (c.has(y)) throw new Error('two mirrors in one place');
      c.set(y, m);
    };
    this.joints.forEach(([a, p, r, b, p2, r2], i) => {
      const x = this.right + 6 + 2 * i,
        y1 = this.row(at[a], p) + r,
        y2 = this.row(at[b], p2) + r2,
        down = y2 > y1;
      put(x, y1, down ? BACK : SLASH);
      put(x, y2, down ? SLASH : BACK);
    });
    this.wide = this.right + 6 + 2 * this.joints.length;
    for (const h of H) for (const [x, p, r, m] of h.margins || []) put(x, this.row(at[h.name], p) + r, m);
    for (const k in this.doors) put(-2, this.row(this.doors[k], 0), BACK);
    // the crosspoints on every loop, from top to bottom: line row and kind (0 TEST, 1 CALL, 2 CALL from the right)
    const cnt = new Int32Array(this.loops + 1),
      each = g => {
        for (let i = 0; i < n; i++) this.crosspoints(i, g);
      };
    each(l => cnt[l + 1]++);
    for (let i = 0; i < this.loops; i++) cnt[i + 1] += cnt[i];
    this.from = cnt.slice();
    const p = cnt.slice();
    this.cy = new Int32Array(cnt[this.loops]);
    this.ck = new Uint8Array(cnt[this.loops]);
    each((l, row, k) => {
      this.cy[p[l]] = row;
      this.ck[p[l]++] = k;
    });
    this.top = new Int32Array(this.loops);
    this.bottom = new Int32Array(this.loops);
    for (let i = 0; i < this.loops; i++) {
      const a = this.from[i],
        b = this.from[i + 1];
      if (a === b) {
        this.top[i] = this.bottom[i] = -1;
        continue;
      }
      this.top[i] = this.free(this.cy[a], 0);
      this.bottom[i] = this.free(this.cy[b - 1], 8);
    }
    this.total = cnt[this.loops];
    this.isOpen = l => l >= u.names.length;
    // sums of tolls along each loop, for running around it in one step: for a bit that is 0, for a bit that is 1
    this.sum = [0, 1].map(s =>
      [0, 1].map(up =>
        [0, 1].map(w => {
          const a = new Float64Array(this.total + 1);
          for (let i = 0; i < this.total; i++) {
            const k = this.ck[i];
            a[i + 1] = a[i] + TOLL[k][k ? 0 : s][up][w];
          }
          return a;
        }),
      ),
    );
    this.TOLL = TOLL;
    // rows of the mirrors on the long columns of the left margin, where an IF goes past its THEN
    const far = new Map(),
      add = (x, y) => {
        if (x <= -12) {
          let a = far.get(x);
          if (!a) far.set(x, (a = []));
          a.push(y);
        }
      };
    for (let i = 0; i < n; i++) {
      const k = this.kind[i];
      if (k >= DOOR || k === ELSE) continue;
      const r = this.row(i, 0),
        s = this.row(i, this.passes[i] - 1);
      if (k === FI) {
        add(this.in1[i], r - 2);
        add(this.in2[i], r + 1);
      } else add(this.in1[i], r);
      if (k === IF) {
        add(this.out1[i], s - 2);
        add(this.out2[i], s + 1);
      } else add(this.out1[i], s);
    }
    this.far = new Map([...far].map(([x, a]) => [x, Int32Array.from(a).sort()]));
  }
  // loops close on rows 0 and 8 of a pass, which no line ever uses: a mirror there cannot stand in anyone's way
  free(y, row) {
    const i = this.opAt(y),
      p = Math.floor((y - this.y0[i]) / PASS);
    return this.y0[i] + PASS * p + row;
  }
  row(i, p) {
    return this.y0[i] + PASS * p + 5;
  } // the line of pass p of band i
  crosspoints(i, g) {
    // calls g(loop, line row, kind) from top to bottom
    const k = this.kind[i],
      a = this.k1[i],
      b = this.k2[i],
      t = this.t[i],
      r = p => this.row(i, p),
      n = a < 0 ? 0 : b < 0 ? 1 : 2;
    if (k === GATE) {
      const tests = q => {
          if (n > 1) g(b, r(q) - 2, 0);
          if (n > 0) g(a, r(q), 0);
        },
        s = -2 * n; // different loops: their order does not matter
      if (this.rev[i]) g(t, r(1), 1);
      else if (this.passes[i] === 2) {
        tests(0);
        g(t, r(0) + s, 1);
        tests(1);
      } else {
        tests(0);
        g(t, r(1) + s, 2);
        tests(3);
      }
    } else if (k === IF) g(a, r(0), 0);
    else if (k === FI) g(a, r(1), 0);
    else if (k === HARBOUR) for (const [c, p, y, q] of this.harbour[i - this.inland].points) g(c, r(p) + y, q);
  }
  opAt(y) {
    let lo = 0,
      hi = this.n - 1;
    if (y < 0 || y >= this.height) return -1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.y0[m] <= y) lo = m;
      else hi = m - 1;
    }
    while (this.passes[lo] === 0) lo--;
    return lo;
  }
  // What lies at (x, y)? bit(loop) -> 0/1, the value held by the TESTs on that loop. (A CALL is drawn unmarked; marks belong to the light.)
  at(x, y, bit) {
    if (x < 0 || x >= this.right) {
      const e = this.edge.get(x)?.get(y);
      if (e) return e;
    }
    const i = this.opAt(y);
    if (i < 0) return 0;
    const dy = y - this.y0[i],
      p = Math.floor(dy / PASS),
      r = this.row(i, p),
      k = this.kind[i],
      n = this.k1[i] < 0 ? 0 : this.k2[i] < 0 ? 1 : 2,
      P = this.passes[i];
    if (x < 0) {
      if (k >= DOOR) return 0; // the left margin: lines enter with '\' and leave with '/'
      if (p === 0) {
        if (k === FI) {
          if (y === r - 2 && x === this.in1[i]) return BACK;
          if (y === r + 1 && x === this.in2[i]) return BACK;
        } else if (y === r && x === this.in1[i]) return BACK;
      }
      if (p === P - 1) {
        if (k === IF) {
          if (y === r - 2 && x === this.out1[i]) return SLASH;
          if (y === r + 1 && x === this.out2[i]) return SLASH;
        } else if (y === r && x === this.out1[i] && !this.exits.has(i)) return SLASH;
      }
      if (P === 4 && (p === 1 || p === 2))
        for (let q = 0; q <= n; q++) if (x === -4 - 2 * q && y === this.lane(r, n, q)) return p === 1 ? SLASH : BACK;
      return 0;
    }
    if (x >= this.right) {
      if (k >= DOOR) return 0;
      const m = k === GATE ? n : 1;
      for (let q = 0; q <= m; q++)
        if (x === this.right + 2 * q && y === this.lane(r, m, q)) return p & 1 ? SLASH : BACK;
      return 0;
    }
    const l = Math.floor((x - FIRST + 2) / PITCH);
    if (l < 0 || l >= this.loops) return 0;
    const dx = x - (FIRST + PITCH * l);
    if (this.top[l] >= 0 && !this.isOpen(l)) {
      if (y === this.top[l]) return dx === 0 ? SLASH : dx === 3 ? BACK : this.inside(i, l, dx, y, bit);
      if (y === this.bottom[l]) return dx === 0 ? BACK : dx === 3 ? SLASH : this.inside(i, l, dx, y, bit);
    }
    return this.inside(i, l, dx, y, bit);
  }
  lane(r, n, q) {
    return q === 0 ? r - 2 * n : q === 1 && n === 2 ? r - 1 : r + 1;
  }
  inside(i, l, dx, y, bit) {
    let m = 0;
    this.crosspoints(i, (c, row, kind) => {
      if (m || c !== l) return;
      const g = GADGET[kind],
        gx = dx + g.col,
        gy = y - row + g.row;
      if (gx < 0 || gy < 0 || gx >= g.w || gy >= g.h) return;
      m = g.cells[kind === 0 ? bit(l) : 0][gy][gx];
    });
    return m;
  }
  // the first crosspoint of loop l at or below row y
  seek(l, y) {
    let lo = this.from[l],
      hi = this.from[l + 1];
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.cy[m] < y) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
  // the next cell with matter in it from (x, y) (exclusive) in direction d: its distance, or Infinity
  ahead(x, y, d, bit) {
    if (d & 1) {
      const s = d === 1 ? 1 : -1,
        end = d === 1 ? this.wide : this.left - 2,
        i = this.opAt(y);
      if (i < 0) return Infinity;
      const stops = [];
      this.crosspoints(i, l => stops.push(FIRST + PITCH * l)); // only columns with crosspoints of this band can hold matter, plus loop ends
      for (let q = x + s; d === 1 ? q <= end : q >= end; q += s) {
        if (q >= 0 && q < this.right) {
          const l = Math.floor((q - FIRST + 2) / PITCH),
            c = FIRST + PITCH * l;
          if (l >= 0 && l < this.loops && !stops.includes(c) && y !== this.top[l] && y !== this.bottom[l]) {
            q = d === 1 ? c + PITCH - 3 : c - 2;
            continue;
          }
        }
        if (this.at(q, y, bit)) return Math.abs(q - x);
      }
      return Infinity;
    }
    const s = d === 2 ? 1 : -1,
      l = Math.floor((x - FIRST + 2) / PITCH),
      dx = x - (FIRST + PITCH * l);
    if (x >= 0 && x < this.right && l >= 0 && l < this.loops) {
      // along a loop: hop from crosspoint to crosspoint
      const end = () => {
        const e = d === 2 ? this.bottom[l] : this.top[l];
        return e >= 0 && (d === 2 ? e > y : e < y) && this.at(x, e, bit) ? Math.abs(e - y) : Infinity;
      };
      if (dx === 3) return end();
      let k = d === 2 ? this.seek(l, y - 4) : this.seek(l, y + 5) - 1;
      const a = this.from[l],
        b = this.from[l + 1];
      for (; k >= a && k < b; k += s)
        for (
          let q = s > 0 ? Math.max(y + 1, this.cy[k] - 2) : Math.min(y - 1, this.cy[k] + 2);
          s > 0 ? q <= this.cy[k] + 2 : q >= this.cy[k] - 2;
          q += s
        )
          if (this.at(x, q, bit)) return Math.abs(q - y);
      return end();
    }
    if (x <= -12) {
      const a = this.far.get(x);
      if (!a) return Infinity;
      let lo = 0,
        hi = a.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (a[m] <= y) lo = m + 1;
        else hi = m;
      }
      if (s < 0) {
        lo--;
        if (a[lo] === y) lo--;
      }
      return lo >= 0 && lo < a.length ? Math.abs(a[lo] - y) : Infinity;
    }
    for (let q = y + s; q >= 0 && q < this.height && Math.abs(q - y) < 4000; q += s)
      if (this.at(x, q, bit)) return Math.abs(q - y);
    return Infinity;
  }
}
