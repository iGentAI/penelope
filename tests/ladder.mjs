// The ladder and its answers must say the same: every rung has an answer, with the same statement. (That the answers are right is
// for the kernel to say, when the library is read.)
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL(`../warp/${f}.warp`, import.meta.url), 'utf8'),
  all = (s, w) =>
    new Map(
      [
        ...s.matchAll(
          new RegExp(`^theorem ${w}_(\\d+)([^]*?):= by\\n([^]*?)(?=\\n\\n|\\n(?:theorem|def|inductive|--) |$)`, 'gm'),
        ),
      ].map(m => [+m[1], { says: m[2].replace(/\s+/g, ' ').trim(), proof: m[3].trim() }]),
    );
const rungs = all(read('ladder'), 'rung'),
  answers = all(read('answers'), 'answer');
let bad = 0;
const no = s => {
  console.log('WRONG', s);
  bad++;
};
if (rungs.size !== 24 || answers.size !== 24) no(`${rungs.size} rungs, ${answers.size} answers`);
for (const [n, r] of rungs) {
  const a = answers.get(n);
  if (!a) no(`rung ${n} has no answer`);
  else if (a.says !== r.says) no(`rung ${n} says\n  ${r.says}\nbut its answer\n  ${a.says}`);
  if (r.proof !== 'sorry') no(`rung ${n} is already proved`);
  if (a && /sorry/.test(a.proof)) no(`answer ${n} is none`);
}
if (!bad) console.log(`ok    ${rungs.size} rungs, each with an answer to the same question`);
process.exit(bad ? 1 : 0);
