// The page around the universe: turns the visitor's hands into events, keeps time, and shows the lens.
import { Cosmos, HAND } from './cosmos.mjs';
import { makeLens, HOME } from './lens.mjs';
import { Hud } from './hud.mjs';
import { SYS } from './isa.mjs';
import { Past } from './past.mjs';
import { Symbols } from './symbols.mjs';
import { ClothView, CLOTH_PX } from './clothview.mjs';
import { Why } from './why.mjs';
import { Trial } from './trial.mjs';
import { Inside } from './inside.mjs';
import { planeToAddr, addrToPlane } from './lens.mjs';
import { CELLS } from './matter.mjs';
import * as Keep from './keep.mjs';

const enc = new TextEncoder(),
  dec = new TextDecoder();
const KEYS = {
  Enter: 13,
  Backspace: 8,
  Tab: 9,
  Escape: 27,
  Delete: 127,
  ArrowLeft: 1000,
  ArrowRight: 1001,
  ArrowUp: 1002,
  ArrowDown: 1003,
  Home: 1004,
  End: 1005,
  PageUp: 1006,
  PageDown: 1007,
};
const CURSORS = ['default', 'pointer', 'text', 'grab', 'crosshair', 'move', 'ew-resize', 'ns-resize'];

export async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export class App {
  constructor(root) {
    this.root = root;
    const mk = z => {
      const c = document.createElement('canvas');
      c.style.cssText = `position:fixed;inset:0;width:100vw;height:100vh;z-index:${z}`;
      c.setAttribute('aria-hidden', 'true');
      root.appendChild(c);
      return c;
    };
    // behind the picture: the words of the place, for those who cannot see it, and what they should be told at once. A link there that the keyboard has come to can be seen
    const behind = (tag, attrs) => {
      const e = document.createElement(tag);
      e.style.cssText = 'position:absolute;left:-99999px;top:0;width:600px';
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      root.appendChild(e);
      return e;
    };
    this.page = behind('main', { id: 'words' });
    this.news = behind('div', { role: 'status', 'aria-live': 'polite' });
    {
      const s = document.createElement('style');
      s.textContent =
        '#words a:focus{position:fixed;left:12px;bottom:12px;z-index:9;background:#14161e;color:#e9e2d3;font:16px Georgia,serif;padding:8px 12px;outline:2px solid #e27d60;text-decoration:none}';
      document.head.appendChild(s);
    }
    this.gl = mk(1);
    this.over = mk(2);
    this.over.style.pointerEvents = 'none';
    // where letters come in from the keyboard of a telephone. It lies, unseen, on the text that was touched, so that the browser brings that into view
    {
      const t = (this.keys = document.createElement('textarea'));
      t.style.cssText =
        'position:fixed;left:0;top:0;width:2px;height:20px;margin:0;padding:0;border:0;opacity:0;resize:none;font-size:16px;pointer-events:none';
      for (const [k, v] of Object.entries({
        autocapitalize: 'off',
        autocorrect: 'off',
        autocomplete: 'off',
        spellcheck: 'false',
        tabindex: '-1',
        'aria-hidden': 'true',
      }))
        t.setAttribute(k, v);
      root.appendChild(t);
    }
    this.cosmos = new Cosmos({ sys: (n, v) => this.sys(n, v) });
    this.queue = [];
    this.moving = null;
    this.live = true;
    this.lastTick = 0;
    this.idle = 0;
    this.sinceSnap = 0;
    this.wants = false;
    this.cursor = 0;
    this.asking = false;
    this.replay = null;
    this.fingers = new Map();
    this.unkept = 0;
    this.lastKept = 0;
    this.key = 'thread ' + Date.now();
    this.leap = null;
    this.painted = 0;
    this.marks = [];
    this.spent = 0;
    this.cost = 0; // how long the moment going on has been reckoned at, and how long the last tick of time took
  }
  sys(n, v) {
    const m = this.cosmos.m;
    if (n === 1) {
      const a = Number(BigInt.asUintN(32, v)),
        len = m.u32[(a >> 2) + 1];
      console.log(dec.decode(m.u8.slice(a + 8, a + 8 + len)));
    }
  }
  async start(image, code) {
    const c = this.cosmos;
    this.stamp = Keep.stampFor(image);
    c.load(image);
    // on a small device less of the past is kept ready. All of it can be woven again anyway
    if (
      (navigator.deviceMemory || 8) < 4
      || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900)
    )
      c.maxBytes = 1.2e8;
    c.m.scan();
    let mod = null;
    if (code) {
      mod = await WebAssembly.compile(code);
      c.m.adopt(c.m.funcs.slice(), await WebAssembly.instantiate(mod, c.m.imports));
    } else await c.m.compileAll();
    this.past = new Past(c, mod);
    this.symbols = new Symbols(c.m);
    this.openLens();
    this.hud = new Hud(this.over, this);
    this.why = new Why(this);
    this.trial = new Trial(this);
    this.inside = new Inside(this);
    this.lens.cam = this.lens.home();
    this.resize();
    this.listen();
    // an address may lead to a place in here, or hold somebody's whole visit
    const link = e => {
      const s = location.hash.slice(1);
      if (s[0] === '~') {
        try {
          history.replaceState(null, '', location.pathname + location.search);
        } catch {}
        this.guest(s.slice(1));
        return true;
      }
      let h = '';
      try {
        h = decodeURIComponent(s);
      } catch {}
      h = h || (e ? 'home' : '');
      if (/^[\w:.#-]+$/.test(h)) {
        this.inside.close();
        this.returnToNow();
        this.lens.flyHome(1);
        this.push({ k: 32, s: enc.encode(h) });
      }
      return false;
    };
    if (!link()) this.hud.greet();
    window.addEventListener('hashchange', link);
    requestAnimationFrame(t => this.frame(t));
  }
  // The lens keeps nothing for itself, everything it shows is read from memory. So it can be made anew when a browser has taken the graphics
  // away from a page in the background, as telephones do, and gives them back.
  openLens() {
    const was = this.lens,
      L = (this.lens = makeLens(this.gl, this.cosmos));
    L.told = () =>
      this.hud.say('Looking closer needs WebGL 2, and this browser does not offer it. Everything else is here.');
    if (L.gl) L.cloth = new ClothView(L.gl, this.past, this.symbols);
    L.matter.past = (T, k) => L.cloth.bit(T, k);
    L.matter.twin = this.past;
    this.marks = [];
    if (was) {
      if (this.inside) this.inside.shown = null;
      L.room = was.room;
      L.cam = was.cam;
      L.night = was.night;
      L.setScreen(was.sw, was.sh);
      L.uploadScreen();
      this.hud.dirty = true;
    }
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2),
      k = Math.min(1, 2048 / (innerWidth * dpr), 1536 / (innerHeight * dpr));
    this.k = dpr * k;
    const w = Math.floor(innerWidth * this.k),
      h = Math.floor(innerHeight * this.k);
    for (const x of [this.gl, this.over]) {
      x.width = w;
      x.height = h;
    }
    this.sized();
    if (this.hud) this.hud.dirty = true;
  }
  sized() {
    this.push({ k: 16, a: [this.gl.width, this.gl.height, Math.round(this.k * 256)] });
  } // how large the window is: the page is painted for it
  // ---- the visitor's hands
  push(ev) {
    if (!ev.a) ev.a = [];
    this.queue.push(ev);
  }
  mods(e) {
    return (e.shiftKey ? 1 : 0) | (e.ctrlKey || e.metaKey ? 2 : 0) | (e.altKey ? 4 : 0);
  }
  listen() {
    const g = this.gl,
      P = e => ({ x: Math.round(e.clientX * this.k), y: Math.round(e.clientY * this.k) }),
      behind = e => e.target instanceof Node && this.page.contains(e.target); // behind: it happens in the document behind the picture
    window.addEventListener('resize', () => this.resize());
    g.addEventListener('webglcontextlost', e => e.preventDefault());
    g.addEventListener('webglcontextrestored', () => this.openLens());
    g.addEventListener('contextmenu', e => e.preventDefault());
    g.addEventListener('pointerdown', e => {
      if (!this.audio && window.AudioContext) this.audio = new AudioContext(); // sound is only allowed after a touch
      const p = P(e);
      try {
        g.setPointerCapture(e.pointerId);
      } catch {}
      if (e.pointerType === 'touch') {
        e.preventDefault();
        /* or a mouse would seem to follow the finger, and take the keyboard away again */ this.fingerDown(
          e.pointerId,
          p,
        );
        return;
      }
      this.drag = null;
      this.ptr = p;
      if (this.hud.down(p.x, p.y, e)) {
        this.drag = 'hud';
        return;
      }
      if (e.altKey || this.asking) {
        this.askAt(p);
        return;
      }
      if (!this.lens.atHome() || e.button === 1) {
        this.drag = 'pan';
        this.hud.tour.held = true;
        this.panFrom = { ...p, cx: this.lens.cam.x, cy: this.lens.cam.y, moved: false };
        this.lens.goal = null;
        return;
      }
      if (this.returnToNow()) return;
      this.drag = 'inside';
      this.push({ k: 19, a: [p.x, p.y, e.button, this.mods(e), this.presses(p, e.button)] });
    });
    g.addEventListener('pointermove', e => {
      const p = P(e);
      if (e.pointerType === 'touch') {
        this.fingerMove(e.pointerId, p);
        return;
      }
      this.ptr = p;
      if (this.drag === 'hud') {
        this.hud.move(p.x, p.y);
        return;
      }
      if (this.drag === 'pan') {
        const f = this.panFrom;
        if (Math.hypot(p.x - f.x, p.y - f.y) > 4) {
          f.moved = true;
          this.lens.matter.follow = false;
        }
        this.lens.cam.x = f.cx - (p.x - f.x) / this.lens.cam.s;
        this.lens.cam.y = f.cy - (p.y - f.y) / this.lens.cam.s;
        return;
      }
      if (this.hud.hover(p.x, p.y)) return;
      if (this.lens.atHome() && this.atNow()) this.moving = { k: 18, a: [p.x, p.y] };
    });
    g.addEventListener('pointercancel', e => {
      if (e.pointerType === 'touch') this.fingerUp(e.pointerId, null);
    });
    g.addEventListener('pointerup', e => {
      const p = P(e);
      if (e.pointerType === 'touch') {
        this.fingerUp(e.pointerId, p);
        return;
      }
      if (this.drag === 'hud') this.hud.up(p.x, p.y);
      else if (this.drag === 'inside') {
        if (this.moving) {
          this.push(this.moving);
          this.moving = null;
        }
        this.push({ k: 20, a: [p.x, p.y, e.button] });
      } else if (this.drag === 'pan' && !this.panFrom.moved) this.hud.pick(p.x, p.y);
      this.drag = null;
    });
    g.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        const p = P(e),
          unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
        if (
          this.why.wheel(p.x, e.deltaY * unit * this.k, this.k, this.gl.width)
          || this.trial.wheel(p.x, e.deltaY * unit * this.k, this.k, this.gl.width)
          || this.inside.wheel(p.x, p.y, e.deltaX * unit * this.k, e.deltaY * unit)
        )
          return;
        if (this.hud.wheel(p.x, p.y, e.deltaY * unit)) return;
        if (e.ctrlKey || e.metaKey || !this.lens.atHome()) {
          this.hud.tour.held = true;
          this.lens.zoomAt(
            p.x,
            p.y,
            Math.exp(
              -Math.max(-120, Math.min(120, e.deltaY * unit)) * (e.ctrlKey && Math.abs(e.deltaY) < 30 ? 0.012 : 0.0028),
            ),
          );
          if (
            Math.abs(Math.log(this.lens.cam.s)) < 0.12
            && Math.hypot(this.lens.cam.x - HOME.x, this.lens.cam.y - HOME.y) < 200
            && e.deltaY > 0
          )
            this.lens.flyHome(250);
          return;
        }
        if (this.atNow()) this.push({ k: 21, a: [p.x, p.y, e.deltaY * unit * this.k, this.mods(e)] });
      },
      { passive: false },
    );
    window.addEventListener('keydown', e => {
      if (behind(e)) {
        if (e.key === 'Escape') e.target.blur();
        return;
      } // there all keys mean what they always mean, and Escape leads back
      if (this.hud.key(e)) {
        e.preventDefault();
        return;
      }
      if (
        (e.metaKey && ['r', 't', 'w', 'n', 'l'].includes(e.key.toLowerCase()))
        || (e.ctrlKey && ['r', 't', 'w', 'n', 'l', 'v'].includes(e.key.toLowerCase()))
        || (e.metaKey && e.key.toLowerCase() === 'v')
        || /^F\d+$/.test(e.key)
      )
        return;
      if (!this.lens.atHome()) {
        if (e.key === 'Escape' || e.key === 'Home') {
          this.lens.flyHome();
          e.preventDefault();
        }
        return;
      }
      const code = KEYS[e.key] || 0,
        text = e.key.length === 1 || [...e.key].length === 1 ? e.key : '';
      if (!code && !text) return;
      e.preventDefault();
      if (this.returnToNow() === 2) return;
      this.push({ k: 17, a: [code, this.mods(e)], s: enc.encode(text) });
    });
    window.addEventListener('paste', e => {
      if (behind(e)) return;
      const t = e.clipboardData.getData('text'),
        v = /#~([\w-]{60,})\s*$/.exec(t);
      if (v) {
        e.preventDefault();
        this.guest(v[1]);
        return;
      }
      if (t && this.lens.atHome()) {
        if (this.returnToNow() === 2) return;
        this.push({ k: 23, a: [], s: enc.encode(t.replace(/\r/g, '')) });
      }
    });
    // What comes from there comes as a changed text: whatever is gone was taken away with Backspace, whatever is new has been written
    const t = this.keys,
      fresh = () => {
        t.value = this.wrote = '\u00b7\u00b7';
        t.setSelectionRange(2, 2);
      };
    fresh();
    t.addEventListener('focus', fresh);
    t.addEventListener('input', e => {
      const a = [...this.wrote],
        b = [...t.value];
      let n = 0;
      while (n < a.length && n < b.length && a[n] === b[n]) n++;
      this.wrote = t.value;
      if (this.returnToNow() === 2) return;
      for (let i = a.length; i > n; i--) this.push({ k: 17, a: [8, 0], s: enc.encode('') });
      for (const c of b.slice(n))
        this.push(c === '\n' ? { k: 17, a: [13, 0], s: enc.encode('') } : { k: 17, a: [0, 0], s: enc.encode(c) });
      if (!e.isComposing && (b.length < 2 || b.length > 300 || t.value.includes('\n'))) fresh();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.unkept > 0 && !this.noShelf) this.keep();
    });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', async e => {
      e.preventDefault();
      const f = e.dataTransfer.files[0];
      if (f) this.hud.dropped(f.name, new Uint8Array(await f.arrayBuffer()));
    });
  }
  // the how-manieth press this is in the same place, one quickly after the other: 1, 2, 3, and 1 again
  presses(p, button = 0) {
    const t = performance.now(),
      l = this.lastPress,
      n =
        l && t - l.t < 420 && l.button === button && Math.hypot(p.x - l.x, p.y - l.y) < 6 * this.k ? (l.n % 3) + 1 : 1;
    this.lastPress = { t, x: p.x, y: p.y, n, button };
    return n;
  }
  // ---- fingers: one presses, or scrolls if it moves up or down first; two bring the lens closer
  fingerDown(id, p) {
    const F = this.fingers,
      L = this.lens,
      H = this.gl.height;
    F.set(id, { ...p, x0: p.x, y0: p.y });
    this.ptr = p;
    this.gliding = 0;
    if (F.size === 2) {
      const [a, b] = [...F.values()];
      if (this.finger && this.finger.mode === 'press') this.push({ k: 20, a: [p.x, p.y, 0] });
      this.finger = null;
      this.drag = null;
      this.hud.inner = null;
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      return;
    }
    if (F.size > 2) return;
    if (this.hud.down(p.x, p.y)) {
      this.drag = 'hud';
      return;
    }
    if (p.y > H - 26 * this.k && this.hud.open < 0.5) {
      this.hud.want = 1;
      this.hud.pinned = true;
      return;
    }
    if (this.hud.pinned && this.live) {
      this.hud.pinned = false;
      this.hud.want = 0;
    }
    if (this.asking) {
      this.askAt(p);
      return;
    }
    if (!L.atHome()) {
      this.drag = 'pan';
      this.hud.tour.held = true;
      this.panFrom = { ...p, cx: L.cam.x, cy: L.cam.y, moved: false };
      L.goal = null;
      return;
    }
    const f = (this.finger = { id, x: p.x, y: p.y, mode: '', at: performance.now(), v: 0 });
    setTimeout(() => {
      if (this.finger === f && f.mode === '') this.press(f);
    }, 380);
  }
  press(f) {
    if (this.returnToNow()) {
      f.mode = 'taken';
      return;
    }
    f.mode = 'press';
    this.push({ k: 18, a: [f.x, f.y] });
    this.push({ k: 19, a: [f.x, f.y, 0, 0, this.presses(f)] });
  }
  fingerMove(id, p) {
    const F = this.fingers,
      L = this.lens,
      q = F.get(id);
    if (!q) return;
    const dy = p.y - q.y;
    q.x = p.x;
    q.y = p.y;
    this.ptr = p;
    if (this.pinch && F.size === 2) {
      const [a, b] = [...F.values()],
        P = this.pinch,
        d = Math.hypot(a.x - b.x, a.y - b.y),
        x = (a.x + b.x) / 2,
        y = (a.y + b.y) / 2;
      if (this.inside.over(P.x, P.y)) {
        // two fingers inside a moment
        if (P.d > 4) this.inside.zoomAt(x, P.d / d);
        this.inside.pan(x - P.x, y - P.y, true);
        this.pinch = { d, x, y };
        return;
      }
      L.goal = null;
      L.cam.x -= (x - P.x) / L.cam.s;
      L.cam.y -= (y - P.y) / L.cam.s;
      if (P.d > 4) L.zoomAt(x, y, d / P.d);
      this.pinch = { d, x, y };
      this.hud.dirty = true;
      return;
    }
    if (this.drag === 'hud') {
      this.hud.move(p.x, p.y);
      return;
    }
    if (this.drag === 'pan') {
      const f = this.panFrom;
      if (Math.hypot(p.x - f.x, p.y - f.y) > 6) {
        f.moved = true;
        L.matter.follow = false;
      }
      L.cam.x = f.cx - (p.x - f.x) / L.cam.s;
      L.cam.y = f.cy - (p.y - f.y) / L.cam.s;
      return;
    }
    const f = this.finger;
    if (!f || f.id !== id) return;
    if (f.mode === '' && Math.hypot(p.x - f.x, p.y - f.y) > 9 * this.k) {
      if (Math.abs(p.y - f.y) > Math.abs(p.x - f.x)) {
        f.mode = 'scroll';
        this.returnToNow();
      } else this.press(f);
    }
    if (f.mode === 'scroll') {
      this.scrollBy(f.x, f.y, -dy);
      f.v = 0.7 * f.v - 0.3 * dy;
    } else if (f.mode === 'press' && this.live) this.moving = { k: 18, a: [p.x, p.y] };
  }
  // The keyboard of a telephone comes only if it is called while the finger is still being dealt with. So what the finger has done is lived
  // through at once, and if it has touched a text, the keyboard is called
  call(p) {
    const c = this.cosmos,
      end = performance.now() + 150;
    try {
      while (
        this.live
        && !this.stuck
        && this.leap === null
        && (c.running || this.queue.length)
        && performance.now() < end
      ) {
        if (c.running) {
          if (this.work(20)) this.afterMoment();
        } else {
          const ev = this.queue.shift();
          this.lived(ev);
          if (this.happen(ev)) {
            this.settle();
            this.afterMoment();
          }
        }
      }
    } catch (e) {
      if (!c.running) throw e;
      this.crashed(e);
    }
    const t = this.keys;
    if (this.live && !c.running && c.m.u32[0x250 >> 2] !== 0) {
      t.style.left = p.x / this.k + 'px';
      t.style.top = Math.max(0, p.y / this.k - 10) + 'px';
      t.focus();
    } else if (document.activeElement === t) t.blur();
  }
  scrollBy(x, y, d) {
    const last = this.queue[this.queue.length - 1];
    if (last && last.k === 21) last.a[2] += d;
    else this.push({ k: 21, a: [x, y, d, 0] });
  }
  fingerUp(id, p) {
    const F = this.fingers,
      f = this.finger,
      L = this.lens;
    F.delete(id);
    if (this.pinch) {
      if (F.size < 2) {
        this.pinch = null;
        if (Math.abs(Math.log(L.cam.s)) < 0.2 && Math.hypot(L.cam.x - HOME.x, L.cam.y - HOME.y) < 300) L.flyHome(250);
      }
      return;
    }
    if (this.drag === 'hud') this.hud.up();
    else if (this.drag === 'pan') {
      if (p && !this.panFrom.moved) this.hud.pick(p.x, p.y);
    } else if (f && f.id === id) {
      if (f.mode === '' && p) {
        this.press(f);
        if (f.mode === 'press') this.push({ k: 20, a: [p.x, p.y, 0] });
      } else if (f.mode === 'press') {
        if (this.moving) {
          this.push(this.moving);
          this.moving = null;
        }
        const q = p || f;
        this.push({ k: 20, a: [q.x, q.y, 0] });
      } else if (f.mode === 'scroll') {
        this.gliding = f.v;
        this.glideAt = [f.x, f.y];
      }
      if (p && f.mode === 'press') this.call(p);
    }
    this.finger = null;
    this.drag = null;
  }

  // ask why: the dot under the pointer, or, close up, the bit
  askAt(p) {
    this.asking = false;
    const q = this.lens.toPlane(p.x, p.y),
      a = planeToAddr(Math.floor(q.x), Math.floor(q.y));
    if (a < 0) return;
    const v = this.cosmos.m.u32[a >> 2],
      rgb = [v & 255, (v >> 8) & 255, (v >> 16) & 255],
      c = rgb.map(x => x.toString(16).padStart(2, '0')).join(''),
      scr = this.lens.atHome() || (a >= 0x1000000 && a < 0x2800000 && ((a >> 2) & 4095) < 2048);
    this.why.close();
    this.why.ask(a, 4, scr ? `is this dot #${c}` : `does 0x${a.toString(16)} hold ${v.toString(16)}`, undefined, {
      dot: scr ? rgb : null,
    });
  }
  toCloth(T) {
    if (!this.lens.gl) return this.lens.told();
    const s = Math.floor(T / 4096),
      x = CLOTH_PX + 8 * s + 4,
      y = (T % 4096) + 0.5;
    this.lens.fly(x, y, 26, 4200);
  }
  // the machine is put exactly before a pick of the past, and the lens goes to the light that will do it
  toLight(k, T) {
    if (!this.lens.gl) return this.lens.told();
    this.live = false;
    this.queue.length = 0;
    this.cosmos.inside(k + 1, T);
    this.lens.uploadScreen();
    const M = this.lens.matter;
    M.build();
    M.reset();
    M.follow = true;
    M.gear = 3;
    this.lens.fly(M.pos[0] / CELLS, M.pos[1] / CELLS, 14 * CELLS, 3200);
    this.hud.dirty = true;
  }
  // Reach down and turn a vane: a bit of memory changes, and nobody in there has done it.
  turnVane(a, b) {
    if (a >> 2 === 8 || this.cosmos.running) return;
    this.returnToNow();
    this.push({ k: HAND, a: [a, b] });
    this.touched = a < 0x1000000 || a >= 0x2800000;
  } // (the word at 0x20 holds the machine when it waits; let it be)
  toVane(a, b) {
    if (!this.lens.gl) return this.lens.told();
    const p = addrToPlane(a);
    this.lens.matter.follow = false;
    this.lens.matter.build();
    this.lens.fly(p.x + (7 - b + 0.5125) / 8, p.y + ((a & 3) + 0.51875) / 4, 30 * this.k * CELLS, 6500);
  }
  atNow() {
    return this.live;
  }
  // From here on things happen again. If what can be seen was painted for a window of another size, it has to be painted anew
  alive() {
    const L = this.lens,
      other = L.sw !== this.gl.width || L.sh !== this.gl.height;
    this.live = true;
    this.hud.dirty = true;
    this.wants = this.cosmos.m.u32[0x240 >> 2] !== 0;
    if (other) this.sized();
    return other;
  }
  // Acting in the past starts a new thread of history. But the first press into a visit that is being shown (2), or on a page that was
  // painted for another window (1), only takes it over: what was pressed may lie somewhere else in a moment
  returnToNow() {
    if (this.live) return 0;
    const film = !!this.hud.film,
      other = this.alive();
    if (film && !other) this.sized();
    return film ? 2 : other ? 1 : 0;
  }
  // a moment that takes too long, or would never end, is taken back like any other, while it is still going on
  // A program has reached beyond the end of memory, or called what is no program. The machine cannot go on from there.
  crashed(e) {
    this.stuck = true;
    console.error('the machine stopped:', e.stack || e.message);
    const back = () => {
      this.hud.note = null;
      this.takeBack();
    };
    this.hud.note = {
      stay: true,
      text: ['A program in here has reached beyond the end of memory,', 'and the machine cannot go on from there.'],
      lines: [{ text: 'But that need not have happened.', acts: [['take it back', back]] }],
    };
    this.hud.dirty = true;
  }
  takeBack() {
    const c = this.cosmos,
      b = c.cur,
      n = c.at;
    this.stuck = false;
    if (!c.running) return;
    b.events.length = n;
    c.running = null;
    c.at = -1;
    this.wants = false;
    this.look(n, b, () => this.alive());
  }
  // look at the state after event n without changing anything
  look(n, b = this.cosmos.cur, then = null) {
    const c = this.cosmos;
    this.live = false;
    this.queue.length = 0;
    this.moving = null;
    this.replay = null;
    if (c.cost(n, b) < 6e8) {
      c.seek(n, b);
      this.afterMoment(true);
      if (then) then();
      return;
    } // a long way is woven again before everybody's eyes
    const i = c.before(n, b),
      from = i < 0 ? 0 : b.snaps[i].at;
    if (!(c.cur === b && !c.running && c.at <= n && c.at >= from)) c.restore(b, i);
    this.replay = { n, b, then };
    this.hud.dirty = true;
  }
  goOn(ms) {
    const R = this.replay,
      c = this.cosmos,
      end = performance.now() + ms;
    while (c.at < R.n && performance.now() < end) {
      c.live(R.b.events[c.at]);
      if (c.unsaved > 4e8) c.snap();
    }
    this.afterMoment(true);
    if (c.at >= R.n) {
      this.replay = null;
      if (R.then) R.then();
    }
  }

  // ---- keeping what has been lived
  worth() {
    let n = 0;
    for (const b of this.cosmos.branches)
      for (const e of b.events) if (e.k !== 16 && e.k !== 18 && e.k !== 22 && e.k !== 24) if (++n > 3) return true;
    return false;
  }
  async keep() {
    if (this.keeping || this.cosmos.running || !this.worth()) return;
    this.keeping = true;
    this.unkept = 0;
    this.lastKept = performance.now();
    try {
      const moments = this.cosmos.cur.events.length,
        bytes = await Keep.pack(this.cosmos, this.stamp);
      await Keep.put(this.key, { when: Date.now(), moments, bytes });
      for (const x of (await Keep.list()).slice(6)) await Keep.drop(x.key);
    } catch (e) {
      this.noShelf = true;
    }
    this.keeping = false;
  }
  async asFile() {
    const b = await Keep.pack(this.cosmos, this.stamp),
      a = document.createElement('a'),
      d = new Date();
    a.href = URL.createObjectURL(new Blob([b]));
    a.download = `penelope ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.thread`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async open(bytes) {
    const own = Keep.stampOf(bytes);
    if (own !== null && own !== this.stamp) {
      this.hud.say('This thread was begun in another Penelope, not in this one. Here it would lead somewhere else.');
      return null;
    }
    try {
      return await Keep.unpack(bytes);
    } catch (e) {
      this.hud.say(`This could not be read: ${e.message}.`);
      return null;
    }
  }
  async takeUp(bytes, key = null) {
    const t = await this.open(bytes);
    if (!t) return;
    const c = this.cosmos;
    this.stuck = false;
    this.why.close();
    this.trial.close();
    this.past.forget();
    const b = Keep.weaveIn(c, t);
    if (key) this.key = key;
    this.lens.flyHome(1);
    this.unkept = 0;
    this.look(b.events.length, b, () => {
      this.live = true;
      this.sized();
    });
  }
  // ---- visits as links
  // the thread one is in, as far as what can be seen now, as an address
  async asLink() {
    const c = this.cosmos;
    if (c.running) return;
    const s = Keep.letters(await Keep.packOne(c, this.stamp)),
      url = location.href.split('#')[0] + '#~' + s;
    if (s.length > 80000) return this.hud.say('This visit is too long for a link. But it can be kept as a file.');
    const no = () => this.hud.offer(url),
      told = () => {
        this.hud.note = {
          text: [
            `A link to this visit is on the clipboard, ${url.length.toLocaleString('en')} signs long.`,
            location.protocol === 'file:'
              ? 'Whoever has this same file can open it and paste the link into the page.'
              : 'Whoever opens it can see what you have done, and typed, up to this moment.',
          ],
          until: performance.now() + 14000,
        };
        this.hud.dirty = true;
      };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(told, no);
    else no();
  }
  // a visit that somebody has sent, or one that came with the universe. It becomes a thread of its own, from the very beginning, beside those that are there
  async guest(s, now = false) {
    let bytes;
    try {
      bytes = Keep.unletters(s);
    } catch {
      return this.hud.say('This link is torn. A part of it is missing.');
    }
    const t = await this.open(bytes);
    if (!t) return;
    if (now) return this.watch(t);
    const act = f => () => {
        this.hud.note = null;
        this.hud.dirty = true;
        f();
      },
      q = t.threads[t.cur];
    this.hud.note = {
      stay: true,
      text: [`Somebody has sent you a visit. It is ${(q.fork + q.events.length).toLocaleString('en')} moments long.`],
      lines: [
        {
          text: 'It will be woven once more, here, before your eyes.',
          acts: [
            ['watch it', act(() => this.watch(t))],
            ['go to where it ended', act(() => this.watch(t, true))],
            ['never mind', act(() => {})],
          ],
        },
      ],
    };
    this.hud.dirty = true;
  }
  named(n) {
    const v = (this.visits || []).find(v => v.name === n);
    if (v) this.guest(v.letters, true);
  }
  watch(t, end = false) {
    const c = this.cosmos,
      was = c.cur;
    if (this.unkept > 0 && !this.noShelf) this.keep();
    const b = Keep.graft(c, t);
    this.stuck = false;
    this.why.close();
    this.trial.close();
    if (!this.lens.atHome()) this.lens.flyHome(1);
    this.live = false;
    this.queue.length = 0;
    this.moving = null;
    this.replay = null;
    this.wants = false;
    if (!this.audio && window.AudioContext) this.audio = new AudioContext();
    if (end)
      this.look(b.events.length, b, () => {
        this.live = true;
        this.sized();
      });
    else {
      c.seek(0, b);
      this.hud.watch(b, was);
    }
  }

  // whatever goes wrong in one picture, there will be another
  frame(now) {
    try {
      this.picture(now);
    } catch (e) {
      if (this.lastError !== e.message) {
        this.lastError = e.message;
        console.error('in a picture:', e.stack || e.message);
      }
    }
    requestAnimationFrame(t => this.frame(t));
  }
  picture(now) {
    const t0 = performance.now(),
      c = this.cosmos,
      dt = Math.min(100, now - (this.last || now));
    this.last = now;
    if (this.replay) this.goOn(14);
    if (this.gliding) {
      const [x, y] = this.glideAt;
      this.scrollBy(x, y, (this.gliding * dt) / 16);
      this.gliding *= Math.exp(-dt / 260);
      if (Math.abs(this.gliding) < 0.4) this.gliding = 0;
    }
    // (while somebody looks into a moment, the present waits)
    if (this.live && !this.stuck && (c.running || !this.inside.open))
      try {
        // (a moment that takes long gets more of every picture: until it is over there is nothing new to be shown)
        if (c.running && this.work(this.spent > 250 ? 28 : 10)) this.afterMoment();
        while (!c.running && !this.inside.open && this.leap === null && performance.now() - t0 < 10) {
          if (this.moving && !this.queue.length) {
            this.queue.push(this.moving);
            this.moving = null;
          }
          const ev = this.queue.shift();
          if (!ev) break;
          this.lived(ev);
          if (this.happen(ev)) {
            this.settle();
            this.afterMoment();
          } // shown before the next moment begins to paint over it
        }
        if (!c.running && !this.inside.open && this.leap === null && this.wants && performance.now() - t0 < 10) {
          const e = {
            k: 22,
            a: [
              Math.round(Math.min(100, now - (this.lastTick || now - 16)) * 1000),
              Date.now(),
              Math.round(this.cost * 1000),
            ],
          };
          this.lastTick = now;
          this.lived(e);
          if (this.happen(e)) {
            this.settle();
            this.afterMoment();
          }
        } else if (!this.wants) this.lastTick = 0;
        // housekeeping when nothing is going on
        this.idle = this.queue.length || this.wants || c.running ? 0 : this.idle + dt;
        if (!c.running && ((this.idle > 350 && this.sinceSnap > 0) || this.sinceSnap > 420 || c.unsaved > 4e8)) {
          c.happen({ k: 24, a: [] });
          c.snap();
          this.sinceSnap = 0;
        }
        if (this.unkept > 0 && !this.noShelf && !c.running && this.idle > 1200 && now - this.lastKept > 9000)
          this.keep();
        if (this.leap !== null && !c.running) {
          const n = this.leap;
          this.leap = null;
          this.hud.speed = 0;
          this.hud.want = 1;
          this.hud.go(n);
        } // the last thing in this picture: whatever happened behind it would begin a new thread
      } catch (e) {
        if (!c.running) throw e;
        this.crashed(e);
      }
    if (this.lens.advance(dt)) this.hud.dirty = true;
    if (this.touched && this.live && this.lens.atHome()) {
      this.touched = false;
      this.sized();
    } // back from turning a vane: the page is painted again, with what it finds
    {
      const L = this.lens,
        M = L.matter;
      if (!L.atHome() && M.world) {
        M.sync();
        M.advance(dt);
        if (M.follow && !M.rush && !L.goal && !this.drag) {
          const k = 1 - Math.exp(-dt / (M.gear < 5 ? 90 : 30)),
            tx = (M.pos[0] + 0.5) / CELLS - this.gl.width / 2 / L.cam.s,
            ty = (M.pos[1] + 0.5) / CELLS - (this.gl.height - this.hud.low()) / 2 / L.cam.s;
          L.cam.x += (tx - L.cam.x) * k;
          L.cam.y += (ty - L.cam.y) * k;
        }
      }
    }
    if (this.lens.clothSeen && !this.past.searching) {
      this.lens.cloth.work(this.queue.length ? 3 : 11, now);
      if (this.lens.cloth.fresh) {
        this.lens.cloth.fresh = false;
        this.lens.matter.stale();
      }
    }
    this.why.work();
    this.trial.work();
    this.inside.work();
    this.inside.animate(dt);
    this.hud.animate(dt, now);
    if (this.behind()) return;
    if (!this.hud.covers || this.lens.goal || now - this.painted > 400) {
      this.lens.draw(now);
      this.painted = now;
    }
    this.hud.draw(now);
    this.ordered();
  }
  // Where no graphics card helps, painting may take longer than everything else, and nobody says so: a queue builds up, and all is seen
  // seconds late. So every picture leaves a mark in the painter's queue, and while he has not come to three of them, none is ordered.
  behind() {
    const gl = this.lens.gl,
      F = this.marks;
    if (!gl) return false;
    if (gl.isContextLost()) {
      F.length = 0;
      return false;
    }
    while (F.length && gl.getSyncParameter(F[0], gl.SYNC_STATUS) !== gl.UNSIGNALED) gl.deleteSync(F.shift());
    return F.length > 2;
  }
  ordered() {
    const gl = this.lens.gl,
      f = gl && !gl.isContextLost() && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (f) {
      this.marks.push(f);
      gl.flush();
    }
  }
  happen(ev) {
    const t = performance.now(),
      d = this.cosmos.happen(ev, 10);
    this.spent = performance.now() - t;
    if (d && ev.k === 22) this.cost = this.spent;
    return d;
  }
  work(ms) {
    const t = performance.now(),
      ev = this.cosmos.running,
      d = this.cosmos.resume(ms);
    this.spent += performance.now() - t;
    if (d && ev.k === 22) this.cost = this.spent;
    if (d) this.settle();
    return d;
  }
  lived(ev) {
    this.sinceSnap++;
    ev.w = Date.now();
    this.hud.dirty = true;
    if (ev.k !== 18 && ev.k !== 22) this.unkept++;
  }
  settle() {
    const m = this.cosmos.m;
    this.wants = m.u32[0x240 >> 2] !== 0;
    this.cursor = m.u32[0x248 >> 2];
    this.requests();
  }
  afterMoment() {
    const m = this.cosmos.m,
      e = this.cosmos.cur.events[this.cosmos.at - 1];
    if (e && e.k === HAND && this.lens.matter.world) this.lens.matter.reset();
    if (m.u32[SYS.W >> 2]) this.lens.setScreen(m.u32[SYS.W >> 2], m.u32[SYS.H >> 2]);
    this.lens.uploadScreen();
    this.inside.shown = null;
    this.gl.style.cursor = this.asking ? 'help' : this.lens.atHome() ? CURSORS[this.cursor] || 'default' : 'grab';
    this.hud.dirty = true;
  }
  // What the universe asked for. It is only read: nothing out here may change what is in there, or the past would no longer fit.
  // heard: only what can be heard, while a visit is shown.
  requests(heard = false) {
    const m = this.cosmos.m,
      ev = this.cosmos.cur.events[this.cosmos.at - 1];
    if (!ev || ev.k < 16 || ev.k === 24 || ev.k === 30 || ev.k === HAND) return;
    const n = m.u32[0x278 >> 2];
    let name = 'penelope.txt';
    for (let i = 0; i < n; i++) {
      const p = 0x280 + 48 * i,
        num = j => Number(m.i64[(p >> 3) + j]),
        str = () => {
          const a = m.u32[(p + 32) >> 2];
          return dec.decode(m.u8.slice(a + 8, a + 8 + m.u32[(a >> 2) + 1]));
        };
      if (!heard || num(0) === 6)
        switch (num(0)) {
          case 1: {
            const s = str(),
              no = () => this.hud.offer(s);
            if (navigator.clipboard) navigator.clipboard.writeText(s).catch(no);
            else no();
            break;
          } // a browser may refuse; then it is offered once more, to be taken by hand
          case 2:
            name = str();
            break;
          case 3: {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([str()]));
            a.download = name;
            a.click();
            break;
          }
          case 4:
            this.lens.fly(num(1), num(2), num(3) / 1000, 2200);
            break;
          case 5:
            this.hud.goPlace(str());
            break;
          case 6:
            this.sound(num(1), num(2), num(3));
            break;
          case 9:
            this.toVane(num(1), num(2));
            break;
          case 8:
            ev.flag = str();
            this.hud.show(8000);
            break; // a flag on the thread of time, where this moment ends
          case 10:
            this.words(str());
            break;
          case 11:
            this.news.textContent = str().slice(0, 600);
            break;
          case 12:
            this.leap = this.hud.before(num(1));
            break; // counted from this very moment; from now on nothing more may happen until time has gone back
          case 13:
            this.asPicture(num(1), num(2) & 0xffff, num(2) >> 16, num(3), str());
            break;
        }
    }
  }
  // Where one is now, and what stands there: made into an ordinary document, which nobody sees but which can be read aloud. Its links lead
  // to the same places. The address and the name of the window follow, so that the browser's way back leads back in here as well.
  words(s) {
    const [at, ...lines] = s.split('\n'),
      P = this.page,
      was = P.contains(document.activeElement);
    P.textContent = '';
    let list = null,
      title = '';
    const join = s => {
      for (let t = ''; t !== s;) {
        t = s;
        s = s.replace(/\x01([^\x02]*)\x02([^\x03]*)\x03 \x01\1\x02/g, '\x01$1\x02$2 ');
      }
      return s;
    }; // the words of one link belong together
    const fill = (e, s) => {
      for (const q of join(s).split(/(\x01[^\x03]*\x03)/)) {
        if (q[0] !== '\x01') {
          e.append(q);
          continue;
        }
        const [to, t] = q.slice(1, -1).split('\x02'),
          a = document.createElement('a');
        a.href = '#' + to;
        a.textContent = t;
        e.append(a);
      }
      return e;
    };
    for (const l of lines) {
      const k = l[0],
        t = l.slice(1);
      if (!t) continue;
      if (k !== '-') list = null;
      else if (!list) {
        list = document.createElement('ul');
        P.append(list);
      }
      const e = document.createElement({ 1: 'h1', 2: 'h2', 3: 'h3', q: 'blockquote', '-': 'li', c: 'pre' }[k] || 'p');
      if (k === 'c') e.textContent = t.replace(/\x02/g, '\n');
      else fill(e, (k === 'e' ? 'A picture that can be used: ' : '') + t);
      (k === '-' ? list : P).append(e);
      if (k === '1' && !title) {
        title = e.textContent;
        e.tabIndex = -1;
        if (was) e.focus();
      }
    }
    document.title = at === 'home' || !title ? 'Penelope' : `${title} \u2013 Penelope`;
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.split('#')[0] !== at && (h || at !== 'home'))
      try {
        history.pushState(null, '', '#' + at);
      } catch {}
  }
  // ---- pictures to be kept
  asFileOf(canvas, name) {
    canvas.toBlob(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }, 'image/png');
  }
  // dots that a program in here has laid out somewhere in memory (any program can ask for that, so it is looked at first whether it makes sense)
  asPicture(addr, w, h, stride, name) {
    const ok = [addr, w, h, stride].every(x => Number.isInteger(x) && x > 0) && w <= 4096 && h <= 4096 && !(addr & 3);
    if (!ok || addr + 4 * (stride * (h - 1) + w) > 0x10000000) return;
    const c = document.createElement('canvas'),
      im = new ImageData(w, h),
      u = this.cosmos.m.u8;
    for (let y = 0, a = addr; y < h; y++, a += 4 * stride) im.data.set(u.subarray(a, a + 4 * w), 4 * w * y);
    for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(im, 0, 0);
    this.asFileOf(c, name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 120) || 'penelope.png');
  }
  // what can be seen in the window at this moment, without the ribbon and without notes
  keepPicture() {
    const c = document.createElement('canvas'),
      x = c.getContext('2d'),
      H = this.hud,
      { open, note } = H,
      d = new Date(),
      two = n => String(n).padStart(2, '0');
    c.width = this.gl.width;
    c.height = this.gl.height;
    this.lens.draw(performance.now());
    x.drawImage(this.gl, 0, 0);
    H.open = 0;
    H.note = null;
    H.dirty = true;
    H.draw();
    x.drawImage(this.over, 0, 0);
    H.open = open;
    H.note = note;
    H.dirty = true;
    this.asFileOf(
      c,
      `penelope ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.png`,
    );
  }
  sound(addr, n, rate) {
    if (!n) return;
    const A = this.audio || (this.audio = new AudioContext());
    if (A.state === 'suspended') A.resume();
    const b = A.createBuffer(2, n, rate),
      f = new Int16Array(this.cosmos.m.u8.buffer, addr, 2 * n),
      l = b.getChannelData(0),
      r = b.getChannelData(1);
    for (let i = 0; i < n; i++) {
      l[i] = f[2 * i] / 32768;
      r[i] = f[2 * i + 1] / 32768;
    }
    const s = A.createBufferSource();
    s.buffer = b;
    s.connect(A.destination);
    if (!this.playAt || this.playAt < A.currentTime + 0.005) this.playAt = A.currentTime + 0.07;
    s.start(this.playAt);
    this.playAt += n / rate;
  }
}
