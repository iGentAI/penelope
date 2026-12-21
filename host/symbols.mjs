// The universe's own knowledge of its programs, read from the compiler's records in its memory: names, source lines, variables.
const dec = new TextDecoder();
// every module has its dye, and every function a shade of it
const DYES = [
  '#a63d2f',
  '#35568c',
  '#c9a227',
  '#3f7f6e',
  '#7a3566',
  '#6b5138',
  '#bd7a30',
  '#6288b3',
  '#8c9159',
  '#97284a',
  '#d6c9ae',
  '#4c4a55',
  '#c56a4a',
  '#2f6f8a',
  '#a98b3c',
  '#5f7f45',
].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const dyed = new Map(); // which module has which: the same everywhere, in the order in which they are asked for
export class Symbols {
  constructor(m) {
    this.m = m;
    this.list = [];
    this.n = 0;
    this.src = new Map();
    m.caches.push(this);
  }
  cut() {
    this.list = [];
    this.n = 0;
    this.src.clear();
    this.turn = (this.turn || 0) + 1;
  } // other programs may be there now: read about them again when asked
  // red, green and blue of a function
  dye(f) {
    if (!dyed.has(f.mod)) for (const g of this.list) if (!dyed.has(g.mod)) dyed.set(g.mod, dyed.size);
    const b = DYES[(dyed.get(f.mod) * 7) % DYES.length],
      h = Math.imul(f.id + 17, 0x9e3779b1) >>> 0,
      t = 0.62 + ((h & 255) / 255) * 0.62,
      w = (((h >>> 8) & 255) / 255 - 0.5) * 26;
    return b.map((v, i) => Math.max(0, Math.min(255, v * t + (i === 0 ? w : i === 2 ? -w : 0))));
  }
  p(a) {
    return this.m.u32[a >> 2];
  }
  field(o, i) {
    return this.m.u32[(o + 8 + 8 * i) >> 2];
  }
  bytes(o) {
    return this.m.u8.slice(o + 8, o + 8 + this.m.u32[(o >> 2) + 1]);
  }
  str(o) {
    return dec.decode(this.bytes(o));
  }
  isObj(o) {
    const u = this.m.u32;
    return u[(o >> 2) + 1] !== undefined && o >= 0x40;
  }
  refresh() {
    const w = this.p(0x78);
    if (!w) return;
    const v = this.field(w, 11),
      n = this.field(v, 0),
      a = this.field(v, 1);
    if (n === this.n && this.world === w) return;
    if (n < this.n || this.world !== w) {
      this.list = [];
      this.n = 0;
    }
    this.world = w;
    for (let i = this.n; i < n; i++) {
      const f = this.field(a, i);
      this.list.push({
        name: this.str(this.field(f, 0)),
        mod: this.str(this.field(f, 1)),
        pos: this.field(f, 2),
        addr: this.field(f, 3),
        size: this.field(f, 4),
        lines: this.field(f, 5),
        id: this.field(f, 6),
        vars: this.field(f, 7),
      });
    }
    this.n = n;
    this.list.sort((x, y) => x.addr - y.addr);
    this.src.clear();
  }
  fn(pc) {
    const L = this.list;
    let lo = 0,
      hi = L.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (L[m].addr <= pc) lo = m;
      else hi = m - 1;
    }
    const f = L[lo];
    return f && pc >= f.addr && pc < f.addr + 4 * f.size ? f : null;
  }
  *varints(o) {
    const b = this.bytes(o);
    let i = 0;
    const next = () => {
      let v = 0,
        s = 0;
      for (;;) {
        const c = b[i++];
        v += (c & 127) * 2 ** s;
        s += 7;
        if (c < 128) return v;
      }
    };
    while (i < b.length) {
      const r = {
        b,
        get i() {
          return i;
        },
        set i(x) {
          i = x;
        },
        next,
      };
      yield r;
    }
  }
  // byte position in the module's source of the instruction at pc
  pos(f, pc) {
    const at = (pc - f.addr) >> 2;
    let w = 0,
      p = 0,
      best = f.pos;
    for (const r of this.varints(f.lines)) {
      w += r.next();
      const z = r.next();
      p += z & 1 ? -(z + 1) / 2 : z / 2;
      if (w > at) break;
      best = p;
    }
    return best;
  }
  // variables in scope of the frame at pc: name -> slot (the latest binding of each name before pc)
  vars(f, pc) {
    const at = (pc - f.addr) >> 2,
      m = new Map();
    for (const r of this.varints(f.vars)) {
      const w = r.next(),
        slot = r.next(),
        n = r.next(),
        name = dec.decode(r.b.slice(r.i, r.i + n));
      r.i += n;
      if (w <= at) m.set(name, slot);
    }
    return m;
  }
  source(mod) {
    let s = this.src.get(mod);
    if (s !== undefined) return s;
    const d = this.field(this.world, 0),
      n = this.field(d, 0),
      keys = this.field(d, 2),
      vals = this.field(d, 3);
    s = null;
    for (let i = 0; i < n; i++)
      if (this.str(this.field(keys, i)) === mod) s = this.bytes(this.field(this.field(vals, i), 1));
    this.src.set(mod, s);
    return s;
  }
  // { name, line, col, text, from } of the instruction at pc
  where(pc) {
    this.refresh();
    const f = this.fn(pc);
    if (!f) return null;
    const s = this.source(f.mod),
      p = this.pos(f, pc);
    let line = 1,
      st = 0;
    if (s)
      for (let i = 0; i < p && i < s.length; i++)
        if (s[i] === 10) {
          line++;
          st = i + 1;
        }
    let e = st;
    if (s) while (e < s.length && s[e] !== 10) e++;
    return { f, name: `${f.mod}.${f.name}`, line, col: p - st, text: s ? dec.decode(s.slice(st, e)) : '' };
  }
}
