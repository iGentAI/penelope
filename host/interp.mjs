// The reference interpreter: executes exactly one instruction at a time. Slow (BigInt) but precise;
// it defines what the machine means, finishes the last few picks of an exact seek, performs traps, and
// records traces for unweaving.
import { MAGIC_N, SYS, CARDS, MEM_SIZE, GUARD, TRAP_STACK, GC_STACK, NAN } from './isa.mjs';

const M64 = (1n << 64n) - 1n;
const fbuf = new Float64Array(1),
  ibuf = new BigInt64Array(fbuf.buffer);
const sat = x =>
  x !== x
    ? 0n
    : x >= 9223372036854775808
      ? 9223372036854775807n
      : x <= -9223372036854775808
        ? -9223372036854775808n
        : BigInt(Math.trunc(x));
const near = x => {
  const r = Math.round(x);
  if (Math.abs(x % 1) === 0.5 && r % 2 !== 0) return r - 1;
  return r === 0 ? (Object.is(x, -0) || x < 0 ? -0 : 0) : r;
};
const clz = x => {
  x &= M64;
  if (x === 0n) return 64n;
  let n = 0n;
  while (!(x >> 63n)) {
    x = (x << 1n) & M64;
    n++;
  }
  return n;
};
const ctz = x => {
  x &= M64;
  if (x === 0n) return 64n;
  let n = 0n;
  while (!(x & 1n)) {
    x >>= 1n;
    n++;
  }
  return n;
};
const popc = x => {
  x &= M64;
  let n = 0n;
  while (x) {
    n += x & 1n;
    x >>= 1n;
  }
  return n;
};

// m: machine with views u8,i32,u32,i64,f64 and pc, fp, T. Returns false on HALT.
// If m.log is set it is called as log(pc, fp, addr, bytes) before each memory write.
export function step(m) {
  const { i32, i64, f64, u8 } = m,
    pc = m.pc,
    fp = m.fp,
    s = fp >> 3;
  const w = i32[pc >> 2],
    op = w & 255,
    d = (w >> 8) & 255,
    a = (w >> 16) & 255,
    b = w >>> 24,
    sb = BigInt(w >> 24);
  let next = pc + 4,
    cost = 1;
  const A = i64[s + a],
    B = i64[s + b];
  const lo = v => Number(BigInt.asUintN(32, v));
  const mark = (ad, n) => {
    if (ad < 0 || ad + n > MEM_SIZE)
      throw new Error(`address 0x${ad.toString(16)} outside the universe at pc 0x${pc.toString(16)}`);
    u8[CARDS + (ad >> 12)] = 1;
    u8[CARDS + ((ad + n - 1) >> 12)] = 1;
    if (m.log) m.log(pc, fp, ad, n);
  };
  const set = (i, v) => {
    const ad = fp + 8 * i;
    mark(ad, 8);
    i64[ad >> 3] = v;
  };
  const setf = (i, v) => {
    const ad = fp + 8 * i;
    mark(ad, 8);
    if (v !== v) i64[ad >> 3] = NAN;
    else f64[ad >> 3] = v;
  };
  const even = (ad, n) => {
    if (m.strict && ad & (n - 1))
      throw new Error(`unaligned access of ${n} bytes at 0x${ad.toString(16)}, pc 0x${pc.toString(16)}`);
    return ad;
  };
  const w64 = (ad, v) => {
    mark(even(ad, 8), 8);
    if (ad & 7) m.dv.setBigInt64(ad, v, true);
    else i64[ad >> 3] = v;
  };
  const r64 = ad => (even(ad, 8) & 7 ? m.dv.getBigInt64(ad, true) : i64[ad >> 3]);
  const call = (k, target) => {
    w64(fp + 8 * k, BigInt(next) | (BigInt(k) << 32n));
    m.fp = fp + 8 * k;
    next = target;
  };
  const farCall = (stack, cell) => {
    w64(stack, BigInt(next) | (BigInt((stack - fp) >>> 3) << 32n));
    m.fp = stack;
    next = lo(i64[cell >> 3]);
  }; // to a stack elsewhere
  // A trap calls the handler on a stack of its own, in three picks (one word each): the reason, the place, the link.
  const trap = code => {
    cost = 3;
    next = pc + 4;
    w64(TRAP_STACK + 16, BigInt(code));
    w64(TRAP_STACK + 24, BigInt(pc));
    farCall(TRAP_STACK, SYS.TRAP);
  };
  const deep = k => (fp + 8 * k) >>> 16 === GUARD >>> 16;
  switch (op) {
    case 0x00:
      return false;
    case 0x01:
      set(d, A);
      break;
    case 0x02:
      set(d, BigInt(w >> 16));
      break;
    case 0x03:
      set(d, BigInt(i32[(pc >> 2) + 1]));
      next = pc + 8;
      break;
    case 0x04:
      set(d, (BigInt(i32[(pc >> 2) + 2]) << 32n) | BigInt(i32[(pc >> 2) + 1] >>> 0));
      next = pc + 12;
      break;
    case 0x05:
      set(d, BigInt(fp + 8 * b));
      break;
    case 0x10:
      set(d, A + B);
      break;
    case 0x11:
      set(d, A - B);
      break;
    case 0x12:
      set(d, A * B);
      break;
    case 0x13:
      if (B === 0n) {
        trap(2);
        break;
      }
      set(d, A / B);
      break;
    case 0x14:
      if (B === 0n) {
        trap(2);
        break;
      }
      set(d, A % B);
      break;
    case 0x15:
      set(d, A & B);
      break;
    case 0x16:
      set(d, A | B);
      break;
    case 0x17:
      set(d, A ^ B);
      break;
    case 0x18:
      set(d, A << (B & 63n));
      break;
    case 0x19:
      set(d, (A & M64) >> (B & 63n));
      break;
    case 0x1a:
      set(d, A >> (B & 63n));
      break;
    case 0x1b:
      set(d, ((A & M64) * (B & M64)) >> 64n);
      break;
    case 0x1c:
      set(d, A === B ? 1n : 0n);
      break;
    case 0x1d:
      set(d, A !== B ? 1n : 0n);
      break;
    case 0x1e:
      set(d, A < B ? 1n : 0n);
      break;
    case 0x1f:
      set(d, A <= B ? 1n : 0n);
      break;
    case 0x20:
      set(d, (A & M64) < (B & M64) ? 1n : 0n);
      break;
    case 0x28:
      set(d, A + sb);
      break;
    case 0x29:
      set(d, A * sb);
      break;
    case 0x2a:
      set(d, A & sb);
      break;
    case 0x2b:
      set(d, A << BigInt(b & 63));
      break;
    case 0x2c:
      set(d, (A & M64) >> BigInt(b & 63));
      break;
    case 0x2d:
      set(d, A >> BigInt(b & 63));
      break;
    case 0x2e:
      set(d, A === sb ? 1n : 0n);
      break;
    case 0x2f:
      set(d, A !== sb ? 1n : 0n);
      break;
    case 0x30:
      set(d, A < sb ? 1n : 0n);
      break;
    case 0x31:
      set(d, A <= sb ? 1n : 0n);
      break;
    case 0x32:
      set(d, A > sb ? 1n : 0n);
      break;
    case 0x33:
      set(d, A >= sb ? 1n : 0n);
      break;
    case 0x38:
      set(d, -A);
      break;
    case 0x39:
      set(d, ~A);
      break;
    case 0x3a:
      set(d, A === 0n ? 1n : 0n);
      break;
    case 0x3b:
      set(d, clz(A));
      break;
    case 0x3c:
      set(d, ctz(A));
      break;
    case 0x3d:
      set(d, popc(A));
      break;
    case 0x40:
      setf(d, f64[s + a] + f64[s + b]);
      break;
    case 0x41:
      setf(d, f64[s + a] - f64[s + b]);
      break;
    case 0x42:
      setf(d, f64[s + a] * f64[s + b]);
      break;
    case 0x43:
      setf(d, f64[s + a] / f64[s + b]);
      break;
    case 0x44:
      set(d, f64[s + a] === f64[s + b] ? 1n : 0n);
      break;
    case 0x45:
      set(d, f64[s + a] < f64[s + b] ? 1n : 0n);
      break;
    case 0x46:
      set(d, f64[s + a] <= f64[s + b] ? 1n : 0n);
      break;
    case 0x47:
      set(d, f64[s + a] < f64[s + b] ? A : B);
      break;
    case 0x48:
      set(d, f64[s + a] > f64[s + b] ? A : B);
      break;
    case 0x50:
      set(d, A ^ (-1n << 63n));
      break;
    case 0x51:
      set(d, A & ((1n << 63n) - 1n));
      break;
    case 0x52:
      setf(d, Math.sqrt(f64[s + a]));
      break;
    case 0x53:
      setf(d, Math.floor(f64[s + a]));
      break;
    case 0x54:
      setf(d, Math.ceil(f64[s + a]));
      break;
    case 0x55:
      setf(d, Math.trunc(f64[s + a]));
      break;
    case 0x56:
      setf(d, near(f64[s + a]));
      break;
    case 0x57:
      setf(d, Number(A));
      break;
    case 0x58:
      set(d, sat(f64[s + a]));
      break;
    case 0x60:
      set(d, BigInt(u8[lo(A) + b]));
      break;
    case 0x61:
      set(d, BigInt(m.dv.getUint16(even(lo(A) + 2 * b, 2), true)));
      break;
    case 0x62:
      set(d, BigInt(m.dv.getUint32(even(lo(A) + 4 * b, 4), true)));
      break;
    case 0x63:
      set(d, BigInt(m.dv.getInt32(even(lo(A) + 4 * b, 4), true)));
      break;
    case 0x64:
      set(d, r64(lo(A) + 8 * b));
      break;
    case 0x65: {
      const ad = lo(A) + b,
        v = i64[s + d];
      mark(ad, 1);
      u8[ad] = lo(v) & 255;
      break;
    }
    case 0x66: {
      const ad = lo(A) + 2 * b,
        v = i64[s + d];
      mark(even(ad, 2), 2);
      m.dv.setUint16(ad, lo(v) & 65535, true);
      break;
    }
    case 0x67: {
      const ad = lo(A) + 4 * b,
        v = i64[s + d];
      mark(even(ad, 4), 4);
      m.dv.setUint32(ad, lo(v), true);
      break;
    }
    case 0x68:
      w64(lo(A) + 8 * b, i64[s + d]);
      break;
    case 0x69:
      set(d, BigInt(u8[(lo(A) + lo(B)) >>> 0]));
      break;
    case 0x6a:
      set(d, BigInt(m.dv.getUint32(even((lo(A) + 4 * lo(B)) % 4294967296, 4), true)));
      break;
    case 0x6b:
      set(d, r64((lo(A) + 8 * lo(B)) % 4294967296));
      break;
    case 0x6c: {
      const ad = (lo(A) + lo(B)) >>> 0,
        v = i64[s + d];
      mark(ad, 1);
      u8[ad] = lo(v) & 255;
      break;
    }
    case 0x6d: {
      const ad = (lo(A) + 4 * lo(B)) % 4294967296,
        v = i64[s + d];
      mark(even(ad, 4), 4);
      m.dv.setUint32(ad, lo(v), true);
      break;
    }
    case 0x6e:
      w64((lo(A) + 8 * lo(B)) % 4294967296, i64[s + d]);
      break;
    case 0x70: {
      const p = lo(A),
        n = BigInt(m.u32[(p >> 2) + 1]);
      if ((B & M64) >= n) {
        trap(1);
        break;
      }
      set(d, i64[(p >> 3) + 1 + Number(B)]);
      break;
    }
    case 0x71: {
      const p = lo(A),
        n = BigInt(m.u32[(p >> 2) + 1]);
      if ((B & M64) >= n) {
        trap(1);
        break;
      }
      w64(p + 8 + 8 * Number(B), i64[s + d]);
      break;
    }
    case 0x72: {
      const p = lo(A),
        n = BigInt(m.u32[(p >> 2) + 1]);
      if ((B & M64) >= n) {
        trap(1);
        break;
      }
      set(d, BigInt(u8[p + 8 + Number(B)]));
      break;
    }
    case 0x73: {
      const p = lo(A),
        n = BigInt(m.u32[(p >> 2) + 1]);
      if ((B & M64) >= n) {
        trap(1);
        break;
      }
      const ad = p + 8 + Number(B),
        v = i64[s + d];
      mark(ad, 1);
      u8[ad] = lo(v) & 255;
      break;
    }
    case 0x74:
      set(d, BigInt(m.u32[(lo(A) >> 2) + 1]));
      break;
    case 0x75:
      set(d, (A & M64) >> 48n === 0x7eedn ? BigInt(u8[lo(A)]) : A);
      break;
    case 0x76: {
      const p = lo(i64[SYS.HP >> 3]),
        q = p + 8 * (b + 1);
      if (q > lo(i64[SYS.HL >> 3])) {
        cost = 2;
        next = pc;
        w64(GC_STACK + 16, BigInt(8 * (b + 1)));
        farCall(GC_STACK, SYS.GC);
        break;
      }
      cost = 3;
      w64(SYS.HP, BigInt(q));
      w64(p, BigInt(a) | (BigInt(b) << 32n));
      set(d, MAGIC_N | BigInt(p));
      break;
    }
    case 0x80:
      next += 4 * (w >> 8);
      break;
    case 0x81:
      if (i64[s + d] === 0n) next += 4 * (w >> 16);
      break;
    case 0x82:
      if (i64[s + d] !== 0n) next += 4 * (w >> 16);
      break;
    case 0x87: {
      const n = w >>> 16,
        v = i64[s + d] & M64,
        end = pc + 4 + 4 * n;
      next = v < BigInt(n) ? end + 4 * i32[(pc >> 2) + 1 + Number(v)] : end;
      break;
    }
    case 0x88:
      if (deep(d)) {
        trap(3);
        break;
      }
      next = pc + 8;
      call(d, i32[(pc >> 2) + 1]);
      break;
    case 0x89:
      if (deep(d)) {
        trap(3);
        break;
      }
      call(d, lo(i64[(lo(A) >> 3) + 1]));
      break;
    case 0x8a: {
      const link = i64[s];
      w64(fp, A);
      m.fp = fp - 8 * Number((link & M64) >> 32n);
      next = lo(link);
      break;
    }
    case 0x8b: {
      cost = 3;
      const h = i64[SYS.HANDLER >> 3];
      set(d, h);
      set(d + 1, BigInt(fp) | (BigInt(next + 4 * (w >> 16)) << 32n));
      w64(SYS.HANDLER, BigInt(fp + 8 * d));
      break;
    }
    case 0x8c:
      w64(SYS.HANDLER, i64[s + d]);
      break;
    case 0x8d: {
      cost = 2;
      const h = lo(i64[SYS.HANDLER >> 3]),
        x = i64[(h >> 3) + 1];
      w64(SYS.HANDLER, i64[h >> 3]);
      m.fp = lo(x);
      w64(h, A);
      next = Number((x & M64) >> 32n);
      break;
    }
    case 0x90:
      if (m.told) m.told(b, A);
      break;
    case 0x91: {
      const n = lo(B),
        dst = lo(i64[s + d]),
        src = lo(A);
      cost = 1 + (n >> 3);
      if (n > 0) {
        if (dst + n > MEM_SIZE || src + n > MEM_SIZE)
          throw new Error(`COPY outside the universe at pc 0x${pc.toString(16)}`);
        for (let q = dst & ~4095; q < dst + n; q += 4096) u8[CARDS + (q >> 12)] = 1;
        if (m.log) m.log(pc, fp, dst, n);
        u8.copyWithin(dst, src, src + n);
      }
      break;
    }
    case 0x92: {
      const n = lo(B),
        dst = lo(i64[s + d]);
      cost = 1 + (n >> 1);
      if (n > 0) {
        if (dst + 4 * n > MEM_SIZE) throw new Error(`FILL32 outside the universe at pc 0x${pc.toString(16)}`);
        for (let q = dst & ~4095; q < dst + 4 * n; q += 4096) u8[CARDS + (q >> 12)] = 1;
        if (m.log) m.log(pc, fp, dst, 4 * n);
        m.i32.fill(lo(A) | 0, dst >> 2, (dst >> 2) + n);
      }
      break;
    }
    default:
      throw new Error(`illegal instruction 0x${(w >>> 0).toString(16)} at 0x${pc.toString(16)}`);
  }
  m.pc = next;
  m.T += cost;
  return true;
}
