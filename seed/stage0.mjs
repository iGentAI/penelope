// PENELOPE seed, stage 0.
// A deliberately small, dynamically typed translator from Weft to JavaScript. Its only purpose is to
// run the Weft compiler (written in Weft) once, so that the compiler can compile itself. It checks no
// types and supports only what the compiler sources use.

export class WeftError extends Error {
  constructor(msg, file, pos, src) {
    let line = 1,
      col = 1;
    for (let i = 0; i < pos && i < src.length; i++) {
      if (src[i] === '\n') {
        line++;
        col = 1;
      } else col++;
    }
    super(`${file}:${line}:${col}: ${msg}`);
  }
}

const KW = new Set([
  'import',
  'type',
  'let',
  'var',
  'fn',
  'if',
  'then',
  'else',
  'match',
  'while',
  'for',
  'in',
  'loop',
  'return',
  'break',
  'continue',
  'true',
  'false',
  'test',
  'mut',
]);
const OPS = [
  '>>>',
  '..=',
  '|>',
  '||',
  '&&',
  '==',
  '!=',
  '<=',
  '>=',
  '<<',
  '>>',
  '->',
  '=>',
  '++',
  '+=',
  '-=',
  '*=',
  '/=',
  '..',
  '#[',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '=',
  '!',
  '&',
  '|',
  '^',
  '~',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  '.',
  ':',
  ';',
  '@',
  '_',
];
const isDigit = c => c >= '0' && c <= '9';
const isLower = c => (c >= 'a' && c <= 'z') || c === '_';
const isUpper = c => c >= 'A' && c <= 'Z';
const isIdent = c => isLower(c) || isUpper(c) || isDigit(c) || c === "'";

export function lex(src, file, from = 0, to = src.length) {
  const toks = [];
  let i = from,
    nl = true,
    sp = true;
  const err = (m, p) => {
    throw new WeftError(m, file, p, src);
  };
  const push = (k, v, p) => {
    toks.push({ k, v, p, nl, sp });
    nl = false;
    sp = false;
  };
  const esc = () => {
    // at the char after the backslash
    const c = src[i++];
    switch (c) {
      case 'n':
        return 10;
      case 't':
        return 9;
      case 'r':
        return 13;
      case '0':
        return 0;
      case 'e':
        return 27;
      case '\\':
        return 92;
      case '"':
        return 34;
      case "'":
        return 39;
      case '$':
        return 36;
      default:
        err('unknown escape \\' + c, i - 1);
    }
  };
  while (i < to) {
    const c = src[i];
    if (c === '\n') {
      nl = true;
      sp = true;
      i++;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      sp = true;
      i++;
      continue;
    }
    if (c === '-' && src[i + 1] === '-') {
      while (i < to && src[i] !== '\n') i++;
      continue;
    }
    const p = i;
    if (isDigit(c)) {
      if (c === '0' && (src[i + 1] === 'x' || src[i + 1] === 'b')) {
        const base = src[i + 1] === 'x' ? 16 : 2;
        i += 2;
        let v = 0;
        while (i < to && isIdent(src[i])) {
          if (src[i] !== '_') v = v * base + parseInt(src[i], base);
          i++;
        }
        push('int', v, p);
        continue;
      }
      while (i < to && (isDigit(src[i]) || src[i] === '_')) i++;
      let fl = false;
      if (src[i] === '.' && isDigit(src[i + 1])) {
        fl = true;
        i++;
        while (i < to && (isDigit(src[i]) || src[i] === '_')) i++;
      }
      if (
        (src[i] === 'e' || src[i] === 'E')
        && (isDigit(src[i + 1]) || ((src[i + 1] === '-' || src[i + 1] === '+') && isDigit(src[i + 2])))
      ) {
        fl = true;
        i += 2;
        while (i < to && isDigit(src[i])) i++;
      }
      const txt = src.slice(p, i).replace(/_/g, '');
      push(fl ? 'float' : 'int', Number(txt), p);
      continue;
    }
    if (isLower(c) && !(c === '_' && !isIdent(src[i + 1] || ' '))) {
      while (i < to && isIdent(src[i])) i++;
      const w = src.slice(p, i);
      push(KW.has(w) ? w : 'id', w, p);
      continue;
    }
    if (isUpper(c)) {
      while (i < to && isIdent(src[i])) i++;
      push('Id', src.slice(p, i), p);
      continue;
    }
    if (c === "'") {
      i++;
      let v;
      if (src[i] === '\\') {
        i++;
        v = esc();
      } else v = src.charCodeAt(i++);
      if (src[i] !== "'") err('unterminated character literal', p);
      i++;
      push('int', v, p);
      continue;
    }
    if (c === '"') {
      if (src.startsWith('"""', i)) {
        const e = src.indexOf('"""', i + 3);
        if (e < 0) err('unterminated raw string', p);
        let s = src.slice(i + 3, e);
        if (s[0] === '\n') s = s.slice(1);
        i = e + 3;
        push('str', [s], p);
        continue;
      }
      i++;
      const parts = [];
      let cur = '';
      for (;;) {
        if (i >= to) err('unterminated string', p);
        const d = src[i];
        if (d === '"') {
          i++;
          break;
        }
        if (d === '\\') {
          i++;
          cur += String.fromCharCode(esc());
          continue;
        }
        if (d === '$' && src[i + 1] === '{') {
          const st = i + 2;
          let depth = 1;
          i += 2;
          while (depth > 0) {
            if (i >= to) err('unterminated interpolation', p);
            const q = src[i];
            if (q === '{') depth++;
            else if (q === '}') depth--;
            else if (q === "'" && !isIdent(src[i - 1])) {
              if (src[i + 1] === '\\') i += 3;
              else {
                i++;
                while (i < to && src[i] !== "'") i++;
              }
            } else if (q === '"') {
              i++;
              while (i < to && src[i] !== '"') {
                if (src[i] === '\\') i++;
                i++;
              }
            }
            i++;
          }
          if (cur !== '') parts.push(cur);
          cur = '';
          parts.push([st, i - 1]);
          continue;
        }
        cur += d;
        i++;
      }
      if (cur !== '' || parts.length === 0) parts.push(cur);
      push('str', parts, p);
      continue;
    }
    let hit = null;
    for (const o of OPS)
      if (src.startsWith(o, i)) {
        hit = o;
        break;
      }
    if (!hit) err(`unexpected character ${JSON.stringify(c)}`, i);
    i += hit.length;
    push(hit, hit, p);
  }
  nl = true;
  push('eof', null, to);
  return toks;
}

const BIN = [
  // precedence climbing table, low to high
  { '|>': 1 },
  { '||': 1 },
  { '&&': 1 },
  { '==': 1, '!=': 1, '<': 1, '<=': 1, '>': 1, '>=': 1 },
  { '++': 2 },
  { '|': 1, '^': 1 },
  { '&': 1 },
  { '<<': 1, '>>': 1, '>>>': 1 },
  { '+': 1, '-': 1 },
  { '*': 1, '/': 1, '%': 1 },
];

export class Parser {
  constructor(src, file) {
    this.src = src;
    this.file = file;
    this.t = lex(src, file);
    this.i = 0;
    this.noRec = false;
  }
  err(m, p = this.t[this.i].p) {
    throw new WeftError(m, this.file, p, this.src);
  }
  get cur() {
    return this.t[this.i];
  }
  is(k) {
    return this.t[this.i].k === k;
  }
  next() {
    return this.t[this.i++];
  }
  eat(k) {
    if (this.is(k)) {
      this.i++;
      return true;
    }
    return false;
  }
  need(k) {
    if (!this.is(k)) this.err(`expected ${k} but found ${this.cur.v ?? this.cur.k}`);
    return this.next();
  }
  withRec(flag, f) {
    const s = this.noRec;
    this.noRec = flag;
    const r = f();
    this.noRec = s;
    return r;
  }

  program() {
    const items = [];
    while (!this.is('eof')) items.push(this.item());
    return items;
  }
  item() {
    const p = this.cur.p;
    if (this.eat('import')) {
      const mod = this.need('Id').v;
      let names = [],
        all = false;
      if (this.is('(') && !this.cur.nl) {
        this.next();
        if (this.eat('..')) all = true;
        else
          while (!this.is(')')) {
            names.push(this.next().v);
            if (!this.eat(',')) break;
          }
        this.need(')');
      }
      return { k: 'Import', p, mod, names, all };
    }
    if (this.eat('type')) return this.typeDecl(p);
    if (this.eat('let')) {
      const pat = this.pattern();
      let ty = null;
      if (this.eat(':')) ty = this.type();
      this.need('=');
      return { k: 'TLet', p, pat, ty, e: this.expr() };
    }
    if (this.eat('var')) {
      const name = this.need('id').v;
      let ty = null;
      if (this.eat(':')) ty = this.type();
      this.need('=');
      return { k: 'TVar', p, name, ty, e: this.expr() };
    }
    if (this.eat('fn')) {
      const name = this.need('id').v;
      return { k: 'TFn', p, name, ...this.fnRest() };
    }
    if (this.eat('test')) {
      const name = this.need('str').v[0];
      return { k: 'TTest', p, name, e: this.block() };
    }
    this.err(`expected a definition but found ${this.cur.v ?? this.cur.k}`);
  }
  tparams() {
    const ps = [];
    if (this.is('<')) {
      this.next();
      while (!this.is('>')) {
        ps.push(this.need('id').v);
        if (!this.eat(',')) break;
      }
      this.need('>');
    }
    return ps;
  }
  typeDecl(p) {
    const name = this.need('Id').v,
      params = this.tparams();
    this.need('=');
    if (this.is('{')) return { k: 'TRec', p, name, params, fields: this.fields() };
    if (this.is('|') || (this.is('Id') && (this.t[this.i + 1].k === '(' || this.t[this.i + 1].k === '|'))) {
      const ctors = [];
      this.eat('|');
      do {
        const c = this.need('Id').v,
          args = [];
        if (this.is('(') && !this.cur.nl) {
          this.next();
          while (!this.is(')')) {
            args.push(this.type());
            if (!this.eat(',')) break;
          }
          this.need(')');
        }
        ctors.push({ name: c, args });
      } while (this.eat('|'));
      return { k: 'TAdt', p, name, params, ctors };
    }
    return { k: 'TAlias', p, name, params, ty: this.type() };
  }
  fields() {
    const fs = [];
    this.need('{');
    while (!this.is('}')) {
      const mut = this.eat('mut');
      const n = this.need('id').v;
      this.need(':');
      fs.push({ name: n, mut, ty: this.type() });
      this.eat(',');
    }
    this.need('}');
    return fs;
  }
  type() {
    const p = this.cur.p;
    if (this.eat('fn')) {
      this.need('(');
      const args = [];
      while (!this.is(')')) {
        args.push(this.type());
        if (!this.eat(',')) break;
      }
      this.need(')');
      this.need('->');
      return { k: 'TyFn', args, ret: this.type() };
    }
    if (this.eat('(')) {
      const args = [];
      while (!this.is(')')) {
        args.push(this.type());
        if (!this.eat(',')) break;
      }
      this.need(')');
      return args.length === 1 ? args[0] : { k: 'TyTup', args };
    }
    if (this.is('id')) return { k: 'TyVar', name: this.next().v };
    let name = this.need('Id').v,
      mod = '';
    if (this.is('.') && this.t[this.i + 1].k === 'Id') {
      this.next();
      mod = name;
      name = this.next().v;
    }
    const args = [];
    if (this.is('<')) {
      this.next();
      while (!this.is('>') && !this.is('>>') && !this.is('>>>')) {
        args.push(this.type());
        if (!this.eat(',')) break;
      }
      this.closeAngle();
    }
    return { k: 'TyCon', p, mod, name, args };
  }
  closeAngle() {
    const t = this.cur;
    if (t.k === '>') {
      this.i++;
      return;
    }
    if (t.k === '>>' || t.k === '>>>') {
      this.t[this.i] = { ...t, k: t.k.slice(1), v: t.k.slice(1), p: t.p + 1 };
      return;
    }
    this.err('expected >');
  }
  fnRest() {
    this.need('(');
    const params = [];
    while (!this.is(')')) {
      const pat = this.pattern();
      let ty = null;
      if (this.eat(':')) ty = this.type();
      params.push({ pat, ty });
      if (!this.eat(',')) break;
    }
    this.need(')');
    let ret = null;
    if (this.eat('->')) ret = this.type();
    const body = this.is('{') ? this.block() : (this.need('='), this.expr());
    return { params, ret, body };
  }
  block() {
    const p = this.need('{').p;
    return this.withRec(false, () => {
      const ss = [];
      while (!this.is('}')) {
        if (this.eat(';')) continue;
        ss.push(this.stmt());
        if (!this.is('}') && !this.is(';') && !this.cur.nl)
          this.err(`expected a new line or ; before ${this.cur.v ?? this.cur.k}`);
      }
      this.need('}');
      return { k: 'Block', p, ss };
    });
  }
  stmt() {
    const p = this.cur.p;
    if (this.eat('let')) {
      const pat = this.pattern();
      let ty = null;
      if (this.eat(':')) ty = this.type();
      this.need('=');
      return { k: 'SLet', p, pat, ty, e: this.expr() };
    }
    if (this.eat('var')) {
      const name = this.need('id').v;
      let ty = null;
      if (this.eat(':')) ty = this.type();
      this.need('=');
      return { k: 'SVar', p, name, ty, e: this.expr() };
    }
    if (this.is('fn') && this.t[this.i + 1].k === 'id') {
      this.next();
      const name = this.next().v;
      return { k: 'SFn', p, name, ...this.fnRest() };
    }
    return { k: 'SExpr', p, e: this.assign() };
  }
  assign() {
    const e = this.expr();
    const t = this.cur;
    if (!t.nl) {
      if (t.k === '=') {
        this.next();
        return { k: 'Assign', p: t.p, l: e, r: this.expr() };
      }
      if (t.k === '+=' || t.k === '-=' || t.k === '*=' || t.k === '/=') {
        this.next();
        const r = this.expr();
        return { k: 'Assign', p: t.p, l: e, r: { k: 'Bin', p: t.p, op: t.k[0], a: e, b: r } };
      }
    }
    return e;
  }
  expr() {
    return this.bin(0);
  }
  bin(level) {
    if (level === BIN.length) return this.unary();
    let a = this.bin(level + 1);
    for (;;) {
      const t = this.cur,
        assoc = BIN[level][t.k];
      if (!assoc) return a;
      if (t.nl && t.k === '-' && !this.t[this.i + 1].sp) return a;
      this.next();
      const b = assoc === 2 ? this.bin(level) : this.bin(level + 1);
      if (t.k === '|>') {
        if (b.k === 'Call') a = { k: 'Call', p: b.p, f: b.f, args: [a, ...b.args] };
        else a = { k: 'Call', p: b.p, f: b, args: [a] };
      } else a = { k: 'Bin', p: t.p, op: t.k, a, b };
      if (assoc === 2) return a;
      if (level === 3) return a;
    }
  }
  unary() {
    const t = this.cur;
    if (t.k === '-' || t.k === '!' || t.k === '~') {
      this.next();
      const a = this.unary();
      if (t.k === '-' && a.k === 'Int') return { ...a, v: -a.v, p: t.p };
      if (t.k === '-' && a.k === 'Float') return { ...a, v: -a.v, p: t.p };
      return { k: 'Un', p: t.p, op: t.k, a };
    }
    return this.postfix(this.primary());
  }
  args() {
    // after '('
    return this.withRec(false, () => {
      const as = [];
      while (!this.is(')')) {
        as.push(this.expr());
        if (!this.eat(',')) break;
      }
      this.need(')');
      return as;
    });
  }
  postfix(e) {
    for (;;) {
      const t = this.cur;
      if (t.k === '(' && !t.nl) {
        this.next();
        e = { k: 'Call', p: t.p, f: e, args: this.args() };
      } else if (t.k === '[' && !t.nl) {
        this.next();
        const i = this.withRec(false, () => this.expr());
        this.need(']');
        e = { k: 'Index', p: t.p, a: e, i };
      } else if (t.k === '.') {
        this.next();
        if (this.is('int')) e = { k: 'Proj', p: t.p, a: e, i: this.next().v };
        else if (this.is('float')) this.err('write (t.0).1 for nested tuple access');
        else e = { k: 'Field', p: t.p, a: e, f: this.need('id').v };
      } else return e;
    }
  }
  primary() {
    const t = this.next(),
      p = t.p;
    switch (t.k) {
      case 'int':
        return { k: 'Int', p, v: t.v };
      case 'float':
        return { k: 'Float', p, v: t.v };
      case 'true':
        return { k: 'Bool', p, v: true };
      case 'false':
        return { k: 'Bool', p, v: false };
      case 'str': {
        if (t.v.length === 1 && typeof t.v[0] === 'string') return { k: 'Str', p, v: t.v[0] };
        return { k: 'Interp', p, parts: t.v.map(x => (typeof x === 'string' ? { k: 'Str', p, v: x } : this.sub(x))) };
      }
      case 'id':
        return { k: 'Var', p, mod: '', name: t.v };
      case '@': {
        const n = this.need('id').v;
        this.need('(');
        return { k: 'Prim', p, name: n, args: this.args() };
      }
      case 'Id': {
        let mod = '',
          name = t.v;
        if (this.is('.') && !this.cur.sp) {
          const n = this.t[this.i + 1];
          if (n.k === 'id') {
            this.next();
            this.next();
            return { k: 'Var', p, mod: name, name: n.v };
          }
          if (n.k === 'Id') {
            this.next();
            this.next();
            mod = name;
            name = n.v;
          }
        }
        if (this.is('{') && !this.noRec && !this.cur.nl) return this.record(p, mod, name);
        return { k: 'Ctor', p, mod, name };
      }
      case '(': {
        const es = this.withRec(false, () => {
          const r = [];
          while (!this.is(')')) {
            let e = this.expr();
            if (this.eat(':')) e = { k: 'Ann', p, e, ty: this.type() };
            r.push(e);
            if (!this.eat(',')) break;
          }
          return r;
        });
        this.need(')');
        if (es.length === 1) return es[0];
        return { k: 'Tuple', p, es };
      }
      case '[':
      case '#[': {
        const es = [];
        let tail = null;
        this.withRec(false, () => {
          while (!this.is(']')) {
            if (this.eat('..')) {
              tail = this.expr();
              break;
            }
            es.push(this.expr());
            if (!this.eat(',')) break;
          }
        });
        this.need(']');
        return t.k === '[' ? { k: 'List', p, es, tail } : { k: 'Arr', p, es };
      }
      case '{':
        this.i--;
        return this.block();
      case 'fn': {
        this.need('(');
        const params = [];
        while (!this.is(')')) {
          const pat = this.pattern();
          let ty = null;
          if (this.eat(':')) ty = this.type();
          params.push({ pat, ty });
          if (!this.eat(',')) break;
        }
        this.need(')');
        let ret = null;
        if (this.eat('->')) ret = this.type();
        return { k: 'Fn', p, params, ret, body: this.is('{') ? this.block() : this.assign() };
      }
      case 'if': {
        const c = this.withRec(true, () => this.expr());
        let a,
          b = null;
        if (this.eat('then')) {
          a = this.assign();
          if (this.eat('else')) b = this.assign();
        } else {
          a = this.block();
          if (this.is('else')) {
            this.next();
            b = this.is('if') ? this.expr() : this.block();
          }
        }
        return { k: 'If', p, c, a, b };
      }
      case 'match': {
        const e = this.withRec(true, () => this.expr()),
          arms = [];
        this.need('{');
        this.withRec(false, () => {
          while (!this.is('}')) {
            if (this.eat(',')) continue;
            const ap = this.cur.p,
              pat = this.pattern();
            let g = null;
            if (this.eat('if')) g = this.expr();
            this.need('=>');
            arms.push({ p: ap, pat, g, e: this.assign() });
          }
        });
        this.need('}');
        return { k: 'Match', p, e, arms };
      }
      case 'while': {
        const c = this.withRec(true, () => this.expr());
        return { k: 'While', p, c, b: this.block() };
      }
      case 'loop':
        return { k: 'While', p, c: { k: 'Bool', p, v: true }, b: this.block() };
      case 'for': {
        const pat = this.pattern();
        this.need('in');
        const it = this.withRec(true, () => {
          const a = this.expr();
          if (this.is('..') || this.is('..=')) {
            const inc = this.next().k === '..=';
            return { k: 'Range', p, a, b: this.expr(), inc };
          }
          return a;
        });
        return { k: 'For', p, pat, it, b: this.block() };
      }
      case 'return':
        return { k: 'Return', p, e: this.cur.nl || this.is('}') || this.is(',') ? null : this.expr() };
      case 'break':
        return { k: 'Break', p };
      case 'continue':
        return { k: 'Continue', p };
    }
    this.i--;
    this.err(`unexpected ${t.v ?? t.k}`);
  }
  sub([a, b]) {
    const q = Object.create(Parser.prototype);
    q.src = this.src;
    q.file = this.file;
    q.t = lex(this.src, this.file, a, b);
    q.i = 0;
    q.noRec = false;
    const e = q.expr();
    if (!q.is('eof')) q.err('unexpected text in interpolation');
    return e;
  }
  record(p, mod, name) {
    this.need('{');
    let base = null;
    const fs = [];
    this.withRec(false, () => {
      while (!this.is('}')) {
        if (this.eat('..')) base = this.expr();
        else {
          const n = this.need('id');
          fs.push([n.v, this.eat(':') ? this.expr() : { k: 'Var', p: n.p, mod: '', name: n.v }]);
        }
        if (!this.eat(',') && !this.cur.nl) break;
      }
    });
    this.need('}');
    return { k: 'Rec', p, mod, name, base, fs };
  }
  // patterns
  pattern() {
    const p = this.cur.p;
    let a = this.patAtom();
    if (this.is('|')) {
      const alts = [a];
      while (this.eat('|')) alts.push(this.patAtom());
      a = { k: 'POr', p, alts };
    }
    return a;
  }
  patAtom() {
    const t = this.next(),
      p = t.p;
    switch (t.k) {
      case '_':
        return { k: 'PAny', p };
      case 'id':
        if (this.eat('@')) return { k: 'PAs', p, name: t.v, a: this.patAtom() };
        return { k: 'PVar', p, name: t.v };
      case '-':
        return { k: 'PInt', p, v: -this.need('int').v };
      case 'int':
        if (this.eat('..=')) return { k: 'PRange', p, a: t.v, b: this.need('int').v };
        return { k: 'PInt', p, v: t.v };
      case 'true':
        return { k: 'PBool', p, v: true };
      case 'false':
        return { k: 'PBool', p, v: false };
      case 'str':
        return { k: 'PStr', p, v: t.v[0] };
      case '(': {
        const ps = [];
        while (!this.is(')')) {
          ps.push(this.pattern());
          if (!this.eat(',')) break;
        }
        this.need(')');
        return ps.length === 1 ? ps[0] : { k: 'PTuple', p, ps };
      }
      case '[': {
        const ps = [];
        let tail = null;
        while (!this.is(']')) {
          if (this.eat('..')) {
            tail = this.is(']') ? { k: 'PAny', p } : this.pattern();
            break;
          }
          ps.push(this.pattern());
          if (!this.eat(',')) break;
        }
        this.need(']');
        return { k: 'PList', p, ps, tail };
      }
      case 'Id': {
        let mod = '',
          name = t.v;
        if (this.is('.') && this.t[this.i + 1].k === 'Id') {
          this.next();
          mod = name;
          name = this.next().v;
        }
        if (this.is('(')) {
          this.next();
          const ps = [];
          while (!this.is(')')) {
            ps.push(this.pattern());
            if (!this.eat(',')) break;
          }
          this.need(')');
          return { k: 'PCtor', p, mod, name, ps };
        }
        if (this.is('{') && !this.cur.nl) {
          this.next();
          const fs = [];
          while (!this.is('}')) {
            if (this.eat('..')) break;
            const n = this.need('id');
            fs.push([n.v, this.eat(':') ? this.pattern() : { k: 'PVar', p: n.p, name: n.v }]);
            if (!this.eat(',')) break;
          }
          this.need('}');
          return { k: 'PRec', p, mod, name, fs };
        }
        return { k: 'PCtor', p, mod, name, ps: null };
      }
    }
    this.i--;
    this.err(`unexpected ${t.v ?? t.k} in pattern`);
  }
}

// ---------------------------------------------------------------------------------------------- emission
let uid = 0;
const js = n => n.replace(/'/g, '$q');

export class World {
  constructor(overrides) {
    this.mods = new Map();
    this.out = [];
    this.overrides = overrides || {};
  }
  add(name, src) {
    const ps = new Parser(src, name + '.weft'),
      items = ps.program();
    const m = { name, items, vals: new Map(), ctors: new Map(), imports: [], src };
    this.mods.set(name, m);
    for (const it of items) {
      if (it.k === 'TFn' || it.k === 'TVar') m.vals.set(it.name, `${name}$${js(it.name)}`);
      else if (it.k === 'TLet') this.patNames(it.pat, n => m.vals.set(n, `${name}$${js(n)}`));
      else if (it.k === 'TAdt')
        it.ctors.forEach((c, i) => m.ctors.set(c.name, { tag: i, arity: c.args.length, name: c.name }));
      else if (it.k === 'Import') m.imports.push(it);
    }
    new Emit(this, m).module();
  }
  patNames(p, f) {
    switch (p.k) {
      case 'PVar':
        f(p.name);
        break;
      case 'PAs':
        f(p.name);
        this.patNames(p.a, f);
        break;
      case 'PTuple':
      case 'PList':
        p.ps.forEach(q => this.patNames(q, f));
        if (p.tail) this.patNames(p.tail, f);
        break;
      case 'PCtor':
        (p.ps || []).forEach(q => this.patNames(q, f));
        break;
      case 'PRec':
        p.fs.forEach(([, q]) => this.patNames(q, f));
        break;
      case 'POr':
        this.patNames(p.alts[0], f);
        break;
    }
  }
  lookup(m, kind, mod, name) {
    const tbl = x => (kind === 'v' ? x.vals : x.ctors);
    if (mod) {
      const o = this.mods.get(mod);
      return o && tbl(o).get(name);
    }
    if (tbl(m).has(name)) return tbl(m).get(name);
    for (const im of m.imports) {
      const o = this.mods.get(im.mod);
      if (o && (im.all || im.names.includes(name)) && tbl(o).has(name)) return tbl(o).get(name);
    }
    const pre = this.mods.get('Prelude');
    return pre && tbl(pre).get(name);
  }
}

class Emit {
  constructor(w, m) {
    this.w = w;
    this.m = m;
    this.lines = w.out;
    this.env = new Map();
  }
  err(msg, p) {
    throw new WeftError(msg, this.m.name + '.weft', p, this.m.src);
  }
  o(s) {
    this.lines.push(s);
  }
  fresh(n = 't') {
    return `${js(n)}$${++uid}`;
  }
  scope(f) {
    const e = this.env;
    this.env = new Map(e);
    const r = f();
    this.env = e;
    return r;
  }
  module() {
    for (const it of this.m.items) {
      const nm = `${this.m.name}$${js(it.name || '')}`;
      if (it.k === 'TFn') {
        const ov = this.w.overrides[`${this.m.name}.${it.name}`];
        if (ov) this.o(`const ${nm} = $over[${JSON.stringify(`${this.m.name}.${it.name}`)}];`);
        else this.fn(`function ${nm}`, it);
      } else if (it.k === 'TVar') {
        this.o(`let ${nm};`);
        this.o('{');
        this.st(it.e, nm);
        this.o('}');
      } else if (it.k === 'TLet') {
        const names = [];
        this.w.patNames(it.pat, n => names.push(n));
        for (const n of names) this.o(`let ${this.m.name}$${js(n)};`);
        this.o('{');
        const t = this.fresh();
        this.o(`let ${t};`);
        this.st(it.e, t);
        this.bind(it.pat, t, (n, v) => this.o(`${this.m.name}$${js(n)} = ${v};`));
        this.o('}');
      }
    }
  }
  fn(head, f) {
    this.scope(() => {
      const ps = f.params.map(q => (q.pat.k === 'PVar' ? this.fresh(q.pat.name) : this.fresh('p')));
      this.o(`${head}(${ps.join(', ')}) {`);
      f.params.forEach((q, i) => {
        if (q.pat.k === 'PVar') this.env.set(q.pat.name, ps[i]);
        else this.bind(q.pat, ps[i]);
      });
      this.st(f.body, 'return');
      this.o('}');
    });
  }
  // bind an irrefutable (already tested) pattern
  bind(p, v, f) {
    f =
      f
      || ((n, x) => {
        const j = this.fresh(n);
        this.env.set(n, j);
        this.o(`let ${j} = ${x};`);
      });
    switch (p.k) {
      case 'PVar':
        f(p.name, v);
        break;
      case 'PAs':
        f(p.name, v);
        this.bind(p.a, v, f);
        break;
      case 'PTuple':
        p.ps.forEach((q, i) => this.bind(q, `${v}[${i}]`, f));
        break;
      case 'PCtor':
        (p.ps || []).forEach((q, i) => this.bind(q, `${v}.a[${i}]`, f));
        break;
      case 'PRec':
        p.fs.forEach(([n, q]) => this.bind(q, `${v}.${js(n)}`, f));
        break;
      case 'PList':
        p.ps.forEach(q => {
          this.bind(q, `${v}.a[0]`, f);
          v = `${v}.a[1]`;
        });
        if (p.tail) this.bind(p.tail, v, f);
        break;
    }
  }
  test(p, v) {
    // JS boolean expression or null when always true
    const all = a => {
      a = a.filter(x => x);
      return a.length ? a.join(' && ') : null;
    };
    switch (p.k) {
      case 'PInt':
        return `${v} === ${p.v}`;
      case 'PBool':
        return `${v} === ${p.v}`;
      case 'PStr':
        return `${v} === ${JSON.stringify(p.v)}`;
      case 'PRange':
        return `(${v} >= ${p.a} && ${v} <= ${p.b})`;
      case 'PAs':
        return this.test(p.a, v);
      case 'PTuple':
        return all(p.ps.map((q, i) => this.test(q, `${v}[${i}]`)));
      case 'PRec':
        return all(p.fs.map(([n, q]) => this.test(q, `${v}.${js(n)}`)));
      case 'POr':
        return '(' + p.alts.map(q => this.test(q, v) || 'true').join(' || ') + ')';
      case 'PCtor': {
        const c = this.w.lookup(this.m, 'c', p.mod, p.name);
        if (!c) this.err(`unknown constructor ${p.name}`, p.p);
        if ((p.ps ? p.ps.length : 0) !== c.arity) this.err(`constructor ${p.name} takes ${c.arity} arguments`, p.p);
        if (c.arity === 0) return `${v} === ${c.tag}`;
        return all([`${v}.t === ${c.tag}`, ...(p.ps || []).map((q, i) => this.test(q, `${v}.a[${i}]`))]);
      }
      case 'PList': {
        const ts = [];
        for (const q of p.ps) {
          ts.push(`${v}.t === 1`);
          ts.push(this.test(q, `${v}.a[0]`));
          v = `${v}.a[1]`;
        }
        if (p.tail) ts.push(this.test(p.tail, v));
        else ts.push(`${v} === 0`);
        return all(ts);
      }
    }
    return null;
  }
  atom(s) {
    return /^(-?[\w$.]+|"([^"\\]|\\.)*")$/.test(s);
  }
  exs(es) {
    // evaluate in order, protecting earlier values from later hoisted statements
    const rs = [];
    es.forEach(e => {
      const at = this.lines.length,
        r = this.ex(e);
      if (this.lines.length > at) {
        const ins = [];
        for (let j = 0; j < rs.length; j++)
          if (!/^(-?\d[\w.]*|"([^"\\]|\\.)*")$/.test(rs[j])) {
            const t = this.fresh();
            ins.push(`const ${t} = ${rs[j]};`);
            rs[j] = t;
          }
        this.lines.splice(at, 0, ...ins);
      }
      rs.push(r);
    });
    return rs;
  }
  value(mod, name, p) {
    if (!mod && this.env.has(name)) return this.env.get(name);
    const v = this.w.lookup(this.m, 'v', mod, name);
    if (!v && !mod && name === 'len') return '$prim.len';
    if (!v) this.err(`unknown name ${mod ? mod + '.' : ''}${name}`, p);
    return v;
  }
  hoist(e) {
    const t = this.fresh();
    this.o(`let ${t};`);
    this.st(e, t);
    return t;
  }
  ex(e) {
    switch (e.k) {
      case 'Int':
      case 'Float':
        return `${Object.is(e.v, -0) ? '-0' : e.v}`;
      case 'Bool':
        return `${e.v}`;
      case 'Str':
        return JSON.stringify(e.v);
      case 'Interp':
        return (
          '('
          + this.exs(e.parts)
            .map(x => `$show(${x})`)
            .join(' + ')
          + ')'
        );
      case 'Var':
        return this.value(e.mod, e.name, e.p);
      case 'Ctor': {
        const c = this.w.lookup(this.m, 'c', e.mod, e.name);
        if (!c) this.err(`unknown constructor ${e.name}`, e.p);
        if (c.arity === 0) return `${c.tag}`;
        const ps = Array.from({ length: c.arity }, (_, i) => 'x' + i).join(', ');
        return `((${ps}) => new $D(${c.tag}, [${ps}]))`;
      }
      case 'Call': {
        if (e.f.k === 'Ctor') {
          const c = this.w.lookup(this.m, 'c', e.f.mod, e.f.name);
          if (!c) this.err(`unknown constructor ${e.f.name}`, e.p);
          if (c.arity !== e.args.length) this.err(`constructor ${e.f.name} takes ${c.arity} arguments`, e.p);
          return `new $D(${c.tag}, [${this.exs(e.args).join(', ')}])`;
        }
        const [f, ...as] = this.exs([e.f, ...e.args]);
        return `${f}(${as.join(', ')})`;
      }
      case 'Prim':
        return `$prim.${e.name}(${this.exs(e.args).join(', ')})`;
      case 'Bin': {
        if (e.op === '&&' || e.op === '||') {
          const a = this.ex(e.a),
            at = this.lines.length,
            b = this.ex(e.b);
          if (this.lines.length > at) {
            // right side needs statements: do it lazily
            const tail = this.lines.splice(at),
              t = this.fresh();
            this.o(`let ${t} = ${a};`);
            this.o(`if (${e.op === '&&' ? t : '!' + t}) {`);
            this.lines.push(...tail);
            this.o(`${t} = ${b};`);
            this.o('}');
            return t;
          }
          return `(${a} ${e.op} ${b})`;
        }
        const [a, b] = this.exs([e.a, e.b]);
        switch (e.op) {
          case '==':
            return `$eq(${a}, ${b})`;
          case '!=':
            return `!$eq(${a}, ${b})`;
          case '++':
            return `$cat(${a}, ${b})`;
          case '/':
            return `Math.trunc(${a} / ${b})`;
          case '&':
            return `$and(${a}, ${b})`;
          case '|':
            return `$or(${a}, ${b})`;
          case '^':
            return `$xor(${a}, ${b})`;
          case '<<':
            return `(${a} * 2 ** (${b}))`;
          case '>>':
          case '>>>':
            return `Math.floor(${a} / 2 ** (${b}))`;
          default:
            return `(${a} ${e.op} ${b})`;
        }
      }
      case 'Un': {
        const a = this.ex(e.a);
        return e.op === '~' ? `(-1 - ${a})` : `(${e.op}${a})`;
      }
      case 'Tuple':
        return e.es.length ? `[${this.exs(e.es).join(', ')}]` : '0';
      case 'Arr':
        return `[${this.exs(e.es).join(', ')}]`;
      case 'List': {
        const xs = this.exs(e.tail ? [...e.es, e.tail] : e.es);
        let r = e.tail ? xs.pop() : '0';
        while (xs.length) r = `new $D(1, [${xs.pop()}, ${r}])`;
        return r;
      }
      case 'Field':
        return `${this.ex(e.a)}.${js(e.f)}`;
      case 'Proj':
        return `${this.ex(e.a)}[${e.i}]`;
      case 'Index': {
        const [a, i] = this.exs([e.a, e.i]);
        return `$idx(${a}, ${i})`;
      }
      case 'Rec': {
        const vs = this.exs(e.base ? [e.base, ...e.fs.map(f => f[1])] : e.fs.map(f => f[1]));
        const b = e.base ? `...${vs.shift()}, ` : '';
        return `({ ${b}${e.fs.map((f, i) => `${js(f[0])}: ${vs[i]}`).join(', ')} })`;
      }
      case 'Ann':
        return this.ex(e.e);
      case 'Fn': {
        const n = this.fresh('f');
        this.fn(`const ${n} = function`, e);
        return n;
      }
      default:
        return this.hoist(e);
    }
  }
  // statement: dest = null (discard) | 'return' | variable
  put(dest, v) {
    this.o(dest === 'return' ? `return ${v};` : dest ? `${dest} = ${v};` : `${v};`);
  }
  st(e, dest) {
    switch (e.k) {
      case 'Block': {
        this.o('{');
        this.scope(() => {
          // local functions are visible to each other within a run of fn statements
          e.ss.forEach((s, i) => {
            const last = i === e.ss.length - 1;
            if (s.k === 'SFn' && !(i > 0 && e.ss[i - 1].k === 'SFn'))
              for (let j = i; j < e.ss.length && e.ss[j].k === 'SFn'; j++)
                this.env.set(e.ss[j].name, this.fresh(e.ss[j].name));
            if (s.k === 'SExpr') this.st(s.e, last ? dest : null);
            else if (s.k === 'SLet') {
              const v = this.ex(s.e);
              const t = this.fresh();
              this.o(`const ${t} = ${v};`);
              this.bind(s.pat, t);
            } else if (s.k === 'SVar') {
              const v = this.ex(s.e);
              const j = this.fresh(s.name);
              this.env.set(s.name, j);
              this.o(`let ${j} = ${v};`);
            } else if (s.k === 'SFn') this.fn(`function ${this.env.get(s.name)}`, s);
            if (last && s.k !== 'SExpr' && dest) this.put(dest, '0');
          });
          if (!e.ss.length && dest) this.put(dest, '0');
        });
        this.o('}');
        return;
      }
      case 'If': {
        const c = this.ex(e.c);
        this.o(`if (${c}) {`);
        this.st(e.a, dest);
        if (e.b) {
          this.o('} else {');
          this.st(e.b, dest);
        } else if (dest) {
          this.o('} else {');
          this.put(dest, '0');
        }
        this.o('}');
        return;
      }
      case 'Match': {
        const v = this.ex(e.e),
          t = this.fresh('m'),
          L = this.fresh('L');
        this.o(`const ${t} = ${v};`);
        this.o(`${L}: {`);
        for (const a of e.arms) {
          const alts =
            a.pat.k === 'POr'
            && (() => {
              let any = false;
              this.w.patNames(a.pat, () => (any = true));
              return any;
            })()
              ? a.pat.alts
              : [a.pat];
          for (const q of alts) {
            this.o(`if (${this.test(q, t) || 'true'}) {`);
            this.scope(() => {
              this.bind(q, t);
              if (a.g) this.o(`if (${this.ex(a.g)}) {`);
              this.st(a.e, dest);
              this.o(`break ${L};`);
              if (a.g) this.o('}');
            });
            this.o('}');
          }
        }
        this.o(`$fail("match failure at ${this.m.name}:${e.p}");`);
        this.o('}');
        return;
      }
      case 'While': {
        this.o('while (true) {');
        const c = this.ex(e.c);
        if (c !== 'true') this.o(`if (!(${c})) break;`);
        this.st(e.b, null);
        this.o('}');
        if (dest) this.put(dest, '0');
        return;
      }
      case 'For': {
        this.scope(() => {
          if (e.it.k === 'Range') {
            const [a, b] = this.exs([e.it.a, e.it.b]),
              i = this.fresh('i'),
              n = this.fresh('n');
            this.o(`for (let ${i} = ${a}, ${n} = ${b}; ${i} ${e.it.inc ? '<=' : '<'} ${n}; ${i}++) {`);
            this.bind(e.pat, i);
          } else {
            const v = this.ex(e.it),
              x = this.fresh('x');
            this.o(`for (const ${x} of $iter(${v})) {`);
            this.bind(e.pat, x);
          }
          this.st(e.b, null);
          this.o('}');
        });
        if (dest) this.put(dest, '0');
        return;
      }
      case 'Assign': {
        const l = e.l;
        if (l.k === 'Var') {
          const v = this.ex(e.r);
          this.o(`${this.value(l.mod, l.name, l.p)} = ${v};`);
        } else if (l.k === 'Field') {
          const [a, r] = this.exs([l.a, e.r]);
          this.o(`${a}.${js(l.f)} = ${r};`);
        } else if (l.k === 'Index') {
          const [a, i, r] = this.exs([l.a, l.i, e.r]);
          this.o(`$set(${a}, ${i}, ${r});`);
        } else this.err('cannot assign to this', e.p);
        if (dest) this.put(dest, '0');
        return;
      }
      case 'Return':
        if (e.e) this.st(e.e, 'return');
        else this.o('return 0;');
        return;
      case 'Break':
        this.o('break;');
        return;
      case 'Continue':
        this.o('continue;');
        return;
      default:
        this.put(dest, this.ex(e));
    }
  }
}

export const RUNTIME = `
class $D { constructor(t, a) { this.t = t; this.a = a; } }
const $fail = m => { throw new Error(m); };
const $eq = (a, b) => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (a instanceof $D) { if (!(b instanceof $D) || a.t !== b.t) return false; for (let i = 0; i < a.a.length; i++) if (!$eq(a.a[i], b.a[i])) return false; return true; }
  if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!$eq(a[i], b[i])) return false; return true; }
  for (const k in a) if (!$eq(a[k], b[k])) return false; return true;
};
const $show = x => typeof x === 'string' ? x : String(x);
const $cat = (a, b) => typeof a === 'string' ? a + b : (() => { const xs = []; while (a !== 0) { xs.push(a.a[0]); a = a.a[1]; } while (xs.length) b = new $D(1, [xs.pop(), b]); return b; })();
const $big = (f, a, b) => { if (a >= 0 && b >= 0 && a <= 0x7fffffff && b <= 0x7fffffff) return f(a, b); return null; };
const $and = (a, b) => $big((x, y) => x & y, a, b) ?? Number(BigInt.asIntN(64, BigInt(a) & BigInt(b)));
const $or = (a, b) => $big((x, y) => x | y, a, b) ?? Number(BigInt.asIntN(64, BigInt(a) | BigInt(b)));
const $xor = (a, b) => $big((x, y) => x ^ y, a, b) ?? Number(BigInt.asIntN(64, BigInt(a) ^ BigInt(b)));
const $idx = (a, i) => { if (!(i >= 0 && i < a.length)) $fail('index ' + i + ' out of ' + a.length); return typeof a === 'string' ? a.charCodeAt(i) : a[i]; };
const $set = (a, i, v) => { if (!(i >= 0 && i < a.length)) $fail('index ' + i + ' out of ' + a.length); a[i] = v; };
function* $list(l) { while (l !== 0) { yield l.a[0]; l = l.a[1]; } }
const $iter = x => { if (x === 0 || x instanceof $D) return $list(x); if (typeof x === 'string') return Array.from(x, c => c.charCodeAt(0)); return x; };
`;

// Translate and instantiate a set of modules: [{name, src}], returns an accessor for top-level values.
export function load(mods, prim, overrides) {
  const w = new World(overrides);
  for (const m of mods) w.add(m.name, m.src);
  const names = [];
  for (const m of w.mods.values()) for (const v of m.vals.values()) names.push(v);
  const code = `${RUNTIME}\n$over['Prelude.attempt'] = f => { try { return new $D(0, [f()]); } catch (e) { if (e instanceof RangeError || e instanceof TypeError) throw e; return new $D(1, [e.message]); } };\n${w.out.join('\n')}\nreturn { ${names.join(', ')}, $D };`;
  return new Function('$prim', '$over', code)(prim, overrides || {});
}
