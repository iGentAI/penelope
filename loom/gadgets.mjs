// The three crosspoints everything is woven from. Each is a small picture in two states, with named ports.
// Lines run left to right, columns top to bottom; `col` is the x of the column inside the picture, `row` the y of the line.
import { TABLE, DX, DY, SLASH as A, BACK as B, vane } from './law.mjs';
const a = s => vane(0, s),
  b = s => vane(1, s),
  c = s => vane(2, s),
  d = s => vane(3, s);
// a port: [x, y, side]; light enters through it moving inwards and leaves through it moving outwards
export const TEST = {
  name: 'TEST',
  w: 4,
  h: 4,
  col: 2,
  row: 2, // out1 on row 0, out0 on row 3
  cells: [
    [
      [0, A, 0, 0],
      [A, a(1), 0, B],
      [d(1), b(1), c(0), A],
      [B, 0, 0, 0],
    ],
    null,
  ],
  ports: { line: [0, 2, 3], out1: [3, 0, 1], out0: [3, 3, 1], top: [2, 0, 0], bottom: [2, 3, 2] },
  does: [
    ['top', 0, 'bottom', 1],
    ['top', 1, 'bottom', 0],
    ['line', 0, 'out0', 0],
    ['line', 1, 'out1', 1],
  ],
};
export const CALL = {
  name: 'CALL',
  w: 3,
  h: 3,
  col: 2,
  row: 0,
  cells: [
    [
      [a(0), a(1), 0],
      [B, b(0), A],
      [0, B, B],
    ],
    [
      [a(1), a(1), 0],
      [B, b(1), A],
      [0, B, B],
    ],
  ],
  ports: { line: [0, 0, 3], out: [2, 0, 1], top: [2, 0, 0], bottom: [2, 2, 2] },
  does: [
    ['top', 0, 'bottom', 0],
    ['line', 0, 'bottom', 1],
    ['top', 1, 'out', 0],
  ],
};
export const FLIP = {
  name: 'FLIP',
  w: 3,
  h: 2,
  col: 1,
  row: -1,
  cells: [
    [
      [A, 0, B],
      [B, a(0), A],
    ],
    [
      [A, 0, B],
      [B, a(1), A],
    ],
  ],
  ports: { top: [1, 0, 0], bottom: [1, 1, 2] },
  does: [
    ['top', 0, 'bottom', 1],
    ['top', 1, 'bottom', 0],
  ],
};
// run a photon through a picture: returns { x, y, side, cells, path } where it leaves
export function shine(cells, x, y, dir, limit = 500) {
  const g = cells.map(r => r.slice()),
    h = g.length,
    w = g[0].length,
    path = [];
  for (let n = 0; n < limit; n++) {
    path.push([x, y, dir]);
    const r = TABLE[g[y][x] * 4 + dir];
    g[y][x] = r >> 2;
    dir = r & 3;
    const nx = x + DX[dir],
      ny = y + DY[dir];
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) return { x, y, side: dir, cells: g, path };
    x = nx;
    y = ny;
  }
  return null;
}
// the second state of TEST is what the column pass makes of the first
TEST.cells[1] = shine(TEST.cells[0], TEST.ports.top[0], TEST.ports.top[1], 2).cells;
export const mirrorX = g => {
  const f = m =>
      m === A
        ? B
        : m === B
          ? A
          : m < 3
            ? m
            : (() => {
                const t = (m - 3) >> 1,
                  s = (m - 3) & 1;
                return vane(t & 1 ? t ^ 2 : t, s ^ 1);
              })(),
    P = {};
  for (const k in g.ports) {
    const [x, y, s] = g.ports[k];
    P[k] = [g.w - 1 - x, y, s & 1 ? s ^ 2 : s];
  }
  return {
    ...g,
    name: g.name + "'",
    col: g.w - 1 - g.col,
    cells: g.cells.map(q => q.map(r => r.slice().reverse().map(f))),
    ports: P,
  };
};
// every promised transition, forwards and backwards in time; returns a list of complaints
export function check(g) {
  const bad = [],
    same = (p, q) => p.every((r, y) => r.every((m, x) => m === q[y][x]));
  for (const [p, s, q, t] of g.does)
    for (const [i, si, o, so, dirn] of [
      [p, s, q, t, 'forwards'],
      [q, t, p, s, 'backwards'],
    ]) {
      const [x, y, side] = g.ports[i],
        r = shine(g.cells[si], x, y, side ^ 2),
        [ox, oy, os] = g.ports[o];
      if (!r || r.x !== ox || r.y !== oy || r.side !== os || !same(r.cells, g.cells[so]))
        bad.push(
          `${g.name} ${dirn}: ${i}(${si}) should leave by ${o}(${so}) but ${r ? `leaves at ${r.x},${r.y} side ${'NESW'[r.side]}` : 'never leaves'}`,
        );
    }
  return bad;
}
