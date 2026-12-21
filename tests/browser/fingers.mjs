// Fingers instead of a pointer: one scrolls or presses, two bring the lens closer, and one at the lower edge calls the thread of time.
// (Only Chromium lets a test move fingers.)
import { open, say, end, which } from './lib.mjs';

if (which !== 'chromium') {
  say(true, `${which} lets nobody move fingers from outside`);
  await end();
}
const T = await open({ width: 390, height: 760, phone: true }),
  { p, ctx } = T,
  c = await ctx.newCDPSession(p),
  touch = (type, points) =>
    c.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) }),
  since = n => p.evaluate(n => app.cosmos.cur.events.slice(n).map(e => e.k), n);
await T.wait(3000);
await p.evaluate(() => {
  app.hud.note = null;
  app.hud.dirty = true;
});
let { n } = await T.now();
await touch('touchStart', [[200, 600]]);
for (let i = 1; i <= 12; i++) {
  await touch('touchMove', [[200, 600 - 30 * i]]);
  await T.wait(16);
}
await touch('touchEnd', []);
await T.idle();
await p.waitForFunction(() => !app.gliding, null, { timeout: 10000 }); // the page goes on for a while when the finger has gone
await T.idle();
await T.wait(300);
let k = await since(n);
say(k.includes(21) && !k.includes(19), 'a finger that moves up scrolls, and presses nothing');
await T.shot('fi1');
({ n } = await T.now());
await touch('touchStart', [[200, 420]]);
await touch('touchEnd', []);
await T.idle();
k = await since(n);
say(k.includes(19) && k.includes(20) && !k.includes(21), 'one that only touches presses');
await touch('touchStart', [
  [150, 350],
  [250, 450],
]);
for (let i = 1; i <= 14; i++) {
  await touch('touchMove', [
    [150 - 8 * i, 350 - 8 * i],
    [250 + 8 * i, 450 + 8 * i],
  ]);
  await T.wait(16);
}
await touch('touchEnd', []);
await T.wait(600);
const s = await p.evaluate(() => app.lens.cam.s);
say(s > 2, `two bring the lens closer, ${s.toFixed(1)} times`);
await T.shot('fi2');
await p.evaluate(() => app.lens.flyHome(1));
await T.home();
await touch('touchStart', [[200, 756]]);
await touch('touchEnd', []);
await T.wait(700);
say(await p.evaluate(() => app.hud.open > 0.9), 'one at the lower edge calls the thread of time');
await T.shot('fi3');
await T.go('law');
await T.wait(400);
const menu = await T.find('menu');
await p.touchscreen.tap((menu.x + menu.w / 2) / 2, (menu.y + menu.h / 2) / 2);
await T.idle();
say(
  (await T.stops()).some(s => s.name === 'Dreams'),
  'behind the three lines there is a way to everything',
);
await T.shot('fi4');
await end();
