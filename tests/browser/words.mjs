// The universe without a pointer and without eyes: Tab and Enter, the document behind the picture, the address, the browser's way back
import { open, say, tell, end } from './lib.mjs';

const T = await open({ width: 1180 }),
  { p } = T,
  still = () => T.idle({ still: true }),
  key = async k => {
    await p.keyboard.press(k);
    await still();
  },
  doc = () =>
    p.evaluate(() => ({
      h1: app.page.querySelector('h1')?.textContent,
      h2: app.page.querySelectorAll('h2').length,
      links: [...app.page.querySelectorAll('a')].map(a => a.getAttribute('href') + '|' + a.textContent),
      words: app.page.textContent.length,
      pre: [...app.page.querySelectorAll('pre')].map(e => e.textContent),
      title: document.title,
      hash: location.hash,
      news: app.news.textContent,
      focus: document.activeElement.tagName,
    })),
  events = () => p.evaluate(() => app.cosmos.cur.events.length),
  keysSince = n => p.evaluate(n => app.cosmos.cur.events.slice(n).filter(e => e.k === 17).length, n);
await still();
let d = await doc();
say(
  d.h1 === 'Penelope'
    && d.h2 >= 3
    && d.links.includes('#lens:descent|taken down')
    && d.title === 'Penelope'
    && d.hash === '',
  `first page: ${d.words} characters, ${d.h2} parts, ${d.links.length} links, e.g. ${d.links.slice(0, 4).join('  ')}`,
);

// from one thing to the next, and back
const seen = [];
for (let i = 0; i < 80; i++) {
  await key('Tab');
  const s = (await doc()).news;
  if (s === seen[0] && i) break;
  seen.push(s);
}
tell(seen.map(s => s.slice(0, 22)).join(' / '));
say(
  seen.length > 35 && seen.length < 80 && seen.includes('How it was made'),
  `${seen.length} things on the first page, and then again from the beginning`,
);
await key('Shift+Tab');
say((await doc()).news === seen.at(-1), 'Shift+Tab goes back');
for (let i = 0; i < 80 && (await doc()).news !== 'From text to light'; i++) await key('Shift+Tab');
await T.shot('wd1');
await key('Enter');
d = await doc();
say(
  d.hash === '#machine' && d.h1 === 'From text to light' && /^From text/.test(d.title),
  `Enter leads to ${d.hash}: ${d.h1}; the window is called ${d.title}`,
);

// the browser's own way back
await p.goBack();
await still();
d = await doc();
say(d.h1 === 'Penelope', `the browser's way back leads to ${d.h1} (${d.hash || 'no hash'})`);
await p.goForward();
await still();
d = await doc();
say(d.h1 === 'From text to light' && d.hash === '#machine', `and forward to ${d.h1}`);

// a link in the document behind the picture, by the keyboard
await p.evaluate(() => app.page.querySelector('a').focus());
let n = await events();
const link = await p.evaluate(() => document.activeElement.textContent);
await p.keyboard.press('ArrowDown');
await p.keyboard.press('x');
await T.wait(300);
say((await keysSince(n)) === 0, 'keys pressed in there do not reach the universe');
await T.shot('wd2');
await key('Enter');
d = await doc();
say(
  d.focus === 'H1' && d.h1 !== 'From text to light',
  `"${link}" was followed with Enter: ${d.h1}, and its heading has the focus`,
);
await p.keyboard.press('Escape');
n = await events();
await key('PageDown');
say((await keysSince(n)) > 0, 'after Escape they do');

// programs, and a world
await T.go('warp');
d = await doc();
say(d.pre.length >= 4 && /\n/.test(d.pre[1]), `warp: ${d.words} characters, ${d.pre.length} programs`);
await T.go('world:Sky');
await T.wait(900);
say(
  /stars/.test(await p.evaluate(() => app.page.textContent)),
  `a world: ${await p.evaluate(() => app.page.textContent)}`,
);
await end();
