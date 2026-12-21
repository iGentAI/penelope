// The cloth of the whole visit: is every thread in it that was lived, does a press on one lead back to exactly there, can it be heard, and
// taken along as a picture? And out of a dream: whoever presses the band in there goes back, and the world around him with him.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { open, say, tell, end } from './lib.mjs';

// width, height and dots of a PNG with 8 bits to a colour
const png = b => {
  let i = 8,
    w = 0,
    h = 0,
    n = 0;
  const parts = [];
  while (i < b.length) {
    const l = b.readUInt32BE(i),
      t = b.toString('latin1', i + 4, i + 8),
      d = b.subarray(i + 8, i + 8 + l);
    if (t === 'IHDR') {
      w = d.readUInt32BE(0);
      h = d.readUInt32BE(4);
      n = d[9] === 6 ? 4 : 3;
    }
    if (t === 'IDAT') parts.push(d);
    i += 12 + l;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)),
    s = w * n,
    px = Buffer.alloc(s * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)];
    for (let x = 0; x < s; x++) {
      const a = x >= n ? px[y * s + x - n] : 0,
        u = y ? px[(y - 1) * s + x] : 0,
        c = x >= n && y ? px[(y - 1) * s + x - n] : 0,
        p = a + u - c,
        [pa, pu, pc] = [Math.abs(p - a), Math.abs(p - u), Math.abs(p - c)],
        q =
          f === 1
            ? a
            : f === 2
              ? u
              : f === 3
                ? (a + u) >> 1
                : f === 4
                  ? pa <= pu && pa <= pc
                    ? a
                    : pu <= pc
                      ? u
                      : c
                  : 0;
      px[y * s + x] = raw[y * (s + 1) + 1 + x] + q;
    }
  }
  return { w, h, at: (x, y) => [...px.subarray((y * w + x) * n, (y * w + x) * n + 3)].join() };
};
const T = await open(),
  { p } = T;
const threads = () => p.evaluate(() => threads()),
  noticed = n =>
    p.evaluate(
      n => app.cosmos.cur.events.slice(0, n).filter(e => e.k >= 16 && e.k !== 24 && e.k !== 30 && e.k !== 40).length,
      n,
    ),
  keepShot = (name, f) => {
    if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, name), f.bytes);
  };

// a visit
for (const place of ['law', 'world:Web', 'weft']) {
  await T.go(place);
  for (let i = 0; i < 90; i++) {
    await p.mouse.move(300 + 7 * i, 420 + 60 * Math.sin(i / 7));
    await T.wait(9);
  }
  await p.mouse.wheel(0, 300);
  await T.idle();
  await T.click(640, 470);
}
await T.go('world:Visit');
await T.wait(900);
const all = await threads(),
  sum = all.reduce((n, t) => n + t[2], 0),
  { n: moments } = await T.now();
say(sum === (await noticed(moments)), `${moments} moments lie in ${all.length} threads, and none is missing (${sum})`);
say(
  all.every((t, i) => t[3] === (i ? all[i - 1][3] + all[i - 1][2] : 0)),
  'each begins where the one before it ends',
);
await T.shot('wv1');

// back along it
{
  const pos = await p.evaluate(() => {
      const e = eyes();
      return e.f(e.p(e.global('Visit', 'bolt'), 0), 0);
    }),
    row = Math.min(Math.floor((pos + 330 - 70) / 4), all.length - 8), // (some browsers pass on fewer moves of the hand, and the cloth is short)
    y = 70 - pos + 4 * row + 2;
  await p.mouse.move(800, y, { steps: 5 });
  await T.wait(300);
  await T.shot('wv2');
  await p.mouse.down();
  await p.mouse.up();
  await p.waitForFunction(() => !app.live, null, { timeout: 5000 });
  await T.wait(400);
  const s = await T.now(),
    then = await threads();
  say(s.at < s.n && s.threads === 1, `thread ${row + 1} was pressed: back at moment ${s.at} of ${s.n}`);
  say(
    then.length === row + 1 && JSON.stringify(then) === JSON.stringify(all.slice(0, row + 1)),
    `there it had just been woven, and nothing after it (${then.length} threads)`,
  );
  await T.shot('wv3');
  await p.keyboard.press('Escape');
  await T.idle();
  say((await threads()).length >= all.length, 'Esc: and all of it is there again');
}

// heard, and taken along
await T.press('Hear it');
await T.wait(1500);
say(await p.evaluate(() => app.playAt > 0), 'it can be heard');
await T.shot('wv4');
await T.press('Hush');
await p.waitForFunction(() => !app.wants, null, { timeout: 8000 });
{
  const n = (await threads()).length,
    f = await T.file(() => T.press('Keep it as a picture')),
    g = png(f.bytes),
    seen = new Set();
  for (let x = 48; x < 160; x++) for (let y = 48; y < g.h - 110; y += 1) seen.add(g.at(x, y));
  keepShot('wv-kept.png', f);
  say(/^what I have woven\.png$/.test(f.name) && g.w >= 720 && g.h > 150, `a picture: ${f.name}, ${g.w} x ${g.h}`);
  say(g.at(5, 5) === '247,242,232' && seen.size > 8, `on paper, with ${seen.size} colours in it, for ${n} threads`);
  await T.wait(500);
  const left = await p.evaluate(() => {
    const u = app.cosmos.m.u32;
    let n = 0;
    for (let y = 0; y < 1536; y++) for (let x = 2048; x < 4096; x++) if (u[(0x1000000 >> 2) + y * 4096 + x]) n++;
    return n;
  });
  say(left === 0, `what had been laid out for it was put away (${left} dots left)`);
}
{
  await p.mouse.move(640, 799);
  await T.wait(800);
  const want = await p.evaluate(() => {
      const v = app.cosmos.m.u32[(0x1000000 >> 2) + 300 * 4096 + 900];
      return [v & 255, (v >> 8) & 255, (v >> 16) & 255].join();
    }),
    f = await T.file(() => T.glass('as a picture')),
    g = png(f.bytes);
  keepShot('wv-window.png', f);
  say(
    /^penelope [\d-]+ [\d.]+\.png$/.test(f.name) && g.w === 1280 && g.h === 800 && g.at(900, 300) === want,
    `the window as a picture: ${f.name}, ${g.w} x ${g.h}`,
  );
}

// somebody in a dream presses the band there
await T.fallAsleep();
// (some browsers pass on fewer moves than others: so many that the dream has something of its own to go back in)
const own = () =>
  p.evaluate(() => {
    const e = eyes();
    return e.n(e.p(e.global('Dream', 'bed'), e.part('Dream', 'Bed', 'ends')), 0);
  });
for (let i = 0; i < 40 || (i < 400 && (await own()) < 36); i++) {
  await p.mouse.move(420 + 12 * (i % 40), 560 + 30 * Math.sin(i / 4));
  await T.wait(30);
}
await T.caught();
{
  const s = await p.evaluate(() =>
      dreamt()
        .stops()
        .find(s => /^the band/.test(s.name)),
    ),
    before = await T.now(),
    inner = await p.evaluate(() => {
      const e = dreamt();
      return e.n(e.global('Shell', 'kinds'), 1024);
    }),
    fits = Math.round(s.w / 4),
    ago = 25,
    x = 270 + s.x + 4 * (fits - 1 - ago) + 2;
  await p.mouse.move(x, 60 + s.y + s.h / 2, { steps: 3 });
  await T.caught();
  const last = await p.evaluate(() => {
    const e = dreamt();
    return e.n(e.global('Shell', 'kinds'), 1024);
  });
  await T.shot('wv5');
  await p.mouse.down();
  await p.mouse.up();
  await p.waitForFunction(() => !app.live, null, { timeout: 20000 });
  await T.wait(500);
  const after = await T.now(),
    now = await p.evaluate(() => {
      const e = dreamt();
      return e ? e.n(e.global('Shell', 'kinds'), 1024) : -1;
    });
  await T.shot('wv6');
  tell(
    `in the dream ${inner} things had happened, then ${last}; now it is ${now} again; out here moment ${after.at} of ${after.n}`,
  );
  say(
    after.at < before.n && now < last && now >= last - ago - 3 && now > 0,
    'the dream is back where that thread was woven, because all the world is',
  );
  await p.keyboard.press('Escape');
  await T.idle();
  say((await T.now()).live, 'and Esc, out here, leads to the present');
}
await end();
