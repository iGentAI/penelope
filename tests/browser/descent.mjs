// The way down, stop by stop: does one arrive everywhere, is the light not lost, and does it lead home again?
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T;
await T.wait(1000);
if (!(await p.evaluate(() => !!app.lens.gl))) {
  await p.evaluate(() => {
    location.hash = 'lens:descent';
  });
  await T.wait(500);
  say(/WebGL/.test(await T.note()), `without WebGL there is no way down: ${await T.note()}`);
  await end();
}
await T.press('taken down');
await p.waitForFunction(() => app.hud.tour.on, null, { timeout: 5000 });
const stops = await p.evaluate(() => app.hud.tour.list.length);
for (let i = 0; i < stops; i++) {
  await p.evaluate(() => {
    app.hud.tour.held = true;
  });
  await T.arrived();
  await T.wait(i === 5 ? 3000 : 700);
  await T.shot(`ds${i + 1}`);
  const s = await p.evaluate(() => ({
    i: app.hud.tour.i,
    s: app.lens.cam.s,
    say: app.hud.tour.list[app.hud.tour.i].say,
    path: app.lens.matter.world ? app.lens.matter.world.forks.path.length : 0,
    err: app.lens.matter.err,
  }));
  say(
    s.i === i && !s.err,
    `${i + 1}. ${s.say} (${s.s >= 1 ? s.s.toFixed(0) : '1/' + (1 / s.s).toFixed(0)} dots to one; ${s.path} forks awake)`,
  );
  if (i < stops - 1) await p.keyboard.press('ArrowRight');
}
await T.glass('to the page');
await T.home();
say(await p.evaluate(() => !app.hud.tour.on), 'and home again');
// left on the way
await T.press('taken down');
await T.wait(1500);
await p.keyboard.press('Escape');
await T.home();
say(await p.evaluate(() => !app.hud.tour.on), 'Esc leads home from everywhere');
tell(`${(await T.now()).n} moments`);
await end();
