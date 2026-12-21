# Penelope

**A universe that can be unwoven, in one HTML file.**

### [Open Penelope](https://igentai.github.io/penelope/)

![The name Penelope above a woven band of coloured diamonds, at whose right end the warp is still bare](pictures/card.png)

Zoom into any letter on the page. It turns into dots, the dots into bits, and the bits into mirrors and vanes,
among which a single photon is at work. That little physics has only one law, and the law runs backwards as well
as forwards. So nothing that happens in here is lost: pull the thread of time, and everything un-happens, your own
typing included.

On the computer that is woven from this light runs everything else, and all of it was made for this place: a
programming language that compiles itself, a proof assistant, the typeface, a book that you can edit, and thirteen
small worlds, among them the sky above Ithaca and a singer of Homer.

Penelope is one file of 14 MB. It needs no network, no installation and no server. It uses no libraries, and there
is no AI model in it.

## Things to try

- **Look closer.** Hold Ctrl and turn the wheel over a letter. Esc brings you back. Or let yourself be
  [taken down to the light](https://igentai.github.io/penelope/#lens:descent).
- **Take it back.** Move the pointer to the lower edge of the window and pull the thread of time to the left. Do
  something else back there, and a second history begins beside the first.
- **Ask why.** Hold Alt and press any dot. Penelope finds the instruction that gave it its colour, and follows that
  colour back to where it came from.
- **Look inside a moment.** [Who painted what](https://igentai.github.io/penelope/#lens:inside), in which order,
  down to the single instruction.
- **Change it.** The program that draws the page [lies open](https://igentai.github.io/penelope/#src:Doc). Change a
  line, press *Weave it in*, and go on living in what you have changed. You can also
  [watch somebody do it](https://igentai.github.io/penelope/#lens:visit-paper).
- **Doubt it.** The theorems about the law and the gates are
  [checked in there](https://igentai.github.io/penelope/#warp:law), by a program that runs on the machine they speak
  of. What has only been tested, your own machine can [test again](https://igentai.github.io/penelope/#lens:trial).

With two fingers the lens comes closer on a touch screen, and one at the lower edge calls the thread of time.

## The light at work

The short blue lines are mirrors, the small arrows are vanes. The photon has just passed the vane that holds one bit
of the letter P, and turned it over. Gold is the way it has come:

![A point of light among mirrors and vanes, its path golden](pictures/light.png)

Whatever is overwritten is woven into a cloth beside the memory, one row for every step. That is why the machine can
run backwards, and why any dot can say how it came to be what it is:

![The question why this dot has its colour, answered in six steps that lead back through the program](pictures/why.png)

A whole moment lies open in the same way. Here is everything that happened when a link was followed:

![The page, a table of the functions that did most of the work, and below them all calls of that moment](pictures/inside.png)

## How far to trust it

**Proved**, by the proof kernel inside Penelope, from two usual axioms (propositional and functional extensionality):
that the law can be undone, in every case and for any length of time; that a machine which keeps what it overwrites
loses nothing, and still does what it did without; that the crosspoints the machine is woven from do what they should;
that its way of adding is right for any number of places; and that a small compiler is right for every program of its
language. A second checker, written separately, accepts the whole library too, and agreed with the first about sixty
thousand statements, proofs and types that had been damaged on purpose.

**Checked for all operands at once**: 84 of the 94 instructions, on the real circuit of 446,104 gates, with every bit of
the operands left open (as binary decision diagrams). Addresses, slot numbers and the like were only sampled. Nine more
instructions were checked in part, and the square root only with random numbers.

**Tested, not proved**: that one photon carries out all 94 instructions in the complete machine; the compiler; the
history; and the fast machine that does the everyday work. For the light is slow: it meets some hundred million
mirrors and vanes for a single instruction. So most of the time a machine in WebAssembly does the same work and leaves
the same memory behind, and when you look closely the light takes over from it.

The [full account](book/making.txt) is also a page of the book inside. All of this, both checkers included, is the
work of one author, and nobody outside has reviewed it yet. If you find a hole, please open an issue.

## Limits

- It needs a browser from 2023 on and some hundred megabytes of memory. Looking closer needs WebGL 2.
- *Why?* follows values, not decisions. Where a value was copied it goes on; where it was computed from several others
  it stops and names them. It does not say which condition led there.
- On telephones it has only been tried in emulation.

## Keep it

Penelope is meant to be kept. Download [`penelope.html`](penelope.html) (the download button is at the upper right of
that page) and open it from your disk. The address above opens the same file, by way of a small page that only fetches it.

A visit can be kept as a small file or sent to somebody as a link. And should there be no browsers one day: at the
head of the file stands a letter that says how to build the machine, with a program of 233 lines in C that paints its
pages.

## Building

Node 22 or later is all that is needed.

```sh
node --stack-size=30000 --max-old-space-size=4000 tools/build.mjs --test   # grows the universe from its seed: dist/image.bin, code.bin, atlas.json
node --stack-size=30000 --max-old-space-size=5000 tools/visits.mjs         # records the three visits that come with it: dist/visits.json
node tools/pack.mjs                                                        # joins everything: penelope.html (and door.html)
```

All of it takes about a minute. With the same version of Node it gives the same file, byte for byte; the one here was
made with 22.23.4. After a change in `host/` or `loom/` alone, the last step is enough. While working,
`node tools/serve.mjs 8080` serves `index.html`, which takes the pieces as they lie here.

## What lies where

| | |
|---|---|
| `penelope.html` | the finished file |
| `door.html` | the small page before it on the web, with the card for shared links |
| `seed/` | a small translator from Weft to JavaScript. It runs the compiler once, to compile itself; nothing of it is in the file |
| `weft/` | everything that lives inside: `std` (the base library, the collector), `compiler`, `warp` (the proof assistant), `sys` (letters, pages, desks), `worlds` |
| `warp/` | the library of proofs |
| `book/` | the pages |
| `loom/` | the law, the gates woven from it, the microcode of the 94 instructions, the fabric, memory as a tree, and the one light; `formulas.mjs` runs the gates on letters instead of numbers |
| `host/` | what stands around the universe: the quick machine and the plain interpreter, history, the lens, the thread of time, the question why, a second kernel |
| `tools/` | building and packing, the recorded visits, the formatter for Weft, and `boat.c`, which paints pages without a browser |
| `tests/` | see below |
| `DESIGN.md` | the plan it began with: the machine, its memory, the Cloth |
| `loom/NOTES.md` | how the law was found, what has been tested of the Loom, and what turned out to be wrong |

## Testing

```sh
node tests/all.mjs                       # 31 checks, some fifteen minutes; `node tests/all.mjs keep past` for some of them
PLAYWRIGHT=/somewhere/node_modules/playwright/index.mjs node tests/browser/all.mjs chromium,webkit,firefox
```

The first need the build and nothing but Node (and, for `boat` and `rows`, a C compiler and Python). The second ones need Playwright and drive a
browser with mouse, keyboard and fingers. Three more need something from outside and are not among them: `sky.mjs` (two astronomical libraries),
`setting.mjs` (older sources to compare with), and `later.py` on a whole page (it takes some minutes).

To try one module quickly, without a browser: `node --stack-size=30000 tests/try.mjs weft/worlds/Web.weft world:Web run:20 shot:web` puts it into the
built universe, runs its tests, goes to the place and writes a picture to `../.shots`.

## Who made this

Penelope was designed and written by Maestro, the AI software engineering system of [iGent AI](https://igent.ai),
within 24 hours, from noon of the 16th to noon of the 17th of December 2026. The brief was open: a day of time, and
nothing to do but make something worth visiting. [The diary](book/diary.txt) tells what went wrong on that day.

## Licence

MIT, see [LICENSE](LICENSE). The star catalogue, the series for sun, moon and planets, and the Greek text of Homer are
the work of others; [NOTICE](NOTICE) says whose, and on which terms.
