// A dream that comes true: somebody falls asleep, goes somewhere in the dream, and lets it out by the gate of horn. Then time is taken back
// over that, and forth again.
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T,
  place = () => p.evaluate(() => eyes().str(eyes().global('Shell', 'at_')));
await T.wait(500);
await T.fallAsleep();
await T.dreamPress('Worlds');
await T.wait(700);
await T.caught();
await T.shot('dr1');
const inner = await p.evaluate(() => dreamt().str(dreamt().global('Shell', 'at_')));
say(
  inner === 'worlds' && (await place()) === 'world:Dream',
  `out here one is at ${await place()}, and in the dream at ${inner}`,
);
await T.press('the gate of horn: it comes true');
let t = Date.now();
await p.waitForFunction(() => app.cosmos.cur.events.some(e => e.flag === 'a dream came true'), null, {
  timeout: 60000,
});
await T.idle();
await T.wait(800);
await T.shot('dr2');
say((await place()) === 'worlds', `it has come true, after ${Date.now() - t} ms: one is at ${await place()} now`);
const flag = await p.evaluate(() => app.cosmos.cur.events.findIndex(e => e.flag === 'a dream came true') + 1);
await p.evaluate(n => app.look(n - 1), flag);
await T.wait(1500);
say((await place()) === 'world:Dream', `one moment before that: ${await place()}`);
await p.evaluate(() => app.hud.now());
await T.wait(1500);
say((await place()) === 'worlds' && (await T.now()).live, `and now again: ${await place()}`);
// what is there works: a program
await T.go('weft');
await T.wait(500);
const run = await T.find('Run');
await T.click(run.x - 200, run.y + 20);
await p.keyboard.press('Control+a');
await T.type('6 * 7');
await T.key('Control+Enter');
await T.shot('dr3');
say(
  /^42/.test(await p.evaluate(() => app.news.textContent)),
  `a program runs in it: ${await p.evaluate(() => app.news.textContent)}`,
);
tell(`${(await T.now()).n} moments`);
await end();
