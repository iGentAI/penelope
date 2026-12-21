#!/usr/bin/env python3
"""Is the page "For those who come later" right, and is it enough?

This program knows nothing about the machine but what stands on that page. It reads the tables of instructions, makes a function out of
every row, takes the memory out of the HTML file as the page says, lets the first moment happen and writes down the picture (PPM).
    python3 tests/later.py penelope.html 1000 700 > page.ppm
"""
import base64, math, re, struct, sys, time, zlib, os

here = os.path.dirname(os.path.abspath(__file__)); page = open(os.path.join(here, '../book/later.txt'), encoding='utf8').read()
cases = sys.argv[2] if sys.argv[1] == '--rows' else None; file, across, down = (None, 0, 0) if cases else (sys.argv[1], int(sys.argv[2]), int(sys.argv[3])); places = sys.argv[4:]

# ---- the rows of the tables: `code` | NAME | `what it does`
rows = [(int(c, 16), name, what) for c, name, what in re.findall(r'`([0-9A-F]{2})` \| ([A-Z0-9]+) \| `([^`]+)`', page)]
table = {c: (name, what) for c, name, what in rows}; assert len(table) == len(rows), 'a code stands there twice'
said = {'ninety-four': 94}[re.search(r'with (\S+) instructions', page).group(1)]; assert len(rows) == said, f'{len(rows)} rows, but {said} instructions are promised'

# ---- the memory, as it is described under "What lies in the file"
M = bytearray(2 ** 28)
if file:
    text = open(file, encoding='utf8').read(); at = text.rindex('id="image">') + len('id="image">'); raw = zlib.decompress(base64.b64decode(text[at:text.index('<', at)]), -15)
    word = lambda i: struct.unpack_from('<I', raw, 4 * i)[0]; pages = word(0); start = 4 * (3 + pages + 1)
    for k in range(pages): p = word(3 + k); M[4096 * p:4096 * p + 4096] = raw[start + 4096 * k:start + 4096 * k + 4096]
view = memoryview(M); m1, m2, m4, m8, s8, real8 = view, view.cast('H'), view.cast('I'), view.cast('Q'), view.cast('q'), view.cast('d')

# ---- the words of the page
LOW, TOP, ALL = 0xFFFFFFFF, 1 << 63, (1 << 64) - 1; signed = lambda x: ((x & ALL) ^ TOP) - TOP; u = lambda x: x & ALL; s4 = lambda x: ((x & LOW) ^ 0x80000000) - 0x80000000
class Fraction_(float): pass
packed = struct.Struct('<q'); double = struct.Struct('<d'); r = lambda x: double.unpack(packed.pack(signed(x)))[0]
both = lambda x, y: signed(x & y); either = lambda x, y: signed(x | y); one = lambda x, y: signed(x ^ y); left = lambda x, k: signed(x << (k % 64)); right = lambda x, k: u(x) >> (k % 64); sright = lambda x, k: x >> (k % 64)
high = lambda x, y: signed(u(x) * u(y) >> 64)
def quot(x, y): q = abs(x) // abs(y); return q if (x < 0) == (y < 0) else -q
def rem(x, y): return x - y * quot(x, y)
def eight(x): return int.from_bytes(view[x:x + 8], 'little') if x & 7 else m8[x >> 3] # a constant in a program may lie anywhere
lead = lambda x: 64 - u(x).bit_length(); trail = lambda x: 64 if not x else (u(x) & -u(x)).bit_length() - 1; ones = lambda x: bin(u(x)).count('1'); real = float
def whole(x): return 0 if x != x else 2 ** 63 - 1 if x >= 2.0 ** 63 else -2 ** 63 if x <= -2.0 ** 63 else int(x)
finite = lambda f: lambda x: x if x != x or math.isinf(x) else math.copysign(float(f(x)), x); near, floor, ceil, trunc = finite(round), finite(math.floor), finite(math.ceil), finite(math.trunc)
def sqrt(x): return math.sqrt(x) if x >= 0 else math.nan
def move(x, y, k): k &= LOW; x &= LOW; y &= LOW; view[x:x + k] = bytes(view[y:y + k])
def fill(x, y, k):
    k &= LOW; x &= LOW
    if k: view[x:x + 4 * k] = struct.pack('<I', y & LOW) * k
def quotient(x, y): # of two fractions, as IEEE 754 has it
    if y: return x / y
    return math.nan if x != x or not x else math.copysign(math.inf, x) * math.copysign(1.0, y)

# ---- every row becomes a function that takes (w, pc, fp) and gives back (n, fp)
def statement(s, deep):
    s = s.strip(); tab = '    ' * deep
    m = re.match(r'if (.*?): (.*)$', s)
    if m:
        yes, no = (m.group(2).split(' else: ') + [None])[:2] if ' else: ' in m.group(2) else (m.group(2), None); out = [f'{tab}if {expression(m.group(1))}:'] + block(yes, deep + 1); return out + ([f'{tab}else:'] + block(no, deep + 1) if no else [])
    if s in ('stop',): return [f'{tab}return None']
    if s == 'pass': return [f'{tab}pass']
    m = re.match(r'(call|trap|help)\((.*)\)$', s)
    if m: return [f'{tab}n, fp = {m.group(1)}_(pc, fp, {"d, " if m.group(1) == "call" else ""}{expression(m.group(2))})']
    m = re.match(r'(move|fill)\(', s)
    if m: return [tab + expression(s)]
    l, e = s.split(' = ', 1); e = expression(e)
    if l == 'D': return [f'{tab}keep((fp >> 3) + d, {e})']
    m = re.match(r'M([1248])\[(.*)\]$', l)
    if m: k = int(m.group(1)); return [f'{tab}m{k}[(({expression(m.group(2))}) & LOW) // {k}] = int({e}) & {(1 << 8 * k) - 1}']
    return [f'{tab}{l} = {e}']
def block(s, deep): # what stands behind the last colon belongs to it
    m = re.search(r'(?:^|; )(?=if )', s); first, rest = (s[:m.start()], s[m.end():]) if m else (s, ''); out = []
    for t in first.split(';'):
        if t.strip(): out += statement(t, deep)
    return out + (statement(rest, deep) if rest else [])
def expression(e):
    for k in (1, 2, 4, 8):
        while (i := e.find(f'M{k}[')) >= 0:
            j, deep = i + 3, 1
            while deep: deep += {'[': 1, ']': -1}.get(e[j], 0); j += 1
            e = f'{e[:i]}eight(({e[i + 3:j - 1]}) & LOW){e[j:]}' if k == 8 else f'{e[:i]}m{k}<(({e[i + 3:j - 1]}) & LOW) // {k}>{e[j:]}'
    e = e.replace('<((', '[((')
    e = re.sub(r'// ([1248])>', r'// \1]', e); e = re.sub(r'(r\([AB]\)) / (r\([AB]\))', r'quotient(\1, \2)', e)
    return re.sub(r'\b([ABD])\b', lambda m: f's8[(fp >> 3) + {m.group(1).lower()}]', e)
def keep(slot, v):
    if type(v) is float:
        if v != v: s8[slot] = 0x7FF8000000000000
        else: real8[slot] = v
    else: s8[slot] = signed(int(v))
def help_(pc, fp, x, y, z): m8[x >> 3] = u(z + right(x - fp, 3) * 2 ** 32); return y & LOW, x
def trap_(pc, fp, k): m8[0x2F80010 >> 3] = k; m8[0x2F80018 >> 3] = pc; return help_(pc, fp, 0x2F80000, m4[0x50 >> 2], pc + 4)
def call_(pc, fp, d, x, y):
    if right(fp + 8 * d, 16) == 0x2F0: return trap_(pc, fp, 3)
    m8[(fp + 8 * d) >> 3] = y + d * 2 ** 32; return x & LOW, fp + 8 * d
does = [None] * 256
for c, (name, what) in table.items():
    body = block(what, 1); joined = '\n'.join(body); head = [f'def {name}(w, pc, fp):', '    n = pc + 4']
    for v, e in (('d', 'w >> 8 & 255'), ('a', 'w >> 16 & 255'), ('b', 'w >> 24'), ('i', '(w >> 24 ^ 128) - 128'), ('j', '(w >> 16 ^ 32768) - 32768'), ('l', '(w >> 8 ^ 8388608) - 8388608')):
        if re.search(rf'\b{v}\b', joined): head.append(f'    {v} = {e}')
    scope = globals(); exec('\n'.join(head + body + ['    return n & LOW, fp & LOW']), scope); does[c] = scope[name]

# ---- every row by itself: python3 tests/later.py --rows cases.json (made by tests/rows.mjs with the reference interpreter)
if cases:
    import json, collections; wrong = collections.Counter(); seen = collections.Counter()
    for c in json.load(open(cases)):
        for a, vs in c['before']:
            for k, v in enumerate(vs): m8[a + k] = int(v, 16)
        pc, fp = c['start']; w = m4[pc >> 2]; g = does[w & 255](w, pc, fp); seen[c['name']] += 1; ok = (g is None) == (not c['on'])
        if g is not None and c['on']: ok = list(g) == [x & LOW for x in c['end']] and all(m8[a + k] == int(v, 16) for a, vs in c['after'] for k, v in enumerate(vs))
        if not ok:
            wrong[c['name']] += 1
            if wrong[c['name']] == 1: print('WRONG', c['name'], hex(w), 'to', g, 'and not', c['end'], [(hex(8 * (a + k)), hex(m8[a + k]), v) for a, vs in c['after'] for k, v in enumerate(vs) if m8[a + k] != int(v, 16)][:4])
    print(f'{len(seen)} of {len(rows)} instructions tried by themselves, {sum(seen.values())} times: {sum(wrong.values())} wrong'); raise SystemExit(1 if wrong or len(seen) != len(rows) else 0)

# ---- how it lives
def happen(kind, numbers, text=b''):
    m8[0x100 >> 3] = kind
    for k, v in enumerate(numbers): m8[(0x108 >> 3) + k] = v
    m8[0x148 >> 3] = len(text); view[0xC00000:0xC00000 + len(text)] = text
    if kind == 16:
        for k, v in enumerate(numbers): m8[(0x200 >> 3) + k] = v
    fp = 0x2A00000; m8[fp >> 3] = 0x20; pc = m4[0x40 >> 2]; steps = 0
    while True:
        w = m4[pc >> 2]; f = does[w & 255]
        if f is None: raise SystemExit(f'the page knows no instruction {w & 255:02X} (at {pc:x}, after {steps} steps)')
        g = f(w, pc, fp); steps += 1
        if g is None: return steps
        pc, fp = g
t = time.time(); steps = happen(16, [across, down, 256])
for p in places: steps += happen(32, [], p.encode())
print(f'{len(rows)} rows read; {steps} instructions in {time.time() - t:.0f} s', file=sys.stderr)
out = sys.stdout.buffer; out.write(b'P6 %d %d 255\n' % (across, down))
for y in range(down):
    row = view[0x1000000 + 16384 * y:0x1000000 + 16384 * y + 4 * across]; line = bytearray(3 * across); line[0::3] = row[0::4]; line[1::3] = row[1::4]; line[2::3] = row[2::4]; out.write(line)
