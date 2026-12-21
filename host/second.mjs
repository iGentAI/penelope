// A second kernel.
//
// Whatever is called proved in here has been accepted by one program: the kernel of Warp, which is written in Weft and runs on the machine
// that some of its theorems speak of. What if there is a mistake in it? This is another one. It has nothing in common with the first but the
// rules below. It is written in another language, and where there is more than one way it goes another way. It reads the finished terms out
// of the universe's memory, statements and proofs, in the order in which they were accepted, and checks each of them from the beginning.
// A mistake would have to be in both of them to stay unnoticed.
//
// The rules. A term is a variable, a universe, (x : A) → B, fun (x : A) => b, f a, let x : A := v; b, or a constant.
//   U 0 is Prop, U 1 is Type, and U n has the type U (n + 1).
//   (x : A) → B lives in Prop if B does, whatever A is; otherwise in the larger one of the universes of A and B.
//   fun (x : A) => b has the type (x : A) → B, if b has the type B for every x. If f has this type, and a the type A, then f a has the type B
//   for this a. In let x : A := v; b it is known in b what x is.
//   What has the type A may stand where B is wanted, if A and B come to the same by computing; or if A is a smaller universe than B; or if
//   both are functions on the same type, and what they give is like that.
//   Computing: a function takes its argument. A definition, and a let, is what it stands for. A recursor that has got a thing made by a
//   constructor hands the parts of the thing to the case for this constructor, and also, for every part that is itself of the type, or a
//   function that gives such things, what the recursor makes of it. And f is the same as fun x => f x.
//   An axiom has only a type, a definition also a content of this type. A theorem is a definition whose type lives in Prop.
//   An inductive type has parameters, then indices, lives in U s, and comes with constructors. Their parts must not live higher than in U s,
//   if s is not 0. The type itself may be mentioned in a part only as the type of the part, or of what a function gives that is the part, and
//   always with the same parameters. The recursor is made here, from the constructors alone, and has to be the same as the one in memory. What
//   lives in Prop can be taken apart only to prove something, unless there is nothing to be learned from it: if it has no constructor, or a
//   single one, all of whose parts are proofs or can be read off the type.
import { Eyes } from './eyes.mjs';

export class Refusal extends Error {}
const no = s => {
  throw new Refusal(s);
};
// Nobody shall wait for ever. This is no judgement: it may well be right
export class TooLong extends Error {}
let left = 0;
const tick = () => {
  if (--left < 0) throw new TooLong('this takes too long to compute');
};

// ---- terms, and what they mean
const VAR = 0,
  UNI = 1,
  PI = 2,
  LAM = 3,
  APP = 4,
  LET = 5,
  CON = 6,
  STUCK = 7, // only a value: a head with arguments
  LATER = 8; // only a value: something nobody has asked for yet
// i: how many binders lie between a variable and its own; or which universe; or with how many arguments something is applied. a, b: domain and
// body, function and argument, type and body of a let. c: the content of the let, or the constant
export class Term {
  constructor(k, i, a, b, c) {
    this.k = k;
    this.i = k === APP ? (a.k === APP ? a.i + 1 : 1) : i;
    this.a = a;
    this.b = b;
    this.c = c;
  }
}
// UNI: a says which. PI: a is the domain. LAM: a is the term, or the domain if there is no term. Both: t is the body, e what the names in it
// mean; or there is no t, and e is a function out here. STUCK: a is the head, t are its arguments, w is what it comes to, once that is known,
// and e the same without opening a definition. LATER: t and e; w is what it was
class Value {
  constructor(k, a, t, e) {
    this.k = k;
    this.a = a;
    this.t = t;
    this.e = e;
    this.w = null;
  }
}
// what the names mean, the nearest first, and of which type they are
class Env {
  constructor(v, up, y) {
    this.v = v;
    this.up = up;
    this.y = y;
  }
}
// what can stand at the head of something stuck: a variable (l: counted from the outside), or a constant
class Head {
  constructor(name, kind) {
    this.name = name;
    this.kind = kind;
    this.y = null; // the type, a term
    this.def = null; // the content, a term
    this.ok = false; // it has been accepted
    this.Y = null; // type and content as values
    this.D = null;
    this.high = 0; // one more than everything it mentions
    this.leans = new Set(); // the axioms it rests on
    this.made = null; // of a constructor: what is known about it
    this.of = null; // of a recursor: its inductive type
    this.self = new Value(STUCK, this, [], null);
  }
}
const uni = n => new Value(UNI, n, null, null),
  names = [],
  fresh = l => (names[l] || (names[l] = new Head(l, 'variable'))).self,
  pi = (a, f) => new Value(PI, a, null, f),
  stuck = (h, xs) => new Value(STUCK, h, xs, null),
  env = vs => vs.reduce((e, v) => new Env(v, e, null), null); // the outermost first

function ev(t, e) {
  for (;;)
    switch (t.k) {
      case VAR:
        for (let i = t.i; i > 0 && e; i--) e = e.up;
        return e ? e.v : no('there is a variable that nobody has bound');
      case UNI:
        return uni(t.i);
      case PI:
        return new Value(PI, later(t.a, e), t.b, e);
      case LAM:
        return new Value(LAM, t, t.b, e);
      case APP: {
        const xs = new Array(t.i);
        let h = t;
        for (let i = t.i - 1; i >= 0; i--, h = h.a) xs[i] = later(h.b, e);
        return h.k === CON ? stuck(h.c, xs) : apply(ev(h, e), xs);
      }
      case LET:
        e = new Env(later(t.c, e), e, null);
        t = t.b;
        break;
      default:
        return t.c.self;
    }
}
const later = (t, e) => (t.k === APP || t.k === LET || t.k === PI ? new Value(LATER, null, t, e) : ev(t, e));
function force(v) {
  if (v.k !== LATER) return v;
  if (!v.w) {
    v.w = force(ev(v.t, v.e));
    v.t = v.e = null;
  }
  return v.w;
}
const enter = (v, x) => (v.t ? ev(v.t, new Env(x, v.e, null)) : v.e(x));
function apply(f, xs) {
  tick();
  for (let i = 0; i < xs.length;) {
    f = force(f);
    if (f.k === LAM && f.t) {
      let b = f.t,
        e = new Env(xs[i++], f.e, null);
      for (; b.k === LAM && i < xs.length; b = b.b) e = new Env(xs[i++], e, null);
      f = ev(b, e);
    } else if (f.k === LAM) f = f.e(xs[i++]);
    else if (f.k === STUCK) return stuck(f.a, f.t.concat(i ? xs.slice(i) : xs));
    else no('something is applied that is no function');
  }
  return f;
}
// several binders, one after the other: each of `doms` is a term that may speak of `vs` and of those before it
const tele = (doms, vs, then, i = 0) =>
    i === doms.length ? then(vs) : pi(later(doms[i], env(vs)), x => tele(doms, [...vs, x], then, i + 1)),
  lams = (doms, vs, then, i = 0) =>
    i === doms.length
      ? then(vs)
      : new Value(LAM, later(doms[i], env(vs)), null, x => lams(doms, [...vs, x], then, i + 1));

// ---- computing
const open = v => apply(v.a.D || (v.a.D = ev(v.a.def, null)), v.t);
// a recursor and its arguments: parameters, what is to be made, a case for every constructor, indices, the thing itself, and perhaps more
function meet(v) {
  const F = v.a.of,
    s = v.t,
    front = F.np + 1 + F.cons.length,
    need = front + F.ni + 1;
  if (s.length < need) return null;
  const x = whnf(s[need - 1]),
    C = x.k === STUCK && x.a.made;
  if (!C || C.F !== F) return null;
  const n = C.parts.length,
    more = C.again.length,
    xs = new Array(n + more + s.length - need);
  for (let i = 0; i < n; i++) xs[i] = x.t[F.np + i];
  for (let i = 0; i < more; i++) {
    const r = C.again[i];
    if (r.doms.length || F.ni) {
      const vs = s.slice(0, F.np).concat(x.t.slice(F.np));
      xs[n + i] = lams(r.doms, vs.slice(0, F.np + r.at), ws =>
        stuck(v.a, [
          ...s.slice(0, front),
          ...r.idx.map(t => later(t, env(ws))),
          apply(vs[F.np + r.at], ws.slice(F.np + r.at)),
        ]),
      );
    } else {
      // (nearly always: a part that is simply of the same type)
      const ys = new Array(front + 1);
      for (let j = 0; j < front; j++) ys[j] = s[j];
      ys[front] = xs[r.at];
      xs[n + i] = stuck(v.a, ys);
    }
  }
  for (let i = need; i < s.length; i++) xs[n + more + i - need] = s[i];
  return apply(s[F.np + 1 + C.j], xs);
}
// until nothing moves at the head any more, but without opening definitions there. (What it comes to is kept, but not the way there)
function core(v) {
  const u = (v = force(v));
  if (u.k !== STUCK || !u.a.of) return u;
  if (!u.e) {
    while (v.k === STUCK && v.a.of && !v.e) {
      const r = meet(v);
      if (!r) v.e = v;
      else v = force(r);
    }
    u.e = v.k === STUCK && v.e ? v.e : v;
  }
  return u.e;
}
// and with opening them
function whnf(v) {
  const u = core(v);
  if (u.k !== STUCK) return u;
  if (!u.w) {
    let r = u;
    while (r.k === STUCK && r.a.def) r = core(open(r));
    u.w = r;
  }
  return u.w;
}
// back to a term; l: how many names there are around it
function quote(v, l) {
  v = force(v);
  if (v.k === UNI) return new Term(UNI, v.a, null, null, null);
  if (v.k !== STUCK) {
    const a = v.k === LAM && v.t ? later(v.a.a, v.e) : v.a;
    return new Term(v.k, 0, quote(a, l), quote(enter(v, fresh(l)), l + 1), null);
  }
  const h = v.a;
  return v.t.reduce(
    (f, x) => new Term(APP, 0, f, quote(x, l), null),
    h.kind === 'variable' ? new Term(VAR, l - 1 - h.name, null, null, null) : new Term(CON, 0, null, null, h),
  );
}

// ---- do two values come to the same? Of two definitions the one is opened first that rests on more. The same parts may stand in many places,
// and those that go to and fro in them would never come to an end; so the answer about every pair is kept. (It is the same wherever it is asked)
let asked = new Map();
function same(l, a, b) {
  const pairs = []; // whatever comes out in the end is the answer about all of them
  let r = null;
  while (r === null) {
    tick();
    a = core(a);
    b = core(b);
    if (a === b) {
      r = true;
      break;
    }
    const p = a.k === STUCK ? a.a : null,
      q = b.k === STUCK ? b.a : null;
    if (p && q && a.t.length && b.t.length) {
      const known = asked.get(a)?.get(b);
      if (known !== undefined) {
        r = known;
        break;
      }
      pairs.push([a, b]);
    }
    if (a.k === LAM || b.k === LAM) {
      const x = fresh(l++);
      a = a.k === LAM ? enter(a, x) : apply(a, [x]);
      b = b.k === LAM ? enter(b, x) : apply(b, [x]);
      continue;
    }
    if (p && p === q && a.t.length === b.t.length) {
      const s = a.t,
        t = b.t,
        n = s.length - 1;
      if (!p.def) {
        // whatever happens, the heads stay as they are. (The last arguments are compared by going on here, for rows of things are long)
        if (n < 0) r = true;
        for (let i = 0; i < n && r === null; i++) if (!same(l, s[i], t[i])) r = false;
        a = s[n];
        b = t[n];
        continue;
      }
      if (s.every((x, i) => same(l, x, t[i]))) {
        r = true;
        break;
      }
    }
    const f = p && p.def ? p.high : -1,
      g = q && q.def ? q.high : -1;
    if (f >= 0 || g >= 0) {
      if (f >= g) a = open(a);
      if (g >= f) b = open(b);
    } else if (p || q || a.k !== b.k) r = false;
    else if (a.k === UNI) r = a.a === b.a;
    else if (!same(l, a.a, b.a)) r = false;
    else {
      const x = fresh(l++);
      a = enter(a, x);
      b = enter(b, x);
    }
  }
  for (const [x, y] of pairs) {
    if (!asked.has(x)) asked.set(x, new Map());
    asked.get(x).set(y, r);
  }
  return r;
}
// may a thing of type a stand where b is wanted?
function fits(l, a, b) {
  for (;;) {
    const p = whnf(a),
      q = whnf(b);
    if (p.k === UNI && q.k === UNI) return p.a <= q.a;
    if (p.k !== PI || q.k !== PI) return same(l, a, b);
    if (!same(l, p.a, q.a)) return false;
    const x = fresh(l++);
    a = enter(p, x);
    b = enter(q, x);
  }
}

// ---- types
const bind = (a, e, l) => new Env(fresh(l), e, a);
function infer(t, e, l) {
  switch (t.k) {
    case VAR:
      for (let i = t.i; i > 0 && e; i--) e = e.up;
      return e ? e.y : no('there is a variable that nobody has bound');
    case UNI:
      return uni(t.i + 1);
    case PI: {
      const s = sort(t.a, e, l),
        r = sort(t.b, bind(later(t.a, e), e, l), l + 1);
      return uni(r === 0 ? 0 : Math.max(s, r));
    }
    case LAM: {
      sort(t.a, e, l);
      const a = later(t.a, e);
      return new Value(PI, a, quote(infer(t.b, bind(a, e, l), l + 1), l + 1), e);
    }
    case APP: {
      const xs = [];
      let h = t;
      for (; h.k === APP; h = h.a) xs.push(h.b);
      let y = infer(h, e, l);
      for (let i = xs.length - 1; i >= 0; i--) {
        const f = whnf(y);
        if (f.k !== PI) no('something is applied that is no function');
        check(xs[i], f.a, e, l);
        y = enter(f, later(xs[i], e));
      }
      return y;
    }
    case LET:
      return infer(t.b, inner(t, e, l), l + 1);
    default:
      if (!t.c.ok) no(`${t.c.name} is not known`);
      return typeOf(t.c);
  }
}
const typeOf = h => h.Y || (h.Y = ev(h.y, null));
const sort = (t, e, l) => {
  const s = whnf(infer(t, e, l));
  return s.k === UNI ? s.a : no('a type is wanted here');
};
// the names inside of a let. (What it gives a name to counts as one more, although nobody will ever meet that name: otherwise the names in the
// type of a function in there could not be told apart)
const inner = (t, e, l) => {
  sort(t.a, e, l);
  const a = later(t.a, e);
  check(t.c, a, e, l);
  return new Env(later(t.c, e), e, a);
};
// what is wanted is carried into a function, instead of asking for its type first
function check(t, want, e, l) {
  for (;;) {
    if (t.k === LAM) {
      const w = whnf(want);
      if (w.k !== PI) no('here stands a function where none is wanted');
      sort(t.a, e, l);
      const a = later(t.a, e);
      if (!same(l, a, w.a)) no('a function takes something else than it should');
      want = enter(w, fresh(l));
      e = bind(a, e, l++);
    } else if (t.k === LET) e = inner(t, e, l++);
    else break;
    t = t.b;
  }
  if (!fits(l, infer(t, e, l), want)) no('the types do not agree');
}

// ---- inductive types
function mentions(t, h, seen = new Set()) {
  if (!t || seen.has(t)) return false;
  seen.add(t);
  return t.k === CON ? t.c === h : mentions(t.a, h, seen) || mentions(t.b, h, seen) || mentions(t.c, h, seen);
}
// t has to be the type itself, with its own parameters, under l binders of which these are the outermost. Gives back the indices
function itself(F, t, l) {
  const xs = [];
  for (; t.k === APP; t = t.a) xs.unshift(t.b);
  if (t.k !== CON || t.c !== F.I || xs.length !== F.np + F.ni) no(`${F.I.name} is used in a way that is not allowed`);
  const idx = xs.splice(F.np);
  if (!xs.every((x, i) => x.k === VAR && x.i === l - 1 - i)) no(`the parameters of ${F.I.name} do not stay the same`);
  if (idx.some(x => mentions(x, F.I))) no(`an index mentions ${F.I.name}`);
  return idx;
}
// what there is to know about constructor number j: its parts, those that are of the type itself (or functions into it), the indices of what it makes
function constructor(F, c, j) {
  sort(c.y, null, 0);
  const C = { F, c, j, parts: [], again: [], idx: null, plain: true };
  let t = c.y,
    e = null,
    l = 0;
  for (; l < F.np; t = t.b, l++) {
    if (t.k !== PI || !same(l, later(t.a, e), later(F.params[l], e)))
      no(`${c.name} has other parameters than ${F.I.name}`);
    e = bind(later(t.a, e), e, l);
  }
  const proofs = [];
  for (; t.k === PI; t = t.b, l++) {
    const s = sort(t.a, e, l);
    if (F.s > 0 && s > F.s) no(`${c.name} has a part that is too large`);
    if (mentions(t.a, F.I)) {
      const doms = [];
      let a = t.a;
      for (; a.k === PI; a = a.b) {
        if (mentions(a.a, F.I)) no(`${c.name} has a part that takes what is only being defined`);
        doms.push(a.a);
      }
      C.again.push({ at: C.parts.length, doms, idx: itself(F, a, l + doms.length) });
    }
    proofs.push(s === 0);
    C.parts.push(t.a);
    e = bind(later(t.a, e), e, l);
  }
  C.idx = itself(F, t, l);
  // is there nothing to be learned from it?
  C.plain = proofs.every((p, i) => p || C.idx.some(x => x.k === VAR && x.i === C.parts.length - 1 - i));
  return C;
}
// the type of the recursor, made as a value
function recursor(F) {
  const goal = F.s > 0 || F.cons.length === 0 || (F.cons.length === 1 && F.cons[0].plain) ? 3 : 0,
    made = (P, idx, vs, x) => apply(P, [...idx.map(t => later(t, env(vs))), x]);
  return tele(F.params, [], ps =>
    pi(
      tele(F.indices, ps, vs => pi(stuck(F.I, vs), () => uni(goal))),
      P => {
        const one = C =>
            tele(C.parts, ps, vs => {
              const more = i => {
                if (i === C.again.length) return made(P, C.idx, vs, stuck(C.c, vs));
                const r = C.again[i],
                  n = F.np + r.at;
                return pi(
                  tele(r.doms, vs.slice(0, n), ws => made(P, r.idx, ws, apply(vs[n], ws.slice(n)))),
                  () => more(i + 1),
                );
              };
              return more(0);
            }),
          all = j =>
            j === F.cons.length
              ? tele(F.indices, ps, vs => pi(stuck(F.I, vs), x => apply(P, [...vs.slice(F.np), x])))
              : pi(one(F.cons[j]), () => all(j + 1));
        return all(0);
      },
    ),
  );
}

// ---- the library, as it lies in memory
const KINDS = ['axiom', 'definition', 'theorem', 'type', 'constructor', 'recursor'];
export class Second {
  constructor(m) {
    this.m = m;
    this.eyes = new Eyes(m);
    this.heads = new Map(); // by their places
    this.terms = new Map();
    this.size = 0;
    this.part = {};
    for (const n of ['cn', 'ck', 'cty', 'cdef', 'leans', 'cno']) this.part[n] = this.eyes.part('Core', 'Const', n);
    for (const n of ['np', 'cons', 'rec']) this.part[n] = this.eyes.part('Core', 'Ind', n);
  }
  // is part i of o a thing of its own, or only a small number?
  thing(o, i) {
    return this.m.u32[(o + 12 + 8 * i) >> 2] === 0x7eed0000;
  }
  *row(o, i) {
    for (; this.thing(o, i); i = 1) {
      o = this.eyes.p(o, i);
      yield this.eyes.p(o, 0);
    }
  }
  // all that is known at this moment, in the order in which it was accepted. Only what is read here is used later: memory may go on changing
  read() {
    const e = this.eyes,
      gone = e.global('Kernel', 'gone'),
      all = [...e.dict(e.global('Kernel', 'known'))].filter(([, o]) => o !== gone),
      { part } = this;
    all.sort((a, b) => e.n(a[1], part.cno) - e.n(b[1], part.cno));
    this.list = all.map(([name, o]) => this.head(name, o));
    for (const h of this.list) this.fill(h);
    return this.list;
  }
  head(name, o) {
    const e = this.eyes,
      k = this.part.ck,
      h = new Head(name, KINDS[this.thing(o, k) ? this.m.u8[e.p(o, k)] : e.n(o, k)]);
    h.at = o;
    this.heads.set(o, h);
    return h;
  }
  fill(h) {
    const e = this.eyes,
      { part } = this,
      o = h.at;
    h.y = this.term(e.p(o, part.cty));
    if (this.thing(o, part.cdef)) h.def = this.term(e.p(e.p(o, part.cdef), 0));
    h.said = [...this.row(o, part.leans)].map(s => e.str(s));
    if (h.kind === 'type') {
      const d = e.p(e.p(o, part.ck), 0);
      h.np = e.n(d, part.np);
      h.cons = [...this.row(d, part.cons)].map(c => this.heads.get(c));
      h.rec = this.thing(d, part.rec) ? this.heads.get(e.p(e.p(d, part.rec), 0)) : null;
    }
  }
  // what is shared in there is shared here, too
  term(o) {
    let t = this.terms.get(o);
    if (t) return t;
    const e = this.eyes,
      T = (k, a, b, c = null) => new Term(k, 0, this.term(e.p(o, a)), this.term(e.p(o, b)), c),
      k = this.m.u8[o];
    if (k === 0) t = new Term(VAR, e.n(o, 0), null, null, null);
    else if (k === 2) t = new Term(UNI, e.n(o, 0), null, null, null);
    else if (k === 3 || k === 4) t = T(k === 3 ? PI : LAM, 1, 2);
    else if (k === 5) t = T(APP, 0, 1);
    else if (k === 6) t = T(LET, 1, 3, this.term(e.p(o, 2)));
    else if (k === 7) {
      const c = e.p(o, 0);
      t = new Term(
        CON,
        0,
        null,
        null,
        this.heads.get(c) || new Head(`${e.str(e.p(c, this.part.cn))} (taken back)`, 'lost'),
      );
    } else t = new Term(CON, 0, null, null, new Head('a hole', 'lost'));
    this.terms.set(o, t);
    this.size++;
    return t;
  }
  // Is it right? If not, there is a refusal. All that it mentions must have been accepted before
  admit(h, most = 3e7) {
    left = most;
    asked = new Map();
    if (h.kind === 'type') {
      // all of it, or nothing
      try {
        return this.join(h, this.family(h));
      } catch (e) {
        for (const g of [h, ...h.cons, h.rec]) if (g) g.ok = false;
        throw e;
      }
    }
    if (h.kind === 'constructor' || h.kind === 'recursor')
      return h.ok ? undefined : no(`${h.name} does not belong to an accepted type`);
    const s = sort(h.y, null, 0);
    if (h.kind === 'theorem' && s !== 0) no('a theorem has to be a statement');
    if (h.kind === 'axiom') h.def = null;
    else if (h.def) check(h.def, typeOf(h), null, 0);
    else no('it has no content');
    this.rests([h], [h.y, h.def]);
    if (h.kind === 'axiom') h.leans.add(h.name);
    h.ok = true;
  }
  // an inductive type and its constructors. Gives back the type that its recursor must have
  family(I) {
    sort(I.y, null, 0);
    const F = { I, np: I.np, ni: 0, s: 0, params: [], indices: [], cons: [] };
    let t = I.y;
    for (; t.k === PI && F.params.length < F.np; t = t.b) F.params.push(t.a);
    for (; t.k === PI; t = t.b) F.indices.push(t.a);
    if (F.params.length < F.np || t.k !== UNI) no(`${I.name} is no type`);
    F.ni = F.indices.length;
    F.s = t.i;
    I.ok = true;
    I.cons.forEach((c, j) => {
      if (!c || c.kind !== 'constructor') no(`${I.name} has a constructor that is none`);
      F.cons.push((c.made = constructor(F, c, j)));
      c.ok = true;
    });
    I.family = F;
    return recursor(F);
  }
  // the recursor in memory has to be the same. From here on it works as it is said above
  join(I, Y) {
    const R = I.rec;
    if (!R || R.kind !== 'recursor') no(`${I.name} has no recursor`);
    sort(R.y, null, 0);
    if (!same(0, Y, ev(R.y, null))) no(`the recursor of ${I.name} is another one`);
    R.Y = Y;
    R.of = I.family;
    R.ok = true;
    this.rests([I, ...I.cons, R], [I.y, ...I.cons.map(c => c.y)]);
  }
  // on which axioms do these rest, and how high do they stand?
  rests(hs, ts) {
    const seen = new Set(),
      leans = new Set();
    let high = 0;
    const go = t => {
      if (!t || seen.has(t)) return;
      seen.add(t);
      if (t.k === CON) {
        if (hs.includes(t.c)) return;
        high = Math.max(high, t.c.high + 1);
        for (const a of t.c.leans) leans.add(a);
      } else {
        go(t.a);
        go(t.b);
        go(t.c);
      }
    };
    ts.forEach(go);
    for (const h of hs) {
      h.high = high;
      h.leans = new Set(leans);
    }
  }
}
