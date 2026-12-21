// Load Warp into a grown universe and have it read its library: node tests/warp.mjs [pages or files ...]
import fs from 'node:fs';
import { grow } from '../tools/build.mjs';
const at = f => new URL('../' + f, import.meta.url),
  files = fs.readFileSync(at('weft/warp/order.txt'), 'utf8').trim().split(/\s+/),
  u = grow({ quiet: true, only: ['std/Ints', 'std/Math'] });
let bad = 0;
let last = 0;
u.print = s => {
  if (/^(REFUSED|error)/.test(s)) bad++;
  if (s.startsWith('DONE ')) {
    const d = (u.m.T - last) / 1e6;
    last = u.m.T;
    if (d > 20) console.log('  ', s.slice(5).split('\n')[0].slice(0, 60), d.toFixed(0) + 'M picks');
  } else console.log(s);
};
for (const f of files) {
  const t = performance.now();
  u.event(1, f, fs.readFileSync(at(`weft/warp/${f}.weft`), 'latin1'));
  if (process.env.V) console.log(f, (performance.now() - t).toFixed(0), 'ms');
}
u.event(
  1,
  'Try',
  'fn go() { let n = Mem.peek(0x108); let all = Boot.inbox(0, n + Mem.peek(0x110)); Warp.load(Str.sub(all, 0, n), Str.from(all, n)) }\nlet loud = { Warp.aloud = true; 1 }\nlet hook = { Boot.handler = fn(k) { if k == 31 { go() } }; 1 }',
);
for (const p of process.argv.slice(2)) {
  const f = p.includes('/') ? p : at(`warp/${p}.warp`),
    t = performance.now(),
    T = (last = u.m.T);
  u.event(31, p.split('/').pop().replace('.warp', ''), fs.readFileSync(f, 'latin1'));
  console.log(`   ${p}: ${(performance.now() - t).toFixed(0)} ms, ${((u.m.T - T) / 1e6).toFixed(0)}M picks`);
}
process.exit(bad ? 1 : 0);
