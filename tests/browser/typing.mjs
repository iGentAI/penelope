// Writing on a telephone: a finger touches a text, and letters come in as changes of a hidden text, without keys
import { open, say, tell, end, which } from './lib.mjs';

if (which === 'firefox') {
  say(true, 'Firefox does not play a telephone');
  await end();
}
const T = await open({ hash: '#world:Find', width: 390, height: 760, phone: true }),
  { p, ctx } = T,
  called = () => p.evaluate(() => document.activeElement === app.keys),
  text = () =>
    p.evaluate(() => {
      const e = eyes(),
        ed = e.p(e.global('Find', 'desk'), 0);
      return [...e.vec(e.p(ed, 1))].map(o => e.str(o)).join('\n');
    }),
  c = which === 'chromium' ? await ctx.newCDPSession(p) : null,
  write = async s => {
    if (c) await c.send('Input.insertText', { text: s });
    else await p.evaluate(s => document.execCommand('insertText', false, s), s);
    await T.idle();
  },
  away = async n => {
    for (let i = 0; i < n; i++) await p.evaluate(() => document.execCommand('delete'));
    await T.idle();
  };
await T.idle();
say(!(await called()), 'no keyboard at first');
await p.touchscreen.tap(200, 90);
await T.idle();
say(await called(), 'a finger on the text, and the keyboard is called');
tell(`it lies at ${await p.evaluate(() => app.keys.style.left + ' ' + app.keys.style.top)}`);
await write('eclipso');
say((await text()) === 'eclipso', `written: ${await text()}`);
await away(1);
say((await text()) === 'eclips', `one letter taken away: ${await text()}`);
await write('e');
if (c) {
  // a word that is still being put together
  for (const s of [' s', ' sun', ' sea']) {
    await c.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length });
    await T.idle();
  }
  await write(' sun');
  say((await text()) === 'eclipse sun', `a word that was still being changed: ${await text()}`);
}
await away(16);
say((await text()) === '', `everything taken away, and more: ${JSON.stringify(await text())}`);
await write('swallow');
await T.wait(700);
await T.shot('ty1');
await write('\n');
say(
  (await p.evaluate(() => location.hash)) !== '#world:Find',
  `Enter leads to what was found: ${await p.evaluate(() => location.hash)}`,
);
await T.go('law');
await p.touchscreen.tap(200, 500);
await T.idle();
say(!(await called()), 'a finger beside it, and the keyboard goes');
await end();
