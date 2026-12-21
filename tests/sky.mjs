// The sky of Heaven.weft against independent libraries: node tests/sky.mjs <directory with the unpacked npm packages astronomy-engine, astronomia>
// For the ancient moon the first is no judge: its lunar theory assumes an older value of the tidal slowing, which makes half a degree in
// 31 centuries. ELP/MPP02, fitted to JPL's long ephemeris, is asked instead.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const dir = process.argv[2] || '/tmp/stars',
  root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  A = createRequire(import.meta.url)(
    path.join(
      dir,
      fs.readdirSync(dir).find(f => /^astronomy-engine-[\d.]+$/.test(f)),
      'package/astronomy.js',
    ),
  );
import { rng } from './rng.mjs';
const r = rng(3),
  lat = 38.37,
  lon = 20.72,
  obs = new A.Observer(lat, lon, 0),
  D = Math.PI / 180,
  bodies = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
const eras = {
    'today (1900 to 2100)': [-36525, 36525],
    'the time of the Odyssey (1300 to 1000 BC)': [-1205000, -1095000],
  },
  ds = [];
for (const e in eras)
  for (let i = 0; i < 40; i++) ds.push([e, eras[e][0] + ((eras[e][1] - eras[e][0]) * r.below(1e6)) / 1e6]);
const file = '/tmp/skycheck.weft',
  list = ds.map(d => (d[1] + 2451545).toFixed(6)).join(', ');
fs.writeFileSync(
  file,
  `fn show(jd: Float) { let s = Heaven.look(jd, ${lat} * Heaven.deg, ${lon} * Heaven.deg, 0.0); let ps = [s.sun, s.moon, ..Arr.to_list(s.wander)]; Boot.log(Str.join(["SKY", ..List.map(ps, fn(v) { let (a, z) = Heaven.alt_az(s, v); Str.concat([Str.of_float(a / Heaven.deg), " ", Str.of_float(z / Heaven.deg)]) })], ",")) }\nlet all = { for j in [${list}] { show(j) }; for j in [${list}] { let (l, b, r) = Heaven.moon((j - 2451545.0) / 36525.0); Boot.log(Str.join(["MOON", Str.of_float(l / Heaven.deg), Str.of_float(b / Heaven.deg), Str.of_float(r)], ",")) }; 1 }\n`,
);
const mods = ['Stars', 'Heaven'].map(f => `weft/worlds/${f}.weft`),
  raw = execFileSync('node', ['--stack-size=30000', 'tests/try.mjs', ...mods, file], {
    cwd: root,
    encoding: 'utf8',
  }).split('\n'),
  moons = raw.filter(l => l.startsWith('MOON')).map(l => l.split(',').slice(1).map(Number)),
  out = raw
    .filter(l => l.startsWith('SKY'))
    .map(l =>
      l
        .split(',')
        .slice(1)
        .map(p => p.split(' ').map(Number)),
    );
if (out.length !== ds.length) throw new Error('only ' + out.length + ' answers');
const vec = (a, z) => [Math.cos(a * D) * Math.cos(z * D), Math.cos(a * D) * Math.sin(z * D), Math.sin(a * D)],
  sep = (p, q) => {
    const a = vec(...p),
      b = vec(...q);
    return ((2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2))) / D) * 60;
  };
let bad = 0;
for (const e in eras) {
  const worst = bodies.map((b, k) => {
    let w = 0,
      s = 0,
      n = 0;
    ds.forEach(([x, d], i) => {
      if (x !== e) return;
      const t = new A.AstroTime(d),
        q = A.Equator(b, t, obs, true, true),
        h = A.Horizon(t, obs, q.ra, q.dec),
        a = sep(out[i][k], [h.altitude, h.azimuth]);
      w = Math.max(w, a);
      s += a;
      n++;
    });
    return [b, s / n, w];
  });
  console.log(e + ', arc minutes, mean and worst:');
  for (const [b, s, w] of worst) {
    console.log('   ' + b.padEnd(8), s.toFixed(2).padStart(6), w.toFixed(2).padStart(6));
    if (w > (e.startsWith('today') ? 1.5 : b === 'Moon' ? 60 : 30)) bad++;
  }
}
const M = path.join(
    dir,
    fs.readdirSync(dir).find(f => /^astronomia-[\d.]+$/.test(f)),
    'package',
  ),
  { Moon } = await import(path.join(M, 'src/elp.js')),
  elp = new Moon((await import(path.join(M, 'data/elpMppDeFull.js'))).default);
for (const e in eras) {
  let w = 0;
  ds.forEach(([x, d], i) => {
    if (x !== e) return;
    const p = elp.position(d + 2451545);
    w = Math.max(w, sep([p.lat / D, p.lon / D], [moons[i][1], moons[i][0]]));
  });
  console.log(`the moon against ELP/MPP02, ${e}: worst ${w.toFixed(2)}'`);
  if (w > 1.5) bad++;
}
const t = A.MakeTime(new Date(Date.UTC(2000, 0, 1, 12)));
console.log(
  'Julian day of 16 April 1178 BC, 0h:',
  2451545
    + t.ut
    + (() => {
      const g = new Date(0);
      g.setUTCFullYear(-1177, 3, 5);
      g.setUTCHours(0, 0, 0, 0);
      return A.MakeTime(g).ut;
    })(),
);
process.exit(bad ? 1 : 0);
