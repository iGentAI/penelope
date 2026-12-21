# Notes on the search for a law

Setting: a time-symmetric two-state switch without pure reflection is a perfect matching of the 8 points
(state, side). There are 105 of them, 23 up to rotation, reflection and renaming of the states.

## What has been established (gadget.cpp, exhaustive up to 4 pieces of matter in a box of at most 3 x 3)
Port positions are free. Every reported gadget is re-simulated forwards and backwards from its stored picture;
the three class 7 gadgets were also checked in a separately written simulator.

| class | flip | test | call |
|---|---|---|---|
| 4 | 4 | 4 | 4 |
| 7 | 4 | 4 | 4 |
| 3 | - | - | 1 |
| 6 | 4 | - | 1 |
| 12 (T-rotor) | 4 | - | 1 |
| 10 14 16 18 19 22 | 1 | - | - |
| 8 17 20 21 | 4 | - | - |
| 0 1 2 5 9 11 13 15 | - | - | - |

So exactly two classes, 4 and 7, have all three gadgets within this bound. "-" means none within the bound, not none at all.

## Once more, independently, and further (laws.cpp, and weft/worlds/Laws.weft inside the universe)
A second program, written differently (a board is one word, an explicit stack, box 3 x 3, first port up to symmetry, no limit on the length of a path), confirms every
entry of the table with 95 million steps for all 69 questions; the same search runs in the universe itself in some seconds. With more pieces:

| pieces | steps | longest path | new gadgets | classes with all three |
|---|---|---|---|---|
| up to 4 | 95,171,874 | 16 | as above | 4, 7 |
| up to 5 | 644,033,379 | 26 | flip for 3 and 5 | 4, 7 |
| up to 6 | 4,146,426,539 | 38 | none | 4, 7 |
| up to 7 | 14,639,533,797 | 52 | call for 8 | 4, 7 |

(A gadget that has been found is not looked for again with more pieces.) A first version stopped paths after 40 cells without a reason. With 7 pieces that would have been
too few. No limit is needed: the laws are reversible, so light that came in from outside cannot get into a circle.

## Errors made on the way
* The first version of gadget.cpp did not restore the switch states between attempts at different entry positions.
  It reported a 2-piece TEST and CALL for class 7 that do not work. All output of that version is void.
* atoms.cpp fixes the geometry of CALL (line and column both straight through). Under that extra condition only class
  12 does it in one cell; without it classes 3 and 6 do too. Its TEST searches had a node limit, so its negative
  results with 6 and 8 pieces are not proofs.

## Woven forms and the choice
Lines must continue on their row and columns on their column so that crosspoints can be stacked.

| gadget, straight ports | class 4 | class 7 | status |
|---|---|---|---|
| flip in passing | 4 | 5 | exhaustive to 7 pieces, 4 x 4 |
| call | 5 | 7 | exhaustive to 7 pieces, 4 x 4 |
| test, column pass sets one way and clears the other | 5 | 5 | exhaustive to 7 pieces, 4 x 4 |
| test, column pass always flips, free ports | 6 | 7 | smallest found in 80 s, not proven minimal |
| the same with straight ports, up to 8 pieces | - | - | none found in 80 s, not a proof |

Chosen: **class 7, the vane**. Both laws can carry the computer and class 4 is a little smaller. Class 7 needs 11 kinds of
cell (void, 2 mirrors, 4 directions x 2 states) against 19, and its rule is one sentence. The TEST used is the
7-piece one turned by a quarter, plus two mirrors that send both outcomes to the right: 9 pieces, 4 x 4.

## The microcode: what is and is not established
Test: `node test/micro.mjs 200 300` (random machines over the whole 256 MB, every touched byte and the Cloth row compared).
* 64 instructions woven, 106,166 gates. They agree with the reference interpreter in 12,800 trials.
* Gates that fired at least once in those trials: 67.9 %. The rest (mostly upper address bits) were passed but never fired;
  agreement says nothing about them.
* Sabotage (removing one gate that does fire): noticed 299 times in 300. An earlier version of the test noticed only 80 in 200,
  because it used a narrow range of addresses and counted gates that never fire; it had also hidden a disagreement in JMP
  (a jump below address 0: negative in the interpreter, wrapped to 32 bits here; equal modulo 2^32).
* NOT woven: MUL DIV REM MULHU CLZ CTZ POPC, all float arithmetic and comparisons, NEW TRY THROW COPY FILL32, and what happens
  when a bounds check fails. Unaligned accesses are not supported by the circuit.

## Light through the woven Loom
* Single operations: 390 random operations correct, 114 of 265 controlled gates fired (`test/fabric.mjs 400`). An earlier report of 1,480 and
  696 operations is withdrawn: the test's random generator lost its low bits, almost all bits were 0 and controlled gates hardly ever fired.
  All tests now share `tests/rng.mjs`, which checks itself; runs in which too little happens fail.
* Whole instructions as one unbroken path (`test/pick.mjs`): MOV ADDI JZ LD ST RET, one trial each with two different generators, 12 of 12
  correct, about 3 billion ticks each. Memory and Cloth were still supplied by the test harness.
* Reversal (`test/reverse.mjs 120`): 120 of 120 retraced, 36 to 21,444 vanes out of place at the turning point; only stretches without memory.
  A first version passed vacuously (nothing had changed), a second started some trials in impossible states (inside a branch whose condition
  did not hold) and lost the light.
* A geometry error found by the light: loops closed on a row used by another line. They now close on rows 0 and 8 of a pass, which no line uses.

## The joined world
* Small world (`test/world.mjs`): Loom woven for 6 instructions, 1 KB of memory, all wires; one photon runs a real program with a loop. Memory agrees
  byte for byte with the interpreter after every pick (9 picks checked so far, the first jump included). The Cloth is still simulated.
* Full-size world (`test/full.mjs`): 1,055,768 x 3,002,526 cells, 2^31 bits. Six random bits opened, asked, un-asked, turned over and closed by
  light alone; one of the six held a 1.
* Turning around (`test/turn.mjs`): 12 of 12 in the small world, across up to 587 operations and trips to memory. A first version of `Light.go` undid
  operations the light had turned back from half way; and a first version of the test compared descriptions (state + turned vanes) instead of matter.
* A machine whose law can be run backwards cannot simply stop: a waiting state that is its own successor has itself as its only predecessor, so it
  could never have been reached. HALT therefore weaves a row like any other pick.

## The tree of forks (replaces the square memory with address loops)
* `tree.mjs`: one fork, 108 pieces in 15 x 32 cells, asleep / awake left / awake right; five lanes (A Z U F K) used in both directions and one
  (P) for looking in on the next fork. The first photon wakes the first fork, the n-th the n-th. A bit is a single vane.
* Verified exhaustively by the bare law, cell by cell, forwards and backwards, for squares of 1 to 7 levels and rows of 2, 4, 8 squares:
  454 addresses, all services, 1,277 comparisons of all matter (`test/tree.mjs 7`).
* Memory: 31 levels. The Cloth: 56 levels (28 of a skewed tree along the row of squares, 28 of a square of 2^28 bits), addressed by the pick
  number T (48 bits), hung on the same first fork.
## The complete instruction set
* All 94 instructions are woven, IEEE arithmetic included (`micro.mjs`, `float.mjs`): 447,698 steps of the circuit, of which 446,104 are gates and the others part the ways
  of the light and join them again (`tools/counts.mjs` tells which part has how many); 1,256 bits; memory unit as shared
  subroutines that can be entered from either end. Long instructions take several picks and keep their place in a phase register.
* 37,000 random trials (48,119 picks) agree with the reference interpreter; every pick is also undone from its row of the Cloth alone;
  278 of 300 deliberately removed gates were noticed (`test/micro.mjs 400 300`, before the memory unit; 2,775 trials after it).
* Changes the physics forced on the machine: traps and the collector call used a host table to find their stack; they now have stacks of their
  own, one pick per word written. A guard zone stops runaway recursion. Arithmetic has one NaN.
## The complete world
* 447,712 bands, 1,543,278 crosspoints, 26 wires; Loom 10,232 x 13,784,230 cells; a pixel is 320 x 320 cells.
* One photon runs picks in it, compared with the interpreter including the woven row (`test/world.mjs`); a whole pick was run and retraced
  (`test/short.mjs`). The simulation takes shortcuts around loops and through forks that count every encounter and tick. The strict comparison
  with walking (same start, same bands, everything compared, forwards, backwards, and back and forth) passes for 60 points of one LDI and 30
  points of one ST with 50 bands each way: 18.2 million encounters walked in each direction (`test/short.mjs 60 50 LDI 5`, `30 50 ST 6`).
* What went wrong on the way: a first comparison stopped the two runs at different places and was noted here as evidence before it was read; it
  said WRONG. The strict test then found that light turned exactly at the end of a band was believed to have left it already.
* `memory.mjs`, `photon.mjs` and the tests `memory full turn pick reverse fabric` belonged to the square memory described further up and are gone;
  what they showed is now shown by `test/tree.mjs`, `test/world.mjs` and `test/short.mjs`.
* `test/walk.mjs`: a program in which every one of the 94 instructions occurs (integer, float, loads and stores of all widths, bounds checks, NEW with and without the
  collector being called, SWITCH, CALL/CALLC/RET, TRY/ENDTRY/THROW, SYS, COPY, FILL32, traps for a bad index and for a division by zero, HALT), carried out by one light in
  the complete Loom: 127 picks, 22,914,424,146 encounters, 272,198,241,938,041 ticks, 11.9 minutes. All 256 bits of every row of the Cloth, the registers after every
  instruction and all pages of memory at the end agree with the reference interpreter. Loops are taken by the shortcuts described above, not cell by cell.
## With letters instead of numbers (`formulas.mjs`, `test/formulas.mjs`)
* The gates are run on Boolean functions of the operand bits, kept as reduced ordered decision diagrams. After every pick of an instruction the registers, all
  scratch bits, the bits of memory that were touched and all 256 bits of the row are compared, as functions, with a specification written separately (`SPEC`).
* For 84 instructions everything that lies in memory is a letter (operands, what is overwritten, literals, links, table entries), except for what says where
  something lies: addresses, slot numbers, immediates, the pick number, the length of a row and the number of an element. Those are thrown with dice.
  1,116 cases with up to 736 letters, all right. This holds for all values of the letters; for the places it is a sample.
* The 22 of them that bring a number of eight bits along (ADDI ANDI SHLI SHRI SARI EQI NEI LTI LEI GTI GEI LEA, loads and stores with an offset, NEW) were run
  with each of the 256 (NEW with every size and every tag, not with every pair). Of the longer ones (LDI JMP JZ JNZ TRY SWITCH) there is a sample.
* For 9 more some of the operand is a number. MUL MULHU MULI: times 0 to 60. DIV REM: by -12 to 12, and by 0 for any A. FMUL FDIV: with whole numbers up to
  12 and 7, all signs and mantissas of A, an exponent from the dice. FADD FSUB: exponents from the dice; all signs and mantissas of both if the exponents are
  not more than 8 apart, of the first one otherwise. FSQRT has only the random trials above.
* The specification itself was evaluated for random letters and compared with the reference interpreter: 5,520 times the same (HALT excepted: there the
  interpreter does nothing, and the light weaves a row).
* 300 times a gate that had turned something over was taken out: noticed 299 times; once the diagrams grew beyond the limit, and nothing can be said.
* With other dice FDIV of a fraction without a leading one ran beyond every limit, once in some hundred cases: how far it has to be moved up hangs on its
  highest places, and the lowest were asked first. Now the highest are asked first there. No case has had more than 2.2 million decisions since then.
* 218,870 of the 446,104 gates turned something over in these cases. The others are mostly the ways to addresses and picks that did not occur, and the square root.
* A first count of missed gates (17 of 200) was wrong: gates that had only carried a 0 from memory were counted as having done something.
