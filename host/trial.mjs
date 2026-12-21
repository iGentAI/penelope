// The trial. What is said in here about exactness need not be believed: the visitor's own machine can try it. That is done in the twin,
// a second universe, so that nothing in the first one is disturbed; only the last trial takes him down to the light. All of them go on a
// little in every picture.
import { step } from './interp.mjs';
import { SCREEN, NAME } from './isa.mjs';
import { HAND } from './cosmos.mjs';
import { Second, Refusal, TooLong } from './second.mjs';
import { weavePick, OPS } from '../loom/micro.mjs';
import { prove, SPEC, PARTLY } from '../loom/formulas.mjs';

const enc = new TextEncoder(),
  dec = new TextDecoder(),
  N = x => x.toLocaleString('en');
const C = {
  ink: '#e9e2d3',
  soft: '#a9a192',
  faint: '#6c6860',
  gold: '#e5b34f',
  madder: '#e27d60',
  indigo: '#86a9e6',
  line: 'rgba(233,226,211,.16)',
  verd: '#8fc7ae',
};

// Memory in words: everything below the screen, everything above it. Of the screen itself only what can be seen counts.
const PARTS = [
  [0, SCREEN >> 2],
  [0x2800000 >> 2, 0x10000000 >> 2],
];
export const BYTES = PARTS.reduce((n, [a, z]) => n + 4 * (z - a), 0);
function* stretches(w, h) {
  yield* PARTS;
  for (let y = 0; y < h; y++) {
    const a = (SCREEN >> 2) + 4096 * y;
    yield [a, a + w];
  }
}
// the first place in which two memories differ, or -1
export function differ(p, q, w, h) {
  const a = p.u32,
    b = q.u32;
  for (const [from, to] of stretches(w, h)) for (let i = from; i < to; i++) if (a[i] !== b[i]) return 4 * i;
  return -1;
}
// a memory as a few numbers, together with where its machine stands
export function digest(m, w, h) {
  const u = m.u32;
  let a = 0x811c9dc5,
    b = 7;
  for (const [from, to] of stretches(w, h))
    for (let i = from; i < to; i++) {
      a = Math.imul(a ^ u[i], 0x01000193);
      b = Math.imul(b + u[i], 0x9e3779b1) ^ (a >>> 15);
    }
  return [a >>> 0, b >>> 0, m.pc, m.fp, m.T].join();
}

// What is compiled in the twin, to have it do all its proofs again, and to hear which of its programs bring tests with them.
const ASKED = `fn begin() {
  let p = Vec.get(Warp.shelf, 0)
  Warp.update(p, "theorem once_more (p : Prop) (h : p) : p := h\\n\\n" ++ p.text)
}
fn next() {
  for i in 0..Vec.size(Warp.shelf) {
    let p = Vec.get(Warp.shelf, i)
    if !List.is_empty(p.todo) {
      Warp.read_all(p); let n = Arr.make(4, 0)
      for d in p.done { for x in d.notes { n[x.kind] = n[x.kind] + 1 } }
      Boot.log(Str.join(["PAGE", p.pname, Str.of_int(n[1]), Str.of_int(n[3]), Str.of_int(n[2])], " "))
      return ()
    }
  }
}
fn all() {
  Boot.log("PAGES " ++ Str.of_int(Vec.size(Warp.shelf)))
  for n in Dict.keys(Boot.world.mods) {
    match Dict.get(Boot.world.mods, n) {
      Some(m) => if !List.is_empty(m.tests) { Boot.log("MODULE " ++ n) }
      None => ()
    }
  }
}
`;

export class Trial {
  constructor(app) {
    this.app = app;
    this.open = false;
    this.top = 0;
    this.max = 0;
    this.job = null;
    this.wanted = null; // the part that somebody has asked for by its name
    this.queue = [];
    this.items = [
      {
        name: 'again',
        title: 'Your visit, once more',
        twin: true,
        make: () => this.again(),
        words: () =>
          `A second universe begins at the beginning and lives through all that has happened here, ${N(app.cosmos.at)} moments. Then both are compared, byte by byte.`,
      },
      {
        name: 'slowly',
        title: 'One moment, step by step',
        twin: true,
        make: () => this.slowly(),
        words: () =>
          'The quick machine turns programs into code for your processor. Here one of your moments is done again by a plain interpreter, one instruction after the other. It has to leave the same behind.',
      },
      {
        name: 'proofs',
        title: 'All proofs, from the first line',
        twin: true,
        make: () => this.proofs(),
        words: () => 'The kernel goes through the whole library again.',
      },
      {
        name: 'second',
        title: 'All proofs, by another kernel',
        twin: false,
        alone: true, // it needs no second universe
        make: () => this.second(),
        words: () =>
          'And if the kernel itself is wrong? Here is another one, outside, in another language. It shares nothing with the first but the rules. It reads the finished proofs out of memory, yours as well, and checks them from the beginning.',
      },
      {
        name: 'programs',
        title: 'All programs',
        twin: true,
        make: () => this.programs(),
        words: () => 'The programs in here bring their tests with them. All of them are made once more.',
      },
      {
        name: 'letters',
        title: 'The Loom, for all numbers at once',
        twin: false,
        alone: true,
        make: () => this.letters(),
        words: () =>
          'Two words can be chosen in 340 million million million million million million ways, and nobody can try them all. But the gates of the Loom do not mind what they are given. Here they get letters instead of numbers, and what comes out are formulas. If these are the right ones, it is right for every number.',
      },
      {
        name: 'light',
        title: 'By light, there and back',
        twin: false,
        make: () => this.light(),
        words: () =>
          'You are taken down to the light. It does one instruction out of your last moments, with mirrors and vanes. Then it is turned round, and takes that back, and the one before as well, which it has not done itself: there it has nothing to go by but the row in the Cloth. Each time it is compared what is left.',
      },
    ];
  }
  item(name) {
    return this.items.find(q => q.name === name);
  }
  show() {
    this.app.why.close();
    this.app.inside.close();
    this.app.hud.note = null;
    this.open = true;
    this.top = 0;
    this.app.hud.dirty = true;
    this.tell('The trial. Enter begins it, Escape leaves it.');
  }
  close() {
    this.stop();
    this.open = false;
    this.app.hud.dirty = true;
  }
  // whatever is going on is given up; the twin forgets it
  stop() {
    this.queue = [];
    const J = this.job;
    if (!J) return;
    if (J.item.state === 'on') J.item.state = '';
    this.finish(J);
  }
  // however a trial ends: the twin is let go, and if the universe itself was led somewhere, it is led back
  finish(J) {
    this.job = null;
    if (J.item.twin) this.release();
    if (J.back) J.back();
    this.app.hud.dirty = true;
  }
  release() {
    const P = this.app.past,
      t = P.twin;
    P.searching = false;
    if (!t) return;
    t.m.sys = () => {};
    t.running = t.running || {};
    P.leave();
    P.kept = null;
  }
  all() {
    this.stop();
    for (const q of this.items) {
      q.state = '';
      q.said = '';
    }
    this.queue = this.items.slice();
    this.app.hud.dirty = true;
  }
  one(q) {
    this.stop();
    q.state = '';
    q.said = '';
    this.queue = [q];
    this.app.hud.dirty = true;
  }
  tell(s) {
    if (this.app.news) this.app.news.textContent = s;
  }
  // a little in every picture, while the present goes on
  work(ms = 13) {
    const app = this.app;
    if (!this.job) {
      const q = this.queue.shift();
      if (!q) return;
      if (app.cosmos.running || app.replay) {
        this.queue.unshift(q);
        return;
      }
      if (!q.alone && !app.past.ready()) {
        q.state = '';
        q.said = app.past.noRoom;
        app.hud.dirty = true;
        return;
      }
      q.state = 'on';
      q.part = 0;
      q.began = performance.now();
      this.job = { item: q, run: q.make() };
      app.past.searching = q.twin;
      app.hud.dirty = true;
      return; // (so that it can be seen that it has begun)
    }
    const J = this.job,
      q = J.item,
      end = performance.now() + ms;
    let r;
    try {
      do r = J.run.next();
      while (!r.done && !r.value?.wait && performance.now() < end);
    } catch (e) {
      console.error('in a trial:', e.stack || e.message);
      r = { done: true, value: { ok: false, said: `It could not be tried: ${e.message}.` } };
    }
    app.hud.dirty = true;
    if (this.job !== J) return;
    if (!r.done) {
      if (r.value?.part !== undefined) q.part = r.value.part;
      return;
    }
    this.finish(J);
    const s = r.value;
    if (!s) {
      q.state = '';
      this.queue = [];
      return;
    } // it was given up
    q.state = s.ok ? 'good' : 'bad';
    q.said = s.said;
    this.tell(`${q.title}. ${s.said}`);
  }
  seconds(q) {
    return ((performance.now() - q.began) / 1000).toFixed(1);
  }
  get size() {
    const L = this.app.lens;
    return [L.sw, L.sh];
  }

  // ---- 1. the whole visit, from the beginning
  *again() {
    const { app } = this,
      c = app.cosmos,
      P = app.past,
      b = c.cur,
      q = this.item('again'),
      t = P.open();
    P.leave();
    t.restore(b, -1);
    const T0 = t.m.T;
    for (;;) {
      // the present may go on while the twin runs after it
      if (c.cur !== b || c.at < t.at)
        return { ok: false, said: 'Time has been turned back meanwhile. Try it once more.' };
      if (t.at === c.at) {
        if (!c.running) break;
        yield { wait: true };
        continue;
      }
      const e = b.events[t.at];
      t.begin(e);
      t.running = e;
      while (!t.resume(9)) yield { part: (t.m.T - T0) / Math.max(1, c.m.T - T0) };
      yield { part: (t.m.T - T0) / Math.max(1, c.m.T - T0) };
    }
    const [w, h] = this.size,
      a = differ(c.m, t.m, w, h),
      n = c.at;
    if (a >= 0 || t.m.T !== c.m.T)
      return {
        ok: false,
        said:
          a >= 0
            ? `After ${N(n)} moments they differ, first of all at 0x${a.toString(16)}.`
            : `They have come to different picks: ${N(c.m.T)} and ${N(t.m.T)}.`,
      };
    return {
      ok: true,
      said: `${N(n)} moments, ${N(t.m.T - T0)} picks, in ${this.seconds(q)} seconds. All ${N(BYTES)} bytes are the same, and so is the picture.`,
    };
  }

  // ---- 2. one moment by the plain interpreter
  *slowly() {
    const { app } = this,
      c = app.cosmos,
      P = app.past,
      b = c.cur,
      q = this.item('slowly'),
      [w, h] = this.size,
      size = i => b.events[i].T1 - b.events[i].T0;
    let k = -1;
    for (let i = c.at - 1; i >= Math.max(0, c.at - 400); i--) {
      const e = b.events[i];
      if (e.T1 === undefined || e.k === HAND || size(i) < 1000) continue;
      if (k < 0 || size(i) < size(k)) k = i;
      if (size(i) < 9e6) {
        k = i;
        break;
      }
    }
    if (k < 0) return { ok: false, said: 'Nothing has happened yet that could be done again.' };
    const t = P.open(),
      m = t.m,
      e = b.events[k],
      begin = () => {
        P.leave();
        t.seek(k, b);
        t.begin(e);
        t.running = e;
      };
    begin();
    yield {};
    let quick = 0;
    for (;;) {
      const s = performance.now(),
        halt = m.runLoose(4e6) === 'halt';
      quick += performance.now() - s;
      if (halt) break;
      yield {};
    }
    const want = digest(m, w, h);
    yield {};
    begin();
    yield {};
    const T0 = m.T;
    let on = true,
      steps = 0,
      slow = 0;
    while (on) {
      const s = performance.now();
      for (let i = 0; i < 6000 && on; i++) {
        on = step(m);
        steps++;
      }
      slow += performance.now() - s;
      yield { part: (m.T - T0) / size(k) };
    }
    const got = digest(m, w, h);
    if (got !== want) return { ok: false, said: `Moment ${N(k + 1)}: the interpreter has left something else behind.` };
    return {
      ok: true,
      said: `Moment ${N(k + 1)}: ${N(steps - 1)} instructions, one after the other, in ${(slow / 1000).toFixed(1)} seconds. The quick machine needed ${quick.toFixed(1)} thousandths of one. Memory, registers and the picture are the same.`,
    };
  }

  // ---- something happens in the twin that has never happened here
  *happens(e) {
    const t = this.app.past.twin;
    t.begin(e);
    t.running = e;
    while (!t.resume(9)) yield {};
    t.at = 0;
  }
  *fresh(heard) {
    const P = this.app.past,
      t = P.open();
    P.leave();
    t.restore(this.app.cosmos.cur, -1);
    t.m.sys = (n, v) => {
      if (n !== 1) return;
      const a = Number(BigInt.asUintN(32, BigInt(v))),
        m = t.m;
      heard.push(dec.decode(m.u8.slice(a + 8, a + 8 + m.u32[(a >> 2) + 1])));
    };
    yield {};
    yield* this.happens({ k: 16, a: [1280, 800, 256] });
    yield* this.happens({ k: 1, a: [5, ASKED.length], s: enc.encode('Asked' + ASKED) });
    yield* this.call('all');
    const wrong = heard.find(s => s.startsWith('error'));
    if (wrong) throw new Error(wrong);
  }
  *call(f) {
    const s = enc.encode('Asked.' + f);
    yield* this.happens({ k: 4, a: [s.length], s });
  }

  // ---- 3. the library
  *proofs() {
    const q = this.item('proofs'),
      heard = [];
    yield* this.fresh(heard);
    const pages = +heard.find(s => s.startsWith('PAGES')).split(' ')[1];
    heard.length = 0;
    yield* this.call('begin');
    let ok = 0,
      open = 0,
      no = 0,
      n = 0;
    while (n <= pages) {
      const l = heard.length;
      for (const _ of this.call('next')) yield { part: n / pages };
      if (heard.length === l) break;
      const [, , a, s, r] = heard[l].split(' ');
      if (r === undefined) throw new Error(heard[l]);
      ok += +a;
      open += +s;
      no += +r;
      n++;
      yield { part: n / pages };
    }
    if (n !== pages || no)
      return { ok: false, said: `${N(ok)} statements were accepted, and ${N(no)} refused, on ${n} of ${pages} pages.` };
    return {
      ok: true,
      said: `${N(ok)} definitions and theorems on ${pages} pages were accepted, none was refused, in ${this.seconds(q)} seconds. (${open} rungs of the ladder are still open. They are for you.)`,
    };
  }

  // ---- 4. the library once more, by a kernel that knows nothing of the first one. It is read as it is now, with all that a visitor has proved
  *second() {
    const q = this.item('second'),
      c = this.app.cosmos;
    while (c.running) yield { wait: true }; // (only between two moments memory is at rest)
    const S = new Second(c.m),
      list = S.read(),
      no = [];
    let n = 0;
    for (const h of list) {
      try {
        S.admit(h);
      } catch (e) {
        if (!(e instanceof Refusal || e instanceof TooLong || e instanceof RangeError)) throw e;
        no.push(`${h.name}: ${e instanceof RangeError ? 'it goes too deep' : e.message}`);
      }
      yield { part: ++n / list.length };
    }
    const of = k => list.filter(h => h.kind === k),
      usual = ['propext', 'funext'],
      open = of('theorem').filter(h => [...h.leans].some(a => !usual.includes(a))).length,
      other = list.find(h => h.kind !== 'axiom' && h.ok && [...h.leans].sort().join() !== h.said.sort().join());
    if (no.length)
      return {
        ok: false,
        said: `Of ${N(list.length)} it does not accept ${N(no.length)}, the first of them is ${no[0]}.`,
      };
    if (other) return { ok: false, said: `The two do not agree on what ${other.name} leans on.` };
    return {
      ok: true,
      said: `${N(of('theorem').length)} theorems and ${N(of('definition').length)} definitions, ${N(S.size)} terms, and the second kernel accepts all of them, in ${this.seconds(q)} seconds. For the ${of('type').length} kinds of things it has made the recursors itself, and they are the same. Both say that ${N(of('theorem').length - open)} theorems rest on no other axioms than propext and funext, and that ${N(open)} are still open.`,
    };
  }

  // ---- 5. the tests of all modules
  *programs() {
    const q = this.item('programs'),
      heard = [];
    yield* this.fresh(heard);
    const mods = heard.filter(s => s.startsWith('MODULE ')).map(s => s.slice(7));
    heard.length = 0;
    let i = 0;
    for (const n of mods) {
      for (const _ of this.happens({ k: 3, a: [n.length], s: enc.encode(n) })) yield { part: i / mods.length };
      i++;
      yield { part: i / mods.length };
    }
    const good = heard.filter(s => /^ok /.test(s)).length,
      bad = heard.filter(s => /^(FAIL|error)/.test(s));
    if (bad.length || !good)
      return { ok: false, said: `${good} passed, ${bad.length} did not: ${bad.slice(0, 2).join('; ')}` };
    return {
      ok: true,
      said: `${good} tests in ${mods.length} modules, and all of them passed, in ${this.seconds(q)} seconds.`,
    };
  }

  // ---- 6. the gates of the Loom, with letters
  *letters() {
    const q = this.item('letters'),
      dice = { below: n => Math.floor(Math.random() * n) },
      names = Object.keys(OPS).filter(n => SPEC[n]),
      large = new Set(), // for these there was not enough room; then nothing is said about them
      judged = f => names.filter(n => f(n) && !large.has(n)).length,
      u = this.loom || (this.loom = weavePick());
    let cases = 0,
      gates = 0,
      letters = 0;
    for (const [i, name] of names.entries()) {
      const partly = PARTLY.includes(name),
        n = partly ? 2 : 4;
      for (let k = 0; k < n; k++) {
        const g = prove(u, name, dice, partly ? dice.below(6) : k);
        let r;
        while (!(r = g.next()).done) yield { part: (i + k / n) / names.length };
        const v = r.value;
        if (v.large) {
          large.add(name);
          break;
        }
        if (!v.ok) return { ok: false, said: `${name} is not what it should be: ${v.why}.` };
        cases++;
        gates += v.gates;
        letters = Math.max(letters, v.letters);
        yield { part: (i + (k + 1) / n) / names.length };
      }
    }
    const whole = judged(n => !PARTLY.includes(n)),
      room = large.size
        ? ` For ${[...large].join(', ')} the pictures of the formulas grew too large for this machine, and nothing can be said.`
        : '';
    if (!whole) return { ok: false, said: 'The pictures of the formulas are too large for this machine.' };
    return {
      ok: true,
      said: `In ${whole} instructions everything in the operands was a letter, up to ${N(letters)} at once, and what the Loom makes of them is what it should be. So they are right for all numbers. In ${judged(n => PARTLY.includes(n))} more, among them products, quotients and sums of fractions, some of it had to be a number. ${N(cases)} cases and ${N(gates)} gates, in ${this.seconds(q)} seconds. (Only the square root cannot be done like this. Where things lie, and the small numbers that stand in an instruction itself, came from the dice.)${room}`,
    };
  }

  // ---- 7. the light
  *light() {
    const { app } = this,
      c = app.cosmos,
      L = app.lens,
      b = c.cur,
      n = c.at,
      live = app.live;
    if (!L.gl) return { ok: false, said: 'For this one needs WebGL 2, which this browser does not offer.' };
    const from = Math.max(0, n - 12),
      ks = [];
    for (let i = from; i < n; i++) if (b.events[i].T1 - b.events[i].T0 > 1000) ks.push(i);
    if (!ks.length) return { ok: false, said: 'Nothing has happened yet that could be done again.' };
    const k = ks[Math.floor(Math.random() * ks.length)],
      e = b.events[k],
      T = e.T0 + 3 + Math.floor(Math.random() * (e.T1 - e.T0 - 20)),
      M = L.matter,
      done = [];
    // back to where one was, unless somebody has gone elsewhere since
    this.job.back = () => {
      M.follow = false;
      if (c.cur === b && c.running === e && !app.live)
        app.look(n, b, () => {
          if (live) app.alive();
        });
    };
    app.toLight(k, T);
    while (L.goal) yield { wait: true };
    if (L.atHome()) return null;
    for (const turn of [false, true, false]) {
      if (turn) M.turn();
      M.verdict = null;
      M.toEnd();
      while (M.rush && !L.atHome()) yield { wait: true, part: M.part };
      if (L.atHome()) return null;
      const V = M.verdict,
        until = performance.now() + (done.length === 2 ? 3500 : 1700);
      done.push(V);
      if (!V || !V.ok) break;
      while (performance.now() < until && !L.atHome()) yield { wait: true };
      if (L.atHome()) return null;
    }
    L.flyHome(1800);
    while (L.goal) yield { wait: true };
    const V = done[done.length - 1],
      [A, , B] = done;
    if (!V) return { ok: false, said: `The light has not come to an end: ${M.err || M.edge || 'nobody knows why'}.` };
    if (!V.ok)
      return {
        ok: false,
        said: `Pick ${N(V.T)}, ${V.op}, ${V.back ? 'undone' : 'done'} by light: ${V.bad} bits of the row are wrong, registers ${V.regs ? 'right' : 'not'}, memory ${V.memory ? 'right' : 'not'}.`,
      };
    return {
      ok: true,
      said: `Pick ${N(A.T)} of this universe, ${A.op}, was done by light, and taken back by the same light. So was pick ${N(B.T)}, ${B.op}, which it had never seen. ${N(B.met)} encounters in all, and each time the Cloth, the registers and memory were what they had to be.`,
    };
  }

  // ---- the panel
  layout(k, W) {
    const w = Math.min(500 * k, W * 0.94);
    return { x: W - w, w };
  }
  draw(hud, x, k, W, H) {
    if (!this.open || !this.app.lens.atHome()) return;
    const { x: X, w } = this.layout(k, W),
      L = X + 20 * k,
      R = X + w - 20 * k;
    let y = 32 * k - this.top;
    x.save();
    x.fillStyle = 'rgb(14,16,23)';
    x.fillRect(X, 0, w, H);
    x.fillStyle = C.line;
    x.fillRect(X, 0, k, H);
    hud.zone(X, 0, w, H, null);
    x.beginPath();
    x.rect(X, 0, w, H);
    x.clip();
    const say = (s, size, col, dx = 0, face = 'text') => {
      for (const l of hud.lines(s, size * k, R - L - dx * k, face)) {
        hud.text(l, L + dx * k, y, size * k, col, face);
        y += size * 1.42 * k;
      }
    };
    const link = (s, px, size, col, f) => {
      const tw = hud.width(s, size * k);
      hud.text(s, px, y, size * k, col);
      if (y > 0 && y < H) hud.zone(px - 4 * k, y - size * 1.1 * k, tw + 8 * k, size * 1.6 * k, f);
      return px + tw;
    };
    link('close', R - hud.width('close', 13.5 * k), 13.5, C.madder, () => this.close());
    hud.text('Doubt it', L, y, 25 * k, C.ink, 'light');
    y += 28 * k;
    say(
      'What is said in here about exactness you need not believe. Your own machine can try it, now. It does so in a second universe beside this one, and you can go on with what you are doing.',
      14,
      C.soft,
    );
    y += 8 * k;
    const busy = !!this.job || this.queue.length > 0;
    {
      const s = busy ? 'stop' : 'try all of it',
        tw = hud.width(s, 14 * k) + 24 * k;
      x.fillStyle = busy ? 'rgba(233,226,211,.1)' : '#a03c26';
      x.fillRect(L, y - 4 * k, tw, 27 * k);
      hud.text(s, L + 12 * k, y + 14 * k, 14 * k, C.ink);
      hud.zone(L, y - 4 * k, tw, 27 * k, () => (busy ? this.stop() : this.all()));
      y += 52 * k;
    }
    for (const q of this.items) {
      const on = q.state === 'on',
        waits = this.queue.includes(q),
        col = q.state === 'good' ? C.verd : q.state === 'bad' ? C.madder : on ? C.gold : C.faint;
      if (this.wanted === q) {
        // somebody has asked for this one: he shall see it
        this.wanted = null;
        if (y > H * 0.5) {
          this.top += y - 90 * k;
          hud.dirty = true;
        }
      }
      hud.text(q.state === 'good' ? '✓' : q.state === 'bad' ? '✗' : on ? '…' : '·', L, y, 16 * k, col, 'bold');
      if (on || waits || busy) hud.text(q.title, L + 22 * k, y, 16.5 * k, on ? C.gold : C.ink);
      else link(q.title, L + 22 * k, 16.5, C.indigo, () => this.one(q));
      y += 21 * k;
      say(q.words(), 13, C.soft, 22);
      if (on) {
        y -= 2 * k;
        x.fillStyle = C.line;
        x.fillRect(L + 22 * k, y, R - L - 22 * k, 3 * k);
        x.fillStyle = C.gold;
        x.fillRect(L + 22 * k, y, (R - L - 22 * k) * Math.min(1, q.part || 0), 3 * k);
        y += 18 * k;
      }
      if (q.said) {
        y += 2 * k;
        say(q.said, 13.5, col, 22);
      }
      y += 17 * k;
    }
    if (this.items.every(q => q.state === 'good'))
      say(
        'That is no proof that there is no error in here. But now it is your machine that says so, and no longer only I.',
        14,
        C.ink,
      );
    else say('What is proved, and what has only been tested, is told at the end of the book.', 13, C.faint);
    this.max = Math.max(0, y + this.top - H + 24 * k);
    if (this.top > this.max) {
      this.top = this.max;
      hud.dirty = true;
    }
    x.restore();
  }
  wheel(px, d, k, W) {
    if (!this.open || px < this.layout(k, W).x) return false;
    this.top = Math.max(0, Math.min(this.max, this.top + d));
    this.app.hud.dirty = true;
    return true;
  }
}
