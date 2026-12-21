// Inside a moment, as a visitor goes there: from the ribbon, by pressing one function after the other, with the wheel, down to the single
// pick, and from there to the light, which does just this one. And through the moments before and after.
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T;
await T.idle();
await T.go('weft');
for (let i = 0; i < 20; i++) {
  await p.mouse.move(300 + 9 * i, 400 + 3 * i);
  await T.wait(16);
}
await T.click(640, 420);
await p.mouse.move(640, 799);
await T.wait(800);
await T.glass('look inside');
const ready = () =>
  p.waitForFunction(() => app.inside.open && !app.inside.job && (app.inside.m || app.inside.failed), null, {
    timeout: 20000,
  });
await ready();
await T.wait(500);
await T.shot('in1');
const state = () =>
    p.evaluate(() => {
      const I = app.inside,
        M = I.m;
      return {
        k: I.k,
        picks: M && M.picks,
        calls: M && M.K.n,
        a: I.ga,
        b: I.gb,
        sum: M && I.summary(),
        sel: I.sel && I.words(I.sel),
        trunk: M && M.trunk,
      };
    }),
  // where on the window lies the widest call on level d that can be seen
  spot = d =>
    p.evaluate(d => {
      const I = app.inside,
        { K } = I.m,
        l = I.layout(app.k, app.hud.c.width, app.hud.c.height);
      let best = null;
      for (let i = 0; i < K.n; i++) {
        if (K.depth[i] !== d) continue;
        const a = Math.max(I.a, K.start[i]),
          b = Math.min(I.b, K.stop[i]);
        if (b > a && (!best || b - a > best[0])) best = [b - a, (a + b) / 2, i];
      }
      return best && [(best[1] - I.a) * l.z, l.chart + (d - I.top + 0.5) * l.rh, best[2]];
    }, d);
let s = await state();
const ev = await p.evaluate(k => app.cosmos.cur.events[k].k, s.k);
say(
  ev === 19 && s.picks > 1e5 && s.calls > 500,
  `moment ${s.k + 1}, in which the pointer was pressed: ${s.picks} picks, ${s.calls} calls. ${s.sum}`,
);

// deeper and deeper
for (let n = 0, d = s.trunk + 1; n < 4; n++, d++) {
  const at = await spot(d);
  if (!at) break;
  await p.mouse.move(at[0], at[1]);
  await T.wait(80);
  await p.mouse.down();
  await p.mouse.up();
  await T.wait(600);
  s = await state();
  tell(`${s.sel.name}: ${s.sel.facts}; ${s.sel.where.slice(0, 90)}`);
}
say(s.b - s.a < s.picks, 'pressed, a function fills the window');
await T.shot('in2');
await p.mouse.move(640, 600);
for (let i = 0; i < 60 && (await state()).b - (await state()).a > 40; i++) {
  await p.mouse.wheel(0, -160);
  await T.wait(30);
}
await T.wait(700);
await T.shot('in3');
const pick = await p.evaluate(() => {
  const I = app.inside,
    l = I.layout(app.k, app.hud.c.width, app.hud.c.height),
    t = Math.floor((I.a + I.b) / 2),
    d = I.m.K.depth[I.find(t)] + 1;
  return [(t + 0.5 - I.a) * l.z, l.chart + (d - I.top + 0.5) * l.rh, I.m.T0 + I.row(t).T];
});
await p.mouse.move(pick[0], pick[1]);
await T.wait(200);
await p.mouse.down();
await p.mouse.up();
await T.wait(600);
s = await state();
await T.shot('in4');
say(
  s.sel && s.sel.mono && s.sel.facts === `pick ${pick[2].toLocaleString('en')}` && /line \d+/.test(s.sel.where),
  `the single pick: ${s.sel && s.sel.name}, ${s.sel && s.sel.facts}, ${s.sel && s.sel.where.slice(0, 100)}`,
);

// to the light, which does this very pick
if (await p.evaluate(() => !!app.lens.gl)) {
  await T.glass('watch light do it');
  await p.waitForFunction(() => app.lens.matter.world && !app.lens.goal && !app.lens.atHome(), null, {
    timeout: 40000,
  });
  await T.wait(500);
  await T.glass('to the next pick');
  await p.waitForFunction(() => app.lens.matter.rush === null && app.lens.matter.verdict, null, { timeout: 90000 });
  const V = await p.evaluate(() => app.lens.matter.verdict);
  say(V.ok && V.T === pick[2] && s.sel.name.startsWith(V.op), `the light does it: pick ${V.T}, ${V.op}, ${V.ok}`);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => app.lens.atHome(), null, { timeout: 20000 });
  await T.wait(500);
}

// who has painted this? The first letter of the heading
{
  // (one dot of the window is several of the page: one that lies on ink)
  const spot = await p.evaluate(() => {
      const F = app.inside.m.F,
        q = app.lens.seat(),
        y = Math.round(q.y + 100 * q.f),
        dot = (x, y) => [(x - q.x) / q.f, (y - q.y) / q.f].map(Math.floor);
      for (let x = Math.round(q.x + 160 * q.f); x < q.x + 280 * q.f; x++) {
        const [dx, dy] = dot(x, y);
        if ((F.u32[dy * 4096 + dx] & 255) < 90) return [x, y, 0x1000000 + 4 * (dy * 4096 + dx)];
      }
    }),
    ink = () => p.evaluate(() => (app.inside.m.F.box ? app.inside.m.F.box.n : 0));
  await p.mouse.move(spot[0], spot[1]);
  await T.wait(300);
  await T.shot('in5');
  const [who, chain, T1] = await p.evaluate(() => {
      const I = app.inside,
        r = [];
      for (let i = I.hot.i; i >= 0; i = I.m.K.parent[i]) r.push(I.m.who(I.m.K.pc[i]).name);
      return [I.m.T0 + I.hot.at, r, I.m.T0 + I.m.picks];
    }),
    w = await p.evaluate(([a, T]) => app.past.writer(a, 4, T).T, [spot[2], T1]);
  say(
    chain[0] === 'Font.blit' && chain.includes('Doc.draw') && who === w,
    `a dot of the heading was painted in pick ${who} (the question why finds ${w}): ${chain.slice(0, 5).join(' < ')}`,
  );
  say((await ink()) > 20 && (await ink()) < 3000, `and ${await ink()} dots by the same call stand out`);
}
// all of it once more, before one's eyes
await T.glass('all of it');
await T.wait(500);
await p.mouse.move(640, 385);
await p.keyboard.press(' ');
await T.wait(2600);
await T.shot('in6');
await p.keyboard.press(' ');
await T.wait(200);
{
  const [t, picks, name] = await p.evaluate(() => [
    app.inside.time,
    app.inside.m.picks,
    app.inside.words(app.inside.sel).name,
  ]);
  say(t > 0 && t < picks, `painted up to pick ${t} of ${picks}, and held; at work was ${name}`);
}
await p.keyboard.press(' ');
await p.waitForFunction(() => !app.inside.film, null, { timeout: 30000 });
await T.wait(300);
say(await p.evaluate(() => app.inside.time === null && app.inside.m.F.p === app.inside.m.F.n), 'and to the end');
// one function, in all its calls
{
  const t = await p.evaluate(() => {
    const t = app.inside.table;
    return [t.x + 60, t.y + t.rh * (t.list.findIndex(f => f.name === 'Font.blit') + 0.5)];
  });
  await p.mouse.move(...t);
  await T.wait(300);
  await T.shot('in7');
  const n = await p.evaluate(() => app.inside.m.F.box.n);
  say(n > 5000 && n < 200000, `everything that Font.blit has painted stands out: ${n} dots`);
}
await p.mouse.move(640, 385);

// the moments before and after
await T.glass('before');
await T.wait(300);
await ready();
let b = await state();
say(
  b.k === s.k - 1 && !(await T.now()).live && (await T.now()).at === b.k + 1,
  `the moment before: ${b.k + 1}, and the page is as it was then`,
);
await T.glass('after');
await T.wait(300);
await ready();
b = await state();
say(b.k === s.k, 'and the one after that');
await T.glass('close');
await T.wait(200);
say(await p.evaluate(() => !app.inside.open), 'closed');
await p.keyboard.press('Escape');
await T.idle();
say((await T.now()).live && (await T.now()).threads === 1, 'the present again, in one thread');
// from the book, and with the keyboard
await p.evaluate(() => {
  location.hash = 'lens:inside';
});
await T.wait(300);
await ready();
const at = await spot((await state()).trunk + 1);
await p.mouse.click(at[0], at[1]);
await T.wait(500);
const one = (await state()).sel.name;
await p.keyboard.press('ArrowUp');
await T.wait(400);
const up = (await state()).sel.name;
await p.keyboard.press('ArrowDown');
await T.wait(400);
const news = await p.evaluate(() => app.news.textContent);
say(
  up !== one && news.length > 20,
  `with the arrows from ${one} up to ${up}, and down again; and it is said aloud: ${news.slice(0, 90)}`,
);
const present = () =>
  p.evaluate(() => [app.lens.sw, app.lens.sh, app.lens.room, app.cosmos.cur.events.length, app.queue.length].join());
await p.keyboard.type('nobody reads this');
say(
  (await p.evaluate(() => app.queue.length)) === 0,
  'while one is in there, nothing that is typed gets into the present',
);
await p.keyboard.press('Escape');
await T.wait(200);
say((await p.evaluate(() => !app.inside.open)) && (await T.now()).live, `Esc closes it (${await present()})`);
await T.shot('in8');
await end();
