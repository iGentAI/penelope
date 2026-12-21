// The theft of the secret, as the hall of signs proposes it: ask, take the answer along, turn back to the flag, ask the other thing, bring
// the first answer, and put the two together
import { open, say, tell, end } from './lib.mjs';

const T = await open({ width: 1440, height: 900 }),
  { p } = T;
// a clipboard that belongs to this test alone
await p.evaluate(() => {
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: async s => {
        window.clip = s;
      },
    },
    configurable: true,
  });
});
await T.go('world:Signs');
await T.wait(600);
await T.press('Let him weave a third web');
await T.wait(1200);
await T.press('How does the left web become this?');
await T.wait(2600);
await T.shot('sg1');
await T.press('Take this answer with you');
const taken = await p.evaluate(() => window.clip);
say(!!taken, `taken along: ${taken}`);
const k = await p.evaluate(() => app.cosmos.cur.events.findIndex(e => e.flag === 'before your question'));
say(k > 0, `a flag stands at moment ${k + 1}`);
await p.mouse.move(700, 897);
await T.wait(700);
const flag = await p.evaluate(k => {
  const r = app.hud.ribbon();
  return [r.x + ((k + 1) / r.span) * r.w + 6, r.bar + 13];
}, k);
await p.mouse.click(...flag);
await T.wait(700);
say((await T.now()).at === k + 1, 'back at the flag');
await p.mouse.move(700, 400);
await T.wait(300);
await T.press('How does the right web become this?');
await T.wait(2600);
say((await T.now()).threads === 2, 'he answers that, too, and knows nothing of having been asked before');
await p.evaluate(s => app.push({ k: 23, a: [], s: new TextEncoder().encode(s) }), taken);
await T.idle();
await T.wait(500);
await T.shot('sg2');
await T.press('Put the two together');
await T.wait(5000);
await T.shot('sg3');
say(
  (await T.stops()).some(s => s.name === 'Begin again'),
  'and together they are the secret',
);
tell(`${(await T.now()).n} moments`);
await end();
