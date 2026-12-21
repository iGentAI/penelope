// A way down: from the page to the law and home again, with a few words at every stop. The tour only moves the lens and talks;
// everything it shows is there all the time.
import { HOME } from './lens.mjs';
import { CELLS } from './matter.mjs';
import { CLOTH_X, SHED } from '../loom/world.mjs';
const C = {
  ink: '#e9e2d3',
  soft: '#c3bbab',
  faint: '#8a8478',
  gold: '#e5b34f',
  indigo: '#86a9e6',
  line: 'rgba(233,226,211,.16)',
};

export class Tour {
  constructor(app) {
    this.app = app;
    this.i = -1;
    this.t = 0;
    this.held = false;
  }
  get on() {
    return this.i >= 0;
  }
  // a dot of ink on the page, in the middle of something written, to go down through
  ink() {
    const m = this.app.cosmos.m,
      k = this.app.k,
      W = this.app.gl.width,
      H = this.app.gl.height,
      lum = (x, y) => {
        const v = m.u32[(0x1000000 >> 2) + y * 4096 + x];
        return (v & 255) * 0.3 + ((v >> 8) & 255) * 0.6 + ((v >> 16) & 255) * 0.1;
      },
      paper = lum(W >> 1, Math.round(60 * k)),
      dark = (x, y) => Math.abs(lum(x, y) - paper) > 110;
    for (let y = Math.round(84 * k); y < H * 0.8; y++)
      for (let x = Math.round(W * 0.06); x < W * 0.9; x++)
        if (dark(x, y) && dark(x, y + 2) && dark(x, y + 4)) return [x, y + 2];
    return [W >> 1, H >> 1];
  }
  // the point (x, y), in cells, comes to stand in the middle of what the words leave free, z dots to a cell
  to(x, y, z, ms) {
    const s = z * CELLS;
    this.app.lens.fly(x / CELLS, y / CELLS + this.low() / 2 / s, s, ms);
  }
  low() {
    return this.on ? this.tall * this.app.k : 0;
  } // so much of the window is covered by words
  // the words of a stop, broken into lines: { say, size, more, w }
  words(S) {
    const hud = this.app.hud,
      k = this.app.k,
      w = Math.min(this.app.gl.width - (hud.tight ? 36 : 48) * k, 860 * k),
      wrap = (s, size, face) => {
        const out = [];
        let line = '';
        for (const q of s.split(' ')) {
          if (line && hud.width(line + ' ' + q, size * k, face) > w) {
            out.push(line);
            line = '';
          }
          line = line ? line + ' ' + q : q;
        }
        if (line) out.push(line);
        return out;
      };
    const size = hud.width(S.say, 25 * k, 'light') <= w ? 25 : 21;
    return {
      w,
      size,
      say: wrap(S.say, size, 'light'),
      more: wrap(typeof S.more === 'function' ? S.more() : S.more, 15.5, 'text'),
    };
  }
  height(T) {
    return Math.max(150, (this.app.hud.tight ? 14 : 0) + 11 + (T.size + 4) * T.say.length + 21 * T.more.length + 44);
  }
  stops() {
    const app = this.app,
      L = app.lens,
      M = L.matter,
      k = app.k,
      [px, py] = this.dot,
      X = (HOME.x + px) * CELLS,
      Y = (HOME.y + py) * CELLS,
      W = app.gl.width,
      free = () => app.gl.height - this.low();
    return [
      {
        go: () => this.to(X + CELLS / 2, Y + CELLS / 2, (15 * k) / CELLS, 3400),
        say: 'This page is not a picture of text. It is memory.',
        more: 'A letter is made of dots, and every dot is one word in the memory of a computer.',
      },
      {
        go: () => {
          M.build();
          this.to(X + CELLS / 2, Y + CELLS / 2, (230 * k) / CELLS, 3800);
        },
        say: 'One dot: thirty-two bits.',
        more: 'One row of eight for red, one for green, one for blue. The fourth row is not used.',
      },
      {
        go: () => this.to(X + 20, Y + 40, 17 * k, 4600),
        say: 'One bit.',
        more: 'It is made of matter: mirrors, and vanes, which point to one side or the other. The bit itself is the one vane with a light behind it.',
      },
      {
        go: () => this.to(X + 20.5, Y + 41.5, 62 * k, 3200),
        say: 'And this is the law.',
        more: 'Light on the stem of a vane leaves by the side to which it points; if it came from the foot of the stem, the vane swings over. A mirror turns light aside. There is nothing else in this universe. (You can turn this vane yourself: press it. It holds a bit of the dot you came through.)',
        wait: 11500,
      },
      {
        go: () => {
          this.dive();
          const s = Math.min(W / 9200, free() / 9000);
          L.fly(4096, 4096 + this.low() / 2 / s, s, 6500);
        },
        say: 'Thirty-one forks lead to every bit there is.',
        more: 'This is the whole memory. The yellow line is the way on which the light is at this moment: an address says at every fork whether to turn left or right.',
        wait: 9000,
      },
      {
        go: () => {
          M.gear = 3;
          this.to(M.pos[0], M.pos[1], 15 * k, 6000);
        },
        there: () => {
          M.follow = true;
        },
        say: 'Here it is. There is only one light.',
        more: () => {
          const S = M.story();
          return M.err
            ? ''
            : `It has come to pick ${S.pick.toLocaleString('en')} of this universe. The page is waiting for you, so the instruction that it fetches now says no more than: wait. At this moment: ${S.section}${S.inner ? ', ' + S.inner : ''}: ${S.does}.`;
        },
        wait: 14000,
      },
      {
        go: () => {
          L.loom.attach(M.world);
          const V = L.loom,
            s = (W * 0.6) / V.w,
            p = V.parts.find(q => q.name === 'float add') || V.parts[3];
          L.fly(V.x0 + V.w * 0.5 - (W * 0.06) / s, p.y0 + (free() * 0.4 + this.low() / 2) / s, s, 7500);
        },
        say: 'The Loom: 446,104 gates, and all of them are made of what you have just seen.',
        more: 'For one instruction the light passes a hundred million mirrors and vanes. So most of the time a quick machine does the same work, and leaves the same memory behind.',
        wait: 11000,
      },
      {
        go: () => {
          const e = app.cosmos.cur.events,
            q = e
              .slice()
              .reverse()
              .find(v => v.k !== 24 && v.T1),
            s = Math.min(0.1 * k, (free() * 0.8) / SHED);
          L.fly(
            CLOTH_X / CELLS + Math.floor((q ? q.T1 : app.cosmos.m.T) / SHED) * 8 - (W * 0.3) / s,
            SHED / 2 + this.low() / 2 / s,
            s,
            7000,
          );
        },
        say: 'The Cloth.',
        more: 'Whatever is overwritten is kept here, one row for every step, millions of rows for every page you see. Every program has a colour of its own. This is why everything can be undone.',
        wait: 9000,
      },
      {
        go: () => L.flyHome(3600),
        say: 'And here you are again.',
        more: 'The page has waited. Nothing on it has changed.',
        wait: 4200,
        last: true,
      },
    ];
  }
  // let the light run until it stands deep in the tree of memory
  dive() {
    const M = this.app.lens.matter,
      L = M.light,
      F = M.world.forks,
      end = performance.now() + 1500;
    M.flight = null;
    M.paused = true;
    L.fast = false;
    while (F.path.length < 31 && !M.err && performance.now() < end) M.err = L.go(40);
    M.trail.length = 0;
    M.pos = [L.x, L.y];
  }
  start() {
    const L = this.app.lens;
    if (!L.gl) return L.told();
    if (!L.atHome()) L.flyHome(1);
    this.i = 0;
    this.tall = 150;
    this.dot = this.ink();
    this.list = this.stops();
    this.app.why.close();
    this.app.hud.note = null;
    this.go(0);
  }
  go(i) {
    if (i >= this.list.length) return this.end(false);
    const M = this.app.lens.matter;
    M.follow = false;
    M.paused = false;
    this.i = Math.max(0, i);
    this.t = 0;
    this.held = false;
    this.arrived = false;
    this.tall = this.height(this.words(this.list[this.i]));
    this.list[this.i].go();
    this.app.hud.dirty = true;
  }
  end(home = true) {
    this.i = -1;
    const M = this.app.lens.matter;
    M.follow = false;
    M.paused = false;
    if (home) this.app.lens.flyHome();
    this.app.hud.dirty = true;
  }
  animate(dt) {
    if (!this.on) return;
    this.app.hud.dirty = true;
    const L = this.app.lens,
      S = this.list[this.i];
    if (L.goal) return;
    if (!this.arrived) {
      this.arrived = true;
      if (S.there) S.there();
    }
    if (this.held) return;
    this.t += dt;
    if (this.t > (S.wait || 7000)) this.go(this.i + 1);
  }
  key(e) {
    if (e.key === 'Escape') this.end();
    else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') this.go(this.i + 1);
    else if (e.key === 'ArrowLeft') this.go(this.i - 1);
    else return false;
    return true;
  }
  draw(hud, x, k, W, H) {
    const S = this.list[this.i],
      T = this.words(S),
      tight = hud.tight;
    this.tall = Math.max(this.tall, this.height(T));
    const h = this.low(),
      y0 = H - h,
      w = T.w,
      x0 = (W - w) / 2;
    x.fillStyle = 'rgba(12,14,21,.92)';
    x.fillRect(0, y0, W, h);
    x.fillStyle = C.line;
    x.fillRect(0, y0, W, k);
    hud.zone(0, y0, W, h, null);
    let y = y0 + (tight ? 14 : 0) * k + 8 * k;
    for (const s of T.say) {
      y += (T.size + 4) * k;
      hud.text(s, x0, y, T.size * k, C.ink, 'light');
    }
    y += 5 * k;
    for (const s of T.more) {
      y += 21 * k;
      hud.text(s, x0, y, 15.5 * k, C.soft);
    }
    let tx = x0;
    const by = H - 15 * k,
      btn = (s, f, c = C.indigo) => {
        const e = hud.text(s, tx, by, 14.5 * k, c);
        hud.zone(tx - 6 * k, by - 17 * k, e - tx + 12 * k, 25 * k, f);
        tx = e + 24 * k;
      };
    if (S.last) btn('to the page', () => this.end(false));
    else {
      btn('go on', () => this.go(this.i + 1), C.gold);
      btn(this.held ? 'let it go on by itself' : 'stay a while', () => {
        this.held = !this.held;
        this.t = 0;
      });
      btn('back to the page', () => this.end());
    }
    this.list.forEach((_, i) => {
      const n = this.list.length;
      x.fillStyle = i === this.i ? C.gold : i < this.i ? C.soft : C.faint;
      x.beginPath();
      x.arc(
        tight ? W / 2 + (i - (n - 1) / 2) * 13 * k : x0 + w - (n - 1 - i) * 13 * k - 4 * k,
        tight ? y0 + 14 * k : by - 5 * k,
        (i === this.i ? 3.6 : 2.4) * k,
        0,
        7,
      );
      x.fill();
    });
  }
}
