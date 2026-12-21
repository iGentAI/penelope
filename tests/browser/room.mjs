// On a small device there may be no room for a second universe, in which the past is woven again. Then everything else has to work all the
// same, and whoever needs the second one has to say what the matter is.
import { open, say, tell, end } from './lib.mjs';

const T = await open({
    before: () => {
      const Memory = WebAssembly.Memory;
      let n = 0;
      WebAssembly.Memory = function (o) {
        if (o.initial > 4096 && n++) throw new RangeError('could not allocate memory');
        return new Memory(o);
      };
      WebAssembly.Memory.prototype = Memory.prototype;
    },
  }),
  { p } = T;
await T.idle();
await T.go('law');
await p.mouse.wheel(0, 300);
await T.idle();
say((await T.now()).live, 'the page lives');

// why?
await p.keyboard.down('Alt');
await p.mouse.click(400, 300);
await p.keyboard.up('Alt');
await p.waitForFunction(() => app.why.open && !app.why.pending, null, { timeout: 10000 });
await T.wait(300);
await T.shot('rm1');
say(
  /no room/.test(await p.evaluate(() => app.why.stack[0].failed || '')),
  'asked why, it says that there is no room for a second universe',
);
await p.keyboard.press('Escape');
await T.idle();

// the trial
await p.evaluate(() => {
  location.hash = 'lens:trial';
});
await p.waitForFunction(() => app.trial.open, null, { timeout: 5000 });
await p.keyboard.press('Enter');
await p.waitForFunction(() => !app.trial.job && !app.trial.queue.length, null, { timeout: 180000 });
await T.wait(300);
await T.shot('rm2');
say(
  await p.evaluate(() => app.trial.items.every(q => q.alone || (q.state === '' && /no room/.test(q.said)))),
  'the trial says so, too',
);
say(
  await p.evaluate(() => app.trial.item('second').state === 'good' && app.trial.item('letters').state === 'good'),
  `but the second kernel needs none, and neither do the letters: ${await p.evaluate(() => app.trial.item('letters').said.slice(0, 120))}`,
);
await p.keyboard.press('Escape');

// time still runs back and forth, for that needs only one
const { n } = await T.now();
await T.pull(3);
let s = await T.now();
say(!s.live && s.at < n, `back at moment ${s.at} of ${s.n}`);
await p.keyboard.press('Escape');
await T.idle();
say((await T.now()).live, 'and in the present again');

// the light and the Cloth
if (await p.evaluate(() => !!app.lens.gl)) {
  await p.evaluate(() => {
    location.hash = 'lens:light';
  });
  await p.waitForFunction(() => app.lens.matter.world && !app.lens.goal && !app.lens.atHome(), null, {
    timeout: 40000,
  });
  await T.wait(500);
  await T.glass('to the next pick');
  await p.waitForFunction(() => app.lens.matter.rush === null, null, { timeout: 90000 });
  await T.wait(400);
  await T.shot('rm3');
  const M = await p.evaluate(() => [app.lens.matter.err, app.lens.matter.unjudged, app.lens.matter.verdict]);
  say(!M[0] && M[1] && !M[2], 'the light does its pick, and says that nobody can judge it');
  await p.keyboard.press('Escape');
  await T.home();
  await p.evaluate(() => {
    location.hash = 'lens:cloth';
  });
  await T.wait(600);
  await T.arrived();
  await p.mouse.move(500, 300);
  await T.wait(600);
  await T.shot('rm4');
  say(await p.evaluate(() => !!app.past.noRoom && !app.lens.atHome()), 'one can go to the Cloth, though it stays dark');
  await p.keyboard.press('Escape');
  await T.home();
}
s = await T.now();
say(s.live && s.waits, 'and everything lives on');
tell(`${s.n} moments`);
await end();
