// What the tests in a browser have in common. They need Playwright, which is no part of this place: PLAYWRIGHT says where it lies, if it
// cannot be found from here (PLAYWRIGHT=/somewhere/node_modules/playwright/index.mjs). Each of them is called like this:
//   node tests/browser/words.mjs [chromium | firefox | webkit] [address]
// The address is that of penelope.html, if nothing else is said. With SHOTS=folder pictures are taken on the way.
// Firefox shows WebGL only in a real window (DISPLAY); without one it is tested how the page does without.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  where = process.env.PLAYWRIGHT;
export const which = process.argv[2] || 'chromium',
  url = process.argv[3] || pathToFileURL(path.join(root, 'penelope.html')).href,
  rest = process.argv.slice(4);
const pw = await import(where ? pathToFileURL(where).href : 'playwright').catch(e => {
  console.log(`These tests need Playwright: ${e.message}`);
  process.exit(2);
});
if (!['chromium', 'firefox', 'webkit'].includes(which)) {
  console.log(`There are chromium, firefox and webkit, but no ${which}`);
  process.exit(2);
}

let bad = 0;
export const say = (ok, s) => {
  console.log(ok ? 'ok   ' : 'WRONG', s);
  if (!ok) bad++;
  return ok;
};
export const tell = s => console.log('      ' + s);
export const browser = await pw[which].launch(
  which === 'chromium'
    ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }
    : which === 'firefox' && process.env.DISPLAY
      ? { headless: false, firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } }
      : {},
);
// the end: whoever calls this wants to know whether all was right
export async function end() {
  console.log(`${which}: ${bad ? 'FAILED' : 'all right'}`);
  await browser.close();
  process.exit(bad ? 1 : 0);
}

// What is needed inside the page: eyes that read the universe's memory, and the same for the dream in it, whose pages lie scattered
const inside = `(() => {
${fs.readFileSync(path.join(root, 'host/eyes.mjs'), 'utf8').replace('export class Eyes', 'window.Eyes = class Eyes')}
window.eyes = () => new Eyes(app.cosmos.m);
window.dreamt = () => {
  const m = app.cosmos.m, e = eyes(), d = e.p(e.p(e.global('Dream', 'bed'), 0), 0);
  if (!d) return null;
  const rt = e.p(d, 0), at = a => (a + m.u32[(rt + 8 + 8 * (a >>> 12)) >> 2]) >>> 0;
  const view = (name, n) => new Proxy({}, { get: (_, i) => m[name][at(n * Number(i)) / n] });
  return new Eyes({ u32: view('u32', 4), i64: view('i64', 8), f64: view('f64', 8), u8: { slice: (a, b) => Uint8Array.from({ length: b - a }, (_, i) => m.u8[at(a + i)]) } });
};
// the threads of the cloth, as the shell of a universe has them: [what, where, how many times, how many things before it]
window.threads = (e = eyes()) => {
  const v = e.global('Shell', 'web'), a = e.p(v, 1), r = [];
  for (let i = 0; i < e.n(v, 0); i++) { const lo = e.m.u32[(a + 8 + 8 * i) >> 2]; r.push([lo & 255, lo >>> 8 & 0xffff, lo >>> 24, e.m.u32[(a + 12 + 8 * i) >> 2]]); }
  return r;
};
})()`;

// A page, awake, with hands for it. before: what is to be done in it before anything else
export async function open({ to = url, hash = '', width = 1280, height = 800, phone = false, before = null } = {}) {
  const ctx = await browser.newContext({
      viewport: { width, height },
      acceptDownloads: true,
      ...(phone ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}),
    }),
    p = await ctx.newPage(),
    wait = ms => p.waitForTimeout(ms);
  p.on('pageerror', e => say(false, `an error in the page: ${e.message.slice(0, 300)}`));
  p.on('console', m => {
    if (m.type() === 'error' || /^error/.test(m.text())) say(false, `the console says: ${m.text().slice(0, 300)}`);
  });
  if (before) await p.addInitScript(before);
  await p.goto(to + hash);
  await p.waitForFunction(() => window.app && app.lens && app.cosmos.at > 0 && !app.cosmos.running, null, {
    timeout: 90000,
  });
  await p.evaluate(inside);
  const T = {
    p,
    ctx,
    wait,
    async shot(name) {
      if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
    },
    // until everything that has happened is over; `still`: and nothing moves by itself any more
    async idle({ still = false, timeout = 60000 } = {}) {
      await wait(120);
      await p.waitForFunction(s => app.live && !app.cosmos.running && !app.queue.length && (!s || !app.wants), still, {
        timeout,
      });
      await wait(80);
    },
    now: () =>
      p.evaluate(() => ({
        at: app.cosmos.at,
        n: app.cosmos.cur.events.length,
        live: app.live,
        T: app.cosmos.m.T,
        threads: app.cosmos.branches.length,
        waits: app.cosmos.running === null,
      })),
    async go(place) {
      await p.evaluate(s => {
        location.hash = '#' + s;
      }, place);
      await T.idle();
    },
    async click(x, y, times = 1) {
      await p.mouse.move(x, y, { steps: 4 });
      await wait(40);
      await p.mouse.click(x, y, { clickCount: times });
      await T.idle();
    },
    async type(s) {
      await p.keyboard.type(s, { delay: 12 });
      await T.idle();
    },
    async key(k) {
      await p.keyboard.press(k);
      await T.idle();
    },
    // what can be pressed in there
    stops: () => p.evaluate(() => eyes().stops()),
    async find(name) {
      for (let i = 0; i < 12; i++) {
        const s = (await T.stops()).find(s => (name instanceof RegExp ? name.test(s.name) : s.name === name));
        if (s) return s;
        await wait(250);
      }
      say(
        false,
        `there is no "${name}", but ${(await T.stops())
          .map(s => s.name)
          .join(' / ')
          .slice(0, 700)}`,
      );
      return null;
    },
    async press(name) {
      const s = await T.find(name);
      if (s) await T.click(s.x + s.w / 2, s.y + s.h / 2);
      return !!s;
    },
    // words that stand on the glass in front of it: on the ribbon, beside the light, in a note
    async glass(words) {
      await p.evaluate(() => {
        if (window.said) return;
        const H = app.hud,
          own = H.text;
        window.said = new Map();
        H.text = function (s, x, y, ...r) {
          if (said.size > 4000) said.clear();
          said.set(s, [x, y, performance.now()]);
          return own.call(this, s, x, y, ...r);
        };
        H.dirty = true;
      });
      await p.waitForFunction(
        s => {
          app.hud.dirty = true;
          const q = said.get(s);
          return q && performance.now() - q[2] < 400;
        },
        words,
        { timeout: 20000 },
      );
      const [x, y] = await p.evaluate(s => said.get(s).map(v => v / app.k), words);
      await p.mouse.move(x + 6, y - 4);
      await p.mouse.down();
      await p.mouse.up();
      await wait(250);
    },
    note: () =>
      p.evaluate(() => {
        const N = app.hud.note;
        return N
          ? [
              ...N.text,
              ...(N.lines || []).map(l => l.text + ' ' + (l.acts || []).map(a => `[${a[0]}]`).join(' ')),
            ].join(' | ')
          : '';
      }),
    // up to where the lens stands still, or is at home again
    arrived: () => p.waitForFunction(() => !app.lens.goal, null, { timeout: 40000 }),
    async home() {
      await p.waitForFunction(() => app.lens.atHome(), null, { timeout: 20000 });
      await T.idle();
    },
    // the thread of time is pulled to moment n
    async pull(n) {
      const { width: w, height: h } = p.viewportSize();
      await p.mouse.move(w / 2, h - 1);
      await wait(700);
      const [x, y] = await p.evaluate(n => {
        const r = app.hud.ribbon();
        return [r.x + (n / r.span) * r.w, r.bar - 2];
      }, n);
      await p.mouse.move(x + 60, y);
      await p.mouse.down();
      await p.mouse.move(x, y, { steps: 6 });
      await p.mouse.up();
      await wait(500);
    },
    // until the dream has dealt with everything that has reached it
    async caught() {
      for (let i = 0, n = 0; i < 400 && n < 3; i++) {
        n = (await p.evaluate(() => {
          const e = eyes(),
            b = e.global('Dream', 'bed'),
            d = e.p(e.p(b, 0), 0);
          return d > 0 && e.n(e.p(b, 1), 0) === 0 && e.n(d, 13) === 0;
        }))
          ? n + 1
          : 0;
        await wait(120);
      }
    },
    // a press at a place of the dream's own window, which lies at (270, 60)
    async dreamClick(x, y) {
      await p.mouse.move(270 + x, 60 + y, { steps: 3 });
      await wait(150);
      await p.mouse.down();
      await wait(80);
      await p.mouse.up();
      await wait(500);
      await T.caught();
    },
    async dreamPress(name) {
      const s = await p.evaluate(
        n =>
          dreamt()
            .stops()
            .find(s => s.name === n),
        name,
      );
      if (!s) return say(false, `there is no "${name}" in the dream`);
      await T.dreamClick(s.x + s.w / 2, s.y + s.h / 2);
      return true;
    },
    async fallAsleep() {
      await T.go('world:Dream');
      await T.press('Fall asleep');
      await p.waitForFunction(
        () =>
          dreamt()
          && dreamt()
            .stops()
            .some(s => /^the band/.test(s.name)),
        null,
        { timeout: 60000 },
      );
      await T.caught();
    },
    // what comes out as a file when `f` is done: its name and its bytes
    async file(f) {
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), f()]);
      return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) };
    },
  };
  return T;
}
