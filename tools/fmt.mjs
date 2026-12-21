// Sets Weft programs in lines that fit into the workshop: node tools/fmt.mjs [--check] file.weft ...
// A line that fits stays as it was written. One that is too long is broken: blocks into statements, matches into their cases, calls and
// lists into their parts, and all else at its loosest sign. Of several ways the one with the fewest lines is taken. The words and signs of
// a program remain the same; only separators at the ends of lines go. (That the compiler makes the same of it is for the mirror to say.)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
export const WIDTH = 96;
const PAIR = { '(': ')', '[': ']', '#[': ']', '{': '}' },
  OPS = [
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
  ],
  word = c => c !== undefined && /[A-Za-z0-9_']/.test(c);

// ---- words and signs, each with what stands before it: how many line ends (nl), any space (sp)
export function lex(src) {
  const out = [];
  let i = 0,
    nl = 1,
    sp = true;
  const push = (k, j) => {
    out.push({ k, s: src.slice(i, j), a: i, b: j, nl, sp });
    i = j;
    nl = 0;
    sp = false;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') {
      nl++;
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
      let j = src.indexOf('\n', i);
      if (j < 0) j = src.length;
      push('comment', j);
      continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^(0[xb][0-9A-Za-z_]+|[0-9][0-9_]*(\.[0-9][0-9_]*)?([eE][-+]?[0-9]+)?)/.exec(src.slice(i, i + 80));
      push('num', i + m[0].length);
      continue;
    }
    if (/[A-Za-z]/.test(c) || (c === '_' && word(src[i + 1]))) {
      let j = i;
      while (word(src[j])) j++;
      push('word', j);
      continue;
    }
    if (c === "'") {
      const j = src.indexOf("'", src[i + 1] === '\\' ? i + 3 : i + 2);
      push('char', j + 1);
      continue;
    }
    if (c === '"') {
      if (src.startsWith('"""', i)) {
        push('raw', src.indexOf('"""', i + 3) + 3);
        continue;
      }
      let j = i + 1;
      for (;;) {
        const d = src[j];
        if (d === undefined) throw new Error('a text without an end');
        if (d === '"') {
          j++;
          break;
        }
        if (d === '\\') {
          j += 2;
          continue;
        }
        if (d === '$' && src[j + 1] === '{') {
          let depth = 1;
          j += 2;
          while (depth) {
            const q = src[j];
            if (q === '{') depth++;
            else if (q === '}') depth--;
            else if (q === "'" && !word(src[j - 1])) {
              if (src[j + 1] === '\\') j += 3;
              else {
                j++;
                while (src[j] !== "'") j++;
              }
            } else if (q === '"') {
              j++;
              while (src[j] !== '"') {
                if (src[j] === '\\') j++;
                j++;
              }
            }
            j++;
          }
          continue;
        }
        j++;
      }
      push('text', j);
      continue;
    }
    const o = OPS.find(o => src.startsWith(o, i)) || c;
    push('op', i + o.length);
  }
  return out;
}
// What has been broken may show better places to break it: so it is done again until nothing moves any more
export function format(src, width = WIDTH) {
  for (let i = 0; i < 30; i++) {
    const next = once(src, width);
    if (next === src) return src;
    src = next;
  }
  throw new Error('it does not settle');
}
function once(src, width) {
  const toks = lex(src),
    col = a => a - (src.lastIndexOf('\n', a - 1) + 1);
  let at = 0;
  // ---- the tree of brackets. Every node knows its text on one line, if it can stand on one
  const seq = close => {
    const r = [];
    while (at < toks.length) {
      const t = toks[at];
      if (t.k === 'op' && t.s === close) return r;
      at++;
      if (t.k === 'op' && PAIR[t.s]) {
        const g = { open: t, items: seq(PAIR[t.s]), close: toks[at++], nl: t.nl, sp: t.sp, a: t.a };
        if (!g.close) throw new Error('an open bracket at ' + t.a);
        g.b = g.close.b;
        const f = flat(g.items);
        g.flat =
          f === null || g.close.nl || (g.items[0] && g.items[0].nl)
            ? null
            : t.s + (g.items.length && g.items[0].sp ? ' ' : '') + f + (g.close.sp ? ' ' : '') + g.close.s;
        r.push(g);
      } else {
        t.flat = t.k === 'comment' || t.s.includes('\n') ? null : t.s;
        r.push(t);
      }
    }
    return r;
  };
  const flat = ns => {
      let s = '';
      for (let i = 0; i < ns.length; i++) {
        const n = ns[i];
        if (n.flat === null || (i && n.nl)) return null;
        s += (i && n.sp ? ' ' : '') + n.flat;
      }
      return s;
    },
    is = (n, s) => (n && n.k === 'op' ? n.s === s : n && n.k === 'word' && n.s === s),
    L = (i, s) => ({ i, s });
  const split = (ns, sep) => {
    const r = [];
    let c = [];
    for (const n of ns)
      if (is(n, sep)) {
        r.push(c);
        c = [];
      } else c.push(n);
    if (c.length) r.push(c);
    return r.filter(x => x.length);
  };
  // what a pair of braces holds: statements, the cases of a match, or the parts of a record
  const kind = g =>
    g.open.s !== '{'
      ? 'parts'
      : g.items.some(n => is(n, '=>'))
        ? 'cases'
        : (g.items[0] && is(g.items[0], '..'))
            || (g.items.some(n => is(n, ',')) && !g.items.some(n => is(n, ';')))
            || (g.items[1] && is(g.items[1], ':') && g.items[0].k === 'word')
            || is(g.items[0], 'mut')
          ? 'parts'
          : 'statements';
  const heavy = c => c[0] && ['if', 'for', 'while', 'loop', 'match', 'return', 'fn', 'else'].includes(c[0].s),
    memo = new Map(),
    over = ls => ls.reduce((n, l) => n + Math.max(0, l.i + l.s.length - width), 0),
    cost = ls => ls.length + 6 * over(ls);
  const join = (ls, tail) => {
      ls = ls.slice();
      const l = ls[ls.length - 1];
      ls[ls.length - 1] = L(l.i, l.s + tail);
      return ls;
    },
    remark = (t, i) => {
      const m = /^--( ?)(.*)$/.exec(t),
        r = [];
      let s = '--';
      for (const w of m[2].split(' ')) {
        if (i + s.length + 1 + w.length > width && s !== '--') {
          r.push(L(i, s));
          s = '--';
        }
        s += ' ' + w;
      }
      r.push(L(i, s));
      return r;
    };
  // several units one after the other, as many to a line as fit; `alone`: units that want a line for themselves; sep: what stands between two on a line, end: what stays at the end of a line
  const fill = (units, ind, sep, end, alone) => {
    const out = [];
    let cur = null;
    units.forEach((c, k) => {
      const last = k === units.length - 1,
        f = flat(c),
        tail = last ? '' : end;
      if (f !== null && ind + f.length + tail.length <= width && !alone(c)) {
        if (cur !== null && ind + cur.length + sep.length + f.length + tail.length <= width) cur += sep + f;
        else {
          if (cur !== null) out.push(L(ind, cur + end));
          cur = f;
        }
      } else {
        if (cur !== null) {
          out.push(L(ind, cur + end));
          cur = null;
        }
        out.push(...join(clause(c, ind), tail));
      }
    });
    if (cur !== null) out.push(L(ind, cur));
    return out;
  };
  // the lines of a sequence as they were written: { rel: how much further in than the others, nodes, blank: an empty line before }
  const rows = ns => {
    const r = [];
    for (const n of ns) {
      if (!r.length || n.nl) r.push({ nodes: [n], blank: r.length && n.nl > 1, own: n.nl > 0, col: col(n.a) });
      else r[r.length - 1].nodes.push(n);
    }
    const base = Math.min(...r.filter(x => x.own).map(x => x.col));
    for (const x of r) x.rel = x.own ? x.col - base : 0;
    return r;
  };
  const row = (r, ind, what) => {
    // one such line, set anew if it has to be
    const i = ind + r.rel;
    let ns = r.nodes,
      note = null;
    const whole = src.slice(ns[0].a, ns[ns.length - 1].b);
    if (!whole.includes('\n') && i + whole.length <= width) return [L(i, whole)];
    if (ns.length === 1 && ns[0].k === 'comment') {
      const m = /^-- -{8,} (.*)$/.exec(whole);
      return m || /^--   /.test(whole)
        ? [L(i, m ? `-- ${'-'.repeat(Math.max(4, width - i - 4 - m[1].length))} ${m[1]}` : whole)]
        : remark(whole, i);
    }
    if (ns.length === 1 && ns[0].k === 'raw') return [L(i, whole)];
    if (ns[ns.length - 1].k === 'comment') {
      note = ns[ns.length - 1].s;
      ns = ns.slice(0, -1);
    }
    const f = flat(ns),
      above = note ? remark(note, i) : [],
      sep = what === 'statements' ? ';' : ',';
    if (f !== null && i + f.length <= width) return [...above, L(i, f)];
    const ends = is(ns[ns.length - 1], sep) ? sep : '',
      us = what === 'top' ? [ns] : split(ns, sep);
    if (what === 'statements') return [...above, ...fill(us, i, '; ', '', heavy)];
    if (what === 'cases') {
      const short = us.every(c => (flat(c) || 'x'.repeat(99)).length <= 30);
      return [...above, ...(short ? fill(us, i, ', ', '', () => false) : us.flatMap(c => clause(c, i)))];
    }
    if (us.length === 1) return [...above, ...join(clause(us[0], i), ends)];
    return [
      ...above,
      ...join(
        fill(us, i, ', ', ',', () => false),
        ends,
      ),
    ];
  };
  const body = (g, ind) => {
    if (!g.items.length) return [];
    const w = kind(g),
      out = [];
    for (const r of paragraphs(rows(g.items))) {
      if (r.blank && out.length) out.push(L(0, ''));
      out.push(...(r.lines ? r.lines.map(s => L(ind + r.rel, s)) : row(r, ind, w)));
    }
    return out;
  };
  // remarks of several lines are set anew together if one of them is too long
  const paragraphs = rs => {
    const out = [];
    for (let k = 0; k < rs.length; k++) {
      const r = rs[k],
        lone = x =>
          x && x.nodes.length === 1 && x.nodes[0].k === 'comment' && x.own && !/^-- (-{4,}|  )/.test(x.nodes[0].s);
      if (!lone(r)) {
        out.push(r);
        continue;
      }
      let e = k;
      while (lone(rs[e + 1]) && !rs[e + 1].blank && rs[e + 1].rel === r.rel) e++;
      const all = rs.slice(k, e + 1),
        long = all.some(x => x.col + x.nodes[0].s.length > width);
      if (!long) out.push(...all);
      else
        out.push({
          ...r,
          lines: remark('-- ' + all.map(x => x.nodes[0].s.replace(/^-- ?/, '')).join(' '), r.col).map(l => l.s),
        });
      k = e;
    }
    return out;
  };
  // as it was written, with what is nested in it going over several lines. I and cur: the line that is being written
  const inline = (ns, ind) => {
    const out = [];
    let I = ind,
      cur = '',
      bare = true;
    const add = (n, s) => {
        cur += (bare || !n.sp ? '' : ' ') + s;
        bare = false;
      },
      flush = () => {
        if (cur) out.push(L(I, cur));
        cur = '';
        bare = true;
      };
    // a pair of brackets with its contents below it, and the closing one on a line of its own
    const below = (n, lines) => {
      flush();
      out.push(...lines);
      cur = n.close.s;
      bare = false;
    };
    const put = n => {
      if (n.flat !== null || !n.open) {
        const s = n.flat ?? n.s;
        if (n.open && n.open.s === '{' && n.items.length && I + cur.length + 1 + s.length > width) {
          add(n, n.open.s);
          below(n, body(n, I + 2));
        } else add(n, s);
        return;
      }
      add(n, n.open.s);
      if (!n.items.length) {
        if (n.close.nl) below(n, []);
        else cur += n.close.s;
        return;
      }
      const rs = rows(n.items),
        w = kind(n);
      if (rs.length === 1 && !rs[0].own && !n.close.nl) {
        for (const q of n.items) put(q);
        cur += (n.close.sp ? ' ' : '') + n.close.s;
        return;
      } // the line ends lie deeper
      let rest = rs;
      if (!rs[0].own) {
        const f = rs[0].nodes,
          t = src.slice(f[0].a, f[f.length - 1].b);
        if (!t.includes('\n') && I + cur.length + 1 + t.length <= width) {
          cur += (f[0].sp ? ' ' : '') + t;
          rest = rs.slice(1);
        }
      }
      const ls = [];
      for (const r of paragraphs(rest)) {
        if (r.blank && (ls.length || r !== rest[0])) ls.push(L(0, ''));
        ls.push(...(r.lines ? r.lines.map(s => L(I + 2 + r.rel, s)) : row(r, I + 2, w)));
      }
      if (n.close.nl || !ls.length || n.open.s === '{') below(n, ls);
      else {
        flush();
        const l = ls.pop();
        out.push(...ls);
        const back = I;
        I = l.i;
        cur = l.s + (n.close.sp ? ' ' : '') + n.close.s;
        bare = false;
        if (!ns.length) I = back;
      }
    };
    for (const n of ns) put(n);
    flush();
    return out;
  };
  // One statement, case, part or definition. The first line begins at `ind`
  const clause = (ns, ind) => {
    const f = flat(ns);
    if (f !== null && ind + f.length <= width) return [L(ind, f)];
    const key = `${ns[0].a},${ns[ns.length - 1].b},${ind}`,
      had = memo.get(key);
    if (had) return had;
    const c = [];
    const cand = (ls, more = 0) => {
      if (ls) c.push([cost(ls) + more, ls]);
    };
    if (f === null) cand(inline(ns, ind), -1);
    const eq = ns.findIndex((n, k) => k && (is(n, '=') || is(n, '=>'))),
      start = ns[0].s;
    // a chain of ifs: every else begins a line
    {
      const parts = [];
      let cur = [];
      ns.forEach((n, k) => {
        if (is(n, 'else') && k) {
          parts.push(cur);
          cur = [];
        }
        cur.push(n);
      });
      parts.push(cur);
      const lead = start === 'if' || start === 'else';
      if (parts.length > 1) {
        if (lead)
          cand(
            parts.flatMap(p => clause(p, ind)),
            -0.5,
          );
        else if (eq > 0 && is(ns[eq + 1], 'if')) {
          const h = flat(ns.slice(0, eq + 1));
          if (h !== null) cand([L(ind, h), ...clause(ns.slice(eq + 1), ind + 2)]);
          const first = clause(parts[0], ind);
          cand([...first, ...parts.slice(1).flatMap(p => clause(p, ind + 2))], first.length > 1 ? 3 : 0);
        } else cand([...clause(parts[0], ind), ...parts.slice(1).flatMap(p => clause(p, ind + 2))], 0.5);
        if (c.length) {
          c.sort((a, b) => a[0] - b[0]);
          memo.set(key, c[0][1]);
          return c[0][1];
        }
      }
    }
    // a pair of brackets is opened; if the last thing in it is again a pair of brackets, both at once
    const open = (before, g, after) => {
      if (after === null || before === null) return;
      const head = before + (before && g.sp ? ' ' : '') + g.open.s;
      if (g.items.length) {
        const lines = body(g, ind + 2),
          record = g.open.s === '{';
        cand([L(ind, head), ...lines, L(ind, g.close.s + after)], record ? -0.3 : 0.4);
      }
      if (g.open.s !== '{' && g.items.length && !g.close.nl) {
        const us = split(g.items, ','),
          last = us[us.length - 1],
          n = last[last.length - 1],
          pre = flat(
            us
              .slice(0, -1)
              .flatMap(u => [...u, { flat: ',', sp: false }])
              .concat(last.slice(0, -1))
              .map((x, i) => (i ? x : { ...x, sp: false, nl: 0 })),
          );
        if (n.open && pre !== null && !(last.length === 1 && (us.length === 1 ? g.items[0].nl : n.open.s === '(')))
          open(head + pre + '', { ...n, sp: pre ? n.sp : false }, g.close.s + after);
        const k = last.findIndex(x => is(x, 'fn'));
        if (k === 0 && last[1] && last[1].open && !(last[2] && last[2].flat && last[2].open)) {
          const h = flat(
            us
              .slice(0, -1)
              .flatMap(u => [...u, { flat: ',', sp: false }])
              .concat(last.slice(0, 2))
              .map((x, i) => (i ? x : { ...x, sp: false, nl: 0 })),
          );
          if (h !== null && last.length > 2)
            cand([L(ind, head + h), ...clause(last.slice(2), ind + 2), L(ind, g.close.s + after)], 0.3);
        }
      }
    };
    ns.forEach((n, k) => {
      if (n.open && (n.b - n.a > 24 || n.flat === null))
        open(
          flat(ns.slice(0, k)),
          n,
          (a => (a === null ? null : (ns[k + 1] && ns[k + 1].sp ? ' ' : '') + a))(flat(ns.slice(k + 1))),
        );
    });
    // a block or a match whose head is too long by itself
    {
      const g = ns[ns.length - 1];
      if (ns.length > 1 && g.open && g.open.s === '{' && g.items.length) {
        const h = flat(ns.slice(0, -1));
        if (h === null || ind + h.length + 2 > width) {
          const hs = clause(ns.slice(0, -1), ind);
          cand([...join(hs, (g.sp ? ' ' : '') + '{'), ...body(g, ind + 2), L(ind, '}')], 0.2);
        }
      }
    }
    // behind the sign that gives a name to something, behind `then` and `else`
    for (const k of [eq, ns.findIndex(n => is(n, 'then')), is(ns[0], 'else') && !is(ns[1], 'if') ? 0 : -1])
      if (k >= 0 && k < ns.length - 1 && !(ns[k + 1].open && ns[k + 1].open.s === '{')) {
        const h = flat(ns.slice(0, k + 1));
        if (h !== null) cand([L(ind, h), ...clause(ns.slice(k + 1), ind + 2)], 0.4);
      }
    // at the loosest sign
    for (const group of [['||'], ['&&'], ['|>'], ['|'], ['++'], ['+', '-'], ['*', '/']]) {
      const parts = [];
      let cur = [];
      ns.forEach((n, k) => {
        if (k && group.some(o => is(n, o)) && !(ns[k - 1].k === 'op' && !ns[k - 1].open)) {
          parts.push(cur);
          cur = [];
        }
        cur.push(n);
      });
      parts.push(cur);
      if (parts.length > 1) {
        const type = start === 'type' && group[0] === '|';
        if (type) {
          const h = flat(ns.slice(0, eq + 1)),
            p0 = parts[0].slice(eq + 1),
            ps = [
              ...(p0.length
                ? [
                    [
                      { k: 'op', s: '|', flat: '|', sp: false, nl: 0, a: p0[0].a - 1, b: p0[0].a },
                      { ...p0[0], sp: true },
                      ...p0.slice(1),
                    ],
                  ]
                : []),
              ...parts.slice(1),
            ];
          if (h) cand([L(ind, h), ...fill(ps, ind + 2, ' ', '', () => false)]);
        } else
          cand(
            [...clause(parts[0], ind), ...fill(parts.slice(1), start === '|' ? ind : ind + 2, ' ', '', () => false)],
            ['if', 'while', 'for', 'match', 'let'].includes(start) ? 1 : 0.2,
          );
        break;
      }
    }
    if (!c.length) c.push([1, [L(ind, f ?? src.slice(ns[0].a, ns[ns.length - 1].b))]]);
    c.sort((a, b) => a[0] - b[0]);
    const r = c[0][1];
    memo.set(key, r);
    return r;
  };
  const top = seq(null),
    out = [];
  for (const r of paragraphs(rows(top))) {
    if (r.blank && out.length) out.push(L(0, ''));
    out.push(...(r.lines ? r.lines.map(s => L(r.rel, s)) : row(r, 0, 'top')));
  }
  return out.map(l => (l.s ? ' '.repeat(l.i) + l.s : '')).join('\n') + '\n';
}
// the same words and signs in the same order, apart from separators and a first bar of alternatives; and the same remarks. Otherwise: where they part
export function same(a, b) {
  const f = s => {
      const t = lex(s),
        ws = t.filter(x => x.k !== 'comment' && !(x.k === 'op' && (x.s === ';' || x.s === ','))).map(x => x.s);
      return [
        ws.filter((x, i) => !(x === '|' && ws[i - 1] === '=')),
        t
          .filter(x => x.k === 'comment')
          .flatMap(x =>
            x.s
              .replace(/^-- -{4,}/, '')
              .replace(/^--/, '')
              .split(/\s+/)
              .filter(x => x),
          )
          .sort(),
      ];
    },
    [p, q] = f(a),
    [r, s] = f(b);
  for (let k = 0; k < Math.max(p.length, r.length); k++)
    if (p[k] !== r[k]) return `they part at "${p.slice(k, k + 8).join(' ')}" and "${r.slice(k, k + 8).join(' ')}"`;
  return q.join(' ') === s.join(' ') ? null : 'other remarks';
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check');
  let bad = 0;
  for (const f of process.argv.slice(2).filter(x => !x.startsWith('--'))) {
    const a = fs.readFileSync(f, 'latin1');
    let b;
    try {
      b = format(a);
    } catch (e) {
      console.log('WRONG', f, e.message);
      bad++;
      continue;
    }
    const no = same(a, b),
      n = s => s.split('\n').length - 1,
      long = s => s.split('\n').filter(l => l.length > WIDTH).length;
    if (no) {
      console.log('WRONG', f, no);
      bad++;
      continue;
    }
    console.log(`${f}: ${n(a)} lines, ${long(a)} of them too long; now ${n(b)}, ${long(b)}`);
    if (!check) fs.writeFileSync(f, b, 'latin1');
  }
  process.exitCode = bad ? 1 : 0;
}
