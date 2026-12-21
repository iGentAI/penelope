// As a visitor would do it: go to the light, put a mirror in front of it, take back three picks, turn it round again, and do them once more
import { open, say, tell, end } from './lib.mjs';

const T = await open({ height: 860 }),
  { p } = T;
await T.wait(1500);
for (let i = 0; i < 20; i++) {
  await p.mouse.move(300 + 9 * i, 500 + 3 * i);
  await T.wait(16);
}
await T.idle();
const before = await T.now();
await p.evaluate(() => {
  location.hash = 'lens:light';
});
await p.waitForFunction(() => app.lens.matter.world && !app.lens.goal && !app.lens.atHome(), null, { timeout: 40000 });
await T.wait(500);
const T0 = await p.evaluate(() => app.lens.matter.T0),
  run = async words => {
    await T.glass(words);
    await p.waitForFunction(() => app.lens.matter.rush === null, null, { timeout: 90000 });
    await T.wait(300);
    return p.evaluate(() => app.lens.matter.verdict || {});
  },
  words = V => `pick ${V.T}, ${V.waits ? 'waiting' : V.op}${V.back ? ', taken back' : ''}: ${V.ok}`;
await T.glass('put a mirror in front of it');
const none = await run('to the pick before');
say(
  none.ok && none.back && none.begun && none.T === T0,
  `what it had begun while it waited is taken back (${words(none)})`,
);
const undone = [];
for (let i = 0; i < 3; i++) {
  const V = await run('to the pick before');
  say(V.ok && V.back && (!i || V.T === undone[i - 1].T - 1), words(V));
  undone.push(V);
  if (!i) await T.shot('uw1');
}
await T.glass('turn it round again');
for (const w of undone.reverse()) {
  const V = await run('to the next pick');
  say(V.ok && !V.back && V.T === w.T && V.op === w.op, `woven again: ${words(V)}`);
}
await T.shot('uw2');
await T.wait(4600);
await T.glass('return to the page');
await T.home();
await p.keyboard.press('PageDown');
await T.wait(700);
const s = await T.now();
say(s.live && s.threads === 1 && s.at === s.n && s.T > before.T, `the page lives on, in one thread (pick ${s.T})`);
tell(`it began at pick ${T0}`);
await end();
