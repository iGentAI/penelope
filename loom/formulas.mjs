// The Loom with letters instead of numbers.
//
// If one tries the circuit with numbers, one knows afterwards that it is right for these. Two words of 64 bits can be chosen in 2 ** 128 ways,
// and nobody will ever try them all. But the gates do not mind what they are given. Here every bit of the operands is a letter, and every bit
// of the Loom a function of all these letters; a gate turns one function into another. When the pick is done, what lies in memory, in the
// registers and in the row of the Cloth are functions, too, and they are compared with the functions that ought to be there. If they are the
// same, the circuit is right for all values at once.
//
// When are two functions the same? They are kept as pictures of decisions: ask the first letter; go to the left if it is 0 and to the right if
// it is 1; and so on to the end. If the letters are always asked in the same order, and nothing is drawn twice, then there is one single picture
// for every function (Randal Bryant, 1986). So to compare two of them is to compare two numbers.
//
// Some functions have pictures larger than any memory: the bits of a product are known for that. There the second operand is a small number and
// only the first one letters; in sums of fractions the exponents are numbers; and for the square root there are only tests. What says where
// something lies in memory has to be a number, too, for the light can go only one way at a time: it is chosen with dice. The letters are what
// lies there, whatever it may be.
import { GATE, IF, ELSE, FI, UNDO, MEMORY, CLOTH, ROW, OPS } from './micro.mjs';

export class TooLarge extends Error {}
const END = 0x7fffffff,
  spare = []; // (large tables, for many cases are tried one after the other)
// functions are numbers: 0 and 1 are the constants, the others places in these tables
export class Forms {
  // (measured: of all cases that the dice can bring none has more than 2.2 million decisions, or needs more than 7.5 million questions)
  constructor(most = 4e6) {
    this.most = most;
    this.left = 5 * most; // so many questions may be asked in all
    this.n = 2;
    this.room = 1 << 14;
    this.v = new Int32Array(this.room).fill(END); // which letter is asked
    this.lo = new Int32Array(this.room); // where it goes on if that is 0, and if it is 1
    this.hi = new Int32Array(this.room);
    this.table = new Int32Array(1 << 16);
    const memo = () => [new Int32Array(1 << 18), new Int32Array(1 << 18), new Int32Array(1 << 18)];
    [this.ands, this.xors] = spare.pop() || [memo(), memo()];
  }
  // nobody will ask any more
  free() {
    for (const a of [...this.ands, ...this.xors]) a.fill(0);
    spare.push([this.ands, this.xors]);
  }
  hash(v, l, h) {
    let x = Math.imul(v, 0x9e3779b1) ^ Math.imul(l, 0x85ebca6b) ^ Math.imul(h, 0xc2b2ae35);
    x ^= x >>> 15;
    return Math.imul(x, 0x2c1b3c6d) >>> 0;
  }
  node(v, l, h) {
    if (l === h) return l;
    const T = this.table,
      last = T.length - 1;
    let i = this.hash(v, l, h) & last;
    for (let k; (k = T[i]); i = (i + 1) & last) if (this.v[k] === v && this.lo[k] === l && this.hi[k] === h) return k;
    if (this.n >= this.most)
      throw new TooLarge(`there are more than ${this.most.toLocaleString('en')} decisions in it`);
    if (this.n === this.room) {
      this.room *= 2;
      for (const a of ['v', 'lo', 'hi']) {
        const b = new Int32Array(this.room);
        b.set(this[a]);
        this[a] = b;
      }
    }
    const k = this.n++;
    this.v[k] = v;
    this.lo[k] = l;
    this.hi[k] = h;
    T[i] = k;
    if (2 * this.n > T.length) {
      const U = (this.table = new Int32Array(2 * T.length)),
        end = U.length - 1;
      for (let q = 2; q < this.n; q++) {
        let j = this.hash(this.v[q], this.lo[q], this.hi[q]) & end;
        while (U[j]) j = (j + 1) & end;
        U[j] = q;
      }
    }
    return k;
  }
  letter(v) {
    return this.node(v, 0, 1);
  }
  and(a, b) {
    if (a > b) [a, b] = [b, a];
    if (a === 0) return 0;
    if (a === 1 || a === b) return b;
    const [A, B, R] = this.ands,
      i = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 14;
    if (A[i] === a && B[i] === b) return R[i];
    if (--this.left < 0) throw new TooLarge('it takes too long');
    const v = Math.min(this.v[a], this.v[b]),
      p = this.v[a] === v,
      q = this.v[b] === v,
      l = this.and(p ? this.lo[a] : a, q ? this.lo[b] : b),
      r = this.node(v, l, this.and(p ? this.hi[a] : a, q ? this.hi[b] : b));
    A[i] = a;
    B[i] = b;
    return (R[i] = r);
  }
  xor(a, b) {
    if (a > b) [a, b] = [b, a];
    if (a === b) return 0;
    if (a === 0) return b;
    const [A, B, R] = this.xors,
      i = (Math.imul(a, 0x85ebca6b) ^ Math.imul(b, 0x9e3779b1)) >>> 14;
    if (A[i] === a && B[i] === b) return R[i];
    if (--this.left < 0) throw new TooLarge('it takes too long');
    const v = Math.min(this.v[a], this.v[b]),
      p = this.v[a] === v,
      q = this.v[b] === v,
      l = this.xor(p ? this.lo[a] : a, q ? this.lo[b] : b),
      r = this.node(v, l, this.xor(p ? this.hi[a] : a, q ? this.hi[b] : b));
    A[i] = a;
    B[i] = b;
    return (R[i] = r);
  }
  not(a) {
    return this.xor(1, a);
  }
  or(a, b) {
    return this.not(this.and(this.not(a), this.not(b)));
  }
  // a if c, otherwise b
  pick(c, a, b) {
    return this.xor(b, this.and(c, this.xor(a, b)));
  }
  // what the function is when the letters have these values; value(v): of letter v
  at(f, value) {
    while (f > 1) f = value(this.v[f]) ? this.hi[f] : this.lo[f];
    return f;
  }
  // values for which it is 1, if there are any (letters that are not mentioned do not matter)
  example(f) {
    const m = new Map();
    while (f > 1) {
      const one = this.lo[f] === 0;
      m.set(this.v[f], one ? 1 : 0);
      f = one ? this.hi[f] : this.lo[f];
    }
    return m;
  }
}

// ---- the gates, run on functions. The same as `runGates`, but if it depends on a letter whether a part of the circuit is gone through, both
// ways are gone, and on each of them every gate has one condition more. Services are told under which condition they are called, and say
// whether they have changed anything. It pauses now and then, so that one can do something else meanwhile. seen: marks every gate that has
// turned something over
export function* runForms(u, F, bits, sv, seen = null) {
  const c = u.code,
    j = u.jump,
    back = u.back,
    subs = new Map(u.subs.map(x => [x.id, x]));
  let way = 1,
    count = 0,
    rest = 0;
  // gives back the subroutine that has to be gone through now, if there is one: [it, whether from its end to its beginning]
  const gate = (i, un) => {
      const a = c[4 * i + 1],
        b = c[4 * i + 2],
        t = c[4 * i + 3];
      count++;
      if ((a >= 0 && !bits[a]) || (b >= 0 && !bits[b])) return null;
      let o = way;
      if (a >= 0) o = F.and(o, bits[a]);
      if (b >= 0) o = F.and(o, bits[b]);
      if (!o) return null;
      if (t < 10000) {
        if (seen) seen[i] = 1;
        bits[t] = F.xor(bits[t], o);
        return null;
      }
      const undo = t >= 10000 + UNDO !== un,
        id = 10000 + ((t - 10000) % UNDO),
        x = subs.get(id);
      if (!x) {
        if (sv[(undo ? 'UN' : '') + u.services[id - 10000]](bits, o) && seen) seen[i] = 1;
        return null;
      }
      if (o !== way) throw new Error('a subroutine under a condition');
      return [x, undo];
    },
    // the two halves of an IF, whichever of them are to be gone through
    halves = function* (at, one, two) {
      const x = bits[at];
      if (count - rest > 3000) {
        rest = count;
        yield;
      }
      if (x === 1) yield* one();
      else if (x === 0) yield* two();
      else {
        const w = way;
        if ((way = F.and(w, x))) yield* one();
        if ((way = F.and(w, F.not(x)))) yield* two();
        way = w;
      }
      if (bits[at] !== x) throw new Error('a condition has changed on the way');
    },
    none = function* () {},
    run = function* (i, n) {
      while (i < n) {
        const k = c[4 * i];
        if (k === GATE) {
          const x = gate(i++, false);
          if (x) yield* x[1] ? runBack(x[0].from, x[0].to) : run(x[0].from, x[0].to);
        } else if (k === IF) {
          const from = i + 1,
            e = j[i],
            two = c[4 * e] === ELSE,
            to = two ? j[e] : e;
          yield* halves(
            c[4 * i + 1],
            () => run(from, e),
            () => (two ? run(e + 1, to) : none()),
          );
          i = to + 1;
        } else i++; // (a gate that somebody has taken out)
      }
    },
    // the same gates from the last to the first: the time reverse
    runBack = function* (n, i) {
      i--;
      while (i >= n) {
        const k = c[4 * i];
        if (k === GATE) {
          const x = gate(i--, true);
          if (x) yield* x[1] ? runBack(x[0].from, x[0].to) : run(x[0].from, x[0].to);
        } else if (k === FI) {
          const e = back[i],
            two = c[4 * e] === ELSE,
            from = two ? back[e] : e,
            to = i;
          yield* halves(
            c[4 * i + 1],
            () => runBack(from + 1, two ? e : to),
            () => (two ? runBack(e + 1, to) : none()),
          );
          i = from - 1;
        } else i--;
      }
    };
  yield* run(0, u.main);
  return count;
}

// ---- words: rows of functions, the lowest bit first
export const words = F => {
  const num = (v, n = 64) => {
      v = BigInt(v);
      return Array.from({ length: n }, (_, i) => Number((v >> BigInt(i)) & 1n));
    },
    each = (a, f) => a.map(f),
    W = {
      num,
      not: a => each(a, x => F.not(x)),
      and: (a, b) => each(a, (x, i) => F.and(x, b[i])),
      or: (a, b) => each(a, (x, i) => F.or(x, b[i])),
      xor: (a, b) => each(a, (x, i) => F.xor(x, b[i])),
      pick: (c, a, b) => each(a, (x, i) => F.pick(c, x, b[i])),
      only: (c, a) => each(a, x => F.and(c, x)),
      any: a => a.reduce((x, y) => F.or(x, y), 0),
      all: a => a.reduce((x, y) => F.and(x, y), 1),
      add(a, b, c = 0) {
        return each(a, (x, i) => {
          const y = b[i],
            z = F.xor(x, y),
            s = F.xor(z, c);
          c = F.or(F.and(x, y), F.and(z, c));
          return s;
        });
      },
      sub: (a, b) => W.add(a, W.not(b), 1),
      neg: a => W.add(W.not(a), num(0, a.length), 1),
      same: (a, b) => W.all(each(a, (x, i) => F.not(F.xor(x, b[i])))),
      // the highest place in which they differ decides
      below: (a, b) => a.reduce((r, x, i) => F.pick(F.xor(x, b[i]), b[i], r), 0),
      less: (a, b) => W.below([...a.slice(0, -1), b.at(-1)], [...b.slice(0, -1), a.at(-1)]),
      wide: (a, n = 64) => [...a, ...Array(n - a.length).fill(0)],
      signed: (a, n = 64) => [...a, ...Array(n - a.length).fill(a.at(-1))],
      one: x => W.wide([x]),
      up: (a, k) => [...Array(Math.min(k, a.length)).fill(0), ...a].slice(0, a.length),
      down: (a, k, fill = 0) => [...a.slice(k), ...Array(Math.min(k, a.length)).fill(fill)],
      // moved by as many places as the six lowest bits of k say
      by: (a, k, move) => k.slice(0, 6).reduce((r, x, i) => W.pick(x, move(r, 1 << i), r), a),
      // so many times
      times: (a, c) => {
        let r = num(0, a.length);
        for (let i = 0; c >> i; i++) if ((c >> i) & 1) r = W.add(r, W.up(a, i));
        return r;
      },
      // divided by a number below 128, place after place, as one learns it at school: [how often, what is left]
      divided: (a, c) => {
        const q = [];
        let left = num(0, 8);
        for (let i = a.length - 1; i >= 0; i--) {
          left = [a[i], ...left.slice(0, 7)];
          q[i] = F.not(W.below(left, num(c, 8)));
          left = W.pick(q[i], W.sub(left, num(c, 8)), left);
        }
        return [q, W.wide(left, a.length)];
      },
    };
  return W;
};

// ---- fractions (IEEE 754), as they are written down
const fractions = (F, W) => {
  const NAN = W.num(0x7ff8000000000000n),
    sign = x => x[63],
    exp = x => x.slice(52, 63),
    size = x => x.slice(0, 63),
    zero = x => F.not(W.any(size(x))),
    nan = x => F.and(W.all(exp(x)), W.any(x.slice(0, 52))),
    e = v => W.num(v, 11),
    less = (a, b) =>
      [F.not(nan(a)), F.not(nan(b)), F.not(F.and(zero(a), zero(b)))].reduce(
        (r, x) => F.and(r, x),
        F.pick(F.xor(sign(a), sign(b)), sign(a), F.pick(sign(a), W.below(size(b), size(a)), W.below(size(a), size(b)))),
      ),
    equal = (a, b) => F.and(F.and(F.not(nan(a)), F.not(nan(b))), F.or(W.same(a, b), F.and(zero(a), zero(b)))),
    // To a whole number. kind: 0 towards nought, 1 down, 2 up, 3 to the nearest, of two to the even one
    whole = (x, kind) => {
      const E = exp(x),
        s = sign(x),
        man = x.slice(0, 52),
        under = v => W.below(E, e(v)), // bit i of the fraction is worth less than one if the exponent is below 1075 - i
        is = v => W.same(E, e(v)),
        small = under(1023),
        kept = [...man.map((b, i) => F.and(b, F.not(under(1075 - i)))), ...E],
        unit = Array.from({ length: 63 }, (_, i) => (i <= 52 ? is(1075 - i) : 0)),
        lost = F.or(W.any(man.map((b, i) => F.and(b, under(1075 - i)))), F.and(small, W.any(size(x)))),
        // (the one in front is not written down; it is worth a half, or a one, if the exponent is this)
        half = F.or(W.any(man.map((b, i) => F.and(b, is(1074 - i)))), is(1022)),
        more = F.or(W.any(man.map((b, i) => F.and(b, under(1074 - i)))), F.and(under(1022), W.any(size(x)))),
        odd = F.or(W.any(man.map((b, i) => F.and(b, is(1075 - i)))), is(1023)),
        on = [0, F.and(lost, s), F.and(lost, F.not(s)), F.and(half, F.or(more, odd))][kind],
        big = W.pick(on, W.add(kept, unit), kept),
        tiny = W.only(on, W.num(1023n << 52n, 63));
      return W.pick(nan(x), NAN, [...W.pick(small, tiny, big), s]);
    },
    // from a number with a sign: the 53 highest places, and the rest decides whether it is rounded up
    from = a => {
      const s = a[63],
        m = W.pick(s, W.neg(a), a);
      let r = W.num(0, 63),
        above = 0;
      for (let p = 63; p >= 0; p--) {
        const bit = k => (k >= 0 ? m[k] : 0),
          base = [...Array.from({ length: 52 }, (_, j) => bit(p - 52 + j)), ...e(1023 + p)],
          up = p < 53 ? 0 : F.and(bit(p - 53), F.or(W.any(m.slice(0, p - 53)), bit(p - 52))),
          here = F.and(F.not(above), m[p]);
        r = W.or(r, W.only(here, W.add(base, W.num(0, 63), up)));
        above = F.or(above, m[p]);
      }
      return [...r, s];
    },
    // to a number with a sign: cut off, and never beyond the ends
    to = x => {
      const E = exp(x),
        s = sign(x),
        man = W.wide([...x.slice(0, 52), 1]);
      let r = W.num(0);
      for (let p = 0; p < 63; p++)
        r = W.or(r, W.only(W.same(E, e(1023 + p)), p < 52 ? W.down(man, 52 - p) : W.up(man, p - 52)));
      const far = F.not(W.below(E, e(1086))),
        ends = W.pick(s, W.num(1n << 63n), W.num((1n << 63n) - 1n));
      return W.only(F.not(nan(x)), W.pick(far, ends, W.pick(s, W.neg(r), r)));
    },
    // The fraction that lies nearest to m * 2 ** e, of two the even one; some: is there something more, less than one, that m does not say?
    // s is the sign, and none the sign of nought
    near = (m, e, s, none, some = 0) => {
      let r = W.num(0, 63),
        above = 0;
      const bit = k => (k >= 0 ? (m[k] ?? 0) : 0),
        rest = [some]; // is there anything below bit k?
      m.forEach((x, k) => rest.push(F.or(rest[k], x)));
      for (let p = m.length - 1; p >= 0; p--) {
        const E = p + e + 1023, // the exponent, if the highest one stands at p
          q = Math.max(p - 52, -1074 - e), // the last place that is kept
          here = F.and(F.not(above), m[p]),
          up = F.and(bit(q - 1), F.or(rest[Math.max(0, q - 1)], bit(q))),
          kept = Array.from({ length: 53 }, (_, j) => bit(q + j)),
          x = W.add([...kept, ...Array(10).fill(0)], W.num(BigInt(Math.max(0, E - 1)) << 52n, 63), q > 0 ? up : 0);
        r = W.or(r, W.only(here, E >= 2047 ? W.num(2047n << 52n, 63) : x)); // (what is rounded up to 2047 is without end, too)
        above = F.or(above, m[p]);
      }
      return [...r, F.pick(F.or(above, some), s, none)];
    },
    // the parts of a fraction whose exponent E is a number: what stands in front of 2 ** (max(E, 1) - 1075)
    front = (x, E) => [...x.slice(0, 52), E ? 1 : 0],
    // a + b, with the exponents E and G
    sum = (a, b, E, G) => {
      const s = sign(a),
        t = sign(b),
        odd = F.xor(s, t);
      if (E === 2047 || G === 2047) {
        const na = E === 2047 ? W.any(a.slice(0, 52)) : 0,
          nb = G === 2047 ? W.any(b.slice(0, 52)) : 0,
          no = F.or(F.or(na, nb), E === G ? odd : 0);
        return W.pick(no, NAN, [...W.num(2047n << 52n, 63), E === 2047 ? s : t]);
      }
      if (Math.max(E, 1) < Math.max(G, 1)) return sum(b, a, G, E);
      // the larger one is moved up. If it is far away, of the smaller one it matters only whether there is anything
      const apart = Math.max(E, 1) - Math.max(G, 1),
        far = apart > 64,
        d = far ? 64 : apart,
        n = 55 + d,
        x = W.up(W.wide(front(a, E), n), d),
        y = W.wide(far ? [W.any(front(b, G))] : front(b, G), n),
        less = W.sub(x, y),
        turned = F.and(odd, less[n - 1]),
        m = W.pick(odd, W.pick(less[n - 1], W.neg(less), less), W.add(x, y));
      return near(m, Math.max(E, 1) - 1075 - d, F.pick(turned, t, s), F.and(s, t));
    },
    // a times a whole number, or divided by it. The number is no letter
    times = (a, E, c) =>
      E === 2047
        ? W.pick(W.any(a.slice(0, 52)), NAN, [...W.num(2047n << 52n, 63), F.xor(sign(a), c < 0 ? 1 : 0)])
        : near(
            W.times(W.wide(front(a, E), 61), Math.abs(c)),
            Math.max(E, 1) - 1075,
            F.xor(sign(a), c < 0 ? 1 : 0),
            F.xor(sign(a), c < 0 ? 1 : 0),
          ),
    over = (a, E, c) => {
      const s = F.xor(sign(a), c < 0 ? 1 : 0);
      if (E === 2047) return W.pick(W.any(a.slice(0, 52)), NAN, [...W.num(2047n << 52n, 63), s]);
      // (as many places more that the rounding does not see where it ends)
      const [q, left] = W.divided(W.up(W.wide(front(a, E), 64), 10), Math.abs(c));
      return near(q, Math.max(E, 1) - 1085, s, s, W.any(left));
    };
  return { less, equal, whole, from, to, sum, times, over };
};

// ---- what every instruction should do, after the tables in book/later.txt. k is the case: it knows the state before, the operands A, B and D,
// places in memory, and the parts of the instruction. First it is said what has to be a number in it; then, as functions of the letters, which
// words are written, one in every pick, and where the machine goes on
const TRAP = 0x2f80000,
  HELP = 0x2fc0000;
// (operands may lie in the same slot)
const loose = f => Object.assign(f, { loose: true }),
  alu = f => loose(k => () => k.gives(f(k))),
  ask = f => loose(k => () => k.gives(k.W.one(f(k)))),
  // where a thing of n bytes lies: A + n * b, or A + n * B
  where = (k, n, x) => {
    const p = k.place(n),
      i = x ? k.r.below(4000) : k.b;
    k.half(k.a, p - n * i);
    if (x) k.half(k.b, i);
    return p;
  },
  load = (n, f, x) => k => {
    const p = where(k, n, x);
    return () => k.gives(f(k.W, k.word(p, n)));
  },
  store = (n, x) => k => {
    const p = where(k, n, x);
    return () => k.writes(p, n, k.D.slice(0, 8 * n));
  },
  // number B of a row of things; every third time there are not so many
  cell = (n, put) => k => {
    const at = k.place(8),
      i = k.r.below(200),
      p = at + 8 + n * i,
      beyond = k.turn % 3 === 2;
    k.half(k.a, at);
    k.set(k.b, i);
    k.put(at + 4, 4, beyond ? i - k.r.below(Math.min(i + 1, 3)) : i + 1 + k.r.below(50));
    return () => (beyond ? k.trap(1) : put ? k.writes(p, n, k.D.slice(0, 8 * n)) : k.gives(k.W.wide(k.word(p, n))));
  },
  // it goes on j words further if f is so
  jump = f => k => () => ({ picks: [null], pc: k.W.pick(f(k), k.W.num(k.next + 4 * k.j, 32), k.W.num(k.next, 32)) }),
  // the second operand is a small number: at every fourth time 0, if that is something special
  small = (f, most, zero) => k => {
    const c = zero && k.turn % 4 === 3 ? 0 : (1 + k.r.below(most)) * (zero && k.r.below(2) ? -1 : 1);
    k.set(k.b, c);
    return () => (zero && !c ? k.trap(2) : k.gives(f(k, c)));
  },
  // both without their signs, and then the signs again
  divide = (k, c) => {
    const s = k.A[63],
      [q, left] = k.W.divided(k.W.pick(s, k.W.neg(k.A), k.A), Math.abs(c)),
      turned = (x, on) => k.W.pick(on, k.W.neg(x), x);
    return [turned(q, k.F.xor(s, c < 0 ? 1 : 0)), turned(left, s)];
  },
  // Exponents from the dice, by turns: any; close to each other; the same; so small that there is no one in front; at the upper end;
  // and without end, or no number at all
  exponents = k => {
    const { below } = k.r,
      a = [below(2047), 20 + below(2000), 1 + below(2046), below(12), 2046 - below(3), 2047][k.turn % 6],
      b = [below(2047), a + below(17) - 8, a, below(12), 2046 - below(9), below(2) ? 2047 : below(2047)][k.turn % 6];
    return [a, b];
  },
  // Such numbers are compared as they stand, and added moved against each other. There is no order of the letters that is good for both, if
  // they have to be moved far; then the second one is a number, too
  sum = turned => k => {
    const [a, b] = exponents(k),
      apart = Math.abs(a - b);
    if (apart > 8 && k.turn % 6 < 5) k.set(k.b, (BigInt(k.r.below(2 ** 26)) << 26n) | BigInt(k.r.below(2 ** 26)));
    else {
      k.lag.set(k.slot(k.a), a < b ? apart >> 1 : 0);
      k.lag.set(k.slot(k.b), a > b ? apart >> 1 : 0);
    }
    k.exponent(k.a, a);
    k.exponent(k.b, b);
    return () => k.gives(k.R.sum(k.A, turned ? [...k.B.slice(0, 63), k.F.not(k.B[63])] : k.B, a, b));
  },
  // the second one is a small whole number, written as a fraction
  scaled = (f, most) => k => {
    const [a] = exponents(k),
      c = (1 + k.r.below(most)) * (k.r.below(2) ? -1 : 1);
    // (without a one in front it has to be moved up first, and how far, its highest places say)
    k.high = a === 0;
    k.exponent(k.a, a);
    k.set(k.b, new BigInt64Array(Float64Array.of(c).buffer)[0]);
    return () => k.gives(k.R[f](k.A, a, c));
  };
export const SPEC = {
  HALT: k => () => ({ picks: [null], pc: k.pc }),
  MOV: alu(k => k.A),
  LDI: alu(k => k.W.num(k.j)),
  LDW: k => () => ({ ...k.gives(k.W.signed(k.word(k.pc + 4, 4))), pc: k.pc + 8 }),
  LDC: k => () => ({ ...k.gives(k.word(k.pc + 4, 8)), pc: k.pc + 12 }),
  LEA: alu(k => k.W.num(k.fp + 8 * k.b)),
  ADD: alu(k => k.W.add(k.A, k.B)),
  SUB: alu(k => k.W.sub(k.A, k.B)),
  MUL: small((k, c) => k.W.times(k.A, c), 60),
  MULHU: small((k, c) => k.W.times(k.W.wide(k.A, 128), c).slice(64), 60),
  DIV: small((k, c) => divide(k, c)[0], 12, true),
  REM: small((k, c) => divide(k, c)[1], 12, true),
  FADD: sum(false),
  FSUB: sum(true),
  FMUL: scaled('times', 12),
  FDIV: scaled('over', 7),
  AND: alu(k => k.W.and(k.A, k.B)),
  OR: alu(k => k.W.or(k.A, k.B)),
  XOR: alu(k => k.W.xor(k.A, k.B)),
  SHL: alu(k => k.W.by(k.A, k.B, k.W.up)),
  SHR: alu(k => k.W.by(k.A, k.B, k.W.down)),
  SAR: alu(k => k.W.by(k.A, k.B, (a, n) => k.W.down(a, n, k.A[63]))),
  EQ: ask(k => k.W.same(k.A, k.B)),
  NE: ask(k => k.F.not(k.W.same(k.A, k.B))),
  LT: ask(k => k.W.less(k.A, k.B)),
  LE: ask(k => k.F.not(k.W.less(k.B, k.A))),
  LTU: ask(k => k.W.below(k.A, k.B)),
  ADDI: alu(k => k.W.add(k.A, k.W.num(k.i))),
  MULI: k => {
    k.b %= 60; // (times a number below 0 the pictures are too large on the way)
    return () => k.gives(k.W.times(k.A, k.b));
  },
  ANDI: alu(k => k.W.and(k.A, k.W.num(k.i))),
  SHLI: alu(k => k.W.up(k.A, k.b & 63)),
  SHRI: alu(k => k.W.down(k.A, k.b & 63)),
  SARI: alu(k => k.W.down(k.A, k.b & 63, k.A[63])),
  EQI: ask(k => k.W.same(k.A, k.W.num(k.i))),
  NEI: ask(k => k.F.not(k.W.same(k.A, k.W.num(k.i)))),
  LTI: ask(k => k.W.less(k.A, k.W.num(k.i))),
  LEI: ask(k => k.F.not(k.W.less(k.W.num(k.i), k.A))),
  GTI: ask(k => k.W.less(k.W.num(k.i), k.A)),
  GEI: ask(k => k.F.not(k.W.less(k.A, k.W.num(k.i)))),
  NEG: alu(k => k.W.neg(k.A)),
  NOT: alu(k => k.W.not(k.A)),
  ISZ: ask(k => k.F.not(k.W.any(k.A))),
  // the highest one that is set decides, or the lowest
  CLZ: alu(k => k.A.reduce((r, x, i) => k.W.pick(x, k.W.num(63 - i), r), k.W.num(64))),
  CTZ: alu(k => k.A.reduceRight((r, x, i) => k.W.pick(x, k.W.num(i), r), k.W.num(64))),
  POPC: alu(k => k.W.wide(k.A.reduce((r, x) => k.W.add(r, k.W.num(0, 7), x), k.W.num(0, 7)))),
  FEQ: ask(k => k.R.equal(k.A, k.B)),
  FLT: ask(k => k.R.less(k.A, k.B)),
  FLE: ask(k => k.F.or(k.R.less(k.A, k.B), k.R.equal(k.A, k.B))),
  FMIN: alu(k => k.W.pick(k.R.less(k.A, k.B), k.A, k.B)),
  FMAX: alu(k => k.W.pick(k.R.less(k.B, k.A), k.A, k.B)),
  FNEG: alu(k => [...k.A.slice(0, 63), k.F.not(k.A[63])]),
  FABS: alu(k => [...k.A.slice(0, 63), 0]),
  FTRUNC: alu(k => k.R.whole(k.A, 0)),
  FFLOOR: alu(k => k.R.whole(k.A, 1)),
  FCEIL: alu(k => k.R.whole(k.A, 2)),
  FNEAR: alu(k => k.R.whole(k.A, 3)),
  I2F: alu(k => k.R.from(k.A)),
  F2I: alu(k => k.R.to(k.A)),
  LD8: load(1, (W, x) => W.wide(x)),
  LD16: load(2, (W, x) => W.wide(x)),
  LD32: load(4, (W, x) => W.wide(x)),
  LD32S: load(4, (W, x) => W.signed(x)),
  LD: load(8, (W, x) => x),
  LDX8: load(1, (W, x) => W.wide(x), true),
  LDX32: load(4, (W, x) => W.wide(x), true),
  LDX: load(8, (W, x) => x, true),
  ST8: store(1),
  ST16: store(2),
  ST32: store(4),
  ST: store(8),
  STX8: store(1, true),
  STX32: store(4, true),
  STX: store(8, true),
  AGET: cell(8),
  ASET: cell(8, true),
  BGET: cell(1),
  BSET: cell(1, true),
  LEN: k => {
    const p = k.place(8);
    k.half(k.a, p);
    return () => k.gives(k.W.wide(k.word(p + 4, 4)));
  },
  // whether memory is asked depends on the letters: are the upper bits of A the mark of a pointer?
  TAG: k => {
    const p = k.place(8);
    k.half(k.a, p);
    return () => k.gives(k.W.pick(k.W.same(k.A.slice(48), k.W.num(0x7eed, 16)), k.W.wide(k.word(p, 1)), k.A));
  },
  NEW: k => {
    const p = k.place(8),
      size = 8 * k.b + 8,
      fits = k.turn % 2 === 0;
    k.put(0x80, 8, p);
    k.put(0x88, 8, fits ? p + size + 8 * k.r.below(9) : p + size - 8);
    return () =>
      fits
        ? {
            picks: [
              k.write(0x80, p + size),
              k.write(p, BigInt(k.a) | (BigInt(k.b) << 32n)),
              k.write(k.slot(k.d), BigInt(p) | (0x7eedn << 48n)),
            ],
            phases: [0, 2, 4],
          }
        : // the collector is called for help; afterwards the same once more
          { picks: [k.write(HELP + 16, size), k.back(HELP, k.pc)], phases: [0, 1], pc: k.word(0x48, 4), fp: HELP };
  },
  JMP: k => () => ({ picks: [null], pc: k.next + 4 * k.l }),
  JZ: jump(k => k.F.not(k.W.any(k.D))),
  JNZ: jump(k => k.W.any(k.D)),
  // number D of the table; every second time that is beyond its end
  SWITCH: k => {
    const n = 1 + k.r.below(300),
      i = k.turn % 2 ? n + k.r.below(9) : k.r.below(n),
      end = k.pc + 4 + 4 * n;
    k.a = n & 255;
    k.b = n >> 8;
    k.set(k.d, i);
    return () => ({
      picks: [null],
      pc: i < n ? k.W.add(k.W.num(end, 32), k.W.up(k.word(k.pc + 4 + 4 * i, 4), 2)) : end,
    });
  },
  CALL: k => {
    const full = k.turn % 3 === 2 && k.guard();
    return () => (full ? k.trap(3) : { ...k.link(k.pc + 8), pc: k.word(k.pc + 4, 4) });
  },
  CALLC: k => {
    const p = k.place(8),
      full = k.turn % 3 === 2 && k.guard();
    k.half(k.a, p);
    return () => (full ? k.trap(3) : { ...k.link(k.pc + 4), pc: k.word(p + 8, 4) });
  },
  RET: k => () => {
    const x = k.word(k.fp, 8);
    return {
      picks: [{ at: k.fp, n: 8, v: k.A }],
      pc: x.slice(0, 32),
      fp: k.W.sub(k.W.num(k.fp, 32), k.W.up(x.slice(32), 3)),
    };
  },
  TRY: k => () => ({
    picks: [
      { at: k.slot(k.d), n: 8, v: k.word(0x90, 8) },
      k.write(k.slot(k.d) + 8, BigInt(k.fp) | (BigInt((k.next + 4 * k.j) >>> 0) << 32n)),
      k.write(0x90, k.slot(k.d)),
    ],
    phases: [0, 2, 4],
  }),
  ENDTRY: k => () => k.writes(0x90, 8, k.D),
  THROW: k => {
    const h = k.place(8);
    k.put(0x90, 8, h);
    return () => ({
      picks: [
        { at: 0x90, n: 8, v: k.word(h, 8) },
        { at: h, n: 8, v: k.A },
      ],
      phases: [0, h],
      fp: k.word(h + 8, 4),
      pc: k.word(h + 12, 4),
    });
  },
  SYS: k => () => ({ picks: [null] }),
  // eight bytes in every pick, from the end if it would tread on itself; and what is left in the last one
  COPY: k => {
    const n = k.turn % 5 === 4 ? 0 : k.r.below(44),
      from = k.place(8),
      to = from + [-9, 9, 72, 5, 0][k.turn % 5],
      back = from < to;
    k.half(k.b, n);
    k.half(k.a, from);
    k.half(k.d, to);
    return () => {
      const N = n >> 3,
        left = n & 7,
        now = new Map(), // (what has been written already may be read again)
        read = (at, n) => Array.from({ length: 8 * n }, (_, i) => now.get(8 * at + i) ?? k.bit(8 * at + i)),
        picks = Array.from({ length: N + 1 }, (_, i) => {
          const o = i === N ? (back ? 0 : 8 * N) : back ? n - 8 * (i + 1) : 8 * i,
            much = i === N ? left : 8;
          if (!much) return null;
          // (a whole word is written, but only so many bytes of it are other ones)
          const v = [...read(from + o, much), ...read(to + o + much, 8 - much)];
          v.forEach((x, i) => now.set(8 * (to + o) + i, x));
          return { at: to + o, n: 8, v };
        });
      return { picks, phases: picks.map((_, i) => 2 * i) };
    };
  },
  FILL32: k => {
    const n = k.r.below(9),
      to = k.place(8);
    k.half(k.b, n);
    k.half(k.d, to);
    return () => {
      const v = k.A.slice(0, 32),
        picks = Array.from({ length: n >> 1 }, (_, i) => ({ at: to + 8 * i, n: 8, v: [...v, ...v] }));
      picks.push(n & 1 ? { at: to + 4 * (n - 1), n: 4, v } : null);
      return { picks, phases: picks.map((_, i) => 2 * i) };
    };
  },
};
// of these not everything in the operands is letters: the second one is a small number, or the exponents are; and for some there is nothing here
export const PARTLY = ['MUL', 'MULHU', 'MULI', 'DIV', 'REM', 'FADD', 'FSUB', 'FMUL', 'FDIV'],
  NEVER = Object.keys(OPS).filter(n => !SPEC[n]);

// ---- one instruction, somewhere in memory, with letters wherever there need not be a number
const TRACKS = 256,
  SIZE = 0x10000000;
class Case {
  constructor(name, r, turn, most, b = -1, a = -1) {
    const { below } = r;
    this.name = name;
    this.r = r;
    this.turn = turn; // the how-manieth case it is: from time to time something out of the ordinary has to happen
    this.F = new Forms(most);
    this.W = words(this.F);
    this.R = fractions(this.F, this.W);
    this.first = new Map(); // what lies in memory at the beginning: 8 * place + number of the bit -> function
    this.lag = new Map(); // of some words the letters are asked so many places later
    this.tracks = 0;
    this.taken = [0, 0x2f00000, TRAP, HELP]; // places from which one has to keep away
    // in fractions the highest places decide; everywhere else one begins at the lowest
    this.high = /^(FADD|FSUB|FE|FL|FMIN|FMAX|FF|FC|FT|FNEAR|F2I|I2F)/.test(name);
    [this.d, this.a, this.b] = [below(256), a < 0 ? below(256) : a, b < 0 ? below(256) : b];
    while (this.a === this.b) this.a = below(256);
    while (this.d === this.a || this.d === this.b || (name === 'TRY' && this.d === 255)) this.d = below(255);
    if (SPEC[name].loose) {
      if (turn % 4 === 1) this.b = this.a;
      if (turn % 4 === 2) this.d = this.a;
      if (turn % 4 === 3) this.d = this.b;
    }
    this.pc = 4 * this.away(() => below(SIZE / 4 - 4096), 4);
    this.fp = 8 * this.away(() => below(0x2e00000 / 8), 8); // (frames lie below the guard)
    this.T = below(2 ** 22) * 2 ** 22 + below(2 ** 22);
    this.should = SPEC[name](this);
    this.put(this.pc, 4, (OPS[name] | (this.d << 8) | (this.a << 16) | (this.b << 24)) >>> 0);
    this.want = this.should();
  }
  // a place that is far from all others; f throws the dice, in steps of n bytes
  away(f, n) {
    for (;;) {
      const x = f();
      if (this.taken.every(y => Math.abs(n * x - y) > 8192)) {
        this.taken.push(n * x);
        return x;
      }
    }
  }
  place(n) {
    return n * this.away(() => ((0x3000000 + this.r.below(SIZE - 0x3100000)) / n) | 0, n);
  }
  // the frame is put so that the next one would begin where none may
  guard() {
    this.fp = 0x2f00000 + 8 * this.r.below(8192) - 8 * this.d;
    return true;
  }
  get next() {
    return this.pc + 4;
  }
  get i() {
    return (this.b << 24) >> 24;
  }
  get j() {
    return ((this.a << 16) | (this.b << 24)) >> 16;
  }
  get l() {
    return ((this.d << 8) | (this.a << 16) | (this.b << 24)) >> 8;
  }
  get A() {
    return this.word(this.slot(this.a), 8);
  }
  get B() {
    return this.word(this.slot(this.b), 8);
  }
  get D() {
    return this.word(this.slot(this.d), 8);
  }
  slot(i) {
    return this.fp + 8 * i;
  }
  // Letters for the eight bytes in which this bit lies. Those for the same place in different words are neighbours in the order in which they
  // are asked; how far something is to be shifted is asked first of all
  fill(q) {
    const from = q - (q % 64),
      t = this.tracks++,
      late = this.lag.get(from / 8) || 0,
      far = /^(SHL|SHR|SAR)$/.test(this.name) && from === 8 * this.slot(this.b);
    if (t === TRACKS) throw new Error('too many letters');
    for (let i = 0; i < 64; i++)
      if (!this.first.has(from + i))
        this.first.set(from + i, this.F.letter(far && i < 6 ? i : 8 + TRACKS * ((this.high ? 63 - i : i) + late) + t));
  }
  bit(q) {
    if (!this.first.has(q)) this.fill(q);
    return this.first.get(q);
  }
  word(at, n) {
    return Array.from({ length: 8 * n }, (_, i) => this.bit(8 * at + i));
  }
  put(at, n, v) {
    this.W.num(v, 8 * n).forEach((x, i) => this.first.set(8 * at + i, x));
  }
  // slot i holds this number; or only its lower half does, for of a place only that counts
  set(i, v) {
    this.put(this.slot(i), 8, v);
  }
  half(i, v) {
    this.put(this.slot(i), 4, v);
  }
  // slot i holds a fraction with this exponent
  exponent(i, v) {
    this.W.num(v, 11).forEach((x, j) => this.first.set(8 * this.slot(i) + 52 + j, x));
  }
  // ---- in what is wanted
  gives(v) {
    return this.writes(this.slot(this.d), 8, v);
  }
  writes(at, n, v) {
    return { picks: [{ at, n, v }] };
  }
  write(at, v) {
    return { at, n: 8, v: this.W.num(v) };
  }
  // the way back from a stack of its own, at which the call for help begins
  back(at, pc) {
    return this.write(at, BigInt(pc) | (BigInt((at - this.fp) / 8) << 32n));
  }
  link(pc) {
    const at = this.slot(this.d);
    return { picks: [this.write(at, BigInt(pc) | (BigInt(this.d) << 32n))], fp: at };
  }
  trap(code) {
    return {
      picks: [this.write(TRAP + 16, code), this.write(TRAP + 24, this.pc), this.back(TRAP, this.next)],
      phases: [0, 3, 5],
      pc: this.word(0x50, 4),
      fp: TRAP,
    };
  }
}

// The way through the forks, with memory at its one end and the Cloth at the other. What a rule of the forks forbids is an error
class Ends {
  constructor(k, u) {
    this.k = k;
    this.u = u;
    this.path = [];
    this.now = new Map(); // bits of memory that have been turned over
    this.rows = new Map();
    const { F } = k,
      must = (ok, s) => {
        if (!ok) throw new Error(s);
      },
      // is it 1, or 0, whenever o is?
      way = (b, o) => {
        const x = F.and(b, o);
        must(x === 0 || x === o, 'which way a fork is set depends on a letter');
        return x === o ? 1 : 0;
      },
      still = (b, o) => must(!F.and(o, b[u.m]) && !F.and(o, b[u.v]), 'light of another kind among the forks'),
      list = () => (this.path[0] ? CLOTH : MEMORY);
    this.services = {
      PUSH: (b, o) => {
        still(b, o);
        must(!this.path.length || this.path.length < list().length, 'there is no other fork');
        this.path.push(way(b[u.q], o));
        return true;
      },
      UNPUSH: (b, o) => {
        still(b, o);
        must(this.path.pop() === way(b[u.q], o), 'a fork is put to sleep that points elsewhere');
        return true;
      },
      READ: (b, o) => {
        const x = F.and(o, this.get());
        must(!F.and(o, b[u.m]) && !F.and(o, b[u.q]), 'there is no room for the answer');
        b[u.m] = F.xor(b[u.m], x);
        return x;
      },
      UNREAD: (b, o) => {
        const x = F.and(o, this.get());
        must(!F.and(o, F.xor(b[u.m], x)), 'an answer is taken back that was another one');
        b[u.m] = F.xor(b[u.m], x);
        return x;
      },
      WRITE: (b, o) => {
        const x = F.and(o, b[u.m]);
        must(!F.and(o, b[u.q]) && !F.and(x, F.xor(b[u.v], this.get())), 'it is not known what was there');
        this.turn(x);
        return x;
      },
      UNWRITE: () => must(false, 'something written is taken back'),
    };
    this.list = list;
  }
  // the bit at the end: [the map in which it is kept, its name in there]
  end() {
    const L = this.list(),
      { path } = this;
    if (path.length !== L.length) throw new Error('the way does not lead to a bit');
    let g = 0,
      i = 0,
      t = 0,
      c = 0;
    for (let n = 1; n < L.length; n++) {
      const [kind, b] = L[n],
        d = path[n];
      if (kind === 'g') g += d * 2 ** b;
      else if (kind === 't') t += d * 2 ** b;
      else if (kind === 'k') c |= d << b;
      else {
        i |= (1 - d) << b;
        c |= (1 - d) << b;
      }
    }
    if (!path[0]) return [this.now, 8 * g + i];
    if (!this.rows.has(t)) this.rows.set(t, new Map());
    return [this.rows.get(t), c];
  }
  get() {
    const [m, q] = this.end();
    return m.get(q) ?? (m === this.now ? this.k.bit(q) : 0);
  }
  turn(x) {
    const [m, q] = this.end(),
      v = this.get();
    if (x) m.set(q, this.k.F.xor(v, x));
  }
}

// One instruction, and what the Loom u makes of it. Gives back { ok, why, gates, picks, letters, size }; pauses now and then.
// r: dice; turn: number of the case; seen: marks gates that have turned something over; look(k, end): shows the case to somebody; b, a: the
// numbers of eight bits that some instructions bring along, if they shall not come from the dice
export function* prove(u, name, r, turn = 0, { most, seen, look, b, a } = {}) {
  const out = { name, ok: true, why: '', gates: 0, picks: 0, letters: 0, size: 0 };
  let k = null;
  try {
    k = new Case(name, r, turn, most, b, a);
    yield* compare(u, k, out, seen, look);
  } catch (e) {
    if (e instanceof TypeError || e instanceof ReferenceError) throw e;
    out.ok = false;
    out.large = e instanceof TooLarge || e instanceof RangeError; // (or there is no room for more on this machine)
    out.why = e.message;
  }
  if (k) k.F.free();
  return out;
}
function* compare(u, k, out, seen, look) {
  const { F, W, want, name } = k,
    E = new Ends(k, u),
    bits = new Int32Array(u.names.length),
    set = (w, v) => W.num(v, w.length).forEach((x, i) => (bits[w[i]] = x)),
    n = (out.picks = want.picks.length),
    wide = (v, m) => (Array.isArray(v) ? v : W.num(v, m)),
    pc = wide(want.pc ?? k.next, 32),
    fp = wide(want.fp ?? k.fp, 32),
    // what is not as it should be, in words, with values for which one can see it
    same = (got, should, what) => {
      for (let i = 0; i < should.length; i++) {
        if (got[i] === should[i]) continue;
        const x = F.example(F.xor(got[i], should[i])),
          hex = w =>
            '0x' + w.reduce((s, f, j) => s | (BigInt(F.at(f, v => x.get(v) || 0)) << BigInt(j)), 0n).toString(16);
        throw new Error(`${what}, bit ${i}, for A = ${hex(k.A)}, B = ${hex(k.B)}, D = ${hex(k.D)}`);
      }
    },
    reg = w => w.map(i => bits[i]),
    own = new Set([...u.PC, ...u.FP, ...u.T]),
    memory = new Map(); // as it should be: only what has been written
  set(u.PC, k.pc);
  set(u.FP, k.fp);
  set(u.T, k.T);
  for (let i = 0; i < n; i++) {
    out.gates += yield* runForms(u, F, bits, E.services, seen);
    out.size = F.n;
  }
  if (E.path.length) throw new Error('forks have been left awake');
  same(reg(u.PC), pc, 'where it goes on');
  same(reg(u.FP), fp, 'the frame');
  same(reg(u.T), W.num(k.T + n, 48), 'the number of the pick');
  bits.forEach((x, i) => {
    if (x && !own.has(i)) throw new Error(`something is left over in ${u.names[i]}`);
  });
  if (E.rows.size > n) throw new Error('there are too many rows');
  want.picks.forEach((w, i) => {
    const at = w ? w.at : 0,
      old = w ? Array.from({ length: 8 * w.n }, (_, j) => memory.get(8 * at + j) ?? k.bit(8 * at + j)) : [],
      row = E.rows.get(k.T + i) || new Map(),
      should = Array(256).fill(0),
      lay = (c, v) => v.forEach((x, j) => (should[c + j] = x)),
      long = /^(COPY|FILL32)$/.test(name) ? 7 : 1; // (they write eight bytes, and say so in another way)
    lay(ROW.PC, W.num(k.pc, 32));
    lay(ROW.FP, W.num(k.fp, 32));
    lay(ROW.IR, k.word(k.pc, 4));
    lay(ROW.PH, W.num((want.phases || [0])[i], 28));
    lay(ROW.FLAGS, W.num(w ? { 1: 3, 2: 5, 4: 9, 8: long }[w.n] : 0, 4));
    lay(ROW.W, W.num(at, 32));
    lay(ROW.OLD, old);
    same(
      Array.from({ length: 256 }, (_, c) => row.get(c) ?? 0),
      should,
      `row ${i + 1} of the Cloth`,
    );
    if (w) w.v.forEach((x, j) => memory.set(8 * at + j, x));
  });
  const is = (m, q) => m.get(q) ?? k.bit(q);
  for (const q of [...new Set([...memory.keys(), ...E.now.keys()])].sort((a, b) => a - b))
    same([is(E.now, q)], [is(memory, q)], `memory at 0x${Math.floor(q / 8).toString(16)}, number ${q % 8}`);
  out.letters = [...k.first.values()].filter(f => f > 1).length;
  if (look) look(k, { pc, fp, memory });
}
export const finish = g => {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
};
