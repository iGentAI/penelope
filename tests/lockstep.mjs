// Run the same event on two machines, one translated, one interpreted, and find the first divergence.
import { Universe, read } from '../tools/genesis.mjs';
import { step } from '../host/interp.mjs';
const REGION = 0x05000000; // compare and copy the first 80 MB: system page, code, screens, data, stack, young heap
export function lockstep(u, begin, slice = 100000, limit = 5e6) {
  const a = u.m,
    v = new Universe(() => {}),
    b = v.m;
  const A = Buffer.from(a.u8.buffer, 0, REGION),
    B = Buffer.from(b.u8.buffer, 0, REGION);
  begin(a);
  b.u8.set(a.u8.subarray(0, 0x10000000));
  b.T = a.T;
  b.pc = a.pc;
  b.fp = a.fp;
  const start = b.T;
  const differ = () => {
    if (a.pc !== b.pc || a.fp !== b.fp || a.T !== b.T) return -1;
    for (let p = 0; p < REGION; p += 1 << 20)
      if (A.compare(B, p, p + (1 << 20), p, p + (1 << 20)))
        for (let q = p; q < p + (1 << 20); q += 8) if (a.i64[q >> 3] !== b.i64[q >> 3]) return q;
    return null;
  };
  const save = () => ({ mem: b.u8.slice(0, REGION), T: b.T, pc: b.pc, fp: b.fp });
  let snap = save();
  const load = m => {
    m.u8.set(snap.mem, 0);
    m.T = snap.T;
    m.pc = snap.pc;
    m.fp = snap.fp;
  };
  const catchUp = () => {
    while (b.T < a.T) if (!step(b)) break;
  };
  // coarse to medium
  for (const size of [slice, 4000, 300])
    for (;;) {
      let r,
        bad = false;
      try {
        r = a.runLoose(size);
      } catch {
        bad = true;
      }
      if (!bad) {
        catchUp();
        bad = differ() !== null;
      }
      if (bad) {
        load(a);
        load(b);
        break;
      }
      if (r === 'halt' || b.T - start > limit) {
        console.log(r === 'halt' ? 'agree to the end:' : 'agree so far:', b.T - start, 'picks');
        return true;
      }
      snap = save();
    }
  // fine: smallest steps that make progress
  for (;;) {
    const from = a.pc,
      T = a.T;
    let f = 1,
      crash = null;
    try {
      for (; a.T === T; f *= 2) if (a.runLoose(f) === 'halt') break;
    } catch (e) {
      crash = e;
    }
    if (crash) {
      console.log('CRASH in translated code entered at', u.where(from), 'T', T, crash.message);
      const s = u.syms.find(x => from >= x.addr && from < x.addr + 4 * x.size);
      console.log(u.list(s.name).split('\n').slice(0, 40).join('\n'));
      const trail = [];
      try {
        for (let i = 0; i < 4000; i++) {
          trail.push(b.pc);
          if (!step(b)) break;
        }
        console.log('the interpreter goes on fine');
      } catch (e) {
        console.log('the interpreter fails too:', e.message);
      }
      console.log(
        trail
          .slice(-12)
          .map(p => u.where(p))
          .join(' > '),
      );
      return false;
    }
    catchUp();
    const d = differ();
    if (d !== null) {
      console.log(
        'DIVERGENCE',
        d < 0
          ? `registers: ${u.where(a.pc)} fp ${a.fp.toString(16)} T ${a.T} / ${u.where(b.pc)} fp ${b.fp.toString(16)} T ${b.T}`
          : `at 0x${d.toString(16)} = slot ${(d - b.fp) / 8}: translated ${a.i64[d >> 3].toString(16)} interpreted ${b.i64[d >> 3].toString(16)}`,
      );
      console.log('  entered at', u.where(from), 'T', T, ' now at', u.where(a.pc), 'T', a.T);
      return false;
    }
  }
}
if (process.argv[1].endsWith('lockstep.mjs')) {
  const u = new Universe();
  u.seed();
  u.boot();
  const src = read('std/Prelude'),
    nm = 'Prelude';
  lockstep(
    u,
    m => {
      m.i64[0x100 >> 3] = 1n;
      const b = Buffer.from(nm + src, 'latin1');
      m.u8.set(b, 0xc00000);
      m.i64[0x108 >> 3] = BigInt(nm.length);
      m.i64[0x110 >> 3] = BigInt(src.length);
      m.start(m.u32[0x40 >> 2]);
    },
    50000,
  );
}
