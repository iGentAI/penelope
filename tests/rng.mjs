// The one random generator for all tests (mulberry32: 32-bit integer arithmetic only, so nothing is lost to rounding).
// An earlier generator multiplied beyond 2^53; its low bits were almost always 0 and "random bits" were nearly all zero.
export function rng(seed) {
  let a = seed | 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  const below = n => Math.floor((next() / 4294967296) * n);
  return { next, below, r64: () => BigInt.asIntN(64, (BigInt(next()) << 32n) | BigInt(next())) };
}
// refuse to run on a generator that is visibly broken
{
  const r = rng(1),
    n = 20000;
  for (const k of [2, 3, 10, 256]) {
    const c = new Array(k).fill(0);
    for (let i = 0; i < n; i++) c[r.below(k)]++;
    const e = n / k,
      chi = c.reduce((s, x) => s + (x - e) ** 2 / e, 0);
    if (chi > k + 6 * Math.sqrt(2 * k) + 6) throw new Error(`bad generator: ${k} values, chi2 ${chi}`);
  }
}
