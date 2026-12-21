// What the book proposes: somebody takes the comparison out of the kernel and weaves that in; then 0 = 1 can be proved in here. The second
// kernel, outside, is not taken in. And with the thread of time all of it is taken back.
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T;
const second = async () => {
    await p.evaluate(() => {
      location.hash = 'lens:trial-second';
    });
    await p.waitForFunction(() => app.trial.open && app.trial.item('second').state !== '' && !app.trial.job, null, {
      timeout: 60000,
    });
    const r = await p.evaluate(() => [app.trial.item('second').state, app.trial.item('second').said]);
    await T.shot('sk' + (r[0] === 'good' ? 1 : 3));
    await p.keyboard.press('Escape');
    await T.idle();
    return r;
  },
  // a cell of the page about Warp is written anew, and run
  cell = async s => {
    await T.go('warp');
    const run = await T.find('Run');
    await T.click(run.x - 200, run.y + 12);
    await p.keyboard.press('Control+a');
    await T.type(s);
    await p.keyboard.press('Control+Enter');
    await T.idle({ timeout: 120000 });
    return p.evaluate(() => app.news.textContent);
  },
  wrong = 'theorem wrong : 0 = 1 := by decide';

let [state, said] = await second();
say(state === 'good', `at first: ${said}`);
let answer = await cell(wrong);
say(/do not agree/.test(answer), `${wrong}: ${answer}`);
const { n } = await T.now();

// the link in the book leads to `check` in the kernel; the line below it goes away
await T.go('src:Kernel#check');
await T.wait(500);
const at = await p.evaluate(() => eyes().word('Workshop', 'Kernel', 'types do not agree', 'below'));
say(at.y > 60 && at.y < 780, `the link leads to line ${at.line + 1}, and it can be seen`);
await T.click(at.x, at.y, 1);
await p.keyboard.press('Home');
await p.keyboard.press('Shift+End');
await p.keyboard.press('Delete');
await T.idle();
await T.shot('sk2');
await p.keyboard.press('Control+Enter');
await T.idle({ timeout: 120000 });
await T.wait(1500);
await T.idle({ timeout: 120000 });
const msg = await p.evaluate(() => {
  const e = eyes();
  return e.str(e.p(e.get(e.global('Workshop', 'rooms'), 'Kernel'), e.part('Workshop', 'Room', 'msg')));
});
say(/^Woven in/.test(msg), `the kernel is woven in without it: ${msg}`);
answer = await cell(wrong);
say(/✓ wrong/.test(answer), `${wrong}: ${answer}`);
[state, said] = await second();
say(state === 'bad' && /wrong: the types do not agree/.test(said), `the second kernel: ${said}`);

// back to before that
await T.pull(n);
await p.mouse.move(640, 300);
await p.keyboard.press('Escape');
await T.idle();
tell(`${(await T.now()).n} moments`);
await end();
