// One photon in the complete world runs a real program: full-size memory, forks, Cloth. Every pick is compared with the interpreter.
//   node test/world.mjs [picks] [slow picks] [all]        `all`: with the complete Loom instead of one for the instructions needed
// The first `slow picks` are walked encounter by encounter and then again with the shortcut around loops: ticks and encounters must agree.
import { World, Light, SHED } from '../world.mjs';
import { weavePick, OPS, ROW, getWord, setWord } from '../micro.mjs';
import { step } from '../../host/interp.mjs';
const picks = +(process.argv[2] || 12),
  slow = +(process.argv[3] || 0),
  all = process.argv[4] === 'all',
  name = Object.fromEntries(Object.entries(OPS).map(([a, b]) => [b, a]));
export const machine = () => {
  const b = new ArrayBuffer(0x10000000 + 0x40000);
  return {
    u8: new Uint8Array(b),
    i32: new Int32Array(b),
    u32: new Uint32Array(b),
    i64: new BigInt64Array(b),
    f64: new Float64Array(b),
    dv: new DataView(b),
    T: 0,
    pc: 0,
    fp: 0,
    sys() {},
  };
};
// a world around a machine's memory. The machine's own registers are the Loom's.
export function around(m, u) {
  const rows = new Map(),
    bits = new Uint8Array(u.names.length),
    touched = new Set(),
    W = new World(
      u,
      {
        get: (a, b) => (m.u8[a] >> b) & 1,
        flip: (a, b) => {
          m.u8[a] ^= 1 << b;
          touched.add(a);
        },
        row: (T, k) => rows.get(T)?.[k] || 0,
        weave: (T, k) => {
          let r = rows.get(T);
          if (!r) rows.set(T, (r = new Uint8Array(256)));
          r[k] ^= 1;
        },
      },
      bits,
    );
  setWord(bits, u.PC, m.pc);
  setWord(bits, u.FP, m.fp);
  setWord(bits, u.T, m.T);
  return { W, L: new Light(W), rows, bits, touched };
}
const I = (n, d, a = 0, b = 0) => OPS[n] | (d << 8) | ((a & 255) << 16) | ((b & 255) << 24),
  PC = 0x54320,
  FP = 0x2a01238,
  OBJ = 0x3456788;
// sum the elements of an array, then scale the sum as a floating point number, then run off the end of the array on purpose
const prog = [
  I('LDI', 1, 3),
  I('LDI', 2, 0),
  I('ADDI', 1, 1, -1),
  I('AGET', 5, 4, 1),
  I('ADD', 2, 2, 5),
  OPS.JNZ | (1 << 8) | ((-4 & 65535) << 16),
  I('I2F', 6, 2),
  I('FMUL', 6, 6, 7),
  I('ST', 6, 8, 1),
  I('NEW', 9, 77, 2),
  I('AGET', 5, 4, 1),
  I('LDI', 1, 9),
  I('AGET', 5, 4, 1),
];
const setup = m => {
  prog.forEach((w, i) => {
    m.u32[(PC >> 2) + i] = w;
  });
  m.pc = PC;
  m.fp = FP;
  m.T = 987654321;
  const s = (i, v) => {
    m.i64[(FP >> 3) + i] = v;
  };
  m.i64[OBJ >> 3] = 3n << 32n;
  m.i64[(OBJ >> 3) + 1] = 1000n;
  m.i64[(OBJ >> 3) + 2] = -58n;
  m.i64[(OBJ >> 3) + 3] = 1n << 40n;
  s(4, BigInt(OBJ) | 0x7eed000000000000n);
  m.f64[(FP >> 3) + 7] = 0.1;
  s(8, BigInt(OBJ + 64));
  m.i64[0x80 >> 3] = 0x4000000n;
  m.i64[0x88 >> 3] = 0x4000100n;
  m.u32[0x50 >> 2] = 0x23450;
};
if (process.argv[1].endsWith('test/world.mjs')) {
  const only = [...new Set(prog.map(w => name[w & 255]))],
    u = weavePick(all ? undefined : only),
    a = machine(),
    b = machine();
  setup(a);
  setup(b);
  const { W, L, rows, bits, touched } = around(a, u);
  console.log(
    `a Loom for ${all ? 'all ' + u.woven.length + ' instructions' : u.woven.join(' ')}: ${W.F.n.toLocaleString('en')} bands`,
  );
  const v = W.validate();
  if (v.length) {
    console.log('WIRES IN THE WAY', v.slice(0, 3));
    process.exit(1);
  }
  let bad = 0,
    done = 0;
  for (let k = 0; done < picks; k++) {
    const op = name[b.u8[b.pc]],
      T0 = b.T,
      old = [];
    b.log = (p, f, ad, n) => old.push([ad, b.u8.slice(ad, ad + n)]);
    step(b);
    const cost = b.T - T0;
    for (let c = 0; c < cost; c++) {
      const t = performance.now(),
        n0 = L.picks,
        m0 = L.met,
        k0 = L.ticks,
        o0 = L.ops;
      let twin = null,
        e = null;
      const pc = Number(getWord(bits, u.PC)),
        T = Number(getWord(bits, u.T)),
        whole = () => L.picks > n0;
      if (done < slow) {
        const save = [
          bits.slice(),
          a.u8.slice(FP & ~4095, (FP & ~4095) + 8192),
          a.u8.slice(OBJ & ~4095, (OBJ & ~4095) + 8192),
          a.u8.slice(0, 4096),
        ];
        L.fast = false;
        while (!e && !whole()) e = L.go(2000);
        if (!e) {
          const after = bits.slice(),
            met = L.met - m0,
            ticks = L.ticks - k0;
          bits.set(save[0]);
          a.u8.set(save[1], FP & ~4095);
          a.u8.set(save[2], OBJ & ~4095);
          a.u8.set(save[3], 0);
          rows.delete(T);
          const L2 = new Light(W);
          L2.fast = true;
          while (!e && !L2.picks) e = L2.go(200);
          twin =
            L2.met === met && L2.ticks === ticks && after.every((x, i) => x === bits[i])
              ? 'the shortcut agrees'
              : `THE SHORTCUT SAYS ${L2.met} encounters ${L2.ticks} ticks`;
          if (!twin.startsWith('the')) bad++;
        }
      } else {
        L.fast = true;
        while (!e && !whole()) e = L.go(200);
      }
      const why = [];
      if (e) why.push(e);
      if (c === cost - 1) {
        if (Number(getWord(bits, u.PC)) !== b.pc) why.push('PC');
        if (Number(getWord(bits, u.FP)) !== b.fp) why.push('FP');
        for (const x of touched)
          if (a.u8[x] !== b.u8[x]) {
            why.push(`byte ${x.toString(16)}`);
            break;
          }
        for (const [ad, x] of old)
          for (let i = 0; i < x.length; i++)
            if (a.u8[ad + i] !== b.u8[ad + i]) {
              why.push(`missing write ${ad.toString(16)}`);
              break;
            }
      }
      const r = rows.get(T),
        w = (at, n) => {
          let v = 0n;
          for (let i = n - 1; i >= 0; i--) v = (v << 1n) | BigInt(r[at + i]);
          return v;
        };
      if (!r) why.push('no row was woven');
      else if (
        Number(w(ROW.PC, 32)) !== pc
        || Number(w(ROW.W, 32)) !== (old[c] ? old[c][0] : 0)
        || (old[c]
          && w(ROW.OLD, 64)
            !== BigInt.asUintN(64, new DataView(old[c][1].buffer, old[c][1].byteOffset).getBigInt64(0, true)))
      )
        why.push('the row');
      if (W.forks.path.length) why.push('a fork left awake');
      done++;
      console.log(
        why.length ? 'WRONG' : 'ok   ',
        `pick ${done} ${op}${cost > 1 ? ` ${c + 1}/${cost}` : ''}`.padEnd(18),
        `${(L.ops - o0).toLocaleString('en')} bands, ${(L.met - m0).toLocaleString('en')} encounters, ${(L.ticks - k0).toLocaleString('en')} ticks`,
        `${((performance.now() - t) / 1000).toFixed(1)} s`,
        twin || '',
        why.join('; '),
      );
      if (why.length) {
        bad++;
        break;
      }
    }
    if (bad) break;
  }
  console.log(
    bad ? 'STOPPED' : `${done} picks by one photon; registers, memory and Cloth agree with the interpreter after each`,
  );
  process.exit(bad ? 1 : 0);
}
