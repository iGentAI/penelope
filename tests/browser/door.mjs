// The small page that stands before Penelope on the web: is it small enough for whoever makes a preview of a link, does it carry the card, and
// does it let everybody in, to the place he wanted to go to? The site is laid out here as it is by .github/workflows/pages.yml
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open, say, end, browser } from './lib.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  site = {
    '/penelope/': ['door.html', 'text/html; charset=utf-8'],
    '/penelope/penelope.html': ['penelope.html', 'text/html; charset=utf-8'],
    '/penelope/card.png': ['pictures/card.png', 'image/png'],
  };
let shut = false; // is Penelope not to be had?
const server = http.createServer((q, r) => {
  const s = site[q.url.split('?')[0]];
  if (!s || (shut && s[0] === 'penelope.html')) {
    r.writeHead(404);
    return r.end('not here');
  }
  r.writeHead(200, { 'content-type': s[1] });
  r.end(fs.readFileSync(path.join(root, s[0])));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const at = `http://127.0.0.1:${server.address().port}/penelope/`;

// what a program sees that makes previews: it reads the page and runs nothing
{
  const text = await (await fetch(at)).text(),
    tags = Object.fromEntries(
      [...text.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)">/g)].map(m => [m[1], m[2]]),
    ),
    live = tags['og:url'],
    png = Buffer.from(await (await fetch(tags['og:image'].replace(live, at))).arrayBuffer());
  say(text.length < 30000, `the door has ${text.length} bytes`);
  say(
    ['og:title', 'og:type', 'og:description', 'twitter:title', 'twitter:description'].every(t => tags[t])
      && tags['twitter:card'] === 'summary_large_image'
      && tags['twitter:image'] === tags['og:image']
      && live.startsWith('https://'),
    `the card: ${tags['og:title']}`,
  );
  say(
    png.readUInt32BE(16) === +tags['og:image:width'] && png.readUInt32BE(20) === +tags['og:image:height'],
    `its picture: ${png.readUInt32BE(16)} x ${png.readUInt32BE(20)}, ${png.length} bytes`,
  );
}
// through the door
{
  const T = await open({ to: at });
  await T.idle();
  say(
    T.p.url() === at && !(await T.p.evaluate(() => document.getElementById('wait'))),
    'Penelope is awake, and the address is the same',
  );
  await T.go('law');
  say(/#law$/.test(T.p.url()) && /^The law/.test(await T.p.title()), `from there on: ${await T.p.title()}`);
  await T.shot('door');
}
{
  const T = await open({ to: at, hash: '#warp:law' });
  await T.idle();
  say(T.p.url() === at + '#warp:law' && /^Proofs: law/.test(await T.p.title()), `straight to: ${await T.p.title()}`);
}
// and if she cannot be fetched
{
  shut = true;
  const p = await browser.newPage();
  await p.goto(at + '#law');
  await p.waitForSelector('#wait a', { timeout: 20000 });
  say(
    /could not be fetched/.test(await p.textContent('#wait'))
      && (await p.getAttribute('#wait a', 'href')) === 'penelope.html#law',
    `shut: ${await p.textContent('#wait')}`,
  );
}
server.close();
await end();
