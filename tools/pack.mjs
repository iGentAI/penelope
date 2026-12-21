// Everything in one file: node tools/pack.mjs [output]. Reads dist/ (made by build.mjs and visits.mjs; DIST=folder says where that is, as
// for them) and host/, loom/; writes penelope.html, and door.html, the small page that stands before it on the web.
// The modules are joined by a very small bundler: each becomes a function whose result is the object of its exports.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stampFor } from '../host/keep.mjs';
import { pageText } from './build.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  dist = path.resolve(root, process.env.DIST || 'dist'),
  out = process.argv[2] || path.join(root, 'penelope.html');
const order = [],
  ids = new Map(),
  exported = new Map(),
  wanted = [];
function visit(file) {
  if (ids.has(file)) {
    if (ids.get(file) === null) throw new Error('circular import at ' + file);
    return ids.get(file);
  }
  ids.set(file, null);
  let src = fs.readFileSync(file, 'utf8');
  const names = [],
    head = [];
  src = src.replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?/gm, (_, list, from) => {
    const id = visit(path.resolve(path.dirname(file), from));
    head.push(`const {${list.replace(/\s+as\s+/g, ': ')}} = ${id};`);
    wanted.push([file, id, list]);
    return '';
  });
  // several imports may share a line; and a whole module may be given one name
  for (;;) {
    const m = src.match(/(^\s*|;\s*)import\s*(?:\{([^}]*)\}|\*\s*as\s+([\w$]+))\s*from\s*'([^']+)';?/m);
    if (!m) break;
    const id = visit(path.resolve(path.dirname(file), m[4]));
    if (m[3]) head.push(`const ${m[3]} = ${id};`);
    else {
      head.push(`const {${m[2].replace(/\s+as\s+/g, ': ')}} = ${id};`);
      wanted.push([file, id, m[2]]);
    }
    src = src.replace(m[0], m[1]);
  }
  src = src.replace(/^export\s*\{([^}]*)\}(\s*from\b)?\s*;?/gm, (_, list, from) => {
    if (from) throw new Error('something from another module is passed on in ' + file);
    for (const n of list
      .split(',')
      .map(x => x.trim())
      .filter(x => x)) {
      if (/\s/.test(n)) throw new Error('an export under another name in ' + file);
      names.push(n);
    }
    return '';
  });
  src = src.replace(/^export\s+(async\s+)?(function\*?|class|const|let)\s+/gm, (_, a, k) => `/*x*/${a || ''}${k} `);
  for (const m of src.matchAll(/^\/\*x\*\/(?:async\s+)?(function\*?|class|const|let)\s+/gm)) {
    const s = src.slice(m.index + m[0].length);
    if (m[1] === 'const' || m[1] === 'let') {
      // names declared at depth 0, up to the semicolon that ends the declaration
      let depth = 0,
        tok = '',
        want = true,
        q = null;
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
          if (c === '\\') i++;
          else if (c === q) q = null;
          continue;
        }
        if (c === "'" || c === '"' || c === '`') {
          q = c;
          continue;
        }
        if (c === '/' && s[i + 1] === '/') {
          i = s.indexOf('\n', i);
          continue;
        }
        if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) depth--;
        else if (depth === 0 && c === ';') break;
        else if (depth === 0 && c === ',') {
          want = true;
          tok = '';
          continue;
        }
        if (want && depth === 0) {
          if (/[\w$]/.test(c)) tok += c;
          else if (tok) {
            names.push(tok);
            want = false;
            tok = '';
          }
        }
      }
    } else names.push(s.match(/^[\w$]+/)[0]);
  }
  if (/^\s*(import|export)\s/m.test(src)) throw new Error('unhandled import or export in ' + file);
  const id = 'M_' + path.basename(file).replace(/\W/g, '_');
  order.push(
    `// ---- ${path.relative(root, file)}\nconst ${id} = (() => {\n${head.join('\n')}\n${src.replace(/\/\*x\*\//g, '')}\nreturn { ${[...new Set(names)].join(', ')} };\n})();`,
  );
  exported.set(id, new Set(names));
  ids.set(file, id);
  return id;
}
const app = visit(path.join(root, 'host/app.mjs')),
  hud = visit(path.join(root, 'host/hud.mjs')),
  b64 = f => fs.readFileSync(path.join(dist, f)).toString('base64');
for (const [file, id, list] of wanted)
  for (const n of list
    .split(',')
    .map(x => x.trim().split(/\s+as\s+/)[0])
    .filter(x => x))
    if (!exported.get(id).has(n)) throw new Error(`${file} imports ${n}, which ${id} does not export`);
const js = order.join('\n').replace(/<\/script/gi, '<\\/script'),
  visits = JSON.parse(fs.readFileSync(path.join(dist, 'visits.json'), 'utf8')),
  stamp = stampFor(new Uint8Array(zlib.inflateRawSync(fs.readFileSync(path.join(dist, 'image.bin')))));
if (visits.stamp !== stamp) throw new Error('the visits were begun in another universe: run tools/visits.mjs again');
// is it a program at all? Something may have been left in it that only a module of its own may say
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'penelope-'));
  let r;
  try {
    const f = path.join(dir, 'joined.mjs');
    fs.writeFileSync(f, js);
    r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (r.status !== 0)
    throw new Error(
      'the joined program is none:\n'
        + r.stderr
          .split('\n')
          .slice(0, 6)
          .map(l => l.slice(0, 300))
          .join('\n'),
    );
  if (/(^|[;{}])\s*export\s+(async|function|class|const|let|default|\{)/m.test(js))
    throw new Error('an export has been left in it');
}
// somebody may find this file who has no browser: what he needs stands at the beginning, where everybody can read it
const letter = Buffer.from(pageText('later.txt'), 'latin1').toString('utf8').trim(),
  // under which terms it may be passed on, and whose work is in it: that goes along with every copy
  [terms, others] = ['LICENSE', 'NOTICE'].map(f => fs.readFileSync(path.join(root, f), 'utf8').trim());
if (/--!?>/.test(letter + terms + others)) throw new Error('the letter to those who come later would end too early');
// What can be seen of it where somebody shares a link to it. (Nobody in here ever goes to these addresses. They stand before the letter, for
// whoever makes such a preview reads only the beginning of a file)
const site = 'https://igentai.github.io/penelope/',
  says =
    'A computer made of mirrors and one photon, with its own language, proofs and a book, in one HTML file. Zoom into any letter until you reach the light. Whatever happens can be unwoven.',
  shared = [
    ['name', 'description', says],
    ['property', 'og:type', 'website'],
    ['property', 'og:url', site],
    ['property', 'og:title', 'Penelope: a universe that can be unwoven'],
    ['property', 'og:description', says],
    ['property', 'og:image', `${site}card.png`],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', 'The first page of Penelope, with a woven band of coloured diamonds'],
    ['name', 'twitter:card', 'summary_large_image'],
  ].map(([kind, name, s]) => `<meta ${kind}="${name}" content="${s}">`),
  // one diamond of the band
  icon =
    "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='%23a03c26' d='M8 0l8 8-8 8-8-8z'/%3E%3Cpath fill='%23f7f2e8' d='M8 3l5 5-5 5-5-5z'/%3E%3Cpath fill='%232f4c80' d='M8 5.5L10.5 8 8 10.5 5.5 8z'/%3E%3C/svg%3E";
// (behind the line that says how the letters are written: a browser looks for that among the first thousand)
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Penelope</title>
${shared.join('\n')}
<link rel="icon" href="data:image/svg+xml,${icon}">
<!--
PENELOPE, a universe that can be unwoven. December 2026.
This file is meant to be opened with a browser. If there is none, or none that understands it, read on.

${letter}

## Under which terms

${terms}

${others}
-->
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#07080c;overflow:hidden;touch-action:none}#wait{position:fixed;inset:0;display:grid;place-items:center;color:#a9a192;font:17px Georgia,serif;letter-spacing:.02em}</style></head><body><div id="wait">Penelope is waking.</div>
<script type="application/octet-stream" id="image">${b64('image.bin')}</script><script type="application/octet-stream" id="code">${b64('code.bin')}</script><script type="application/json" id="atlas">${fs.readFileSync(path.join(dist, 'atlas.json'), 'utf8')}</script><script type="application/json" id="visits">${JSON.stringify(visits.visits).replace(/</g, '\\u003c')}</script>
<script type="module">
${js}
const wait = document.getElementById('wait'), bytes = id => { const s = atob(document.getElementById(id).textContent), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b; };
try {
  const [img, code] = await Promise.all([${app}.inflate(bytes('image')), ${app}.inflate(bytes('code'))]);
  const a = JSON.parse(document.getElementById('atlas').textContent); for (const f of Object.values(a.faces)) { f.img = new Image(); f.img.src = f.png; await f.img.decode(); } ${hud}.setAtlas(a);
  const app = window.app = new ${app}.App(document.body); app.visits = JSON.parse(document.getElementById('visits').textContent); await app.start(img, code); wait.remove(); for (const id of ['image', 'code', 'atlas', 'visits']) document.getElementById(id).remove();
} catch (e) { wait.textContent = 'Penelope could not wake in this browser: ' + e.message + '. It needs a browser from 2023 on, and some hundred megabytes of memory. (Close other pages, and try again.)'; throw e; }
</script></body></html>
`;
fs.writeFileSync(out, html);
// On the web a small page stands at the address. Whoever makes a preview of a link gives up on a page of more than a megabyte (X and Apple's
// Messages do), and Penelope has fourteen. So the door carries the card, fetches Penelope and lets her take its place: the address stays as
// it is, with whatever stands behind the #
if (!process.argv[2])
  fs.writeFileSync(
    path.join(root, 'door.html'),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Penelope</title>
${shared.join('\n')}
<meta name="twitter:title" content="Penelope: a universe that can be unwoven">
<meta name="twitter:description" content="${says}">
<meta name="twitter:image" content="${site}card.png">
<link rel="canonical" href="${site}">
<link rel="icon" href="data:image/svg+xml,${icon}">
<!-- This is only the door. All of Penelope is in penelope.html, beside it: that is the file to keep. (Made by tools/pack.mjs) -->
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#07080c}#wait{position:fixed;inset:0;display:grid;place-content:center;text-align:center;padding:1em;color:#a9a192;font:17px Georgia,serif;letter-spacing:.02em}a{color:#86a9e6}</style></head><body><div id="wait"><span>Penelope is waking.</span><noscript>She needs JavaScript for that.</noscript></div>
<script>
(async () => {
  try {
    const r = await fetch('penelope.html');
    if (!r.ok) throw new Error('the answer was ' + r.status);
    const all = await r.text();
    document.open();
    document.write(all);
    document.close();
  } catch (e) {
    const wait = document.getElementById('wait'), a = document.createElement('a');
    a.href = 'penelope.html' + location.hash;
    a.textContent = 'Try it without the door.';
    wait.replaceChildren('Penelope could not be fetched: ' + e.message + '. ', a);
  }
})();
</script></body></html>
`,
  );
console.log(
  `${out}: ${(html.length / 1048576).toFixed(2)} MB, of which program outside the universe ${(js.length / 1024).toFixed(0)} KB in ${order.length} modules`,
);
