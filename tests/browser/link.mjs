// A visit as a link: somebody makes one; somebody else opens it, watches, takes it over, and goes back
import { open, say, tell, end, url } from './lib.mjs';

// what a note offers
const act = (p, s) =>
    p.evaluate(s => {
      for (const l of (app.hud.note && app.hud.note.lines) || [])
        for (const [t, f] of l.acts || [])
          if (t === s) {
            f();
            return true;
          }
      return false;
    }, s),
  // a memory without its screen, as a number (inside the page)
  hash = `(() => { const m = app.cosmos.m; let h = 0; for (const [a, z] of [[0, 0x1000000], [0x2800000, 0x10000000]]) for (let i = a >> 2; i < z >> 2; i++) h = Math.imul(h ^ m.i32[i], 0x01000193) + (h >>> 15) | 0; return h; })()`,
  still = T => T.idle({ still: true }),
  // until a visit is offered, and until so many moments of it have been shown. (Not for so many seconds: the machine may have been busy with
  // something else, and the whole visit takes only five of them)
  offered = T =>
    T.p.waitForFunction(() => app.hud.note && /sent you a visit/.test(app.hud.note.text[0]), null, { timeout: 30000 }),
  shown = (T, n) => T.p.waitForFunction(n => app.hud.film && app.cosmos.at >= n, n, { timeout: 30000 });

const A = await open({ width: 1180 }),
  { p } = A;
await still(A);
await A.go('law');
for (let i = 0; i < 40; i++) await p.mouse.move(300 + i * 9, 300 + 80 * Math.sin(i / 5));
await p.mouse.wheel(0, 300);
await still(A);
await p.mouse.click(400, 420);
await still(A);
await A.go('weft');
await p.mouse.wheel(0, 500);
await still(A);
const made = await p.evaluate(async hash => {
  let got = null;
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: async s => {
        got = s;
      },
    },
    configurable: true,
  });
  await app.asLink();
  await new Promise(r => setTimeout(r, 100));
  return { got, n: app.cosmos.at, T: app.cosmos.m.T, h: eval(hash) };
}, hash);
say(
  made.got && made.got.startsWith(url.split('#')[0] + '#~'),
  `a visit of ${made.n} moments, ${made.got.length} signs; note: ${await A.note()}`,
);

// somebody else, with a smaller window
const B = await open({ to: made.got, width: 900, height: 640 }),
  q = B.p;
await offered(B);
say(
  /sent you a visit/.test(await B.note()) && (await q.evaluate(() => location.hash === '')),
  `opened: ${await B.note()}`,
);
await B.shot('lk1');
await act(q, 'watch it');
await shown(B, 15);
await B.shot('lk2');
const mid = await q.evaluate(() => [app.cosmos.at, app.cosmos.cur.events.length, app.live, !!app.hud.film]);
say(mid[0] > 2 && mid[0] < mid[1] && !mid[2] && mid[3], `watching: moment ${mid[0]} of ${mid[1]}`);
await q.waitForFunction(() => !app.hud.film, null, { timeout: 60000 });
say((await B.now()).live && /ended/.test(await B.note()), `at the end: ${await B.note()}`);
await still(B);
await B.shot('lk3');
const same = await q.evaluate(
  ([n, hash]) => {
    const c = app.cosmos;
    c.seek(n, c.cur);
    const r = { T: c.m.T, h: eval(hash) };
    c.seek(c.cur.events.length);
    return r;
  },
  [made.n, hash],
);
say(same.T === made.T && same.h === made.h, `the same pick ${same.T} and the same memory as where it was made`);
await act(q, 'back to where you were');
await still(B);
say(await q.evaluate(() => app.cosmos.cur.id === 0 && app.live), 'back in the thread that was there before');

// again, and into it
const C = await open({ to: made.got, width: 1180 }),
  r = C.p;
await offered(C);
await act(r, 'watch it');
await shown(C, 12);
await r.mouse.move(500, 400);
await C.wait(200);
say(await r.evaluate(() => !!app.hud.film), 'moving the pointer does not disturb');
await r.mouse.down();
await r.mouse.up();
await C.wait(600);
const own = await r.evaluate(() => [
  app.live,
  !!app.hud.film,
  app.cosmos.branches.length,
  app.cosmos.cur.parent && app.cosmos.cur.parent.id,
  app.cosmos.cur.fork,
]);
say(
  own[0] && !own[1] && own[2] === 3 && own[3] === 1,
  `pressed: a thread of one's own leaves the visit at moment ${own[4]}`,
);

// pasted; torn; and straight to its end
const D = await open({ width: 1180 }),
  w = D.p,
  letters = made.got.split('#~')[1];
await D.wait(500);
const pasted = await w.evaluate(s => {
  try {
    const d = new DataTransfer();
    d.setData('text', s);
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true }));
    return true;
  } catch {
    return false;
  }
}, made.got);
await D.wait(400);
tell(`pasted (${pasted}): ${await D.note()}`);
await w.evaluate(s => app.guest(s), letters.slice(0, 500));
await D.wait(300);
say(/torn/.test(await D.note()), `a torn link: ${await D.note()}`);
await w.evaluate(s => app.guest(s), letters);
await D.wait(300);
await act(w, 'go to where it ended');
await still(D);
say(await w.evaluate(() => app.cosmos.cur.id === 1 && app.live), 'straight to the end');
await end();
