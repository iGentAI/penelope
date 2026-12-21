// With one's own hand: from the book to a vane that holds a bit of the paper's colour; it is turned; and all pages are of another colour.
// Then the page is asked why.
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T,
  paper = () =>
    p.evaluate(() => {
      const v = app.cosmos.m.u32[(0x1000000 >> 2) + 300 * 4096 + 1200];
      return [v & 255, (v >> 8) & 255, (v >> 16) & 255].map(x => x.toString(16).padStart(2, '0')).join('');
    });
if (!(await p.evaluate(() => !!app.lens.gl))) {
  say(true, 'here is no WebGL, and no way to a vane');
  await end();
}
await T.go('loom#with-your-own-hand');
await T.wait(700);
const was = await paper(),
  vane = (await T.stops()).find(s => s.id === 7700 + 8 + 3); // green, the bit for 16
await T.click(vane.x + 10, vane.y + 10);
await T.wait(500);
say(await p.evaluate(() => !!app.lens.goal), 'pressed: the lens is on its way');
await T.arrived();
await T.wait(1000);
await p.mouse.move(640, 400);
await T.wait(400);
const under = await p.evaluate(() => app.hud.under(640, 400));
say(under && under.kind === 'bit' && under.value === 1, `under the pointer: ${under && under.text}`);
await T.shot('va1');
await p.mouse.down();
await p.mouse.up();
await T.idle();
const last = await p.evaluate(() => {
  const e = app.cosmos.cur.events.findLast(e => e.k === 40);
  return e ? e.T1 - e.T0 : -1;
});
say(last === 0, 'it was turned, and no pick was made for it');
await T.shot('va2');
await p.keyboard.press('Escape');
await T.home();
await T.wait(500);
const now = await paper();
say(parseInt(was, 16) - parseInt(now, 16) === 0x1000, `the paper was ${was}, and is ${now}`);
await T.shot('va3');
await p.keyboard.down('Alt');
await p.mouse.click(1200, 300);
await p.keyboard.up('Alt');
await p.waitForFunction(() => app.why.open && !app.why.pending && !app.why.job, null, { timeout: 60000 });
await T.wait(300);
await T.shot('va4');
const why = await p.evaluate(() => app.why.stack[0].trail.at(-1).end);
say(/turned a vane with your own hand/.test(why), `and why? ${why}`);
tell(`${(await T.now()).n} moments`);
await end();
