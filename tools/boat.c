/* Penelope without a browser.   cc -O2 -o boat boat.c -lm
   ./boat penelope.html 1000 700 law > law.ppm        a page, as large as you like
   Needs a compiler for C, and a computer that puts the low byte first. */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef uint8_t byte; typedef uint32_t word; typedef int64_t num; typedef uint64_t raw;

/* ---- out of the file: letters into bytes (base 64), and unpacked (RFC 1951) */
static byte *in, *out; static size_t ip, op_; static word held; static int have;
static word take(int n) {
  while (have < n) { held |= (word)in[ip++] << have; have += 8; }
  word v = held & ((1u << n) - 1); held >>= n; have -= n; return v;
}
typedef struct { int count[16], sign[320]; } tree;
static void grow(tree *t, const byte *len, int n) {
  int at[16] = {0}; memset(t->count, 0, sizeof t->count);
  for (int i = 0; i < n; i++) t->count[len[i]]++;
  t->count[0] = 0; for (int l = 1; l < 15; l++) at[l + 1] = at[l] + t->count[l];
  for (int i = 0; i < n; i++) if (len[i]) t->sign[at[len[i]]++] = i;
}
static int next(const tree *t) {
  int code = 0, first = 0, at = 0;
  for (int l = 1; l < 16; l++) {
    code |= take(1); int n = t->count[l]; if (code - first < n) return t->sign[at + code - first];
    at += n; first = (first + n) << 1; code <<= 1;
  }
  exit(3);
}
static void unpack(void) {
  static const short L[] = {3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,
    131,163,195,227,258}, X[] = {0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0},
    D[] = {1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,
    4097,6145,8193,12289,16385,24577};
  for (int last = 0; !last;) {
    last = take(1); int kind = take(2); byte len[320]; tree a, b;
    if (kind == 0) {
      take(have & 7); word n = take(16); take(16);
      while (n--) out[op_++] = take(8);
      continue;
    }
    if (kind == 1) {
      for (int i = 0; i < 288; i++) len[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
      grow(&a, len, 288); memset(len, 5, 30); grow(&b, len, 30);
    } else {
      static const byte order[] = {16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15};
      int n = take(5) + 257, m = take(5) + 1, k = take(4) + 4, i = 0; memset(len, 0, 19);
      for (int j = 0; j < k; j++) len[order[j]] = take(3);
      for (grow(&a, len, 19); i < n + m;) {
        int c = next(&a), v = 0, r = 1; if (c < 16) v = c;
        else if (c == 16) v = len[i - 1], r = 3 + take(2);
        else r = c == 17 ? 3 + take(3) : 11 + take(7);
        while (r--) len[i++] = v;
      }
      grow(&a, len, n); grow(&b, len + n, m);
    }
    for (int c; (c = next(&a)) != 256;) {
      if (c < 256) { out[op_++] = c; continue; }
      int n = L[c - 257] + take(X[c - 257]), e = next(&b), far = D[e];
      if (e > 3) far += take(e / 2 - 1);
      while (n--) out[op_] = out[op_ - far], op_++;
    }
  }
}

/* ---- the machine */
static byte *M;                                             /* 2^28 bytes */
static raw get(word a) { raw v; memcpy(&v, M + a, 8); return v; }
static void put(word a, raw v) { memcpy(M + a, &v, 8); }
static word get4(word a) { word v; memcpy(&v, M + a, 4); return v; }
static raw whole(double x) {
  return x != x ? 0 : x >= 9223372036854775808.0 ? INT64_MAX
    : x <= -9223372036854775808.0 ? (raw)INT64_MIN : (raw)(num)x;
}
static void run(void) {
  word pc = get(0x40), fp = 0x2A00000; put(fp, 0x20);
  for (;;) {
    word w = get4(pc), d = w >> 8 & 255, b = w >> 24, to = pc + 4, p, n; num i = (int8_t)b;
    num *s = (num *)(M + fp), A = s[w >> 16 & 255], B = s[b], j = (int32_t)w >> 16;
    double *f = (double *)s, F = f[w >> 16 & 255], G = f[b], r = 0; int real = 0, bad = 0;
    word a = (word)A, at = a + (word)B; raw x;
    switch (w & 255) {
    case 0x00: return;
    case 0x01: s[d] = A; break;
    case 0x02: s[d] = j; break;
    case 0x03: s[d] = (int32_t)get4(pc + 4); to = pc + 8; break;
    case 0x04: s[d] = get4(pc + 4) | (raw)get4(pc + 8) << 32; to = pc + 12; break;
    case 0x05: s[d] = fp + 8 * b; break;
    case 0x10: s[d] = (raw)A + B; break;
    case 0x11: s[d] = (raw)A - B; break;
    case 0x12: s[d] = (raw)A * B; break;
    case 0x13: if (!B) bad = 2; else s[d] = B == -1 ? 0 - (raw)A : (raw)(A / B); break;
    case 0x14: if (!B) bad = 2; else s[d] = B == -1 ? 0 : A % B; break;
    case 0x15: s[d] = A & B; break;
    case 0x16: s[d] = A | B; break;
    case 0x17: s[d] = A ^ B; break;
    case 0x18: s[d] = (raw)A << (B & 63); break;
    case 0x19: s[d] = (raw)A >> (B & 63); break;
    case 0x1A: s[d] = A >> (B & 63); break;
    case 0x1B: s[d] = (unsigned __int128)(raw)A * (raw)B >> 64; break;
    case 0x1C: s[d] = A == B; break;
    case 0x1D: s[d] = A != B; break;
    case 0x1E: s[d] = A < B; break;
    case 0x1F: s[d] = A <= B; break;
    case 0x20: s[d] = (raw)A < (raw)B; break;
    case 0x28: s[d] = (raw)A + i; break;
    case 0x29: s[d] = (raw)A * i; break;
    case 0x2A: s[d] = A & i; break;
    case 0x2B: s[d] = (raw)A << (b & 63); break;
    case 0x2C: s[d] = (raw)A >> (b & 63); break;
    case 0x2D: s[d] = A >> (b & 63); break;
    case 0x2E: s[d] = A == i; break;
    case 0x2F: s[d] = A != i; break;
    case 0x30: s[d] = A < i; break;
    case 0x31: s[d] = A <= i; break;
    case 0x32: s[d] = A > i; break;
    case 0x33: s[d] = A >= i; break;
    case 0x38: s[d] = 0 - (raw)A; break;
    case 0x39: s[d] = ~A; break;
    case 0x3A: s[d] = !A; break;
    case 0x3B: for (n = 0, x = A; n < 64 && !(x >> 63); n++) x <<= 1; s[d] = n; break;
    case 0x3C: for (n = 0, x = A; n < 64 && !(x & 1); n++) x >>= 1; s[d] = n; break;
    case 0x3D: for (n = 0, x = A; x; x >>= 1) n += x & 1; s[d] = n; break;
    case 0x40: r = F + G; real = 1; break;
    case 0x41: r = F - G; real = 1; break;
    case 0x42: r = F * G; real = 1; break;
    case 0x43: r = F / G; real = 1; break;
    case 0x44: s[d] = F == G; break;
    case 0x45: s[d] = F < G; break;
    case 0x46: s[d] = F <= G; break;
    case 0x47: s[d] = F < G ? A : B; break;
    case 0x48: s[d] = F > G ? A : B; break;
    case 0x50: s[d] = A ^ (raw)1 << 63; break;
    case 0x51: s[d] = A & ~((raw)1 << 63); break;
    case 0x52: r = sqrt(F); real = 1; break;
    case 0x53: r = floor(F); real = 1; break;
    case 0x54: r = ceil(F); real = 1; break;
    case 0x55: r = trunc(F); real = 1; break;
    case 0x56: r = rint(F); real = 1; break;
    case 0x57: r = (double)A; real = 1; break;
    case 0x58: s[d] = whole(F); break;
    case 0x60: s[d] = M[a + b]; break;
    case 0x61: s[d] = M[a + 2 * b] | M[a + 2 * b + 1] << 8; break;
    case 0x62: s[d] = get4(a + 4 * b); break;
    case 0x63: s[d] = (int32_t)get4(a + 4 * b); break;
    case 0x64: s[d] = get(a + 8 * b); break;
    case 0x65: M[a + b] = s[d]; break;
    case 0x66: memcpy(M + a + 2 * b, s + d, 2); break;
    case 0x67: memcpy(M + a + 4 * b, s + d, 4); break;
    case 0x68: put(a + 8 * b, s[d]); break;
    case 0x69: s[d] = M[at]; break;
    case 0x6A: s[d] = get4(a + 4 * (word)B); break;
    case 0x6B: s[d] = get(a + 8 * (word)B); break;
    case 0x6C: M[at] = s[d]; break;
    case 0x6D: memcpy(M + (word)(a + 4 * (word)B), s + d, 4); break;
    case 0x6E: put(a + 8 * (word)B, s[d]); break;
    case 0x70: if ((raw)B >= get4(a + 4)) bad = 1; else s[d] = get(a + 8 + 8 * B); break;
    case 0x71: if ((raw)B >= get4(a + 4)) bad = 1; else put(a + 8 + 8 * B, s[d]); break;
    case 0x72: if ((raw)B >= get4(a + 4)) bad = 1; else s[d] = M[a + 8 + B]; break;
    case 0x73: if ((raw)B >= get4(a + 4)) bad = 1; else M[a + 8 + B] = s[d]; break;
    case 0x74: s[d] = get4(a + 4); break;
    case 0x75: s[d] = (raw)A >> 48 == 0x7EED ? M[a] : A; break;
    case 0x76:
      p = get(0x80); n = p + 8 * (b + 1);
      if (n <= (word)get(0x88)) {
        put(0x80, n); put(p, (w >> 16 & 255) | (raw)b << 32); s[d] = (raw)0x7EED << 48 | p;
      } else {
        p = 0x2FC0000; put(p + 16, 8 * (b + 1)); put(p, pc | (raw)((p - fp) / 8) << 32);
        fp = p; to = get(0x48);
      }
      break;
    case 0x80: to += 4 * ((int32_t)w >> 8); break;
    case 0x81: if (!s[d]) to += 4 * j; break;
    case 0x82: if (s[d]) to += 4 * j; break;
    case 0x87:
      n = w >> 16; to += 4 * n;
      if ((raw)s[d] < n) to += 4 * get4(pc + 4 + 4 * (word)s[d]);
      break;
    case 0x88: case 0x89:
      p = fp + 8 * d; if (p >> 16 == 0x2F0) { bad = 3; break; }
      if ((w & 255) == 0x88) n = get4(pc + 4), to = pc + 8; else n = get(a + 8);
      put(p, to | (raw)d << 32); fp = p; to = n; break;
    case 0x8A: x = s[0]; s[0] = A; fp -= 8 * (x >> 32); to = (word)x; break;
    case 0x8B:
      s[d] = get(0x90); s[d + 1] = fp | (raw)(word)(to + 4 * j) << 32; put(0x90, fp + 8 * d);
      break;
    case 0x8C: put(0x90, s[d]); break;
    case 0x8D: p = get(0x90); x = get(p + 8); put(0x90, get(p)); put(p, A); fp = x; to = x >> 32;
      break;
    case 0x90: if (b == 1) fprintf(stderr, "%.*s\n", (int)get4(a + 4), (char *)M + a + 8); break;
    case 0x91: if ((word)B) memmove(M + (word)s[d], M + a, (word)B); break;
    case 0x92: for (p = s[d], n = B; n; n--, p += 4) memcpy(M + p, &a, 4); break;
    default: fprintf(stderr, "no such instruction: %08x at %x\n", w, pc); exit(4);
    }
    if (real) { if (r != r) s[d] = (raw)0x7FF8 << 48; else f[d] = r; }
    if (bad) {
      p = 0x2F80000; put(p + 16, bad); put(p + 24, pc);
      put(p, (pc + 4) | (raw)((p - fp) / 8) << 32); fp = p; to = get(0x50);
    }
    pc = to;
  }
}
/* something happens: its kind, three numbers, and a text */
static void happen(int kind, num a, num b, num c, const char *text) {
  size_t n = strlen(text); put(0x100, kind); put(0x108, a); put(0x110, b); put(0x118, c);
  memcpy(M + 0xC00000, text, n); put(0x148, n);
  if (kind == 16) { put(0x200, a); put(0x208, b); put(0x210, c); }
  run();
}
int main(int argc, char **argv) {
  FILE *file = argc > 1 ? fopen(argv[1], "rb") : 0; if (!file) return 1;
  char *text = calloc(1, 1 << 26), *t = 0; M = calloc(1, (1 << 28) + 8); out = calloc(1, 1 << 28);
  if (!fread(text, 1, (1 << 26) - 1, file)) return 2;
  for (char *s = text; (s = strstr(s, "id=\"image\">")); s++) t = s;       /* the last place */
  if (!t) return 2;
  const char *abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", *q;
  in = (byte *)text; size_t o = 0; word h = 0; int k = 0;
  for (t += 11; *t && (q = strchr(abc, *t)); t++) {
    h = h << 6 | (word)(q - abc); if ((++k & 3) != 1) in[o++] = h >> (2 * (-k & 3));
  }
  unpack();
  word n = ((word *)out)[0];                /* so many pages; two words of time; which; one empty */
  for (word j = 0; j < n; j++)
    memcpy(M + ((size_t)((word *)out)[3 + j] << 12), out + 4 * (n + 4) + 4096 * (size_t)j, 4096);
  int wide = argc > 2 ? atoi(argv[2]) : 1000, high = argc > 3 ? atoi(argv[3]) : 700;
  happen(16, wide, high, 256, ""); for (int j = 4; j < argc; j++) happen(32, 0, 0, 0, argv[j]);
  printf("P6 %d %d 255\n", wide, high);
  for (int y = 0; y < high; y++)
    for (int x = 0; x < wide; x++) fwrite(M + 0x1000000 + 16384 * y + 4 * x, 1, 3, stdout);
  return 0;
}
