// The library as one picture, and the way from one theorem to the next: a dot is pointed at, and pressed; from there it goes on by the names
// beside the text, down to the law, and up again.
import { open, say, tell, end } from './lib.mjs';

const T = await open(),
  { p } = T,
  // the page one is on, the line of the caret, and what stands there from the caret on
  where = () =>
    p.evaluate(() => {
      const e = eyes(),
        at = e.str(e.global('Shell', 'at_')),
        ed = e.p(e.get(e.global('Proofs', 'rooms'), at.slice(5)), 1),
        cur = e.p(ed, e.part('Edit', 'Edit', 'cur')),
        line = [...e.vec(e.p(ed, 1))].map(o => e.str(o))[e.n(cur, 0)];
      return `${at} ${line.slice(e.n(cur, 1)).split(/[ ({:]/)[0]}`;
    }),
  // where the picture lies, and all its dots: [name, page, x, y]
  dots = () =>
    p.evaluate(() => {
      const e = eyes(),
        plan = e.global('Library', 'plan'),
        rows = [...Array(e.m.u32[(e.p(plan, 2) >> 2) + 1]).keys()].map(i => e.str(e.p(e.p(plan, 2), i))),
        list = e.p(plan, 1),
        wide = e.n(plan, 3),
        title = e.stops().find(s => s.name === window.shown),
        W = 680,
        x = title.x,
        y = title.y - 9 - 18 * rows.length;
      return Array.from({ length: e.m.u32[(list >> 2) + 1] }, (_, i) => {
        const d = e.p(list, i),
          [r, c] = [e.n(d, 1), e.n(d, 2)];
        return [e.str(e.p(e.p(d, 0), 0)), rows[r], x + 66 + ((W - 66) / wide) * (c + 0.5), y + 18 * (r + 0.5)];
      });
    });

await T.go('warp#what-is-proved-here');
await T.wait(400);
await T.idle({ still: true });
await p.evaluate(() => {
  window.shown = 'everything_can_be_unwoven';
});
const all = await dots(),
  on = n => all.find(d => d[0] === n);
say(all.length > 380, `${all.length} dots on ${new Set(all.map(d => d[1])).size} rows`);
await T.shot('lb1');
for (const n of ['law_reversible', 'Nat.add_comm', 'gauss']) {
  const d = on(n);
  await p.mouse.move(d[2], d[3], { steps: 3 });
  await T.wait(200);
  const s = (await T.stops()).map(s => s.name);
  say(
    s.includes(n),
    `pointed at ${n} on the page ${d[1]}: ${s.includes(n) ? 'its name stands below' : 'there stands ' + s.slice(0, 6)}`,
  );
}
await T.shot('lb2');
const d = on('everything_can_be_unwoven');
await p.mouse.move(d[2], d[3], { steps: 3 });
await T.wait(200);
await p.mouse.down();
await p.mouse.up();
await T.idle({ still: true });
say((await where()) === 'warp:law everything_can_be_unwoven', `pressed: ${await where()}`);
// down to the law, by the names that stand beside the text; and up to what the light in a picture has to do with it
for (const n of ['step_undone', 'law_reversible', 'meet', 'shine', 'cnot_works']) {
  await T.press(n);
  await T.idle({ still: true });
  const at = await where();
  say(at.endsWith(' ' + n), `on to ${n}: ${at}`);
}
await T.shot('lb3');
await p.goBack();
await T.idle();
say((await p.evaluate(() => location.hash)) === '#warp:law', "and with the browser's own way back to the page before");
tell(`${(await T.now()).n} moments`);
await end();
