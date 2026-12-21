// The trial that a visitor can make: all of it; then the light given up half way; then something else asked for in the middle of it
import { open, say, tell, end } from './lib.mjs';

const T = await open({ height: 860 }),
  { p } = T;
await T.wait(1500);
for (const place of ['law', 'world:Web', 'weft']) await T.go(place);
for (let i = 0; i < 30; i++) {
  await p.mouse.move(300 + 9 * i, 400 + 3 * i);
  await T.wait(16);
}
await p.evaluate(() => {
  location.hash = 'lens:trial';
});
await p.waitForFunction(() => app.trial.open, null, { timeout: 5000 });
await T.wait(400);
await T.shot('tr1');
const was = await T.now(),
  t = Date.now();
await p.keyboard.press('Enter');
await p.waitForFunction(
  () => app.trial.item('programs').state === 'good' || app.trial.items.some(q => q.state === 'bad'),
  null,
  { timeout: 200000 },
);
await T.wait(150);
await T.shot('tr2');
await p.waitForFunction(() => app.lens.matter.verdict || app.trial.item('light').state !== 'on', null, {
  timeout: 240000,
});
await T.wait(700);
await T.shot('tr3');
await p.waitForFunction(() => !app.trial.job && !app.trial.queue.length && app.lens.atHome(), null, {
  timeout: 120000,
});
await T.wait(900);
await T.shot('tr4');
for (const [state, title, said] of await p.evaluate(() => app.trial.items.map(q => [q.state, q.title, q.said])))
  say(state === 'good', `${title}: ${said}`);
tell(`all of it in ${((Date.now() - t) / 1000).toFixed(0)} s`);
let s = await T.now();
say(
  s.live && s.waits && s.at === s.n && s.threads === was.threads,
  `back in the present, moment ${s.at} of ${s.n}, ${s.threads} thread`,
);

// once more only the light, and Escape on the way
const light = async () => {
  await p.evaluate(() => app.trial.one(app.trial.item('light')));
  await p.waitForFunction(() => app.lens.matter.rush, null, { timeout: 60000 });
};
await light();
await T.wait(1200);
await p.keyboard.press('Escape');
await p.waitForFunction(() => app.lens.atHome() && !app.trial.job, null, { timeout: 20000 });
await T.wait(700);
s = await T.now();
say(
  s.at === s.n
    && s.live
    && s.waits
    && s.threads === was.threads
    && (await p.evaluate(() => app.trial.item('light').state === '')),
  'left with Escape in the middle: back in the present, and no judgement',
);

// and asked why down there
await light();
await p.evaluate(() => app.askAt({ x: 640, y: 300 }));
await T.wait(4000);
s = await T.now();
say(
  s.at === s.n && s.live && s.waits && (await p.evaluate(() => !app.trial.open && (app.why.open || !!app.why.pending))),
  'asked why in the middle of it: back in the present as well',
);
await end();
