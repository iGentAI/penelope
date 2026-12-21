// The lens: looks at the plane of matter. World coordinates are pixels of the memory plane; four banks
// of 4096 x 4096 stand two by two. The screen is nothing special, just the part where software draws.
import { SCREEN } from './isa.mjs';
import { Matter, CELLS } from './matter.mjs';
import { LoomView } from './loomview.mjs';

export const HOME = { x: 0, y: 1024 };
export const BANK = 4096;
export const planeToAddr = (x, y) => {
  if (x < 0 || y < 0 || x >= 8192 || y >= 8192) return -1;
  const b = (x >= BANK ? 1 : 0) + (y >= BANK ? 2 : 0);
  return (b * 0x1000000 + (y % BANK) * BANK + (x % BANK)) * 4;
};
export const addrToPlane = a => {
  const p = a >>> 2,
    b = p >>> 24;
  return { x: (p & 4095) + (b & 1) * BANK, y: ((p >>> 12) & 4095) + (b >> 1) * BANK };
};

const VS = `#version 300 es
in vec2 p; out vec2 v; uniform vec4 dst, src; void main() { v = src.xy + p * src.zw; vec2 q = dst.xy + p * dst.zw; gl_Position = vec4(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0, 1); }`;
const FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform float dim, night, bits, cut; void main() { vec4 c4 = texture(t, v); vec3 c = c4.rgb; if (cut > .5 && c4.a < .5) discard;
  if (bits > 0.) { // a pixel is 8 x 4 bits: one row for red, green, blue and the unused byte, the largest bit on the left
    vec2 sz = vec2(textureSize(t, 0)), q = v * sz; ivec4 b = ivec4(texelFetch(t, ivec2(q), 0) * 255. + .5); vec2 f = fract(q) * vec2(8, 4); int r = int(f.y), word = r == 0 ? b.r : r == 1 ? b.g : r == 2 ? b.b : b.a, on = (word >> (7 - int(f.x))) & 1; /* chosen one by one: some drivers cannot pick a component by a number */ vec3 tint = r == 0 ? vec3(1., .42, .33) : r == 1 ? vec3(.48, .86, .52) : r == 2 ? vec3(.45, .62, 1.) : vec3(.62); vec2 e = abs(fract(f) - .5); float in_ = step(max(e.x, e.y), .43); vec3 k = tint * (on == 1 ? .82 : .13) * in_; c = mix(c, k / max(dim, .3), bits); }
  c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1.0 - night * .45) * dim; c = mix(c, c * vec3(.52, .62, .98) * .62 + vec3(.0, .004, .02), night); o = vec4(c, 1); }`;

export class Lens {
  constructor(canvas, cosmos, gl) {
    this.c = canvas;
    this.cosmos = cosmos;
    this.gl = gl;
    this.sw = 0;
    this.sh = 0;
    this.night = 0;
    this.room = null; // { h, left }: if only so much of the window, from above, is free for the picture of the page; and where it begins, if not in the middle
    this.cam = this.home(); // plane coordinates of the window's top left corner, device pixels per plane pixel
    this.goal = null;
    this.serial = 0;
    this.matter = new Matter(gl, cosmos);
    this.cloth = null;
    this.loom = new LoomView(gl);
    if (!gl) return;
    const sh = (t, s) => {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
      return x;
    };
    const pr = (this.pr = gl.createProgram());
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(pr, 0, 'p');
    gl.linkProgram(pr);
    gl.useProgram(pr);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['dst', 'src', 'dim', 'night', 'bits', 'cut', 't']) this.u[n] = gl.getUniformLocation(pr, n);
    this.screenTex = this.tex();
    this.tiles = new Map();
  }
  tex() {
    const gl = this.gl,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  home() {
    return { x: HOME.x, y: HOME.y, s: 1 };
  }
  atHome() {
    const c = this.cam;
    return Math.abs(c.s - 1) < 1e-6 && Math.abs(c.x - HOME.x) < 1e-3 && Math.abs(c.y - HOME.y) < 1e-3 && !this.goal;
  }
  setScreen(w, h) {
    this.sw = Math.min(w, 2048);
    this.sh = Math.min(h, 1536);
  }
  // Where the picture of the page lies in the window while nobody looks closer: it fills it, unless it was drawn for a window of another
  // size, in the past or by somebody else. f: how many dots of the window to a dot of the page
  seat() {
    const W = this.c.width,
      R = this.room,
      H = R ? R.h : this.c.height,
      edge = R ? 0.025 * H : 0,
      r = this.sw && this.sh ? Math.min(W / this.sw, (H - 2 * edge) / this.sh) : 1,
      f = r >= 2 ? Math.floor(r) : Math.min(1, r);
    return {
      f,
      x: Math.round(R && R.left >= 0 ? R.left : (W - this.sw * f) / 2),
      y: Math.round((H - this.sh * f) / 2),
    };
  }
  // window pixels <-> plane
  toPlane(px, py) {
    if (this.atHome()) {
      const q = this.seat();
      return { x: this.cam.x + (px - q.x) / q.f, y: this.cam.y + (py - q.y) / q.f };
    }
    return { x: this.cam.x + px / this.cam.s, y: this.cam.y + py / this.cam.s };
  }
  zoomAt(px, py, f) {
    const c = this.cam,
      s = Math.min(Math.max(c.s * f, 0.0012), CELLS * 56),
      p = this.toPlane(px, py);
    c.x = p.x - px / s;
    c.y = p.y - py / s;
    c.s = s;
    this.goal = null;
  }
  // fly so that plane point (x, y) is in the middle of the window at scale s
  fly(x, y, s, ms = 1600, then = null) {
    this.goal = { from: { ...this.cam }, to: { x, y, s }, t: 0, ms, then };
  }
  flyHome(ms = 900) {
    const w = this.c.width,
      h = this.c.height;
    this.goal = { from: { ...this.cam }, home: true, to: { x: HOME.x + w / 2, y: HOME.y + h / 2, s: 1 }, t: 0, ms };
  }
  // smooth zooming path (constant perceived speed), after van Wijk and Nuij, simplified
  advance(dt) {
    const g = this.goal;
    if (!g) return false;
    const w = this.c.width,
      h = this.c.height;
    g.t = Math.min(1, g.t + dt / g.ms);
    const e = g.t < 0.5 ? 4 * g.t ** 3 : 1 - (-2 * g.t + 2) ** 3 / 2;
    const s0 = g.from.s,
      s1 = g.to.s,
      x0 = g.from.x + w / 2 / s0,
      y0 = g.from.y + h / 2 / s0,
      s = s0 * (s1 / s0) ** e;
    const k = Math.abs(s1 / s0 - 1) < 1e-9 ? e : (1 / s0 - 1 / s) / (1 / s0 - 1 / s1); // the target point moves linearly in window space
    const x = x0 + (g.to.x - x0) * k,
      y = y0 + (g.to.y - y0) * k;
    this.cam = { x: x - w / 2 / s, y: y - h / 2 / s, s };
    if (g.t >= 1) {
      this.goal = null;
      if (g.home) this.cam = this.home();
      if (g.then) g.then();
    }
    return true;
  }
  uploadScreen() {
    const gl = this.gl,
      m = this.cosmos.m;
    gl.bindTexture(gl.TEXTURE_2D, this.screenTex);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 4096);
    const view = m.u8.subarray(SCREEN, SCREEN + this.sh * 16384);
    if (this.texW !== this.sw || this.texH !== this.sh) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.sw, this.sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, view);
      this.texW = this.sw;
      this.texH = this.sh;
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.sw, this.sh, gl.RGBA, gl.UNSIGNED_BYTE, view);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    this.serial++;
  }
  // a picture of w x h dots that is not what stands on the screen at this moment
  show(px, w, h) {
    const gl = this.gl;
    this.sw = this.texW = w;
    this.sh = this.texH = h;
    gl.bindTexture(gl.TEXTURE_2D, this.screenTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer));
    this.serial++;
  }
  quad(tex, x, y, w, h, sx, sy, sw, sh, dim, cut = 0) {
    // window pixels, texture coordinates 0..1
    const gl = this.gl,
      W = this.c.width,
      H = this.c.height;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform4f(this.u.dst, x / W, y / H, w / W, h / H);
    gl.uniform4f(this.u.src, sx, sy, sw, sh);
    gl.uniform1f(this.u.dim, dim);
    gl.uniform1f(this.u.night, this.night);
    gl.uniform1f(this.u.cut, cut);
    gl.uniform1f(this.u.bits, this.plain ? 0 : Math.min(1, Math.max(0, Math.log2(this.cam.s / 11) / 1.6)));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // a 256 x 256 texture of plane pixels at level l (one texel = 2^l pixels)
  tile(l, i, j, now) {
    const key = `${l},${i},${j}`;
    let t = this.tiles.get(key);
    const gl = this.gl;
    if (t && now - t.time < 400 + 200 * l) return t.tex;
    if (t && this.budget <= 0) return t.tex;
    if (!t && this.budget <= -6) return null;
    this.budget--;
    if (!t) {
      t = { tex: this.tex(), time: 0 };
      this.tiles.set(key, t);
      if (this.tiles.size > 260) {
        const k = this.tiles.keys().next().value;
        gl.deleteTexture(this.tiles.get(k).tex);
        this.tiles.delete(k);
      }
    }
    const buf = this.tbuf || (this.tbuf = new Uint32Array(65536)),
      u = this.cosmos.m.u32,
      st = 1 << l,
      x0 = i * 256 * st,
      y0 = j * 256 * st;
    const bx = x0 >= BANK ? 1 : 0,
      by = y0 >= BANK ? 1 : 0,
      base = (bx + 2 * by) * 0x1000000 + (y0 % BANK) * BANK + (x0 % BANK);
    for (let y = 0, o = 0; y < 256; y++) {
      let p = base + y * st * BANK + (l ? (y * 7) % st : 0);
      for (let x = 0; x < 256; x++, p += st) buf[o++] = u[p];
    }
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(buf.buffer));
    t.time = now;
    return t.tex;
  }
  draw(now) {
    const gl = this.gl,
      c = this.cam,
      W = this.c.width,
      H = this.c.height;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.028, 0.03, 0.045, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.budget = 3;
    gl.useProgram(this.pr);
    if (!this.atHome()) {
      const l = Math.max(0, Math.min(4, Math.floor(Math.log2(1 / c.s) + 0.35))),
        st = 256 << l,
        i0 = Math.max(0, Math.floor(c.x / st)),
        i1 = Math.min(8192 / st - 1, Math.floor((c.x + W / c.s) / st)),
        j0 = Math.max(0, Math.floor(c.y / st)),
        j1 = Math.min(8192 / st - 1, Math.floor((c.y + H / c.s) / st));
      const dim = 0.34 + 0.3 * Math.min(1, Math.max(0, Math.log2(c.s) / 5));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const t = this.tile(l, i, j, now);
          if (t) this.quad(t, (i * st - c.x) * c.s, (j * st - c.y) * c.s, st * c.s, st * c.s, 0, 0, 1, 1, dim);
        }
    }
    this.clothSeen = !this.atHome() && this.cloth ? this.cloth.draw(this, now) : false;
    if (this.sw && c.s < CELLS * 3.4) {
      const q = this.atHome() ? this.seat() : { f: c.s, x: (HOME.x - c.x) * c.s, y: (HOME.y - c.y) * c.s };
      this.quad(this.screenTex, q.x, q.y, this.sw * q.f, this.sh * q.f, 0, 0, 1, 1, 1);
    }
    // `plain`: a picture of the Loom, not of memory, so its dots are not to be shown as bits
    if (!this.atHome()) {
      if (this.loom.seen(this) && !this.goal) this.matter.build();
      if (this.matter.world) {
        gl.useProgram(this.pr);
        this.loom.attach(this.matter.world);
        this.plain = true;
        this.loom.draw(this);
        this.plain = false;
      }
      this.matter.draw(c, W, H, now, this.night);
    }
  }
}

// Where there is no WebGL 2 the page can still be read and used. Only looking closer is not possible.
class FlatLens extends Lens {
  constructor(canvas, cosmos) {
    super(canvas, cosmos, null);
    this.x = canvas.getContext('2d');
    this.back = document.createElement('canvas');
    this.told = null;
  } // told: whom to tell that something is not possible
  refuse() {
    if (this.told) this.told();
  }
  zoomAt() {
    this.refuse();
  }
  fly() {
    this.refuse();
  }
  flyHome() {}
  advance() {
    return false;
  }
  uploadScreen() {
    const { sw, sh, back } = this,
      u = this.cosmos.m.u8;
    if (back.width !== sw || back.height !== sh) {
      back.width = sw;
      back.height = sh;
    }
    const im = new ImageData(sw, sh);
    for (let y = 0; y < sh; y++) im.data.set(u.subarray(SCREEN + y * 16384, SCREEN + y * 16384 + 4 * sw), y * sw * 4);
    for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
    back.getContext('2d').putImageData(im, 0, 0);
    this.fresh = true;
  }
  show(px, w, h) {
    this.sw = this.back.width = w;
    this.sh = this.back.height = h;
    this.back.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0);
    this.fresh = true;
  }
  draw() {
    const now = `${this.night},${this.room && this.room.h},${this.room && this.room.left}`;
    if (!this.sw || (!this.fresh && this.shown === now)) return;
    this.fresh = false;
    this.shown = now;
    const x = this.x,
      q = this.seat();
    x.fillStyle = '#07080c';
    x.fillRect(0, 0, this.c.width, this.c.height);
    x.drawImage(this.back, q.x, q.y, this.sw * q.f, this.sh * q.f);
    if (this.night > 0) {
      x.fillStyle = `rgba(16,24,58,${(0.5 * this.night).toFixed(3)})`;
      x.fillRect(q.x, q.y, this.sw * q.f, this.sh * q.f);
    }
  }
}
export const makeLens = (canvas, cosmos) => {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  return gl ? new Lens(canvas, cosmos, gl) : new FlatLens(canvas, cosmos);
};
