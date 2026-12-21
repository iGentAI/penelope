// The first compiler: translated to JavaScript, it compiles the base library and a program full of closures and matches (U.weft) into an
// empty universe, and what comes out has to run.   node --stack-size=30000 tests/seed.mjs [functions whose name begins like this: list them]
import fs from 'node:fs';
import { Universe } from '../tools/genesis.mjs';

const said = [],
  u = new Universe(s => {
    said.push(s);
    console.log(s);
  });
u.seed();
u.compile('U', fs.readFileSync(new URL('./U.weft', import.meta.url), 'latin1'));
u.boot();
if (process.argv[2]) {
  for (const s of u.syms.filter(s => s.name.startsWith(process.argv[2])))
    console.log(s.name, s.pos, '\n' + u.list(s.name));
  process.exit();
}
u.call(u.global('U', 'run').gaddr);
const good = said.filter(s => s.startsWith('ok ')).length;
console.log(good === 7 && said.length === 7 ? 'ok    the first compiler: seven of seven' : 'WRONG');
process.exit(good === 7 && said.length === 7 ? 0 : 1);
