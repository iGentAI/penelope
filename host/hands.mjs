// What the light has in its hands. While it works at full speed nobody could follow it from cell to cell. So all the vanes that lie on the
// bit loops of the Loom are shown, register by register, as they stand at this moment; the Loom in miniature, with the place the light
// has come to; and the forks that it has woken on its way to a bit. Nothing of this is reckoned for the picture: it is the state of the
// matter, read out.
const C = {
  ink: '#e9e2d3',
  soft: '#a9a192',
  faint: '#6c6860',
  gold: '#e5b34f',
  line: 'rgba(233,226,211,.16)',
  one: [229, 179, 79],
  zero: [38, 43, 58],
  new_: [255, 250, 232],
};
// the registers, and what they are for; the small ones share a line
const ROWS = [
  ['PC', 'where the machine is'],
  ['FP', 'its frame'],
  ['T', 'the number of the pick'],
  ['IR', 'the instruction'],
  ['A', 'first operand'],
  ['B', 'second operand'],
  ['D', 'third operand'],
  ['R', 'the result'],
  ['W', 'the place it goes to'],
  ['NPC', 'where it goes on'],
  ['NFP', 'and in which frame'],
  ['MAR', 'the place it asks for'],
  ['MDR', 'what lies there'],
  ['S', 'room to work'],
  ['X', ''],
  ['Y', ''],
  ['Z', ''],
  ['V', 'room for fractions'],
  ['L', ''],
  ['H', ''],
  [['PH', 'NPH'], 'how far in a long one'],
  [['E', 'G', 'U', 'n', 'k', 'j'], 'for fractions, too'],
  [['cy', 'carry', 'f', 'wf', 'write', 'w', 'q', 'm', 'v', 's', 'family'], 'single bits'],
];
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;

export class Hands {
  constructor(hud) {
    this.hud = hud;
    this.seen = null;
  }
  // which bits belong to a line, the highest first
  lines(V) {
    if (this.for === V.world) return this.rows;
    this.for = V.world;
    const at = new Map(V.regs.map(r => [r.name, r]));
    this.rows = ROWS.map(([names, words]) => {
      const list = [names]
        .flat()
        .map(n => at.get(n))
        .filter(r => r);
      return {
        name: Array.isArray(names) ? '' : names,
        words,
        bits: list.flatMap(r => Array.from({ length: r.to - r.from }, (_, i) => r.to - 1 - i)),
        wide: list.length === 1 ? list[0].to - list[0].from : 0,
      };
    }).filter(r => r.bits.length);
    // the parts of the Loom, each as high as the root of its length: otherwise three of them would take up everything
    const parts = V.parts.filter(p => p.name !== 'harbour' && p.y1 > p.y0),
      size = p => Math.sqrt(p.y1 - p.y0),
      sum = parts.reduce((n, p) => n + size(p), 0);
    let y = 0;
    this.parts = parts.map(p => {
      const q = { ...p, a: y, z: y + size(p) / sum };
      y = q.z;
      return q;
    });
    this.seen = new Uint8Array(V.n);
    this.when = new Float64Array(V.n).fill(-1e9);
    return this.rows;
  }
  partOf(band) {
    const P = this.parts;
    let lo = 0,
      hi = P.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (P[m].band <= band) lo = m;
      else hi = m - 1;
    }
    return P[lo];
  }
  // between y0 and y1; `a`: how much of it is to be seen
  draw(x, k, W, y0, y1, L, M, a) {
    const hud = this.hud,
      V = L.loom,
      w = M.world,
      F = w.F,
      now = performance.now();
    V.attach(w);
    const rows = this.lines(V),
      bits = M.bits,
      li = M.light,
      tight = W < 760 * k,
      wide = W > 1080 * k;
    x.save();
    x.globalAlpha = a;
    x.fillStyle = 'rgba(8,9,14,.93)';
    x.fillRect(0, y0, W, y1 - y0);
    const pad = (tight ? 12 : 28) * k,
      top = y0 + (tight ? 34 : 54) * k,
      foot = y1 - 16 * k;
    // ---- the Loom in miniature
    const lw = (tight ? 14 : 54) * k,
      lx = pad,
      lh = foot - top,
      band = Math.min(F.main - 1, li.stack.length ? li.stack[0].op : li.f.op),
      here = this.partOf(band),
      inside = li.stack.length > 0;
    for (const p of this.parts) {
      const on = p === here,
        been = M.been.has(p.name),
        end = p.name.startsWith('end of'),
        a0 = top + p.a * lh,
        h = Math.max(0.6 * k, (p.z - p.a) * lh - 0.5 * k),
        c = p.c;
      if (end) continue;
      x.fillStyle = on
        ? `rgb(${c
            .map(v => Math.min(255, v * 1.25 + 40))
            .map(Math.round)
            .join()})`
        : `rgba(${c.join()},${been ? 0.85 : 0.3})`;
      x.fillRect(lx, a0, lw, h);
      if (been) {
        x.fillStyle = C.gold;
        x.fillRect(lx - 4 * k, a0, 2 * k, h);
      }
    }
    const part =
        F.main > 0
          ? (band - here.band) / Math.max(1, (this.parts[this.parts.indexOf(here) + 1]?.band ?? F.main) - here.band)
          : 0,
      ly = top + (here.a + (here.z - here.a) * Math.min(1, part)) * lh,
      gx = lx + lw + 6 * k,
      g = x.createRadialGradient(gx, ly, 0, gx, ly, 13 * k);
    g.addColorStop(0, 'rgba(255,250,232,1)');
    g.addColorStop(0.25, 'rgba(255,226,150,.9)');
    g.addColorStop(1, 'rgba(255,190,80,0)');
    x.fillStyle = g;
    x.beginPath();
    x.arc(gx, ly, 13 * k, 0, 7);
    x.fill();
    let right = lx + lw + 18 * k;
    if (!tight) {
      // names beside it: always those of the large parts, and the one where the light is
      const name = here.name.replace('end of ', '');
      for (const p of this.parts)
        if (p !== here && (p.z - p.a) * lh > 17 * k && Math.abs(((p.a + p.z) / 2) * lh + top - ly) > 15 * k)
          hud.text(
            p.name,
            right,
            top + ((p.a + p.z) / 2) * lh + 4 * k,
            12.5 * k,
            M.been.has(p.name) ? C.soft : C.faint,
          );
      hud.text(name, right + 4 * k, ly + 4.5 * k, 14 * k, C.gold);
      right += 118 * k;
    } else right += 4 * k;
    // ---- the registers
    const names = (tight ? 36 : 196) * k,
      hex = wide ? 142 * k : 0,
      room = W - pad - right - names - hex,
      n = 64,
      cw = Math.min(9 * k, room / n),
      gap = cw > 5 * k ? k : 0.5 * k,
      rh = Math.min(23 * k, (foot - top - 40 * k) / rows.length),
      ch = Math.min(14 * k, rh - 4 * k),
      bx = right + names;
    if (!this.seen || this.seen.length < bits.length) return x.restore();
    for (let i = 0; i < bits.length; i++)
      if (bits[i] !== this.seen[i]) {
        this.seen[i] = bits[i];
        this.when[i] = now;
      }
    const S = M.story(),
      D = !M.rush && M.verdict && now - M.rested < 4300 ? M.verdict : null,
      title = D
        ? `Pick ${D.T.toLocaleString('en')}: ${D.waits ? 'waiting' : D.op}, ${D.back ? 'unwoven' : 'done'}`
        : `Pick ${S.pick.toLocaleString('en')}${S.op ? ': ' + S.op : ''}`;
    {
      const e = hud.text(title, right, y0 + (tight ? 22 : 34) * k, (tight ? 15 : 20) * k, C.ink, 'light');
      if (!tight) hud.text('what the light has in its hands: 1,256 vanes', e + 16 * k, y0 + 34 * k, 13.5 * k, C.soft);
    }
    const f = li.f,
      t = F.kind[f.op] < 2 ? F.t[f.op] : -1,
      asked = new Set([F.k1[f.op], F.k2[f.op]]);
    rows.forEach((r, j) => {
      const y = top + j * rh;
      if (r.name) hud.text(r.name, bx - 9 * k, y + ch - 2.5 * k, 12.5 * k, C.soft, 'mono', 1);
      if (!tight && r.words) hud.text(r.words, bx - 42 * k, y + ch - 2.5 * k, 12.5 * k, C.faint, 'text', 1);
      const skip = Math.max(0, n - r.bits.length),
        lead = r.wide ? skip : 0; // numbers stand flush right, as one writes them
      r.bits.slice(0, n).forEach((b, i) => {
        const age = (now - this.when[b]) / 420,
          c = bits[b] ? C.one : C.zero,
          X = bx + (lead + i) * cw + (r.wide ? 0 : 0);
        x.fillStyle = age < 1 ? mix(C.new_, c, Math.max(0, age)) : mix(c, c, 0);
        x.fillRect(X, y, cw - gap, ch);
        if (b === t || asked.has(b)) {
          x.strokeStyle = b === t ? '#fff6da' : 'rgba(134,169,230,.9)';
          x.lineWidth = 1.2 * k;
          x.strokeRect(X - 0.5 * k, y - 0.5 * k, cw - gap + k, ch + k);
        }
      });
      if (hex && r.wide) {
        let v = 0n;
        for (const b of r.bits) v = (v << 1n) | BigInt(bits[b]);
        hud.text(
          v.toString(16).padStart(Math.ceil(r.wide / 4), '0'),
          bx + n * cw + 10 * k,
          y + ch - 2.5 * k,
          12 * k,
          C.faint,
          'mono',
        );
      }
    });
    // ---- the forks it has woken: first whether to memory or to the Cloth, then left or right, again and again
    const path = w.forks.path,
      y = top + rows.length * rh + 8 * k;
    if (y + 18 * k < foot + 10 * k) {
      const cloth = path[0] === 1,
        all = cloth ? 56 : 31;
      if (!tight)
        hud.text(
          !path.length ? 'the forks are asleep' : cloth ? 'its way into the Cloth' : 'its way into memory',
          bx - 9 * k,
          y + 11 * k,
          12.5 * k,
          path.length ? C.gold : C.faint,
          'text',
          1,
        );
      for (let i = 0; i < all; i++) {
        const on = i + 1 < path.length,
          d = path[i + 1],
          X = bx + (i + 0.5) * cw,
          Y = y + 7 * k,
          s = cw * 0.42;
        x.fillStyle = on ? C.gold : 'rgba(150,176,226,.22)';
        x.beginPath();
        if (!on) {
          x.arc(X, Y, Math.max(0.8 * k, s * 0.4), 0, 7);
        } else if (d) {
          x.moveTo(X - s, Y - s * 1.3);
          x.lineTo(X + s, Y);
          x.lineTo(X - s, Y + s * 1.3);
        } else {
          x.moveTo(X + s, Y - s * 1.3);
          x.lineTo(X - s, Y);
          x.lineTo(X + s, Y + s * 1.3);
        }
        x.fill();
      }
    }
    if (inside && !tight) hud.text('in memory', gx + 10 * k, ly + 20 * k, 12 * k, C.soft);
    x.restore();
  }
}
