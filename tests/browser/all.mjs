// All tests in a browser, one after the other.
//   PLAYWRIGHT=... node tests/browser/all.mjs [browser,browser ...] [names ...]
// Without names all of them, in chromium, webkit and firefox. What they say lies in the folder LOGS, or in a new one for the time being.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)),
  there = fs
    .readdirSync(here)
    .filter(f => f.endsWith('.mjs') && f !== 'lib.mjs' && f !== 'all.mjs')
    .map(f => f.slice(0, -4)),
  browsers = (process.argv[2] || 'chromium,webkit,firefox').split(','),
  names = process.argv.length > 3 ? process.argv.slice(3) : there,
  unknown = names.filter(n => !there.includes(n)),
  logs = process.env.LOGS || fs.mkdtempSync(path.join(os.tmpdir(), 'penelope-browser-'));
if (unknown.length) {
  console.log(`there is no ${unknown.join(', ')}; there are ${there.join(' ')}`);
  process.exit(2);
}
fs.mkdirSync(logs, { recursive: true });
const failed = [];
for (const b of browsers)
  for (const n of names) {
    const t = Date.now(),
      r = spawnSync(process.execPath, [path.join(here, `${n}.mjs`), b], { encoding: 'utf8', timeout: 900000 }),
      said = (r.stdout + r.stderr).trimEnd().split('\n'),
      ok = r.status === 0;
    fs.writeFileSync(path.join(logs, `${b}-${n}.log`), said.join('\n') + '\n');
    if (!ok) failed.push(`${b} ${n}`);
    console.log(
      `${ok ? 'ok   ' : 'WRONG'} ${b.padEnd(9)} ${n.padEnd(8)} ${((Date.now() - t) / 1000).toFixed(0).padStart(4)} s   ${said.filter(l => l.startsWith('ok')).length} things are right`,
    );
    if (!ok) for (const l of said.filter(l => !l.startsWith('ok')).slice(-8)) console.log('      | ' + l.slice(0, 220));
  }
console.log(failed.length ? `\nfailed: ${failed.join(', ')}. What they said lies in ${logs}` : '\nall right');
process.exit(failed.length ? 1 : 0);
