// Keeping threads. A universe in which nothing is lost needs little to be remembered by: what came into it from outside, in order.
// Everything else can be woven again, pick for pick. A kept thread also holds the pages of memory that differ from the beginning, so
// that a long one can be taken up at its end at once; the way there is woven again only when somebody goes back.
const te = new TextEncoder(),
  td = new TextDecoder(),
  HEAD = 'a thread of Penelope\n';
const FORMAT = 3; // 1 and 2 had one event after the other. A thread fits only the universe it was begun in, so there is no need to read those
class Out {
  constructor() {
    this.b = new Uint8Array(256);
    this.n = 0;
  }
  room(k) {
    if (this.n + k > this.b.length) {
      const c = new Uint8Array(Math.max(2 * this.b.length, this.n + k));
      c.set(this.b);
      this.b = c;
    }
  }
  u(v) {
    this.room(10);
    while (v >= 128) {
      this.b[this.n++] = (v % 128) | 128;
      v = Math.floor(v / 128);
    }
    this.b[this.n++] = v;
  }
  s(v) {
    v = Math.round(v);
    this.u(v < 0 ? -2 * v - 1 : 2 * v);
  }
  bytes(x) {
    this.room(x.length);
    this.b.set(x, this.n);
    this.n += x.length;
  }
  done() {
    return this.b.slice(0, this.n);
  }
}
class In {
  constructor(b) {
    this.b = b;
    this.i = 0;
  }
  u() {
    let v = 0,
      m = 1;
    for (;;) {
      const c = this.b[this.i++];
      if (c === undefined) throw new Error('it is torn');
      v += (c & 127) * m;
      if (c < 128) return v;
      m *= 128;
    }
  }
  s() {
    const v = this.u();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
  bytes(n) {
    if (this.i + n > this.b.length) throw new Error('it is torn');
    const x = this.b.slice(this.i, this.i + n);
    this.i += n;
    return x;
  }
}
const through = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const sum = b => {
  let a = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) a = Math.imul(a ^ b[i], 0x01000193);
  return (a >>> 0).toString(36);
};
// a name for the beginning from which threads start: made from every word of the packed universe
export const stampFor = image => {
  const w = new Uint32Array(image.buffer, image.byteOffset, image.length >> 2);
  let a = 0x811c9dc5,
    b = 7;
  for (let i = 0; i < w.length; i++) {
    a = Math.imul(a ^ w[i], 0x01000193);
    b = (Math.imul(b ^ (w[i] >>> 7), 0x5bd1e995) + (b >>> 13)) | 0;
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
};

// ---- events as bytes
// What is alike lies together: all kinds, all ways of the pointer, all times ... Then most of it says "as before", and shrinks to almost nothing.
const PARTS = ['kind', 'count', 'x', 'y', 'rest', 'step', 'clock', 'cost', 'size', 'text', 'when', 'took', 'flag'],
  points = k => k >= 18 && k <= 21,
  MOST = 0x3fffff; // the longest text an event can bring
// to which part number j of an event goes, and what it is counted from: P holds what was there before
const field = (k, j) =>
    points(k) && j < 2 ? (j ? 'y' : 'x') : k === 22 && j < 3 ? ['step', 'clock', 'cost'][j] : 'rest',
  from = (P, f) => (f === 'x' || f === 'y' || f === 'step' ? P[f] : f === 'clock' ? P.w : 0);
function write(o, lists, timed) {
  const S = {},
    P = { x: 0, y: 0, step: 0, w: 0 };
  for (const p of PARTS) S[p] = new Out();
  let i = 0,
    last = 0;
  for (const l of lists)
    for (const e of l) {
      const a = e.a || [],
        t = e.w || P.w;
      let n = a.length;
      while (n && !a[n - 1]) n--;
      S.kind.u(e.k);
      S.count.u(n);
      S.when.s(t - P.w);
      P.w = t;
      for (let j = 0; j < n; j++) {
        const f = field(e.k, j),
          v = Math.round(a[j]);
        S[f].s(v - from(P, f));
        if (f in P) P[f] = v;
      }
      S.size.u(e.s ? e.s.length + 1 : 0);
      if (e.s) S.text.bytes(e.s);
      if (timed) S.took.u(e.T1 === undefined ? 0 : e.T1 - e.T0 + 1);
      if (e.flag) {
        const f = te.encode(e.flag);
        S.flag.u(i - last + 1);
        S.flag.u(f.length);
        S.flag.bytes(f);
        last = i;
      }
      i++;
    }
  S.flag.u(0);
  for (const p of PARTS) {
    o.u(S[p].n);
    o.bytes(S[p].done());
  }
}
function read(i, counts, timed) {
  const S = {},
    P = { x: 0, y: 0, step: 0, w: 0 },
    all = [];
  for (const p of PARTS) S[p] = new In(i.bytes(i.u()));
  const lists = counts.map(m => {
    const l = [];
    for (let q = 0; q < m; q++) {
      const e = { k: S.kind.u(), a: [], s: null },
        n = S.count.u();
      if (n > 8) throw new Error('it is torn');
      P.w += S.when.s();
      e.w = P.w;
      for (let j = 0; j < n; j++) {
        const f = field(e.k, j),
          v = S[f].s() + from(P, f);
        if (f in P) P[f] = v;
        e.a.push(v);
      }
      const z = S.size.u();
      if (z > MOST) throw new Error('a text in it is too long');
      if (z) e.s = S.text.bytes(z - 1);
      const t = timed ? S.took.u() : 0;
      if (t) e.took = t - 1;
      if (e.k === 40 && !(e.a[0] >= 0 && e.a[0] < 0x10000000 && (e.a[1] || 0) < 8))
        throw new Error('a hand in it reaches beyond the end of memory');
      l.push(e);
      all.push(e);
    }
    return l;
  });
  for (let at = 0, d; (d = S.flag.u());) {
    at += d - 1;
    const f = td.decode(S.flag.bytes(S.flag.u()));
    if (all[at]) all[at].flag = f;
  }
  return lists;
}

// the threads of a cosmos as bytes. Which beginning they start from is told by `stamp`. timed: with the number of picks every moment has taken
export async function pack(c, stamp, timed = true) {
  const o = new Out(),
    own = c.branches.map(b => (b.parent ? b.fork : 0)),
    lens = c.branches.map(b => {
      let n = b.events.length;
      while (n && b.events[n - 1] === c.running) n--;
      return n;
    });
  o.u(timed ? 1 : 0);
  o.u(c.branches.length);
  c.branches.forEach((b, i) => {
    o.u(b.parent ? b.parent.id + 1 : 0);
    o.u(own[i]);
    o.u(Math.max(0, lens[i] - own[i]));
  });
  write(
    o,
    c.branches.map((b, i) => b.events.slice(own[i], Math.max(own[i], lens[i]))),
    timed,
  );
  o.u(c.cur.id);
  o.u(Math.min(c.at, lens[c.cur.id]));
  const S = c.cur.snaps[c.cur.snaps.length - 1];
  if (S && S.T - c.baseT > 2e9) {
    const t = c.table(c.cur, c.cur.snaps.length - 1),
      ps = [];
    for (let p = 0; p < t.length; p++) if (t[p] !== (c.base.get(p) || null)) ps.push(p);
    o.u(1);
    o.u(S.at);
    o.u(S.T - c.baseT);
    o.u(ps.length);
    let q = 0;
    for (const p of ps) {
      o.u(p - q);
      q = p;
      o.u(t[p] ? 1 : 0);
      if (t[p]) o.bytes(t[p]);
    }
  } else o.u(0);
  const raw = o.done(),
    body = await through(raw, new CompressionStream('deflate-raw')),
    head = te.encode(`${HEAD}${stamp} ${FORMAT} ${sum(raw)} ${body.length}\n`),
    r = new Uint8Array(head.length + body.length);
  r.set(head);
  r.set(body, head.length);
  return r;
}
// one thread alone, as far as it can be seen now, for a link. How long every moment took will be found when it is woven again
export const packOne = (c, stamp) => {
  const b = { id: 0, parent: null, fork: 0, events: c.cur.events.slice(0, c.at), snaps: [] };
  return pack({ branches: [b], cur: b, at: c.at, baseT: c.baseT, running: null }, stamp, false);
};
// bytes as letters that may stand in an address, and back
export const letters = b => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unletters = s => {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/')),
    b = new Uint8Array(t.length);
  for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i);
  return b;
};
// the line after the first one: which beginning, and which format
const second = bytes => {
  const s = td.decode(bytes.subarray(0, 80));
  return s.startsWith(HEAD) ? s.slice(HEAD.length).split('\n')[0] : null;
};
export const stampOf = bytes => {
  const l = second(bytes);
  return l === null ? null : l.split(' ')[0];
};
export async function unpack(bytes) {
  const line = second(bytes);
  if (line === null) throw new Error('this is not a thread of Penelope');
  const [stamp, format, check, size] = line.split(' '),
    body = bytes.subarray(te.encode(HEAD + line + '\n').length);
  if (+format !== FORMAT) throw new Error('it was written by another version of Penelope');
  if (body.length !== +size) throw new Error('it is torn');
  let b;
  try {
    b = await through(body, new DecompressionStream('deflate-raw'));
  } catch {
    throw new Error('it is torn');
  }
  if (sum(b) !== check) throw new Error('it is torn');
  const i = new In(b),
    timed = i.u() === 1,
    n = i.u(),
    threads = [];
  for (let k = 0; k < n; k++) {
    const parent = i.u() - 1,
      fork = i.u(),
      m = i.u();
    if (parent >= k || (parent >= 0 && fork > threads[parent].fork + threads[parent].m)) throw new Error('it is torn');
    threads.push({ parent, fork, m });
  }
  read(
    i,
    threads.map(t => t.m),
    timed,
  ).forEach((l, k) => {
    threads[k].events = l;
    delete threads[k].m;
  });
  const cur = i.u(),
    at = i.u();
  if (!threads[cur]) throw new Error('it is torn');
  let end = null;
  if (i.u()) {
    end = { at: i.u(), dT: i.u(), pages: new Map() };
    let p = 0;
    for (let k = i.u(); k > 0; k--) {
      p += i.u();
      end.pages.set(p, i.u() ? i.bytes(4096) : null);
    }
  }
  return { stamp, threads, cur, at, end };
}
// when every event began and ended, as far as that is known
const times = (events, T) => {
  for (const e of events) {
    if (T !== undefined && e.took !== undefined) {
      e.T0 = T;
      T += e.took;
      e.T1 = T;
    } else T = undefined;
    delete e.took;
  }
};
// put unpacked threads into a cosmos that has just been loaded with their beginning
export function weaveIn(c, t) {
  const base = c.baseT;
  c.restore(c.branches[0], -1);
  c.branches.length = 0;
  t.threads.forEach((q, id) => {
    const p = q.parent >= 0 ? c.branches[q.parent] : null,
      b = {
        id,
        parent: p,
        fork: q.fork,
        events: p ? p.events.slice(0, q.fork).concat(q.events) : q.events,
        snaps: [],
        name: p ? '' : 'the first thread',
      };
    times(q.events, p && q.fork ? p.events[q.fork - 1].T1 : base);
    c.branches.push(b);
  });
  const b = c.branches[t.cur];
  c.cur = b;
  c.at = 0;
  if (t.end) {
    const S = {
      at: t.end.at,
      T: base + t.end.dT,
      pages: t.end.pages,
      touched: new Uint8Array(8192).fill(255),
      prev: null,
      bytes: 4096 * t.end.pages.size,
    };
    b.snaps.push(S);
  }
  return b;
}
// The thread in which `t` was when it was packed, put beside those that are there: a history of its own, from the very beginning
// (n: how many moments are wanted in all. A thread may have left its parent before that one had left its own parent)
export function graft(c, t) {
  const line = [];
  for (let q = t.threads[t.cur], n = q.fork + q.events.length; q; q = t.threads[q.parent]) {
    line.unshift(q.events.slice(0, Math.max(0, n - q.fork)));
    n = Math.min(n, q.fork);
  }
  const events = line.flat(),
    b = { id: c.branches.length, parent: c.branches[0], fork: 0, events, snaps: [], name: '' };
  times(events, c.baseT);
  c.branches.push(b);
  return b;
}

// ---- a shelf in the browser, for those who come again
const shelf = () =>
  new Promise((ok, no) => {
    const r = indexedDB.open('penelope', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('threads');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const act = async (mode, f) => {
  const d = await shelf();
  try {
    return await new Promise((ok, no) => {
      const t = d.transaction('threads', mode),
        r = f(t.objectStore('threads'));
      t.oncomplete = () => ok(r && r.result);
      t.onerror = () => no(t.error);
    });
  } finally {
    d.close();
  }
};
export const put = (key, v) => act('readwrite', s => s.put(v, key)),
  drop = key => act('readwrite', s => s.delete(key)),
  get = key => act('readonly', s => s.get(key)),
  keys = () => act('readonly', s => s.getAllKeys());
// what lies there, the latest first: { key, when, moments, bytes }
export async function list() {
  const r = [];
  for (const k of await keys()) {
    const v = await get(k);
    if (v && v.bytes)
      r.push({ key: k, when: v.when, moments: v.moments, size: v.bytes.length, stamp: stampOf(v.bytes) });
  }
  return r.sort((a, b) => b.when - a.when);
}
