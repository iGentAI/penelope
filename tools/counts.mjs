// How many gates of the Loom belong to each instruction: a table for weft/sys/Glass.weft (printed, to be pasted there).
import { weavePick, OPS, GATE } from '../loom/micro.mjs';
const u = weavePick(),
  at = new Map(u.labels.map(([i, n]) => [n, i])),
  out = [];
const count = (a, b) => {
  let n = 0;
  for (let i = a; i < b; i++) if (u.ops[i][0] === GATE) n++;
  return n;
};
for (const k in OPS) {
  const a = at.get(k),
    b = at.get('end of ' + k);
  out.push(`${k}:${a !== undefined && b !== undefined ? count(a, b) : -1}`);
}
console.log(out.join(' '));
const sorted = [...at].sort((a, b) => a[1] - b[1]);
for (const f of [
  'fetch',
  'operand a',
  'operand b',
  'operand d',
  'multiply',
  'divide',
  'float add',
  'float compare',
  'root',
  'round',
  'from int',
  'operands return',
  'write',
  'weave',
  'count',
]) {
  const i = sorted.findIndex(x => x[0] === f);
  console.log(f + ': ' + count(sorted[i][1], sorted[i + 1][1]));
}
console.log('all:', count(0, u.main), 'in the main circuit,', count(u.main, u.ops.length), 'in shared services');
console.log([...at.keys()].filter(k => !k.startsWith('end of') && !(k in OPS)).join(' | '));
