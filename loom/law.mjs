// The law of the universe.
//   Through the void light goes straight.
//   A mirror turns it aside.
//   A vane sits on a stem and points to one side: light on the stem leaves by the side the vane points to,
//   and if it came from the foot of the stem, the vane swings over.
// (Light arriving from a side does the same backwards: the law is its own time reversal.)
//
// Directions 0 N 1 E 2 S 3 W; y grows downwards. Matter: 0 void, 1 '/', 2 '\', 3 + 2*t + s a vane whose stem's
// head is on side t; it points to side t+1 (clockwise) when s = 0, to side t+3 when s = 1.
export const DX = [0, 1, 0, -1],
  DY = [-1, 0, 1, 0];
export const VOID = 0,
  SLASH = 1,
  BACK = 2,
  vane = (t, s) => 3 + 2 * t + s,
  KINDS = 11;
// one photon moving in direction d enters a cell with matter m: returns matter' * 4 + direction'
export function scatter(m, d) {
  if (m === 0) return d;
  if (m === 1) return 4 + (d ^ 1);
  if (m === 2) return 8 + (3 - d);
  const t = (m - 3) >> 1,
    s = (m - 3) & 1,
    from = (d + 2) & 3,
    p = (t + (s ? 3 : 1)) & 3;
  if (from === t) return m * 4 + p; // from the head: follow the vane
  if (from === ((t + 2) & 3)) return (3 + 2 * t + (s ^ 1)) * 4 + p; // from the foot: follow it and turn it over
  if (from === p) return m * 4 + t; // from the side it points to: up the stem
  return (3 + 2 * t + (s ^ 1)) * 4 + ((t + 2) & 3); // from the other side: down the stem, it swings to where the light came from
}
export const TABLE = new Uint8Array(KINDS * 4);
for (let m = 0; m < KINDS; m++) for (let d = 0; d < 4; d++) TABLE[m * 4 + d] = scatter(m, d);
// Many photons (free play): bit d of `light` = a photon moving in direction d. In the void two that meet head on
// scatter sideways; mirrors turn each; a vane acts on a lone photon and lets a crowd pass straight through.
export function scatterMany(m, light) {
  const n = (light & 1) + ((light >> 1) & 1) + ((light >> 2) & 1) + ((light >> 3) & 1);
  if (m === 0) return light === 5 ? 10 : light === 10 ? 5 : light;
  if (m <= 2) {
    let o = 0;
    for (let d = 0; d < 4; d++) if ((light >> d) & 1) o |= 1 << (TABLE[m * 4 + d] & 3);
    return m * 16 + o;
  }
  if (n !== 1) return m * 16 + light;
  const d = 31 - Math.clz32(light),
    r = TABLE[m * 4 + d];
  return (r >> 2) * 16 + (1 << (r & 3));
}
export const GLYPH = ['·', '/', '\\', '↑▸', '↑◂', '→▾', '→▴', '↓◂', '↓▸', '←▴', '←▾'];
