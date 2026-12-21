// Somebody goes through the twelve axes and the night, with mouse and keyboard, and with nothing else.
//   node tests/browser/axes.mjs [browser] [address] [first axe; 13: all are opened from outside, and only the end is played]
import { open, say, tell, end, rest } from './lib.mjs';

const T = await open(),
  { p } = T,
  first = Number(rest[0] || 1);
const num = n => p.evaluate(n => Number(app.cosmos.m.i64[eyes().cell('Axes', n) >> 3]), n),
  isOpen = i => p.evaluate(i => app.cosmos.m.u32[(eyes().global('Axes', 'open_') + 8 + 8 * i) >> 2] !== 0, i - 1),
  here = i => T.go(`world:Axes#${i}`).then(() => T.wait(250)),
  all = () => p.keyboard.press('Control+a');

// where things lie in the hall, reckoned as the hall reckons it
const lay = (W, H) => {
  const within = (v, a, b) => Math.max(a, Math.min(b, v)),
    side = Math.min(268, 0.38 * W),
    w = W - side - 32,
    top = 58 + Math.round(Math.min((H - 46) * 0.3, w * 0.2)) + 6,
    x = side + 16,
    y = top + 14,
    h = H - top - 80,
    board = Math.round(within(Math.min((w - 60) / 9, (h - 70) / 7), 24, 64)),
    knot = Math.floor(within(Math.min((w - 90) / 29, (h - 40) / 17), 13, 27)),
    cloth = Math.round(x + (w - 29 * knot - 50) / 2),
    sky = within(h - 46, 170, 620),
    door = within(h - 30, 170, 420);
  return {
    cell: (i, j) => [Math.round(x + (w - 9 * board) / 2) + board * (i + 0.5), y + 6 + board * (j + 0.5)],
    shaft: (i, k) => [cloth + 12 * knot + 50 + knot * (i + 0.5), y + knot * (3 - k + 0.5)],
    treadle: (t, j) => [cloth + 24 * knot + 56 + knot * (t + 0.5), y + 4 * knot + 6 + knot * (j + 0.5)],
    pole: [x + w / 2, y + sky / 2 - (sky / 4 / Math.tan((21 * Math.PI) / 180)) * 0.04136],
    bar: [x + w / 2, y + door - (92 * door) / 200],
  };
};
const G = lay(1280, 800);

const axes = [
  async () => {
    // a word in the fourth part of the dots
    await T.press('Give me a hint');
    await p.mouse.move(774, 420);
    await p.keyboard.down('Control');
    for (let i = 0; i < 14; i++) {
      await p.mouse.wheel(0, -90);
      await T.wait(40);
    }
    await p.keyboard.up('Control');
    await T.wait(600);
    await T.shot('ax1');
    tell(`looked closer, ${(await p.evaluate(() => app.lens.cam.s)).toFixed(1)} times`);
    await p.keyboard.press('Escape');
    await T.home();
    await T.click(730, 588);
    await T.type('olive');
    await T.key('Enter');
    await T.wait(500);
  },
  async () => {
    // guess; see; take it back; know
    const { at } = await T.now();
    await T.type('5');
    await p.keyboard.press('Enter');
    await T.wait(1300);
    await T.idle();
    const n = await num('shown');
    await T.pull(at);
    await T.shot('ax2');
    const back = await T.now();
    await p.mouse.move(700, 420);
    await T.click(700, 662);
    await all();
    await T.type(String(n));
    await T.key('Enter');
    await T.wait(400);
    tell(`it was ${n}; pulled back to moment ${back.at}, before ${at}; threads ${(await T.now()).threads}`);
  },
  async () => {
    // ask the stain
    await p.keyboard.down('Alt');
    await p.mouse.click(752, 480);
    await p.keyboard.up('Alt');
    await p
      .waitForFunction(
        () => app.why.stack[0] && app.why.stack[0].trail && app.why.stack[0].trail.some(s => s.end),
        null,
        { timeout: 60000 },
      )
      .catch(() => say(false, 'no answer to why'));
    await T.wait(300);
    await T.shot('ax3');
    const w = await p.evaluate(() => {
        const E = app.why.stack[0];
        return {
          ms: E.ms,
          names: [...(E.trail || []).map(s => s.at && s.at.name), ...E.frames.map(f => f.at && f.at.name)],
        };
      }),
      who = ['antinoos', 'eurymachos', 'amphinomos', 'leodes', 'ktesippos', 'agelaos', 'eurynomos', 'peisandros'].find(
        n => w.names.includes('Axes.' + n),
      );
    tell(`why: ${w.names.join(' < ').slice(0, 260)}; it was ${who} (${w.ms.toFixed(0)} ms)`);
    await p.keyboard.press('Escape');
    await T.idle();
    if (who) await T.press(who[0].toUpperCase() + who.slice(1));
  },
  async () => {
    // four vanes, each turned where it stands
    for (const n of [64, 32, 8, 4]) {
      await T.press(`the bit for ${n}, it is not set`);
      await T.wait(300);
      await T.arrived();
      await T.wait(300);
      await p.mouse.move(640, 400);
      await p.mouse.down();
      await p.mouse.up();
      await T.idle();
      if (n === 64) await T.shot('ax4');
      await p.keyboard.press('Escape');
      await T.home();
    }
    await T.wait(300);
  },
  async () => {
    // another mind for Iros
    await T.press('Knock');
    await T.press('Go to him');
    await T.wait(400);
    const q = await p.evaluate(() => eyes().word('Workshop', 'Iros', 'let friends', 'Antinoos'));
    await T.click(q.x, q.y);
    await T.wait(700);
    await p.mouse.dblclick(q.x, q.y);
    await T.idle();
    await T.type('a stranger');
    await T.shot('ax5');
    await p.keyboard.press('Control+Enter');
    await T.idle({ timeout: 120000 });
    await T.wait(1500);
    await T.idle();
    await here(5);
    await T.press('Knock');
    await T.wait(300);
    for (let i = first; i < 5; i++) say(await isOpen(i), `axe ${i} has stayed open, although the hall was woven anew`);
  },
  async () => {
    // a proof
    await T.wait(500);
    await T.click(700, 440);
    await all();
    await T.type('cases bow stranger h with');
    await p.keyboard.press('Enter');
    await T.type('| inl e => exact e');
    await p.keyboard.press('Enter');
    await T.type('| inr g => sorry');
    await T.wait(900);
    await T.idle();
    say(!(await isOpen(6)), 'a proof with a sorry in it does not count');
    await T.shot('ax6');
    for (let i = 0; i < 5; i++) await p.keyboard.press('Backspace');
    await T.type('exact absurd k (bread stranger g)');
    await T.wait(900);
    await T.idle();
  },
  async () => {
    // five mirrors; at first two of them, and that is not enough
    const put = async (i, j, n) => {
      for (let k = 0; k < n; k++) await T.click(...G.cell(i, j));
    };
    await put(1, 0, 1);
    await put(7, 0, 1);
    await T.press('Send the light');
    await T.wait(3500);
    await T.idle();
    await put(7, 0, 1);
    await put(7, 5, 1);
    await put(8, 2, 2);
    await put(8, 4, 2);
    await T.press('Send the light');
    await T.wait(3000);
    await T.shot('ax7');
    await p
      .waitForFunction(() => app.cosmos.m.u32[(eyes().global('Axes', 'open_') + 56) >> 2] !== 0, null, {
        timeout: 15000,
      })
      .catch(() => {});
    await T.wait(300);
  },
  async () => {
    // threading and treadling
    for (const [i, c] of [...'123412143214'].entries()) await T.click(...G.shaft(i, c - 1));
    for (const [j, c] of [...'123432123432'].entries()) await T.click(...G.treadle(c - 1, j));
    await T.wait(200);
    await T.shot('ax8');
  },
  async () => {
    // the line that limps: a wrong one is accused first, then the right one is heard, and named
    const row = i => 312 + 62 * i;
    await T.click(1090, row(((await num('forged')) + 1) % 7));
    const f = await num('forged');
    await T.click(1010, row(f));
    await T.wait(1500);
    await T.shot('ax9');
    await here(9);
    await T.click(1090, row(f));
    await T.wait(200);
  },
  async () => {
    // what stands still
    await T.click(900, 420);
    const s = await T.find('Let the night pass'),
      push = async () => {
        await p.mouse.down();
        await T.wait(60);
        await p.mouse.up();
      };
    await p.mouse.move(s.x + 20, s.y + 12, { steps: 3 });
    await push();
    await T.wait(5000);
    await T.shot('ax10');
    await push();
    await T.wait(600);
    await T.click(...G.pole);
    await T.wait(200);
  },
  async () => {
    // somebody in a dream presses the bar
    await T.press('the bar');
    await T.fallAsleep();
    await T.dreamClick(500, 300);
    await p.keyboard.press('Control+k');
    await T.wait(800);
    await T.caught();
    await p.keyboard.type('twelve axes', { delay: 120 });
    await T.wait(1500);
    await T.caught();
    await p.keyboard.press('Enter');
    await T.wait(1500);
    await T.caught();
    const eleventh = await p.evaluate(() =>
      dreamt()
        .stops()
        .find(s => s.name.startsWith('axe 11')),
    );
    if (say(!!eleventh, 'in the dream one stands before the axes, too')) {
      await T.dreamClick(eleventh.x + eleventh.w / 2, eleventh.y + eleventh.h / 2);
      await T.wait(1000);
      await T.caught();
      await T.dreamPress('the bar');
      await T.wait(1000);
    }
    await T.shot('ax11');
    await p.keyboard.press('Escape');
    await here(11);
    await T.wait(500);
    say(await isOpen(11), 'and somebody up here has it open');
    await T.go('world:Dream');
    await T.wait(500);
    await T.press('the gate of ivory: let it go');
  },
  async () => {
    // a text that says itself; at first a number, which is no art
    await T.click(700, 330);
    await all();
    await T.type('42');
    await T.key('Control+Enter');
    say(!(await isOpen(12)), 'a number that says itself does not count');
    await all();
    const t = '; let q = Str.of_char(34); Str.concat([Str.sub(s, 0, 8), q, s, q, Str.from(s, 8)])';
    await T.type(`let s = "let s = ${t}"${t}`);
    await T.key('Control+Enter');
    await T.wait(300);
    await T.shot('ax12');
  },
];

if (first < 2) {
  await T.go('home');
  await p.mouse.move(640, 400);
  for (let i = 0; i < 20 && !(await T.stops()).some(s => s.name === 'into the hall'); i++) {
    await p.mouse.wheel(0, 100);
    await T.wait(200);
  }
  await T.idle();
  await T.press('into the hall');
  say((await p.evaluate(() => location.hash)) === '#world:Axes', 'from the first page into the hall');
} else await T.go('world:Axes');
for (let i = first; i <= 12; i++) {
  await here(i);
  await axes[i - 1]();
  say(await isOpen(i), `axe ${i} is open`);
}
// or somebody opens them from outside: every axe is a word in memory
if (first > 1) {
  await p.evaluate(() => {
    const m = app.cosmos.m,
      a = eyes().global('Axes', 'open_');
    for (let i = 0; i < 12; i++) if (!m.u32[(a + 8 + 8 * i) >> 2]) app.push({ k: 40, a: [a + 8 + 8 * i, 0] });
    app.push({ k: 16, a: [1280, 800, 256] });
  });
  await T.idle();
}

// ---- the shot, and the night
await T.go('world:Axes');
await T.press('Let it fly');
await T.wait(1900);
await T.shot('ni1');
await T.wait(3000);
await T.press('Go on');
await T.wait(1500);
await T.press('Go on');
await T.wait(500);
await T.press('“You are very kind.”');
await T.wait(600);
await T.shot('ni2');
const k = await p.evaluate(() => app.cosmos.cur.events.findIndex(e => e.flag === 'she asks for the bed'));
say(k > 0, `a flag stands at moment ${k + 1}`);
const flag = await p.evaluate(k => {
  const r = app.hud.ribbon();
  return [r.x + ((k + 1) / r.span) * r.w + 3, r.bar + 12];
}, k);
await p.mouse.click(...flag);
await T.wait(700);
let s = await T.now();
say(!s.live && s.at === k + 1, 'the flag leads back to where she asked');
await p.mouse.move(640, 300);
await T.wait(300);
await T.press(/moved my bed/);
await T.wait(400);
say((await T.now()).threads > 1, 'a new thread has begun there');
await T.type('a tree');
await T.key('Enter');
await T.type('an olive');
await p.keyboard.press('Enter');
await T.wait(4000);
await T.shot('ni3');
await T.press('Go on');
// (it takes them some nine seconds of their own time to come to rest)
const sky = i => p.evaluate(i => eyes().f(eyes().global('Night', 'night'), i), i);
for (let i = 0; i < 100 && (await sky(2)) > 0; i++) await T.wait(250);
const h1 = await sky(1);
await T.wait(1500);
const h2 = await sky(1);
say(h2 === h1, `the stars stand still: ${h1.toFixed(4)}, a moment later ${h2.toFixed(4)}`);
await T.press('Go on');
await T.wait(1500);
await T.shot('ni4');
await T.press('Let it dawn');
await T.wait(21000);
await T.shot('ni5');
await T.press('To the first page');
await T.wait(600);
say((await p.evaluate(() => location.hash)) === '#home', 'and home again');
s = await T.now();
tell(`${s.n} moments, ${s.threads} threads`);
await end();
