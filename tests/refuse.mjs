// Everything in refuse.warp is wrong and has to be refused: node tests/refuse.mjs logic
import fs from 'node:fs';
import { grow } from '../tools/build.mjs';
const at = f => new URL('../' + f, import.meta.url),
  u = grow({ quiet: true, only: ['std/Ints', 'std/Math'] });
const out = [];
u.print = s => out.push(s);
for (const f of fs.readFileSync(at('weft/warp/order.txt'), 'utf8').trim().split(/\s+/))
  u.event(1, f, fs.readFileSync(at(`weft/warp/${f}.weft`), 'latin1'));
u.event(
  1,
  'Try',
  'fn go() { let n = Mem.peek(0x108); let all = Boot.inbox(0, n + Mem.peek(0x110)); let src = Str.from(all, n); if Str.sub(all, 0, n) == "refuse" { for x in Warp.loose_text(src) { @sys(1, Str.concat([Str.of_int(x.kind), "|", Str.of_int(x.from), "|", x.text])) } } else { Warp.load(Str.sub(all, 0, n), src) } }\nlet hook = { Boot.handler = fn(k) { if k == 31 { go() } }; 1 }',
);
for (const p of process.argv.slice(2)) u.event(31, p, fs.readFileSync(at(`warp/${p}.warp`), 'latin1'));
console.log(out.join('\n'));
out.length = 0;
const src = fs.readFileSync(at('tests/refuse.warp'));
u.event(31, 'refuse', src.toString('latin1'));
let bad = 0,
  k = 0;
for (const s of out) {
  const [kind, pos, ...t] = s.split('|');
  const at = +pos,
    line = src.slice(0, at).toString().split('\n').length;
  if (kind !== '2') {
    bad++;
    console.log('ACCEPTED, but must not be:', t.join('|'));
  } else {
    k++;
    console.log(`refused (line ${line}): ${t.join('|').replace(/\n/g, ' ⏎ ').slice(0, 170)}`);
  }
}
console.log(bad ? `${bad} WRONGLY ACCEPTED` : `all ${k} refused`);
process.exit(bad || k < 30 ? 1 : 0);
