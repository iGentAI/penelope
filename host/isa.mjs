// The instruction set of the Loom. See DESIGN.md section 1.
export const MAGIC = 0x7eed;
export const MAGIC_N = 0x7eedn << 48n;
export const MEM_SIZE = 0x10000000; // 256 MB: the universe
export const HOST_BASE = MEM_SIZE; // beyond the universe: host scratch (not part of the state)
export const H_PC = HOST_BASE,
  H_FP = HOST_BASE + 4,
  H_FUEL = HOST_BASE + 8,
  H_WHY = HOST_BASE + 12,
  H_LIM = HOST_BASE + 16;
export const H_SEEN = HOST_BASE + 20,
  H_WA = HOST_BASE + 24,
  H_WN = HOST_BASE + 28; // a watched place, its size, and whether anything was written there
export const CARDS = HOST_BASE + 0x10000; // one byte per 4 KB page, set when the page is written
export const ROWS = HOST_BASE + 0x40000,
  ROW_CAP = 2 ** 20 - 20000; // where recorded rows of the Cloth go, 32 bytes each, and how many fit (with room for a late stop)
export const HOST_PAGES = 4 + 512,
  PAGES = 4096 + HOST_PAGES; // 64 KB pages of host scratch, and in all

export const SYS = {
  EVENT: 0x40,
  GC: 0x48,
  TRAP: 0x50,
  WORLD: 0x58,
  HP: 0x80,
  HL: 0x88,
  HANDLER: 0x90,
  STACK: 0x98,
  EV: 0x100,
  EVLEN: 0x148,
  W: 0x200,
  H: 0x208,
  SCALE: 0x210,
  OUT: 0x240,
};
export const CODE_BASE = 0x00010000,
  INBOX = 0x00c00000,
  SCREEN = 0x01000000,
  DATA_BASE = 0x02800000,
  STACK_BASE = 0x02a00000,
  STACK_END = 0x03000000,
  HEAP_BASE = 0x03000000,
  GUARD = 0x02f00000,
  TRAP_STACK = 0x02f80000,
  GC_STACK = 0x02fc0000; // a frame may not begin in GUARD .. GUARD + 64 KB; traps and the collector have stacks of their own
export const NAN = 0x7ff8000000000000n; // the only NaN arithmetic produces

// name, format. Formats: '' none; d da dab dai(a, signed imm b) dau(unsigned b) di(imm16) dl(lit32) dq(lit64)
// m = memory [a+scale*b]; x = indexed; j24, dj16, sw, call, callc, a
const T = {
  0x00: ['HALT', ''],
  0x01: ['MOV', 'da'],
  0x02: ['LDI', 'di'],
  0x03: ['LDW', 'dl'],
  0x04: ['LDC', 'dq'],
  0x05: ['LEA', 'db'],
  0x10: ['ADD', 'dab'],
  0x11: ['SUB', 'dab'],
  0x12: ['MUL', 'dab'],
  0x13: ['DIV', 'dab'],
  0x14: ['REM', 'dab'],
  0x15: ['AND', 'dab'],
  0x16: ['OR', 'dab'],
  0x17: ['XOR', 'dab'],
  0x18: ['SHL', 'dab'],
  0x19: ['SHR', 'dab'],
  0x1a: ['SAR', 'dab'],
  0x1b: ['MULHU', 'dab'],
  0x1c: ['EQ', 'dab'],
  0x1d: ['NE', 'dab'],
  0x1e: ['LT', 'dab'],
  0x1f: ['LE', 'dab'],
  0x20: ['LTU', 'dab'],
  0x28: ['ADDI', 'dai'],
  0x29: ['MULI', 'dai'],
  0x2a: ['ANDI', 'dai'],
  0x2b: ['SHLI', 'dau'],
  0x2c: ['SHRI', 'dau'],
  0x2d: ['SARI', 'dau'],
  0x2e: ['EQI', 'dai'],
  0x2f: ['NEI', 'dai'],
  0x30: ['LTI', 'dai'],
  0x31: ['LEI', 'dai'],
  0x32: ['GTI', 'dai'],
  0x33: ['GEI', 'dai'],
  0x38: ['NEG', 'da'],
  0x39: ['NOT', 'da'],
  0x3a: ['ISZ', 'da'],
  0x3b: ['CLZ', 'da'],
  0x3c: ['CTZ', 'da'],
  0x3d: ['POPC', 'da'],
  0x40: ['FADD', 'dab'],
  0x41: ['FSUB', 'dab'],
  0x42: ['FMUL', 'dab'],
  0x43: ['FDIV', 'dab'],
  0x44: ['FEQ', 'dab'],
  0x45: ['FLT', 'dab'],
  0x46: ['FLE', 'dab'],
  0x47: ['FMIN', 'dab'],
  0x48: ['FMAX', 'dab'],
  0x50: ['FNEG', 'da'],
  0x51: ['FABS', 'da'],
  0x52: ['FSQRT', 'da'],
  0x53: ['FFLOOR', 'da'],
  0x54: ['FCEIL', 'da'],
  0x55: ['FTRUNC', 'da'],
  0x56: ['FNEAR', 'da'],
  0x57: ['I2F', 'da'],
  0x58: ['F2I', 'da'],
  0x60: ['LD8', 'm'],
  0x61: ['LD16', 'm'],
  0x62: ['LD32', 'm'],
  0x63: ['LD32S', 'm'],
  0x64: ['LD', 'm'],
  0x65: ['ST8', 'm'],
  0x66: ['ST16', 'm'],
  0x67: ['ST32', 'm'],
  0x68: ['ST', 'm'],
  0x69: ['LDX8', 'dab'],
  0x6a: ['LDX32', 'dab'],
  0x6b: ['LDX', 'dab'],
  0x6c: ['STX8', 'dab'],
  0x6d: ['STX32', 'dab'],
  0x6e: ['STX', 'dab'],
  0x70: ['AGET', 'dab'],
  0x71: ['ASET', 'dab'],
  0x72: ['BGET', 'dab'],
  0x73: ['BSET', 'dab'],
  0x74: ['LEN', 'da'],
  0x75: ['TAG', 'da'],
  0x76: ['NEW', 'new'],
  0x80: ['JMP', 'j24'],
  0x81: ['JZ', 'dj16'],
  0x82: ['JNZ', 'dj16'],
  0x87: ['SWITCH', 'sw'],
  0x88: ['CALL', 'call'],
  0x89: ['CALLC', 'callc'],
  0x8a: ['RET', 'a'],
  0x8b: ['TRY', 'dj16'],
  0x8c: ['ENDTRY', 'd'],
  0x8d: ['THROW', 'a'],
  0x90: ['SYS', 'dau'],
  0x91: ['COPY', 'dab'],
  0x92: ['FILL32', 'dab'],
};
export const OP = {},
  NAME = [],
  FMT = [];
for (const k in T) {
  OP[T[k][0]] = +k;
  NAME[k] = T[k][0];
  FMT[k] = T[k][1];
}
export const SCALE = {
  0x60: 1,
  0x61: 2,
  0x62: 4,
  0x63: 4,
  0x64: 8,
  0x65: 1,
  0x66: 2,
  0x67: 4,
  0x68: 8,
  0x69: 1,
  0x6a: 4,
  0x6b: 8,
  0x6c: 1,
  0x6d: 4,
  0x6e: 8,
};

// length in bytes of the instruction at pc
export function ilen(i32, pc) {
  const w = i32[pc >> 2],
    op = w & 255;
  if (op === 0x03 || op === 0x88) return 8;
  if (op === 0x04) return 12;
  if (op === 0x87) return 4 + 4 * (w >>> 16);
  return 4;
}
// static cost in picks (COPY/FILL32 add a dynamic part)
export const cost = op => (op === 0x76 || op === 0x8b ? 3 : op === 0x8d ? 2 : 1);

export function disasm(i32, pc, sym) {
  const w = i32[pc >> 2],
    op = w & 255,
    d = (w >> 8) & 255,
    a = (w >> 16) & 255,
    b = w >>> 24,
    sb = w >> 24,
    i16 = w >> 16;
  const n = NAME[op];
  if (!n) return `?? ${(w >>> 0).toString(16)}`;
  const next = pc + ilen(i32, pc),
    h = x => (sym ? sym(x) : '0x' + x.toString(16));
  switch (FMT[op]) {
    case '':
      return n;
    case 'd':
      return `${n} s${d}`;
    case 'a':
      return `${n} s${a}`;
    case 'da':
      return `${n} s${d}, s${a}`;
    case 'db':
      return `${n} s${d}, &s${b}`;
    case 'dab':
      return `${n} s${d}, s${a}, s${b}`;
    case 'dai':
      return `${n} s${d}, s${a}, ${sb}`;
    case 'dau':
      return `${n} s${d}, s${a}, ${b}`;
    case 'di':
      return `${n} s${d}, ${i16}`;
    case 'dl':
      return `${n} s${d}, ${i32[(pc >> 2) + 1]}`;
    case 'dq':
      return `${n} s${d}, 0x${(i32[(pc >> 2) + 2] >>> 0).toString(16)}${(i32[(pc >> 2) + 1] >>> 0).toString(16).padStart(8, '0')}`;
    case 'm':
      return `${n} s${d}, [s${a}+${b * SCALE[op]}]`;
    case 'new':
      return `${n} s${d}, tag ${a}, ${b} words`;
    case 'j24':
      return `${n} ${h(next + 4 * (w >> 8))}`;
    case 'dj16':
      return `${n} s${d}, ${h(next + 4 * i16)}`;
    case 'sw': {
      const k = w >>> 16,
        r = [];
      for (let i = 0; i < k; i++) r.push(h(next + 4 * i32[(pc >> 2) + 1 + i]));
      return `${n} s${d}, [${r.join(' ')}]`;
    }
    case 'call':
      return `${n} +${d}, ${h(i32[(pc >> 2) + 1])}`;
    case 'callc':
      return `${n} +${d}, s${a}`;
  }
}
