// Two kernels. The second one (host/second.mjs) goes through the library, and has to accept all of it. But it is worth something only if it
// also refuses what is wrong. So finished statements, proofs and types are changed at some place in memory: another variable, another universe,
// another constant, one part put for another. Then both kernels are asked, the one in Weft and the one out here. Most of it is wrong now, some
// of it is still right, and what they say has to be the same every time.
//   node --stack-size=984 --max-old-space-size=5000 tests/second.mjs [how many changes] [seed]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Cosmos } from '../host/cosmos.mjs';
import { Second, Refusal, TooLong } from '../host/second.mjs';
import { rng } from './rng.mjs';

const root = new URL('..', import.meta.url).pathname,
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(root + 'dist/' + f))),
  code = new WebAssembly.Module(inf('code.bin')),
  image = inf('image.bin'),
  enc = s => new TextEncoder().encode(s),
  dec = new TextDecoder(),
  many = +(process.argv[2] || 3000),
  r = rng(+(process.argv[3] || 11)),
  any = xs => xs[r.below(xs.length)];
let bad = 0;
const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
};

// What the first kernel is asked with. `at` is where the constant lies whose type and content are to be judged under another name
const ASKED = `import Core (..)
var at = 0
var mark: List<String> = []
let vars = Arr.init(24, fn(i) V(i))
let unis = Arr.init(6, fn(i) U(i))
fn judge() {
  let c: Const = @cast(@ptr(at)); mark = Kernel.log
  match attempt(fn() match c.ck {
    KAxiom => ignore(Kernel.axiom("changed", c.cty))
    KDef => ignore(Kernel.define("changed", c.cty, unwrap(c.cdef, "nothing"), false))
    KThm => ignore(Kernel.define("changed", c.cty, unwrap(c.cdef, "nothing"), true))
    KInd(i) => ignore(Kernel.inductive("changed", c.cty, i.np, fn(me) List.mapi(i.cons, fn(j, k)
      ("changed." ++ Str.of_int(j), map_tm(k.cty, 0, fn(t, _) match t {
        C(d) if same(d, c) => Some(C(me)), _ => None
      }))
    )))
    _ => fail("nothing that can be judged")
  }) { Ok(_) => Boot.log("yes"), Err(e) => Boot.log("no: " ++ e) }
}
fn forget() { Kernel.rollback(mark) }
`;
let c, m, S, list, e, cell, pool;
const heard = [],
  call = (k, a, s, ms) => c.happen({ k, a, s: enc(s) }, ms),
  wake = () => {
    c = new Cosmos({
      sys(n, v) {
        const a = Number(BigInt.asUintN(32, BigInt(v)));
        if (n === 1) heard.push(dec.decode(c.m.u8.slice(a + 8, a + 8 + c.m.u32[(a >> 2) + 1])));
      },
    });
    c.load(image.slice());
    c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
    m = c.m;
    c.happen({ k: 16, a: [900, 600, 256] });
    call(1, [5, ASKED.length], 'Asked' + ASKED);
    if (heard.length) throw new Error(heard.join());
    const odd = fs.readFileSync(root + 'tests/second.warp', 'utf8');
    call(30, [8, enc(odd).length], 'warp/odd' + odd);
    if (!/^warp odd: \d+ accepted$/.test(heard.join()))
      say(false, `what is unusual, but right, is refused by the first kernel: ${heard.join(' | ')}`);
    heard.length = 0;
    S = new Second(m);
    e = S.eyes;
    list = S.read();
  };
wake();

// ---- the library
const t0 = performance.now();
let slow = 0;
for (const h of list) {
  const t = performance.now();
  try {
    S.admit(h);
  } catch (e) {
    say(false, `${h.kind} ${h.name}: ${e instanceof Refusal || e instanceof TooLong ? e.message : e.stack}`);
  }
  slow = Math.max(slow, performance.now() - t);
}
const count = k => list.filter(h => h.kind === k && h.ok).length;
say(
  list.every(h => h.ok) && count('theorem') > 230,
  `the second kernel accepts all of it: ${count('definition')} definitions, ${count('theorem')} theorems, ${count('type')} types with ${count('constructor')} constructors; ${S.size.toLocaleString('en')} terms in ${(performance.now() - t0).toFixed(0)} ms, the longest ${slow.toFixed(0)} ms`,
);
{
  const other = list.filter(h => h.kind !== 'axiom' && [...h.leans].sort().join() !== h.said.slice().sort().join());
  say(!other.length, `and on which axioms something leans, both say the same ${other.map(h => h.name).slice(0, 5)}`);
}

// ---- changed
const FIELDS = { 3: [1, 2], 4: [1, 2], 5: [0, 1], 6: [1, 2, 3] }, // where a term has other terms in it
  put = (o, i, to) => {
    m.u32[(o + 8 + 8 * i) >> 2] = to;
    m.cards[(o + 8 + 8 * i) >> 12] = 1;
  };
// all terms of a constant, each with how deep it lies
const inner = h => {
  const seen = new Map(),
    go = (o, d) => {
      if (seen.has(o)) return;
      seen.set(o, d);
      const k = m.u8[o];
      for (const i of FIELDS[k] || []) go(e.p(o, i), d + ((k === 3 || k === 4) && i === 2) + (k === 6 && i === 3));
    };
  go(e.p(h.at, S.part.cty), 0);
  if (S.thing(h.at, S.part.cdef)) go(e.p(e.p(h.at, S.part.cdef), 0), 0);
  return seen;
};
const owners = new Map(), // how many constants a term belongs to
  own = new Map(), // of every constant that can be judged the terms that can be changed: those which are its alone
  consts = new Map(); // of every constant some place where it is mentioned
const survey = () => {
  for (const h of list)
    for (const o of (h.inner = inner(h)).keys()) {
      owners.set(o, (owners.get(o) || 0) + 1);
      if (m.u8[o] === 7) consts.set(e.p(o, 0), o);
    }
  for (const h of list) {
    if (h.kind === 'constructor' || h.kind === 'recursor') continue;
    const places = [];
    for (const g of h.kind === 'type' ? [h, ...h.cons] : [h])
      for (const [o, d] of g.inner)
        if (owners.get(o) === 1 && FIELDS[m.u8[o]]) for (const i of FIELDS[m.u8[o]]) places.push([o, i, d, g]);
    if (places.length) own.set(h, places);
  }
  cell = e.cell('Asked', 'at');
  pool = { vars: e.global('Asked', 'vars'), unis: e.global('Asked', 'unis') };
};
survey();
// constants whose types look alike: one of them put for another may well be right
const alike = new Map();
{
  const text = t =>
    t.k === 6
      ? t.c.name
      : `${t.k}${t.k === 0 || t.k === 1 ? t.i : `(${text(t.a)},${text(t.b)}${t.c ? ',' + text(t.c) : ''})`}`;
  for (const h of list) {
    const s = text(h.y);
    if (!alike.has(s)) alike.set(s, []);
    alike.get(s).push(h);
    h.text = s;
  }
}
const v = i => e.p(pool.vars, Math.max(0, Math.min(23, i))),
  change = h => {
    const [o, i, d, g] = any(own.get(h)),
      was = e.p(o, i),
      k = m.u8[was],
      dice = r.below(100);
    let to = 0;
    if (k === 0 && dice < 70) to = v(e.n(was, 0) + any([-1, 1, 1, 2, -2]));
    else if (k === 2 && dice < 80) to = e.p(pool.unis, Math.max(0, Math.min(5, e.n(was, 0) + any([-1, 1, 1]))));
    else if (k === 7 && dice < 80) {
      const q = S.heads.get(e.p(was, 0));
      to = consts.get(any(dice < 60 && q ? alike.get(q.text) : list).at) || 0;
    } else if (k === 5 && dice < 40)
      to = e.p(was, r.below(2)); // without its argument, or only that
    else if (dice < 60) to = any([...g.inner.keys()]);
    else if (dice < 80) to = v(r.below(d + 2));
    else to = e.p(o, any(FIELDS[m.u8[o]]));
    return to && to !== was && !within(to, o) ? { o, i, was, to, g } : null;
  },
  // does o lie in t? A term that contains itself is none
  within = (t, o, seen = new Set()) => {
    if (t === o) return true;
    if (seen.has(t)) return false;
    seen.add(t);
    return (FIELDS[m.u8[t]] || []).some(i => within(e.p(t, i), o, seen));
  },
  // a term in short words
  short = (o, d = 4) => {
    const k = m.u8[o],
      f = (i, n = d - 1) => (d ? short(e.p(o, i), n) : '...');
    return k === 0
      ? `#${e.n(o, 0)}`
      : k === 2
        ? `U${e.n(o, 0)}`
        : k === 3
          ? `(${f(1)} -> ${f(2)})`
          : k === 4
            ? `(fun ${f(1)} => ${f(2)})`
            : k === 5
              ? `(${f(0, d)} ${f(1)})`
              : k === 6
                ? `(let ${f(2)} in ${f(3)})`
                : e.str(e.p(e.p(o, 0), S.part.cn));
  };
// what the second kernel says to the same
const second = (h, yes) => {
  const T = S.terms,
    H = S.heads,
    fresh = (g, kind = g.kind) => Object.assign(new g.constructor('changed', kind), { at: g.at });
  S.terms = new Map();
  S.heads = new Map(H);
  try {
    const g = fresh(h);
    if (h.kind === 'type') S.heads.set(h.at, g);
    S.fill(g);
    if (h.kind !== 'type') S.admit(g);
    else {
      g.cons = h.cons.map(q => fresh(q));
      for (const q of g.cons) S.fill(q);
      S.admit(Object.assign(fresh(h, 'axiom'), { y: g.y, fill: 0 })); // (so that there is a limit for this one, too)
      const Y = S.family(g);
      if (yes) {
        // the first one has made a recursor for it. It has to be the same as the one made here
        const known = new Map(e.dict(e.global('Kernel', 'known'))),
          rec = known.get('changed.rec');
        S.terms = new Map();
        S.heads.set(known.get('changed'), g);
        g.cons.forEach((q, j) => S.heads.set(known.get('changed.' + j), q));
        g.rec = Object.assign(new g.constructor('changed.rec', 'recursor'), {
          at: rec,
          y: S.term(e.p(rec, S.part.cty)),
        });
        S.join(g, Y);
      }
    }
    return ['yes', ''];
  } catch (x) {
    if (x instanceof TooLong || x instanceof RangeError) return ['tired', x.message];
    if (!(x instanceof Refusal)) throw x;
    return ['no', x.message];
  } finally {
    S.terms = T;
    S.heads = H;
  }
};

const seen = { yes: 0, no: 0, tired: 0 },
  kinds = {},
  hs = [...own.keys()],
  types = hs.filter(h => h.kind === 'type'),
  reasons = new Map();
let done = 0,
  apart = 0;
for (let n = 0; done < many && n < 20 * many; n++) {
  const h = r.below(4) ? any(hs) : any(types),
    q = change(h);
  if (!q) continue;
  put(q.o, q.i, q.to);
  m.u32[cell >> 2] = h.at;
  m.u32[(cell >> 2) + 1] = 0;
  heard.length = 0;
  const over = call(4, [11], 'Asked.judge', 20000);
  if (!over) {
    // (nobody knows how long it would take; it is not worth waiting for)
    say(false, `the first kernel does not come to an end with a changed ${h.name}`);
    break;
  }
  const one = heard.pop() || 'nothing',
    first = one.startsWith('yes') ? 'yes' : 'no',
    [two, why] = second(h, first === 'yes');
  call(4, [12], 'Asked.forget');
  put(q.o, q.i, q.was);
  done++;
  seen[two === 'tired' ? 'tired' : first]++;
  kinds[h.kind] = (kinds[h.kind] || 0) + 1;
  if (two === 'no')
    reasons.set(why.replace(/changed(\.\d+)?/g, 'it'), (reasons.get(why.replace(/changed(\.\d+)?/g, 'it')) || 0) + 1);
  if (two === 'tired')
    console.log(
      `      the second gives up a changed ${h.name}: ${why}; the first says "${one.slice(0, 90)}"; ${short(q.was)} was replaced by ${short(q.to)}`,
    );
  if (two !== 'tired' && two !== first && apart++ < 12)
    say(
      false,
      `they do not agree about a changed ${h.name} (${h.kind}): the first says "${one.slice(0, 160)}", the second "${two} ${why}"`,
    );
}
say(
  !apart && done === many && seen.yes > many / 60 && seen.no > many / 2 && seen.tired < many / 50,
  `${done.toLocaleString('en')} changes (${Object.entries(kinds)
    .map(([k, n]) => `${n} in a ${k}`)
    .join(
      ', ',
    )}): both refuse ${seen.no.toLocaleString('en')}, both accept ${seen.yes}, and ${apart} times they do not agree${seen.tired ? `; ${seen.tired} times the second gave up` : ''}`,
);
console.log(
  '      why the second refuses: '
    + [...reasons]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([s, n]) => `${s} (${n})`)
      .join('; '),
);
// and in the end everything is as it was. A type whose recursor is another one is refused as a whole
{
  const again = new Second(m);
  let right = 0;
  for (const h of again.read()) {
    again.admit(h);
    right++;
  }
  say(right === list.length, `and what was changed is as it was: all ${right} are accepted`);
  const other = new Second(m),
    all = other.read(),
    [or, and] = ['Or', 'And'].map(n => all.find(h => h.name === n));
  or.rec = Object.assign(new or.constructor('Or.rec', 'recursor'), { y: and.rec.y });
  let said = '';
  for (const h of all) {
    try {
      other.admit(h);
    } catch (e) {
      said ||= `${h.name}: ${e.message}`;
    }
    if (h.name === 'Or') break;
  }
  say(
    !or.ok && or.cons.every(c => !c.ok) && !or.rec.ok && /another one/.test(said),
    `with the recursor of And, Or is refused, and its constructors with it (${said})`,
  );
}
process.exit(bad ? 1 : 0);
