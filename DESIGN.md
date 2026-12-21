# PENELOPE — a universe that can be unwoven

> By day she wove at the great loom; by night she unwove it by torchlight. — *Odyssey* 2.104

Internal design document. It is the contract between every part of the project.

It was written in the first hour. Where the machine has become another one since then it has been corrected; the rest is as it was planned.
The tables from which a machine can be built, and which are tested row by row (`tests/rows.mjs`, `tests/later.py`), stand in `book/later.txt`.

## 0. The idea in one paragraph

Penelope is a small universe with a three-sentence law of physics, exactly time-symmetric. In that
universe stands a computer made of mirrors, switches and **one single photon**. The photon weaves:
each instruction it executes (a *pick*) adds one row to the *Cloth*, and the row holds whatever the
instruction overwrote, so nothing is ever forgotten. On that computer runs a complete original
software civilisation: a self-hosting language (**Weft**), a proof assistant (**Warp**), a live
environment, a book, and worlds. The screen you look at *is* a region of the computer's memory
matter: zoom into any pixel and you reach its bits, then the mirrors, then the photon and the law.
Drag time backwards and everything un-happens, because the law runs backwards. Put a flat mirror in
front of the photon and the universe un-computes itself. The top of the tower (Warp) proves theorems
about the bottom of the tower (the law), closing the loop.

The work ships as ONE self-contained HTML file that runs offline. No AI models. No network. No
dependencies. Everything visible is made by us from first principles.

### The two axes
* **Depth**: screen -> pixel -> bits -> mirrors -> law (space), with code / objects / proofs as readings of it.
* **Time**: moment (an input event) -> pick (one instruction) -> tick (photon moves one cell).

### Vocabulary
| word | meaning |
|---|---|
| law | the local rule of the cellular universe |
| tick | one step of the law; the photon moves one cell |
| photon / shuttle | the only moving thing |
| Loom | the processor: a crossbar of *weft lines* (control) over *warp columns* (state bits) |
| pick | one machine instruction |
| Cloth | the history tape: one row per pick (what was overwritten, where we were) |
| moment | everything between one input event and the machine waiting again |
| weave / unweave | run forwards / run backwards (also: explain a value by its causes) |
| Weft | the programming language |
| Warp | the logic / proof language |

## 1. The Machine (architectural level)

64-bit words, little endian, byte addressed. Memory `M` = 2^28 bytes (256 MB). No register file: a
frame-slot machine. Architectural registers: `PC` (byte address, 4-aligned), `FP` (byte address,
8-aligned), `T` (pick counter). `S[i]` means `M64[FP + 8*i]`.

Pointers to heap objects are 64-bit words `0x7EED_0000_aaaa_aaaa`: the top 16 bits are MAGIC=0x7EED,
the low 32 bits the byte address. Every memory instruction uses only the low 32 bits of an address
operand (and wraps mod 2^32; addresses >= 2^28 trap). Ints are full 64-bit, floats are IEEE f64,
booleans 0/1, nullary constructors small ints. Nothing is boxed.

Object header (one word, at the pointer's address; fields follow):
`tag: bits 0-7 | kind: bits 8-15 | gc/aux: bits 16-31 | len: bits 32-63`.
kind 0 = words that may be pointers (len in words); kind 1 = raw bytes (len in BYTES, payload padded
to 8); kind 2 = raw words (len in words, never scanned).

### Instruction encoding
32-bit word: `op = bits 0-7, d = 8-15, a = 16-23, b = 24-31`. `sb` = sign-extended b,
`imm16` = bits 16-31 sign-extended, `imm24` = bits 8-31 sign-extended. Some take literal words after.
`next` = address of the following instruction (after literals).

| op | name | effect |
|---|---|---|
| 00 | HALT | stop: the machine waits for an event. PC stays on the HALT |
| 01 | MOV d,a | S[d]=S[a] |
| 02 | LDI d,imm16 | S[d]=imm16 |
| 03 | LDW d; lit32 | S[d]=sign-extended lit32 |
| 04 | LDC d; lo32; hi32 | S[d]=64-bit literal |
| 05 | LEA d,b | S[d]=FP+8*b (address of slot b) |
| 10 | ADD | S[d]=S[a]+S[b] (mod 2^64) |
| 11 | SUB | |
| 12 | MUL | low 64 bits |
| 13 | DIV | signed, truncating; b=0 -> trap 2; min/-1 = min |
| 14 | REM | signed remainder, sign of a; b=0 -> trap 2; min%-1 = 0 |
| 15 16 17 | AND OR XOR | |
| 18 19 1A | SHL SHR SAR | shift count = S[b] & 63 |
| 1B | MULHU | high 64 bits of unsigned product |
| 1C 1D 1E 1F 20 | EQ NE LT LE LTU | 0/1; LT LE signed |
| 28 | ADDI d,a,sb | |
| 29 2A | MULI ANDI | with sb |
| 2B 2C 2D | SHLI SHRI SARI | count b & 63 |
| 2E 2F 30 31 32 33 | EQI NEI LTI LEI GTI GEI | compare S[a] with sb, signed |
| 38 39 3A | NEG NOT ISZ | 0-x, ~x, x==0 |
| 3B 3C 3D | CLZ CTZ POPC | CLZ(0)=CTZ(0)=64, POPC(0)=0 |
| 40 41 42 43 | FADD FSUB FMUL FDIV | IEEE f64 round to nearest even |
| 44 45 46 | FEQ FLT FLE | 0/1 |
| 47 48 | FMIN FMAX | S[d] = (a<b)?a:b ; (a>b)?a:b as f64 compares (plain select, not WASM min) |
| 50 51 52 | FNEG FABS FSQRT | |
| 53 54 55 56 | FFLOOR FCEIL FTRUNC FNEAR | |
| 57 58 | I2F F2I | F2I truncates, saturating, NaN->0 |
| 60 | LD8 d,[a+b] | zero-extended byte, b unsigned |
| 61 | LD16 d,[a+2b] | zero-extended |
| 62 63 | LD32 LD32S d,[a+4b] | zero / sign extended |
| 64 | LD d,[a+8b] | |
| 65 66 67 68 | ST8 ST16 ST32 ST | [a+scale*b] = S[d] (low bits) |
| 69 6A 6B | LDX8 LDX32 LDX | d = [S[a] + scale*S[b]] scale 1,4,8 |
| 6C 6D 6E | STX8 STX32 STX | [S[a] + scale*S[b]] = S[d] |
| 70 | AGET d,a,b | i=S[b]; if u64 i >= len(a) trap 1; S[d]=M64[a+8+8i] |
| 71 | ASET d,a,b | a[b] = S[d], same check |
| 72 73 | BGET BSET | byte arrays: M8[a+8+i], check against len |
| 74 | LEN d,a | S[d] = len field of header |
| 75 | TAG d,a | S[d] = (S[a]>>>48==0x7EED) ? M8[a] : S[a] |
| 76 | NEW d,tag=a,n=b | p=M64[HP]; q=p+8*(n+1); if q>M64[HL]: call for help (see below) at VEC_GC and re-execute; else M64[HP]=q; M64[p]=header(tag,0,n); S[d]=MAGIC\|p. Fields are not cleared |
| 80 | JMP imm24 | PC = next + 4*imm24 |
| 81 82 | JZ JNZ d,imm16 | if S[d]==0 / !=0: PC = next + 4*imm16 |
| 87 | SWITCH d,n=u16 | n offset words follow; if u64 S[d] < n: PC = tableEnd + 4*off[S[d]] else PC = tableEnd |
| 88 | CALL d=k; target32 | M64[FP+8k] = next \| (k<<32); FP += 8k; PC = target |
| 89 | CALLC d=k,a | target = low 32 bits of M64[S[a]+8] (field 0 of closure), otherwise like CALL; the caller has put the closure into slot k+1 |
| 8A | RET a | link=M64[FP]; v=S[a]; M64[FP]=v; k=link>>32; FP -= 8k; PC=low32(link). So the result lands in the caller's slot k |
| 8B | TRY d,imm16 | S[d]=M64[HANDLER]; S[d+1]=FP \| ((next+4*imm16)<<32); M64[HANDLER]=address of S[d] |
| 8C | ENDTRY d | M64[HANDLER]=S[d] |
| 8D | THROW a | h=M64[HANDLER]; v=S[a]; w=M64[h+8]; M64[HANDLER]=M64[h]; FP=low32(w); M64[h]=v (so the value lands in slot d of the TRY); PC=w>>32 |
| 90 | SYS d,a,b | debugging hook for the host. Architecturally a no-op (all real output goes through memory) |
| 91 | COPY d,a,b | memmove(S[d], S[a], S[b] bytes) |
| 92 | FILL32 d,a,b | store low 32 bits of S[a] at S[b] consecutive 32-bit cells from S[d] |

**Picks.** Every instruction costs 1 pick except: NEW 3, TRY 3, THROW 2, COPY `1+(n>>3)` (n = bytes),
FILL32 `1+(n>>1)` (n = cells). A NEW that has to call VEC_GC costs 2, an instruction that traps 3. Multi-pick
instructions are phases of one instruction (hidden phase register PH, normally 0; PC stays put until
the last phase): each phase overwrites at most one 64-bit word. NEW phases: HP, header, S[d]. TRY
phases: S[d], S[d+1], HANDLER. THROW phases: HANDLER, M64[h]. COPY copies 8 bytes per phase (forward if
dst<=src, else from the end backwards), last phase the remaining n&7 bytes.
**Calls for help.** Traps and the collector have stacks of their own, for one light cannot look into a table
to find out where the frame of whoever is at work ends. A trap writes (code, pc) to 0x02F80010 and 0x02F80018, a
NEW without room the number of bytes to 0x02FC0010; then link and distance go to the beginning of that stack,
FP goes there, and PC to VEC_TRAP or VEC_GC. No frame may begin in 0x02F00000 .. 0x02F0FFFF: a CALL that would
go there traps (code 3: the stack is full). `gcslot`, the byte at (function entry - 1), was meant for this at
first; it is still in the header of every function (section 3).
*Architectural granularity*: the interpreter and the JIT stop only at instruction boundaries
(T advances by the whole cost); phases are visible only when looking inside an instruction at the Loom.
Addresses >= 2^28 are outside the universe: programs must not produce them (the host stops the machine).
LEA exists for one purpose: the garbage collector finding the top of the stack. Its result may be used to
read the frames of callers (always flushed), never to alias slots of the function that executes it.

**Calling convention.** In the callee: slot 0 = return link (later the result), slot 1 = environment (the
closure object, for calls through CALLC; unused in direct calls), arguments from slot 2 on. A closure is a
heap object with tag 250 whose field 0 is the *function word* `functionId<<32 | entryAddress`, followed by
captured values.

**The Cloth.** Pick number T appends one row of 256 bits = 8 pixels:
`oldPC, oldFP, IR (the instruction word), oldPH, addr (address of the overwritten word, 0 if none),
woven marker, oldValue lo, oldValue hi` (32 bits each). Undoing a pick is: read the row, put the old
value back, restore PC, FP and PH, erase the row. The Cloth is a stack; unweaving pops it.

### Memory map
| address | rows of the plane | use |
|---|---|---|
| 0x00000000 | 0-3 | system page: vectors, HP, HL, mailbox, device registers |
| 0x00010000 | 4-767 | code (12 MB) |
| 0x00C00000 | 768-1023 | inbox (4 MB) for long text payloads of events |
| 0x01000000 | 1024-2559 | screens: x 0..2047 front buffer, x 2048..4095 back buffer / caches |
| 0x02800000 | 2560-3071 | static data (first 2 MB) and stack (6 MB, grows up) |
| 0x03000000 | 3072-16383 | heap (208 MB) |

System page: `0x40 VEC_EVENT, 0x48 VEC_GC, 0x50 VEC_TRAP, 0x80 HP, 0x88 HL, 0x90 HANDLER,
0x100 event type, 0x108.. event args (8 words), 0x148 text length (text in inbox), 0x200 screen W,
0x208 screen H, 0x210 scale*256`.

### The plane: memory as a picture
Every 32-bit cell of memory is a pixel (little endian R,G,B,A bytes). `P = addr>>2`;
`px = P & 4095`, `py = (P>>12) & 4095`, `bank = P>>24` (0..3). Banks of 4096x4096 pixels are laid
2x2: bank 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right. **The screen is simply the part of
the memory plane where the software draws**; stride is 4096 pixels = 16 KB. Each pixel is a square of
matter containing 8 columns x 4 rows of bit cells: row = channel (R,G,B,A), column = bit 7..0.

## 2. Physics
See `loom/law.mjs` (the rule itself), `loom/NOTES.md` (how it was found and what has been tested) and the chapter `book/law.txt`.
Requirements: 2D square grid; each cell holds static
matter; one photon moves one cell per tick; the scattering rule of every kind of matter is
time-symmetric: reversing the photon's direction retraces history exactly.

## 3. Software
Every function in code memory is preceded by a 2-word header: at entry-8 the function id (index in the
host's table of translated functions), at entry-4: `sizeInWords:24 | gcslot:8` (gcslot = first slot
above everything the function uses; nothing depends on it any more, see section 1).

Weft sources live in `weft/`. The only compiler is written in Weft (`weft/compiler/`). `seed/stage0.mjs`
is a small dynamic Weft->JavaScript translator used once to run the compiler on itself. The image is
*grown*: source files are fed to the running universe as events; it compiles them into itself; the
shipped image is a snapshot of that history, and can be re-derived from the seed.
