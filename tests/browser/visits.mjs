// The visits that came with it: watched from the book, one after the other
import { open, say, end } from './lib.mjs';

const T = await open({ width: 1180 }),
  { p } = T;
await T.idle({ still: true });
let k = 0;
for (const [page, name] of [
  ['home', 'paper'],
  ['warp', 'ladder'],
  ['worlds', 'mine'],
]) {
  await T.go(page);
  await T.wait(300);
  say(
    await p.evaluate(
      n => [...app.page.querySelectorAll('a')].some(a => a.getAttribute('href') === '#lens:visit-' + n),
      name,
    ),
    `the page ${page} leads to the visit ${name}`,
  );
  await p.evaluate(n => {
    location.hash = '#lens:visit-' + n;
  }, name);
  await p.waitForFunction(() => !!app.hud.film, null, { timeout: 20000 });
  const t = Date.now(),
    { n } = await T.now();
  for (const f of [0.3, 0.6, 0.85]) {
    await p.waitForFunction(x => !app.hud.film || app.cosmos.at >= x, Math.floor(n * f), { timeout: 200000 });
    await T.shot(`vs${++k}`);
  }
  await p.waitForFunction(() => !app.hud.film, null, { timeout: 200000 });
  say(
    (await T.now()).live && /ended/.test(await T.note()),
    `${name}: ${n} moments in ${((Date.now() - t) / 1000).toFixed(0)} s; ${await T.note()}`,
  );
  await p.evaluate(() => {
    for (const l of app.hud.note.lines) for (const [t, f] of l.acts) if (t === 'back to where you were') return f();
  });
  await T.idle({ still: true });
  say(await p.evaluate(() => app.cosmos.cur.id === 0), 'and back');
}
await end();
