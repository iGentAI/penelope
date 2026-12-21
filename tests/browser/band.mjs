// The band on the first page: it weaves by itself at first, then with the hand; a press on a thread leads back to exactly that moment
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T,
  noticed = n =>
    p.evaluate(
      n => app.cosmos.cur.events.slice(0, n).filter(e => e.k >= 16 && e.k !== 24 && e.k !== 30 && e.k !== 40).length,
      n,
    );
await T.wait(2600);
const a = await T.now();
say(a.at >= 42 && a.at < 60, `it begins by itself, and stops (${a.at} moments)`);
await T.shot('bn1');
for (let i = 0; i < 70; i++) {
  await p.mouse.move(300 + 7 * i, 500 + 40 * Math.sin(i / 6));
  await T.wait(12);
}
await T.wait(500);
const c = await T.now();
say(c.at > a.at + 40, `${c.at - a.at} threads by hand`);
await T.shot('bn2');

// a thread is pressed, and before the page can say anything more moves come in
const s = await T.find(/^the band/),
  i = 41,
  first = (await noticed(c.at)) - Math.round(s.w / 4),
  x = s.x + 4 * i + 2,
  y = s.y + s.h / 2;
await p.mouse.move(x, y);
await T.wait(400);
const queued = await p.evaluate(
  ({ x, y }) => {
    const press = (t, b) =>
      app.gl.dispatchEvent(
        new PointerEvent(t, {
          clientX: x,
          clientY: y,
          button: 0,
          buttons: b,
          pointerId: 1,
          pointerType: 'mouse',
          bubbles: true,
        }),
      );
    press('pointerdown', 1);
    press('pointerup', 0);
    for (let k = 0; k < 12; k++) app.push({ k: 18, a: [Math.round(x) + k, Math.round(y) + 90] });
    return app.queue.length;
  },
  { x, y },
);
await T.wait(900);
const d = await T.now();
tell(`${queued} things were waiting; now at moment ${d.at} of ${d.n}`);
say(!d.live && d.at < d.n, 'time has gone back');
const n = await noticed(d.at);
say(n === first + i + 1, `to where thread ${first + i + 1} had just been woven: ${n} threads lie there`);
await T.shot('bn3');
say(d.threads === 1, 'and no new thread of history has begun');
await p.keyboard.press('Escape');
await T.wait(700);
const e = await T.now();
say(e.live && e.at === e.n, 'Esc leads to the present again');
await end();
