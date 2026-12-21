// Genesis: grow the universe from its seed.
//   generation 0: the compiler, translated to JavaScript by stage0, runs outside the universe
//   generation 1: it compiles the Weft sources into an empty universe
//   generation 2: the compiler inside the universe compiles the same sources again, into itself
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from '../seed/stage0.mjs';
import { Machine, CODE_TOP } from '../host/machine.mjs';
import { step } from '../host/interp.mjs';
import { SYS, CODE_BASE, DATA_BASE, STACK_BASE, disasm, ilen } from '../host/isa.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CORE = [
  'std/Prelude',
  'std/Mem',
  'std/Gc',
  'std/List',
  'std/Arr',
  'std/Str',
  'std/Vec',
  'std/Buf',
  'std/Dict',
  'compiler/Ast',
  'compiler/Lexer',
  'compiler/Parser',
  'compiler/Infer',
  'compiler/Show',
  'compiler/Data',
  'compiler/Lower',
  'compiler/Gen',
  'compiler/Link',
  'compiler/Compiler',
  'std/Boot',
];
export const read = f => fs.readFileSync(path.join(root, 'weft', f + '.weft'), 'latin1');
export const modName = f => path.basename(f);

// the few functions of the base library that touch raw memory, as seen from outside the universe
export function seedOverrides(mem) {
  const latin = s => {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  };
  const str = b => {
    let s = '';
    for (const x of b) s += String.fromCharCode(x);
    return s;
  };
  const utf = c => str(new TextEncoder().encode(String.fromCodePoint(c)));
  const list = l => {
    const r = [];
    while (l !== 0) {
      r.push(l.a[0]);
      l = l.a[1];
    }
    return r;
  };
  const o = {
    'Str.bytes': n => new Uint8Array(n),
    'Str.of_bytes': str,
    'Str.unsafe_of_bytes': str,
    'Str.sub': (s, i, n) => {
      if (n <= 0) return '';
      if (i < 0 || i + n > s.length) throw new Error('Str.sub out of range');
      return s.substr(i, n);
    },
    'Str.cat': (a, b) => a + b,
    'Str.concat': l => list(l).join(''),
    'Str.eq': (a, b) => a === b,
    'Str.of_char': utf,
    'Str.of_byte': c => String.fromCharCode(c),
    'Str.of_int': x => String(x),
    'Str.of_float': x => String(x),
    'Str.hex': (x, w) => x.toString(16).padStart(w, '0'),
    'Str.lower': s => s.toLowerCase(),
    'Str.upper': s => s.toUpperCase(),
    'Str.float_bits': s => {
      const f = new Float64Array([Number(s.replace(/_/g, ''))]),
        u = new Uint32Array(f.buffer);
      return [u[0], u[1]];
    },
    'Buf.new': () => ({ n: 0, b: '' }),
    'Buf.byte': (b, c) => {
      b.b += String.fromCharCode(c);
      b.n++;
    },
    'Buf.str': (b, s) => {
      b.b += s;
      b.n += s.length;
    },
    'Buf.clear': b => {
      b.b = '';
      b.n = 0;
    },
    'Buf.to_str': b => b.b,
    'Arr.make': (n, x) => new Array(n).fill(x),
    'Arr.raw': (n, x) => new Array(n).fill(x),
    'Arr.copy': a => a.slice(),
    'Arr.blit': (s, i, d, j, n) => {
      if (i <= j) for (let k = n - 1; k >= 0; k--) d[j + k] = s[i + k];
      else for (let k = 0; k < n; k++) d[j + k] = s[i + k];
    },
    'Prelude.attempt': f => f, // replaced inside stage0, where Ok and Err can be built
    'Mem.addr': () => 0,
  };
  if (mem)
    Object.assign(o, {
      'Mem.peek': a => Number(mem.i64[a / 8]),
      'Mem.poke': (a, v) => {
        mem.i64[a / 8] = BigInt(v);
      },
      'Mem.peek32': a => mem.u32[a / 4],
      'Mem.poke32': (a, v) => {
        mem.u32[a / 4] = v;
      },
      'Mem.peek8': a => mem.u8[a],
      'Mem.poke8': (a, v) => {
        mem.u8[a] = v;
      },
    });
  return o;
}

export function seedCompiler(m) {
  const over = seedOverrides(m);
  const prim = {
    cast: x => x,
    len: x => x.length,
    throw: s => {
      throw new Error(s);
    },
    itof: x => x,
    ftoi: Math.trunc,
    floor: Math.floor,
    isptr: x => typeof x === 'object',
  };
  const mods = CORE.filter(f => f !== 'std/Gc' && f !== 'std/Boot').map(f => ({ name: modName(f), src: read(f) }));
  const js = load(mods, prim, over);
  return { js };
}
const list = l => {
  const r = [];
  while (l !== 0) {
    r.push(l.a[0]);
    l = l.a[1];
  }
  return r;
};

export class Universe {
  constructor(print = s => process.stdout.write(s + '\n')) {
    this.m = new Machine({ sys: (n, v) => this.sys(n, v) });
    this.print = print;
    this.syms = [];
    this.m.u32[CODE_TOP >> 2] = CODE_BASE;
    this.m.u32[0x68 >> 2] = DATA_BASE;
  }
  sys(n, v) {
    if (n === 1) this.print(this.str(v));
    else if (n === 2) this.print(String(v));
    else if (n === 3) this.print(String(new Float64Array(new BigInt64Array([v]).buffer)[0]));
  }
  str(v) {
    const a = Number(BigInt.asUintN(32, BigInt(v))),
      n = this.m.u32[(a >> 2) + 1];
    return Buffer.from(this.m.u8.buffer, a + 8, n).toString('utf8');
  }
  // generation 1
  seed(files = CORE) {
    const { js } = seedCompiler(this.m),
      w = js.Infer$new_world();
    w.data = DATA_BASE;
    this.w = w;
    this.js = js;
    this.inits = {};
    for (const f of files) {
      const t = performance.now();
      this.inits[modName(f)] = list(js.Compiler$compile(w, modName(f), read(f)));
      if (process.env.V) console.log(f, (performance.now() - t).toFixed(0) + 'ms');
    }
    this.readSyms();
  }
  compile(name, src) {
    this.inits[name] = list(this.js.Compiler$compile(this.w, name, src));
    this.readSyms();
  }
  readSyms() {
    const v = this.w.fninfo;
    this.syms = [];
    for (let i = 0; i < v.n; i++) {
      const f = v.a[i];
      this.syms.push({
        name: `${f.imodn}.${f.iname}`,
        addr: f.iaddr,
        size: f.isize,
        id: f.iid,
        pos: f.ipos,
        lines: f.ilines,
        mod: f.imodn,
      });
    }
    this.syms.sort((a, b) => a.addr - b.addr);
  }
  global(mod, name) {
    const d = this.w.mods.vals[this.dictFind(this.w.mods, mod)],
      g = d.vals.vals[this.dictFind(d.vals, name)];
    return g;
  }
  dictFind(d, k) {
    for (let i = 0; i < d.n; i++) if (d.keys[i] === k) return i;
    throw new Error('no ' + k);
  }
  sym(a) {
    let lo = 0,
      hi = this.syms.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.syms[m].addr <= a) lo = m;
      else hi = m - 1;
    }
    const s = this.syms[lo];
    return s && a >= s.addr && a < s.addr + 4 * s.size ? s : null;
  }
  where(pc) {
    const s = this.sym(pc);
    return s ? `${s.name}+${(pc - s.addr) >> 2}` : '0x' + pc.toString(16);
  }
  backtrace() {
    const r = [this.where(this.m.pc)];
    let fp = this.m.fp;
    for (let i = 0; i < 40 && fp > STACK_BASE; i++) {
      const pc = this.m.u32[fp >> 2],
        k = this.m.u32[(fp >> 2) + 1];
      r.push(this.where(pc));
      fp -= 8 * k;
      if (k === 0) break;
    }
    return r.join(' < ');
  }
  // call a function by entry address with integer arguments; returns the word result
  call(entry, ...args) {
    const m = this.m,
      save = process.env.DEBUG ? { mem: m.u8.slice(0, 0x10000000), T: m.T } : null;
    m.start(entry, args);
    try {
      m.run();
    } catch (e) {
      if (save) this.diagnose(save, entry, args);
      e.message += '\n  at ' + this.backtrace();
      throw e;
    }
    return m.i64[STACK_BASE >> 3];
  }
  // after a crash in translated code: rerun from the saved state in small slices to just before it, then step
  diagnose(save, entry, args) {
    const m = this.m,
      restore = () => {
        m.u8.set(save.mem, 0);
        m.T = save.T;
        m.start(entry, args);
      };
    restore();
    let ok = m.T;
    try {
      for (;;) {
        const t = m.T;
        if (m.runLoose(100000) === 'halt') break;
        ok = m.T;
        if (m.T === t && !step(m)) break;
      }
    } catch {}
    restore();
    try {
      while (m.T < ok) {
        const t = m.T;
        m.runLoose(100000);
        if (m.T === t) step(m);
      }
    } catch (e) {
      console.log('could not replay', e.message);
    }
    const trail = [];
    try {
      for (let i = 0; i < 3e6; i++) {
        trail.push(m.pc);
        if (trail.length > 24) trail.shift();
        const w = m.i32[m.pc >> 2],
          op = w & 255;
        if (op >= 0x60 && op <= 0x75) {
          const a = m.u32[((m.fp >> 3) + ((w >> 16) & 255)) * 2];
          if (a >= 0x10000000) throw new Error('wild address ' + a.toString(16));
        }
        if (!step(m)) {
          console.log('no crash when interpreted');
          return;
        }
      }
    } catch (e) {
      console.log(`DIAGNOSIS at pick ${m.T}: ${e.message}\n  ${this.backtrace()}`);
      for (const pc of trail)
        console.log(
          '   ',
          this.where(pc).padEnd(28),
          disasm(m.i32, pc, a => this.where(a)),
          pc === trail[trail.length - 1]
            ? '   slots '
                + [...m.i64.subarray(m.fp >> 3, (m.fp >> 3) + 12)]
                  .map(x => BigInt.asUintN(64, x).toString(16))
                  .join(' ')
            : '',
        );
      let fp = m.fp;
      for (let i = 0; i < 4 && fp > STACK_BASE; i++) {
        const k = m.u32[(fp >> 2) + 1];
        fp -= 8 * k;
        console.log(
          `  frame ${this.where(m.u32[(fp + 8 * k) >> 2])}: `
            + [2, 3, 4, 5, 6].map(j => `s${j}=${this.obj(m.i64[(fp >> 3) + j], 2)}`).join('  '),
        );
      }
      process.exit(1);
    }
  }
  // a rough picture of any word
  obj(v, depth) {
    const m = this.m,
      x = BigInt.asUintN(64, v);
    if (x >> 48n !== 0x7eedn) return String(v);
    const a = Number(x & 0xffffffffn),
      tag = m.u8[a],
      kind = m.u8[a + 1],
      n = m.u32[(a >> 2) + 1];
    if (kind === 1) return JSON.stringify(Buffer.from(m.u8.buffer, a + 8, Math.min(n, 40)).toString());
    if (kind === 2 || n > 30) return `#${n}`;
    if (depth === 0) return `<${tag}>`;
    const fs = [];
    for (let i = 0; i < n; i++) fs.push(this.obj(m.i64[(a >> 3) + 1 + i], depth - 1));
    return `<${tag}: ${fs.join(' ')}>`;
  }
  runInits(mod) {
    for (const w of this.inits[mod]) this.call(w % 2 ** 32);
  }
  boot() {
    const vec = (cell, g) => {
      this.m.u32[cell >> 2] = g.gaddr;
      this.m.u32[(cell >> 2) + 1] = g.gword;
    };
    vec(SYS.GC, this.global('Gc', 'more'));
    if (this.inits.Boot) {
      vec(SYS.TRAP, this.global('Boot', 'trap'));
      vec(SYS.EVENT, this.global('Boot', 'event'));
    }
    this.runInits('Gc');
    this.call(this.global('Gc', 'setup').gaddr);
    for (const mod in this.inits) if (mod !== 'Gc') this.runInits(mod);
  }
  // deliver an event to the living universe and run until it waits again
  event(kind, ...parts) {
    const m = this.m,
      bufs = parts.map(p => (typeof p === 'number' ? p : Buffer.from(p, 'latin1')));
    let at = 0x00c00000;
    m.i64[0x100 >> 3] = BigInt(kind);
    bufs.forEach((b, i) => {
      if (typeof b === 'number') m.i64[(0x108 >> 3) + i] = BigInt(b);
      else {
        m.u8.set(b, at);
        at += b.length;
        m.i64[(0x108 >> 3) + i] = BigInt(b.length);
      }
    });
    return this.call(m.u32[SYS.EVENT >> 2]);
  }
  // generation 2: the universe compiles its own sources
  regrow(files = CORE) {
    for (const f of files) {
      const t = performance.now();
      this.event(1, modName(f), read(f));
      if (process.env.V) console.log('gen2', f, (performance.now() - t).toFixed(0) + 'ms');
    }
    this.event(2);
  }
  list(name) {
    const s = this.syms.find(x => x.name === name),
      r = [];
    for (let pc = s.addr; pc < s.addr + 4 * s.size; pc += ilen(this.m.i32, pc))
      r.push(`${pc.toString(16)}  ${disasm(this.m.i32, pc, a => this.where(a))}`);
    return r.join('\n');
  }
}
