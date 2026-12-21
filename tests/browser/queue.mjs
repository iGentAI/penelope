// Where no graphics card helps, painting takes longer than everything else. Does a queue build up behind which everything is seen seconds
// late? The light works at full speed meanwhile, and somebody wants to go home, presses something, takes a picture.
import { open, say, tell, end } from './lib.mjs';

const T = await open({ height: 860 }),
  { p } = T;
await T.wait(1200);
if (!(await p.evaluate(() => !!app.lens.gl))) {
  say(true, 'here is no WebGL, and nothing to wait for');
  await end();
}
const down = async () => {
  await p.evaluate(() => {
    const e = app.cosmos.cur.events,
      k = e.length - 1;
    app.toLight(k, e[k].T0 + Math.floor((e[k].T1 - e[k].T0) * 0.37));
  });
  await T.arrived();
  await T.wait(500);
  await p.evaluate(() => {
    if (!window.gaps) {
      window.gaps = [];
      let t = performance.now();
      const go = () => {
        const n = performance.now();
        gaps.push(n - t);
        t = n;
        requestAnimationFrame(go);
      };
      requestAnimationFrame(go);
    }
    gaps.length = 0;
    app.lens.matter.toEnd();
  });
};
await down();
await T.wait(1500);
let t = Date.now();
await p.keyboard.press('Escape');
await p.waitForFunction(() => app.lens.atHome(), null, { timeout: 20000 });
const home = Date.now() - t,
  gaps = await p.evaluate(() => gaps.slice(5, 45).sort((a, b) => a - b));
say(
  home < 4000,
  `Escape leads home in ${home} ms; from one picture to the next ${gaps[gaps.length >> 1]?.toFixed(0)} ms, at worst ${gaps.at(-1)?.toFixed(0)}`,
);
await down();
await T.wait(1200);
t = Date.now();
await p.mouse.click(640, 780);
await p.evaluate(() => app.hud.zones.length);
const click = Date.now() - t;
say(click < 1500, `a click goes through in ${click} ms`);
const met = await p.evaluate(async () => {
  const L = app.lens.matter.light,
    a = L.met,
    t = performance.now();
  await new Promise(r => setTimeout(r, 1500));
  return (L.met - a) / (performance.now() - t) / 1000;
});
tell(`${met.toFixed(1)} million encounters a second`);
t = Date.now();
await p.screenshot({ timeout: 9000 });
const shot = Date.now() - t;
say(shot < 3000, `a screenshot takes ${shot} ms`);
await end();
