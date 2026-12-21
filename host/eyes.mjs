// Reading in the universe's memory what a visitor would see with his eyes: what can be pressed and where, and where a word stands in a
// text. (The tests in a browser use this inside the page as well.)
const dec = new TextDecoder();
export class Eyes {
  constructor(m) {
    this.m = m;
  }
  p(o, i) {
    return this.m.u32[(o + 8 + 8 * i) >> 2];
  }
  f(o, i) {
    return this.m.f64[(o + 8 + 8 * i) >> 3];
  }
  n(o, i) {
    return Number(this.m.i64[(o + 8 + 8 * i) >> 3]);
  }
  str(o) {
    return dec.decode(this.m.u8.slice(o + 8, o + 8 + this.m.u32[(o >> 2) + 1]));
  }
  *dict(d) {
    const n = this.n(d, 0),
      k = this.p(d, 2),
      v = this.p(d, 3);
    for (let i = 0; i < n; i++) yield [this.str(this.p(k, i)), this.p(v, i)];
  }
  get(d, key) {
    for (const [k, v] of this.dict(d)) if (k === key) return v;
    return 0;
  }
  *vec(v) {
    const n = this.n(v, 0),
      a = this.p(v, 1);
    for (let i = 0; i < n; i++) yield this.p(a, i);
  }
  module(n) {
    return this.get(this.p(this.m.u32[0x78 >> 2], 0), n);
  }
  cell(m, n) {
    return this.p(this.get(this.p(this.module(m), 2), n), 11);
  }
  global(m, n) {
    return this.m.u32[this.cell(m, n) >> 2];
  }
  // the place of a part in a type, read from the program text
  part(m, type, name) {
    const s = this.str(this.p(this.module(m), 1)),
      b = s
        .slice(s.indexOf(`type ${type} = {`))
        .split('\n')
        .map(l => l.replace(/ -- .*$/, ''))
        .join('\n'),
      i = b
        .slice(b.indexOf('{') + 1, b.indexOf('\n}') > 0 ? b.indexOf('\n}') : b.indexOf('}'))
        .split(/,(?![^(<]*[)>])/)
        .findIndex(x =>
          x
            .trim()
            .replace(/^mut /, '')
            .startsWith(name + ':'),
        );
    if (i < 0) throw new Error(`no ${name} in ${m}.${type}`);
    return i;
  }
  // (a link of several words lies there word by word)
  stops() {
    const u = this.global('Shell', 'u'),
      r = [];
    for (const s of this.vec(this.p(u, this.part('Ui', 'Ui', 'stops')))) {
      const id = this.n(s, 0),
        name = this.str(this.p(s, 5)),
        last = r[r.length - 1];
      if (last && last.id === id) last.name += ' ' + name;
      else r.push({ id, x: this.f(s, 1), y: this.f(s, 2), w: this.f(s, 3), h: this.f(s, 4), name });
    }
    return r;
  }
  // where word number `nth` of a line begins that contains `line`, in the editor of a desk
  word(desk, page, line, word, from = 0) {
    const ed = this.p(this.get(this.global(desk, 'rooms'), page), 1),
      ls = [...this.vec(this.p(ed, 1))].map(o => this.str(o)),
      l = ls.findIndex((s, i) => i >= from && s.includes(line));
    if (l < 0) throw new Error('no such line: ' + line);
    const c = word === null ? ls[l].length : ls[l].indexOf(word),
      sc = this.p(ed, 7),
      cw = this.m.f64[this.cell('Font', 'mono_adv') >> 3] * 0.0135;
    if (c < 0) throw new Error('no such word: ' + word);
    return {
      line: l,
      x: 168 + 44 - this.f(ed, this.part('Edit', 'Edit', 'left')) + (c + (word === null ? 0 : word.length / 2)) * cw,
      y: 46 + 10 + (l + 0.5) * 20 - this.f(sc, 0),
    };
  }
}
