// The arithmetic families of the Loom: instructions that share one large circuit.
//   multiply   MUL MULI MULHU FMUL: one 64 x 64 bit multiplier          divide   DIV REM FDIV: one 128 : 64 bit divider
//   float add  FADD FSUB       compare  FEQ FLT FLE FMIN FMAX       root  FSQRT       round  FFLOOR FCEIL FTRUNC FNEAR F2I       from int  I2F
//
// IEEE double precision, rounding to even. A finite number is unpacked into an exponent (13 bits, two's complement) and a
// significand; everything computed between the operands and the result is garbage that is undone by running it backwards.
export function arithmetic(c) {
  const { u, op, imm8, A, B, R, X, Y, Z, S, NPC, NFP, cy, zero, toSlot, done, trap } = c,
    N64 = [...NPC, ...NFP]; // the next PC and FP are not needed before the end
  const V = u.bits('V', 64),
    L = u.bits('L', 64),
    H = u.bits('H', 64),
    E = u.bits('E', 13),
    E2 = u.bits('G', 13),
    U = u.bits('U', 13),
    n1 = u.bits('n', 6),
    n2 = u.bits('k', 6),
    n3 = u.bits('j', 6),
    T = u.bits('t', 32);
  // ---- small parts. "out ^= ..."; H is always clean between them
  const is0 = (b, out) => u.zero(b, out, H),
    any = (b, out) => {
      is0(b, out);
      u.gate(out);
    },
    all = (b, out) =>
      u.within(
        () => u.not(b),
        () => is0(b, out),
      ),
    or = (out, a, b) => {
      u.gate(out, a);
      u.gate(out, b);
      u.gate(out, a, b);
    },
    andNot = (out, a, b) => {
      u.gate(out, a);
      u.gate(out, a, b);
    },
    unless = (c, f) => {
      u.gate(c);
      f();
      u.gate(c);
    };
  const addK = (k, w) =>
      u.within(
        () => u.xorConst((k + 8192) % 8192, H.slice(0, 13)),
        () => u.add(H.slice(0, w.length), w, cy),
      ),
    wide = n => [...n, ...zero.slice(48 - 13 + n.length)],
    increment = (up, w) =>
      u.within(
        () => u.gate(H[0], up),
        () => u.add(H.slice(0, w.length), w, cy),
      );
  const frac = P => P.slice(0, 52),
    expo = P => P.slice(52, 63),
    mag = P => P.slice(0, 63);
  // P turned left by k places if c: two reflections, so nothing is lost
  const turn = (P, k, c) => {
    const n = P.length;
    for (const r of [n - 1, k - 1])
      for (let i = 0; i < n; i++) {
        const j = (r - i + 2 * n) % n;
        if (i < j) {
          u.gate(P[j], P[i]);
          u.gate(P[i], c, P[j]);
          u.gate(P[j], P[i]);
        }
      }
  };
  const normalize = (P, n) => {
    for (let s = 5; s >= 0; s--) {
      is0(P.slice(64 - (1 << s)), n[s]);
      turn(P, 1 << s, n[s]);
    }
  }; // left until the top bit is 1; n tells how far
  const right = (P, n) => {
      for (let s = 0; s < 6; s++) turn(P, P.length - (1 << s), n[s]);
    },
    atMost63 = (d, n, big) => {
      any(d.slice(6, 12), big);
      for (let k = 0; k < 6; k++) or(n[k], big, d[k]);
    };
  const classify = (P, inf, nan, nil, t) => {
    all(expo(P), t[0]);
    is0(frac(P), t[1]);
    is0(expo(P), t[2]);
    u.gate(inf, t[0], t[1]);
    andNot(nan, t[0], t[1]);
    u.gate(nil, t[2], t[1]);
  };
  const unpack = (P, e, w, p, t) => {
    u.xor(frac(P), w.slice(p, p + 52));
    u.xor(expo(P), e);
    is0(expo(P), t);
    u.gate(w[p + 52]);
    u.gate(w[p + 52], t);
    u.gate(e[0], t);
  }; // with its hidden bit; exponent 0 counts as 1
  const notANumber = () => u.xorConst(0xfff, R.slice(51, 63)),
    infinity = () => u.xorConst(0x7ff, expo(R));
  // R = P / 2^63 * 2^(e - 1023), P with its top bit set, `st` = something was lost below P, sign sg
  const roundPack = (sg, e, P, st) => {
    const [low, big, z1, z2, more, odd, up, ones, t, over] = T.slice(20);
    u.within(
      () => {
        is0(e, low);
        u.gate(low, e[12]);
        u.if_(low, () => {
          u.xor(e, U);
          u.not(U);
          addK(2, U);
          atMost63(U, n3, big);
          right([...L, ...P], n3);
        }); // too small for its exponent: 1 - e places to the right
        is0(L, z1);
        is0(st === undefined ? P.slice(0, 10) : [...P.slice(0, 10), st], z2);
        u.gate(more, z1, z2);
        u.gate(more);
        or(odd, P[11], more);
        u.gate(up, P[10], odd);
        all(e.slice(0, 11), ones);
        or(t, ones, e[11]);
        andNot(over, t, e[12]);
      },
      () => {
        u.if_(over, infinity, () => {
          u.xor(P.slice(11, 63), frac(R));
          unless(low, () => {
            for (let i = 0; i < 11; i++) u.gate(R[52 + i], low, e[i]);
          });
          increment(up, mag(R));
        });
        if (sg !== undefined) u.gate(R[63], sg);
      },
    );
  };
  const [iA, nA, zA, iB, nB, zB, sg, bad, inf, nil, fA, fB, fC] = T,
    tA = T.slice(13, 16),
    tB = T.slice(16, 19),
    nq = T[19];
  // products and quotients: what kind of number comes out, and the ordinary case
  const outcome = (kinds, ordinary) =>
    u.within(
      () => {
        classify(A, iA, nA, zA, tA);
        classify(B, iB, nB, zB, tB);
        u.gate(sg, A[63]);
        u.gate(sg, B[63]);
        kinds();
      },
      () =>
        u.if_(bad, notANumber, () =>
          u.if_(
            inf,
            () => {
              infinity();
              u.gate(R[63], sg);
            },
            () => u.if_(nil, () => u.gate(R[63], sg), ordinary),
          ),
        ),
    );
  const normalized = (P, e, w, n, t) => {
    unpack(P, e, w, 11, t);
    normalize(w, n);
    u.sub(wide(n), e, cy);
  };
  const signed = (P, s) =>
      u.if_(
        s,
        () => u.sub(P, R, cy),
        () => u.xor(P, R),
      ),
    magnitude = (P, w) =>
      u.if_(
        P[63],
        () => u.sub(P, w, cy),
        () => u.xor(P, w),
      );
  const less64 = (a, b, out) => u.less(a, b, cy, out),
    F = {};
  const f2 = u.bits('s', 4); // flags that live outside `outcome`
  F.multiply = [
    ['MUL', 'MULI', 'MULHU', 'FMUL'],
    () => {
      const P = [...X, ...Z];
      u.within(
        () => {
          u.if_(
            op[6],
            () => {
              normalized(A, E, V, n1, f2[0]);
              normalized(B, E2, Y, n2, f2[1]);
            },
            () => {
              u.xor(A, V);
              u.if_(
                op[5],
                () => u.xor(imm8, Y),
                () => u.xor(B, Y),
              );
            },
          );
          for (let i = 0; i < 64; i++) u.if_(Y[i], () => u.add(V, P.slice(i, i + 64), cy, P[i + 64]));
        },
        () =>
          u.if_(
            op[6],
            () =>
              outcome(
                () => {
                  u.gate(fA, iA, zB);
                  u.gate(fB, iB, zA);
                  any([nA, nB, fA, fB], bad);
                  or(inf, iA, iB);
                  or(nil, zA, zB);
                },
                () =>
                  u.within(
                    () => {
                      u.gate(nq, Z[63]);
                      u.gate(nq);
                      turn(P, 1, nq);
                      any(X, fC);
                      u.add(E2, E, cy);
                      addK(-1022, E);
                      u.sub(wide([nq]), E, cy);
                    },
                    () => roundPack(sg, E, Z, fC),
                  ),
              ),
            () =>
              u.if_(
                op[5],
                () => u.xor(X, R),
                () =>
                  u.if_(
                    op[0],
                    () => u.xor(Z, R),
                    () => u.xor(X, R),
                  ),
              ),
          ),
      );
      toSlot();
      done();
    },
  ];
  F.divide = [
    ['DIV', 'REM', 'FDIV'],
    () => {
      const Q = N64,
        C = [...X, ...Z],
        o = zero[0],
        top = [zero[20], ...Z.slice(0, 63)],
        [dz, z] = [f2[2], f2[3]];
      u.within(
        () => {
          is0(B, z);
          andNot(dz, z, op[6]);
        },
        () => {
          u.within(
            () => {
              u.if_(
                op[6],
                () => {
                  normalized(A, E, top, n1, f2[0]);
                  normalized(B, E2, Y, n2, f2[1]);
                },
                () => {
                  magnitude(A, X);
                  magnitude(B, Y);
                },
              );
              u.xor(Y, S);
              u.not(S);
              u.gate(o); // S with a leading 1 is -Y - 1
              // C holds the remainder so far above the digits not yet used
              for (let i = 63; i >= 0; i--) {
                const w = C.slice(i, i + 65);
                u.gate(cy);
                u.add([...S, o], w, cy);
                u.gate(cy);
                u.gate(Q[i]);
                u.gate(Q[i], w[64]);
                u.if_(
                  Q[i],
                  () => {},
                  () => {
                    u.gate(o);
                    u.add([...Y, o], w, cy);
                    u.gate(o);
                  },
                );
              }
              u.gate(o);
            },
            () =>
              u.if_(
                op[6],
                () =>
                  outcome(
                    () => {
                      u.gate(fA, iA, iB);
                      u.gate(fB, zA, zB);
                      any([nA, nB, fA, fB], bad);
                      or(inf, iA, zB);
                      or(nil, zA, iB);
                    },
                    () =>
                      u.within(
                        () => {
                          u.gate(nq, Q[63]);
                          u.gate(nq);
                          turn(Q, 1, nq);
                          any(X, fC);
                          u.sub(E2, E, cy);
                          addK(1023, E);
                          u.sub(wide([nq]), E, cy);
                        },
                        () => roundPack(sg, E, Q, fC),
                      ),
                  ),
                () =>
                  u.if_(
                    dz,
                    () => {},
                    () =>
                      u.if_(
                        op[2],
                        () => signed(X, A[63]),
                        () =>
                          u.within(
                            () => {
                              u.gate(sg, A[63]);
                              u.gate(sg, B[63]);
                            },
                            () => signed(Q, sg),
                          ),
                      ),
                  ),
              ),
          );
          u.if_(
            dz,
            () => trap(2),
            () => {
              toSlot();
              done();
            },
          );
        },
      );
    },
  ];
  F['float add'] = [
    ['FADD', 'FSUB'],
    () => {
      const [sB, diff, sp, clash, t0, t1, sw, sL, big, lost, low, none] = [
          fA,
          fB,
          fC,
          T[19],
          ...f2,
          ...T.slice(9, 10),
          inf,
          bad,
          sg,
        ],
        small = [low, ...Z.slice(1)],
        D = NPC.slice(0, 13);
      u.within(
        () => {
          u.gate(sB, B[63]);
          u.gate(sB, op[0]);
          u.gate(diff, A[63]);
          u.gate(diff, sB);
          classify(A, iA, nA, zA, tA);
          classify(B, iB, nB, zB, tB);
          any([iA, nA, iB, nB], sp);
        },
        () =>
          u.if_(
            sp,
            () =>
              u.within(
                () => {
                  u.gate(t0, iA, iB);
                  u.gate(clash, t0, diff);
                  any([nA, nB, clash], t1);
                },
                () =>
                  u.if_(t1, notANumber, () => {
                    infinity();
                    u.gate(R[63], iA, A[63]);
                    u.gate(R[63], sB);
                    u.gate(R[63], iA, sB);
                  }),
              ),
            () =>
              u.within(
                () => {
                  less64(mag(A), mag(B), sw);
                  for (let i = 0; i < 63; i++) {
                    u.gate(X[i], A[i]);
                    u.gate(X[i], sw, A[i]);
                    u.gate(X[i], sw, B[i]);
                    u.gate(Y[i], B[i]);
                    u.gate(Y[i], sw, B[i]);
                    u.gate(Y[i], sw, A[i]);
                  }
                  u.gate(sL, A[63]);
                  u.gate(sL, sw, A[63]);
                  u.gate(sL, sw, sB); // X is the larger
                  unpack(X, E, V, 10, t0);
                  unpack(Y, E2, Z, 10, t1);
                  u.xor(E, D);
                  u.sub(E2, D, cy);
                  atMost63(D, n1, big);
                  right([...S, ...Z], n1);
                  any(S, lost);
                  or(low, lost, Z[0]); // the smaller moves right by the difference of the exponents
                  u.if_(
                    diff,
                    () => u.sub(small, V, cy),
                    () => u.add(small, V, cy),
                  );
                  is0(V, none);
                },
                () =>
                  u.if_(
                    none,
                    () => u.gate(R[63], A[63], sB),
                    () =>
                      u.within(
                        () => {
                          normalize(V, n2);
                          addK(1, E);
                          u.sub(wide(n2), E, cy);
                        },
                        () => roundPack(sL, E, V),
                      ),
                  ),
              ),
          ),
      );
      toSlot();
      done();
    },
  ];
  F['float compare'] = [
    ['FEQ', 'FLT', 'FLE', 'FMIN', 'FMAX'],
    () => {
      const [un, both, lm, em, ds, lt0, eq0, lt, eq, gt, p, q] = [sg, bad, inf, nil, fA, fB, fC, T[19], ...f2];
      const pick = s => {
        for (let i = 0; i < 64; i++) {
          u.gate(R[i], B[i]);
          u.gate(R[i], s, B[i]);
          u.gate(R[i], s, A[i]);
        }
      };
      u.within(
        () => {
          classify(A, iA, nA, zA, tA);
          classify(B, iB, nB, zB, tB);
          or(un, nA, nB);
          u.gate(both, zA, zB);
          less64(mag(A), mag(B), lm);
          u.xor(mag(A), X);
          u.xor(mag(B), X);
          is0(mag(X), em);
          u.gate(ds, A[63]);
          u.gate(ds, B[63]);
          u.gate(lt0, ds, A[63]);
          unless(ds, () => {
            u.gate(lt0, ds, lm);
            u.gate(lt0, ds, A[63]);
            u.gate(p, ds, A[63]);
            u.gate(lt0, p, em);
          }); // signs differ: the negative one; else by size, the other way round if negative
          unless(ds, () => u.gate(eq0, ds, em));
          u.gate(eq0, both);
          u.gate(eq0, both, eq0 === both ? em : V[0]);
          unless(ds, () => {
            u.gate(V[1], ds, em);
          });
          u.gate(eq0, both, V[1]); // (equal size and sign) or both zero
          or(V[2], un, both);
          andNot(lt, lt0, V[2]);
          andNot(eq, eq0, un);
          u.gate(gt);
          u.gate(gt, un);
          u.gate(gt, lt);
          u.gate(gt, eq);
        },
        () =>
          u.if_(
            op[3],
            () => pick(gt),
            () =>
              u.if_(
                op[1],
                () =>
                  u.if_(
                    op[0],
                    () => pick(lt),
                    () => {
                      u.gate(R[0], lt);
                      u.gate(R[0], eq);
                    },
                  ),
                () =>
                  u.if_(
                    op[0],
                    () => u.gate(R[0], lt),
                    () => u.gate(R[0], eq),
                  ),
              ),
          ),
      );
      toSlot();
      done();
    },
  ];
  F.root = [
    ['FSQRT'],
    () => {
      const Q = N64.slice(0, 55),
        C = [...X, ...Z],
        o = zero[0];
      u.within(
        () => {
          classify(A, iA, nA, zA, tA);
          andNot(fA, A[63], zA);
          or(bad, nA, fA);
          normalized(A, E, V, n1, f2[0]);
          addK(1023, E);
          for (let i = 11; i < 64; i++) {
            u.gate(C[46 + i], E[0], V[i]);
            u.gate(C[45 + i], V[i]);
            u.gate(C[45 + i], E[0], V[i]);
          }
          u.gate(o);
          for (let j = 0; j < 55; j++) {
            const at = 2 * (54 - j),
              w = C.slice(at, at + j + 3),
              t = [o, zero[1], ...Q.slice(55 - j), zero[2]];
            u.sub(t, w, cy);
            u.gate(Q[54 - j]);
            u.gate(Q[54 - j], w[j + 2]);
            u.if_(
              Q[54 - j],
              () => {},
              () => u.add(t, w, cy),
            );
          }
          any(C.slice(0, 57), fC);
        },
        () =>
          u.if_(bad, notANumber, () =>
            u.if_(iA, infinity, () =>
              u.if_(
                zA,
                () => u.gate(R[63], A[63]),
                () => roundPack(undefined, [...E.slice(1), E[12]], [...zero.slice(10, 19), ...Q], fC),
              ),
            ),
          ),
      );
      toSlot();
      done();
    },
  ];
  F.round = [
    ['FFLOOR', 'FCEIL', 'FTRUNC', 'FNEAR', 'F2I'],
    () => {
      const [big, whole, half, rest, some, up, none] = [bad, inf, nil, fA, fB, fC, sg],
        over = U[12],
        D = NPC.slice(0, 13),
        E3 = NFP.slice(0, 13);
      u.within(
        () => {
          classify(A, iA, nA, zA, tA);
          unpack(A, E, Z, 10, f2[0]);
          u.xor(E, U);
          u.not(U);
          addK(1086, U);
          u.if_(
            over,
            () => {},
            () => {
              atMost63(U, n1, big);
              right([...L, ...Z], n1);
            },
          );
          u.xor(E, D);
          addK(-1075, D);
          u.gate(whole, D[12]);
          u.gate(whole);
        },
        () =>
          u.if_(
            op[3],
            () =>
              u.if_(
                nA,
                () => {},
                () =>
                  u.if_(
                    over,
                    () => {
                      u.gate(R[63], A[63]);
                      unless(A[63], () => {
                        for (let i = 0; i < 63; i++) u.gate(R[i], A[63]);
                      });
                    },
                    () => signed(Z, A[63]),
                  ),
              ),
            () =>
              u.if_(
                whole,
                () => u.if_(nA, notANumber, () => u.xor(A, R)),
                () =>
                  u.within(
                    () => {
                      andNot(half, L[63], big);
                      any(mag(L), f2[1]);
                      u.gate(f2[2], big, L[63]);
                      or(rest, f2[1], f2[2]);
                      or(some, half, rest);
                      u.if_(
                        op[2],
                        () =>
                          u.if_(
                            op[1],
                            () => {
                              or(f2[3], rest, Z[0]);
                              u.gate(up, half, f2[3]);
                            },
                            () =>
                              u.if_(
                                op[0],
                                () => {},
                                () => andNot(up, some, A[63]),
                              ),
                          ),
                        () => u.gate(up, some, A[63]),
                      );
                      increment(up, Z.slice(0, 63));
                      is0(Z, none);
                    },
                    () =>
                      u.if_(
                        none,
                        () => u.gate(R[63], A[63]),
                        () =>
                          u.within(
                            () => {
                              normalize(Z, n2);
                              u.xorConst(1086, E3);
                              u.sub(wide(n2), E3, cy);
                            },
                            () => {
                              u.xor(Z.slice(11, 63), frac(R));
                              u.xor(E3.slice(0, 11), expo(R));
                              u.gate(R[63], A[63]);
                            },
                          ),
                      ),
                  ),
              ),
          ),
      );
      toSlot();
      done();
    },
  ];
  F['from int'] = [
    ['I2F'],
    () => {
      u.within(
        () => {
          magnitude(A, V);
          is0(A, nil);
          normalize(V, n1);
          u.xorConst(1086, E);
          u.sub(wide(n1), E, cy);
        },
        () =>
          u.if_(
            nil,
            () => {},
            () => roundPack(A[63], E, V),
          ),
      );
      toSlot();
      done();
    },
  ];
  // flag ^= the opcode is one of `codes`
  const matches = (codes, flag) => {
    for (const k of codes)
      u.within(
        () => {
          for (let b = 0; b < 8; b++) if (!((k >> b) & 1)) u.gate(op[b]);
          u.gate(H[0], op[0], op[1]);
          for (let b = 2; b < 8; b++) u.gate(H[b - 1], H[b - 2], op[b]);
        },
        () => u.gate(flag, H[6]),
      );
  };
  return { families: F, matches, flags: u.bits('family', Object.keys(F).length) };
}
