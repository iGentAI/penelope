// Packs the sky into weft/worlds/Stars.weft: node tools/sky.mjs <directory with the unpacked npm packages d3-celestial and astronomia>
// Stars, names and figures: d3-celestial (Olaf Frohn, BSD 3-clause), after the Hipparcos catalogue. Series: VSOP87 (Bretagnon, Francou)
// and the tables of Meeus's Astronomical Algorithms, chapter 47 (after Chapront), as given in astronomia (Sonia Keys, commenthol; MIT).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const src = process.argv[2] || '/tmp/stars',
  cel = path.join(src, 'package/data'),
  ast = path.join(
    src,
    fs.readdirSync(src).find(f => /^astronomia-[\d.]+$/.test(f)),
    'package',
  ),
  J = f => JSON.parse(fs.readFileSync(path.join(cel, f), 'utf8'));
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
  enc = (v, n) => {
    let s = '';
    v = Math.round(v);
    for (let i = 0; i < n; i++) {
      s = A[v & 63] + s;
      v = Math.floor(v / 64);
    }
    return s;
  };
// ---- stars, the brightest first: 3 letters right ascension, 3 declination, 1 magnitude, 1 colour
const stars = J('stars.6.json')
    .features.map(f => ({
      hip: f.id,
      m: f.properties.mag,
      bv: +f.properties.bv || 0.4,
      ra: (f.geometry.coordinates[0] + 360) % 360,
      de: f.geometry.coordinates[1],
    }))
    .sort((a, b) => a.m - b.m),
  at = new Map(stars.map((s, i) => [s.hip, i]));
const cat = stars
  .map(
    s =>
      enc(((s.ra / 360) * 262144) % 262144, 3)
      + enc(((s.de + 90) / 180) * 262143, 3)
      + enc(Math.max(0, Math.min(63, (s.m + 1.5) / 0.12)), 1)
      + enc(Math.max(0, Math.min(63, (s.bv + 0.4) / 0.04)), 1),
  )
  .join('');
const nm = J('starnames.json'),
  names = stars
    .map((s, i) => [i, nm[s.hip], s])
    .filter(([, n, s]) => n && n.name && s.m < 4.6)
    .map(([i, n]) => `${i}:${n.name.replace(/\s+/gu, ' ')}`);
// ---- figures: every corner of a line is the nearest star of the catalogue
const vec = (ra, de) => {
    const a = (ra * Math.PI) / 180,
      d = (de * Math.PI) / 180;
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  },
  vs = stars.map(s => vec(s.ra, s.de));
let far = 0;
const near = c => {
  const v = vec(c[0], c[1]);
  let b = -1,
    best = -2;
  for (let i = 0; i < vs.length; i++) {
    const d = vs[i][0] * v[0] + vs[i][1] * v[1] + vs[i][2] * v[2];
    if (d > best) {
      best = d;
      b = i;
    }
  }
  if (Math.acos(Math.min(1, best)) > (0.25 * Math.PI) / 180) far++;
  return b;
};
const lab = new Map(J('constellations.json').features.map(f => [f.id + JSON.stringify(f.geometry.coordinates), f])),
  lines = J('constellations.lines.json').features,
  figs = [];
for (const f of lab.values()) {
  const l = lines.filter(x => x.id === f.id);
  figs.push(
    `${(f.properties.la || f.properties.name).replace(/\s+/gu, ' ')}|${((f.geometry.coordinates[0] + 360) % 360).toFixed(1)} ${f.geometry.coordinates[1].toFixed(1)}|${f.properties.rank}|${l
      .flatMap(x => x.geometry.coordinates)
      .map(p => p.map(near).join(' '))
      .join(',')}`,
  );
}
// ---- planets: heliocentric longitude, latitude, distance in the ecliptic and equinox of date; terms that matter within four thousand years
const series = [];
let terms = 0;
for (const [p, big] of [
  ['earth', 1],
  ['mercury', 0.4],
  ['venus', 0.7],
  ['mars', 1.5],
  ['jupiter', 5.2],
  ['saturn', 9.5],
]) {
  const m = (await import(pathToFileURL(path.join(ast, `data/vsop87D${p}.js`)))).default;
  const out = [];
  for (const c of ['L', 'B', 'R'])
    for (let k = 0; k <= 5; k++) {
      const lim = (p === 'earth' ? 3e-6 : 1.6e-5) * (c === 'R' ? big : 1),
        ts = (m[c][k] || []).filter(([a]) => Math.abs(a) * 3.3 ** k > lim || (k <= 1 && Math.abs(a) > lim));
      terms += ts.length;
      out.push(ts.map(([a, b, d]) => `${+a.toPrecision(8)} ${+b.toFixed(6)} ${+d.toFixed(6)}`).join(','));
    }
  series.push(out.join(';'));
}
// ---- the moon
const txt = fs.readFileSync(path.join(ast, 'src/moonposition.js'), 'utf8'),
  grab = n => {
    const i = txt.indexOf(`const ${n} = [`),
      j = txt.indexOf('\n  ]', i);
    return eval(txt.slice(txt.indexOf('[', i), j) + ']');
  },
  ta = grab('ta'),
  tb = grab('tb');
const W = 118,
  wrap = s => s,
  body = `-- The sky as data, made by tools/sky.mjs. Nothing here is written by hand.
-- 5044 stars down to the sixth magnitude after the Hipparcos catalogue, their names and the figures people saw in them: from
-- d3-celestial, (c) Olaf Frohn. Planets: VSOP87 by Bretagnon and Francou. The moon: after Chapront, as given by Meeus.
let catalogue = "${cat}"
let names = "${names.join(';').replace(/"/g, '')}"
let figures = "${figs.join(';').replace(/"/g, '')}"
let planets = [${series.map(s => `"${s}"`).join(',\n  ')}]
let moon_a = "${ta.map(r => r.join(' ')).join(',')}"
let moon_b = "${tb.map(r => r.join(' ')).join(',')}"
`;
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../weft/worlds/Stars.weft'), body);
console.log(
  `${stars.length} stars, ${names.length} names, ${figs.length} figures (${far} corners without a star nearby), ${terms} planetary terms, ${ta.length} + ${tb.length} lunar terms, ${(body.length / 1000).toFixed(0)} KB`,
);
