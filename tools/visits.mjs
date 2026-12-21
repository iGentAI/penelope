// Visits that come with the universe: somebody goes through it and shows what can be done. What is written down is what a hand and a
// keyboard would have brought about in a window of 1180 x 760 dots, with the times at which it would have happened, and nothing else. Then
// each is woven again in a fresh universe, and that one is asked whether it has led to what was intended.
//   node --stack-size=30000 tools/visits.mjs   (after build.mjs; writes dist/visits.json)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Cosmos } from '../host/cosmos.mjs';
import { Eyes } from '../host/eyes.mjs';
import * as Keep from '../host/keep.mjs';
import { rng } from '../tests/rng.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  dist = path.resolve(root, process.env.DIST || 'dist'),
  inf = f => new Uint8Array(zlib.inflateRawSync(fs.readFileSync(path.join(dist, f)))),
  image = inf('image.bin'),
  code = new WebAssembly.Module(inf('code.bin')),
  stamp = Keep.stampFor(image),
  enc = s => new TextEncoder().encode(s),
  dec = new TextDecoder();
const fresh = said => {
  const c = new Cosmos({
    sys: (n, v) => {
      if (n === 1) {
        const a = Number(BigInt.asUintN(32, BigInt(v)));
        said.push(dec.decode(c.m.u8.slice(a + 8, a + 8 + c.m.u32[(a >> 2) + 1])));
      }
    },
  });
  c.load(image.slice());
  c.m.adopt(c.m.scanned(), new WebAssembly.Instance(code, c.m.imports));
  return c;
};

// ---- the visitor
class Visitor {
  // began: what the clock on the wall says when the visit begins
  constructor(seed, began) {
    this.said = [];
    this.c = fresh(this.said);
    this.m = this.c.m;
    this.eyes = new Eyes(this.m);
    this.w = Date.parse(began);
    this.r = rng(seed);
    this.x = 820;
    this.y = 420;
    this.wants = false;
    this.odd = 0;
    this.ev(16, [1180, 760, 256]);
    this.ev(18, [this.x, this.y]);
    this.wait(900);
  }
  ev(k, a = [], s = null) {
    this.c.happen({ k, a, s: s === null ? null : enc(s), w: this.w });
    this.wants = this.m.u32[0x240 >> 2] !== 0;
  }
  frame() {
    this.w += (this.odd = (this.odd + 1) % 3) ? 17 : 16;
    if (this.wants) this.ev(22, [16700, this.w, 4000]);
  }
  wait(ms) {
    const end = this.w + ms;
    while (this.w < end)
      if (this.wants) this.frame();
      else this.w = end;
  }
  move(x, y, ms = 0) {
    // on a slightly bent way, slowly at first and at last
    const x0 = this.x,
      y0 = this.y,
      d = Math.hypot(x - x0, y - y0),
      n = Math.max(1, Math.round((ms || 260 + 420 * Math.log2(1 + d / 90)) / 16.7)),
      b = ((this.r.below(200) - 100) / 900) * d;
    if (d < 1) return;
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2,
        q = Math.sin(Math.PI * e) * b,
        X = Math.round(x0 + (x - x0) * e - ((y - y0) / d) * q),
        Y = Math.round(y0 + (y - y0) * e + ((x - x0) / d) * q);
      if (X !== this.x || Y !== this.y) {
        this.x = X;
        this.y = Y;
        this.ev(18, [X, Y]);
      }
      this.frame();
    }
  }
  press(times = 1) {
    this.wait(130);
    for (let i = 1; i <= times; i++) {
      this.ev(19, [this.x, this.y, 0, 0, i]);
      this.wait(70);
      this.ev(20, [this.x, this.y, 0]);
      this.wait(60);
    }
    this.wait(250);
  }
  wheel(d) {
    const k = Math.sign(d) * 100;
    for (let left = Math.abs(d); left > 0; left -= 100) {
      this.ev(21, [this.x, this.y, k, 0]);
      this.wait(60 + this.r.below(50));
    }
    this.wait(300);
  }
  key(code, mods = 0) {
    this.ev(17, [code, mods], '');
    this.wait(90 + this.r.below(60));
  }
  type(s) {
    for (const ch of s) {
      if (ch === '\n') this.key(13);
      else this.ev(17, [0, 0], ch);
      this.wait(ch === ' ' ? 60 + this.r.below(60) : 45 + this.r.below(85));
    }
  }
  find(name) {
    return this.eyes.stops().find(s => s.name === name || s.name.startsWith(name + '.'));
  }
  // go to something that can be pressed; if it cannot be seen, look for it further down
  to(name) {
    let s,
      n = 0;
    const there = () => (s = this.find(name)) && s.y + s.h < 735 && (s.y > 46 || (s.y < 20 && s.h >= 20));
    while (!there()) {
      if (n++ > 40)
        throw new Error(
          `nowhere: ${name}; there is ${this.eyes
            .stops()
            .map(s => s.name)
            .join(' / ')}`,
        );
      if (this.y < 120) this.move(560, 430);
      this.wheel(200);
    }
    this.wait(350);
    s = this.find(name);
    this.move(Math.round(s.x + s.w * (0.35 + this.r.below(30) / 100)), Math.round(s.y + s.h * 0.55));
    return this;
  }
  click(name) {
    this.to(name).press();
    return this;
  }
  // the pointer goes to a word in a program or a proof, wherever that is
  word(desk, page, line, word, from) {
    let q = this.eyes.word(desk, page, line, word, from),
      n = 0;
    while (q.y > 640 || q.y < 90) {
      if (n++ > 60) throw new Error('nowhere: ' + line);
      if (this.x < 190 || this.x > 700 || this.y < 60) this.move(460, 400);
      this.wheel(q.y > 640 ? 200 : -200);
      q = this.eyes.word(desk, page, line, word, from);
    }
    this.wait(300);
    q = this.eyes.word(desk, page, line, word, from);
    this.move(Math.round(q.x), Math.round(q.y));
    return this;
  }
  replace(desk, page, line, word, by, from) {
    this.word(desk, page, line, word, from).press(2);
    this.wait(350);
    this.type(by);
    this.wait(500);
  }
}

// ---- what they show. (began: when each was recorded for the first time. It is always the same moment, and so the same file comes out
// whenever it is built)
const visits = {
  paper: {
    began: '2026-12-17T10:24:01.922Z',
    title: 'how the paper gets another colour',
    ask: 'Str.hex(Ui.day.paper, 6)',
    want: 'dfe9d8',
    go(v) {
      v.wheel(400);
      v.wait(700);
      v.click('its colours');
      v.wait(1200);
      v.replace('Workshop', 'Ui', '0xF7F2E8', '0xF7F2E8', '0xDFE9D8');
      v.wait(400);
      v.click('Weave it in');
      v.wait(1800);
      v.click('Penelope');
      v.wait(1300);
      v.move(560, 400);
      v.wheel(500);
      v.wait(1500);
    },
  },
  ladder: {
    began: '2026-12-17T10:24:10.106Z',
    title: 'how three theorems get their proofs',
    ask: 'Str.of_int(fst(Proofs.counts(unwrap(Warp.page("ladder"), "ladder"))))',
    want: n => +n >= 5,
    go(v) {
      v.click('Proofs');
      v.wait(1200);
      v.click('ladder');
      v.wait(1500);
      const line = s => v.eyes.word('Proofs', 'ladder', s, 'theorem').line;
      v.replace('Proofs', 'ladder', 'sorry', 'sorry', 'exact h', line('rung_1'));
      v.wait(1500);
      v.word('Proofs', 'ladder', 'sorry', 'sorry', line('rung_2')).press(2);
      v.wait(300);
      v.type('constructor\n');
      v.wait(1100);
      v.type('\\. exact h\n');
      v.wait(800);
      v.type('\\. exact k');
      v.wait(1500);
      v.word('Proofs', 'ladder', 'sorry', 'sorry', line('rung_6')).press(2);
      v.wait(300);
      v.type('cases h with\n');
      v.wait(900);
      v.type('| inl x =>\n  right\n');
      v.wait(900);
      v.type('exact x');
      v.wait(600);
      v.key(13);
      v.key(8);
      v.type('| inr y =>\n  left\nexact y');
      v.wait(2600);
    },
  },
  mine: {
    began: '2026-12-17T10:24:16.460Z',
    title: 'how a world is made',
    ask: 'if Dict.has(Shell.worlds, "Mine") then Str.of_int((unwrap(Dict.get(Boot.world.mods, "Mine"), "")).msrc |> fn(s) Str.find(s, "-900.0", 0)) else "no"',
    want: n => +n > 0,
    go(v) {
      const round = (n, r, x = 620, y = 260) => {
        for (let i = 0; i <= n * 14; i++)
          v.move(x + r * Math.sin((i * Math.PI) / 7), y + r * 0.5 * Math.cos((i * Math.PI) / 7), 85);
      };
      v.click('Worlds');
      v.wait(900);
      v.click('here');
      v.wait(1500);
      v.click('Weave it in');
      v.wait(700);
      v.click('Visit it');
      v.wait(400);
      v.move(620, 200);
      round(2, 190);
      v.wait(1200);
      v.click('back');
      v.wait(700);
      v.replace('Workshop', 'Mine', 'let n = 70', '70', '160');
      v.replace('Workshop', 'Mine', '1500.0', '1500', '-900');
      v.wait(300);
      v.click('Weave it in');
      v.wait(500);
      v.click('Visit it');
      v.wait(300);
      v.move(600, 620);
      round(3, 260, 600, 520);
      v.wait(1600);
    },
  },
};
// SHOT=1: what can be seen at the end, as a picture in .shots
async function picture(v, name) {
  if (!process.env.SHOT) return;
  const { rgbaPNG } = await import('./png.mjs'),
    W = 1180,
    H = 760,
    px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) px.set(v.m.u8.subarray(0x1000000 + y * 16384, 0x1000000 + y * 16384 + 4 * W), y * W * 4);
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  fs.writeFileSync(path.join(root, '../.shots', `visit-${name}.png`), rgbaPNG(W, H, px));
}
const out = [],
  only = process.argv[2];
for (const [name, { began, title, go, ask, want }] of Object.entries(visits)) {
  if (only && only !== name) continue;
  const t = performance.now(),
    v = new Visitor(name.length * 7 + 3, began);
  try {
    go(v);
  } catch (e) {
    e.message = `${name}: ${e.message}`;
    throw e;
  }
  await picture(v, name);
  const bytes = await Keep.packOne(v.c, stamp),
    letters = Keep.letters(bytes),
    n = v.c.cur.events.length;
  const said = [],
    c = fresh(said),
    b = Keep.graft(c, await Keep.unpack(Keep.unletters(letters)));
  c.seek(b.events.length, b);
  if (c.m.T !== v.m.T) throw new Error(name + ': woven again it takes another way');
  const src = `fn go() { Boot.log(${ask}) }`;
  for (const [k, a, s] of [
    [1, [5, src.length], 'Asked' + src],
    [4, [8], 'Asked.go'],
  ])
    c.happen({ k, a, s: enc(s) });
  const answer = said[said.length - 1];
  if (!(typeof want === 'function' ? want(answer) : answer === want)) throw new Error(`${name} has led to ${answer}`);
  out.push({ name, title, moments: n, letters });
  console.log(
    `${name}: ${n} moments, ${((b.events[n - 1].w - b.events[0].w) / 1000).toFixed(0)} s, ${letters.length} letters, ${((v.m.T - v.c.baseT) / 1e9).toFixed(1)}G picks; asked: ${answer}; ${(performance.now() - t).toFixed(0)} ms`,
  );
}
if (!only) fs.writeFileSync(path.join(dist, 'visits.json'), JSON.stringify({ stamp, visits: out }));
