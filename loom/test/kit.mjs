import { TABLE, KINDS, scatterMany, GLYPH } from '../law.mjs';
import { TEST, CALL, FLIP, mirrorX, check } from '../gadgets.mjs';
let fail = 0;
const ok = (n, c, more = '') => {
  console.log(c ? 'ok   ' : 'FAIL ', n, more);
  if (!c) fail++;
};
// one photon: a bijection, and its own time reversal
const seen = new Set(TABLE);
ok('one photon: 44 situations map one to one', seen.size === KINDS * 4);
let tr = true,
  refl = 0;
for (let m = 0; m < KINDS; m++)
  for (let d = 0; d < 4; d++) {
    const r = TABLE[m * 4 + d],
      back = TABLE[(r >> 2) * 4 + ((r & 3) ^ 2)];
    if (back !== m * 4 + (d ^ 2)) tr = false;
    if ((r & 3) === (d ^ 2)) refl++;
  }
ok('one photon: reversing the light retraces the past', tr);
ok('no matter throws light straight back', refl === 0);
const rev = l => ((l >> 2) | (l << 2)) & 15;
const S = new Set();
let tm = true;
for (let m = 0; m < KINDS; m++)
  for (let l = 0; l < 16; l++) {
    const r = scatterMany(m, l);
    S.add(r);
    if (scatterMany(r >> 4, rev(r & 15)) !== m * 16 + rev(l)) tm = false;
  }
ok('many photons: 176 situations map one to one', S.size === KINDS * 16);
ok('many photons: time reversal holds', tm);
for (const g of [TEST, CALL, FLIP, mirrorX(TEST), mirrorX(CALL)]) {
  const c = check(g);
  ok(`${g.name}: every promised path, both states, both directions of time`, c.length === 0, c.join('; '));
}
if (process.argv[2])
  for (const g of [TEST, CALL, FLIP]) {
    console.log(g.name);
    for (let y = 0; y < g.h; y++)
      console.log('  ', g.cells.map(q => q[y].map(m => GLYPH[m].padEnd(3)).join('')).join('     '));
  }
process.exit(fail ? 1 : 0);
