// The graphics are taken away, at home and down at the light, and given back: is everything to be seen again, and does everything still work?
import { open, say, end } from './lib.mjs';

const T = await open({ width: 1000, height: 700 }),
  { p } = T;
await T.wait(4000);
if (!(await p.evaluate(() => !!app.lens.gl))) {
  say(true, 'here is no WebGL, and nothing to be taken away');
  await end();
}
await p.evaluate(() => {
  app.hud.note = null;
  app.hud.dirty = true;
});
await T.go('loom');
await T.wait(500);
const picture = async () => (await p.screenshot()).toString('base64'),
  light = () =>
    p.evaluate(() => {
      const g = app.lens.gl,
        q = new Uint8Array(4 * 1000 * 700);
      g.readPixels(0, 0, 1000, 700, g.RGBA, g.UNSIGNED_BYTE, q);
      let n = 0;
      for (let i = 0; i < q.length; i += 4) n += q[i];
      return Math.round(n / (q.length / 4));
    }),
  lose = async ms => {
    await p.evaluate(() => {
      window.ext = app.lens.gl.getExtension('WEBGL_lose_context');
      ext.loseContext();
    });
    await T.wait(ms);
    await p.evaluate(() => ext.restoreContext());
    await T.wait(1200);
  };
const before = await picture(),
  l0 = await light();
await lose(600);
const after = await picture(),
  l1 = await light();
say(l1 === l0 && l0 > 150, `at home: brightness ${l0} before, ${l1} afterwards`);
say(before === after, 'and the picture is the same, dot for dot');
await p.mouse.move(500, 300);
await p.keyboard.press('PageDown');
await T.wait(700);
say((await picture()) !== after, 'the page can still be scrolled');
await p.keyboard.down('Control');
for (let i = 0; i < 22; i++) {
  await p.mouse.wheel(0, -120);
  await T.wait(25);
}
await p.keyboard.up('Control');
await T.wait(500);
const s = await p.evaluate(() => app.lens.cam.s);
say(s > 20, `and looked at more closely: ${s.toFixed(0)} times`);
await p.keyboard.press('Escape');
await T.home();

// at the light
await p.evaluate(() => {
  location.hash = 'lens:light';
});
await p.waitForFunction(() => app.lens.matter.world && !app.lens.goal && !app.lens.atHome(), null, { timeout: 40000 });
await T.wait(800);
await lose(500);
await T.wait(1500);
const l = await light(),
  st = await p.evaluate(() => [app.lens.atHome(), !!app.lens.matter.world, app.lens.matter.err]);
say(!st[0] && st[1] && !st[2] && l > 5, `down at the light: matter is there again (brightness ${l})`);
await T.shot('lost');
await p.keyboard.press('Escape');
await T.home();
say((await T.now()).live, 'and home again');
await end();
