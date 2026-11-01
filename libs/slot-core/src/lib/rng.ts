/**
 * Injectable RNG — replaces the legacy `pc.math.random(...)` and bare
 * `Math.random()` calls. The presentation layer can pass `mathRandom()`
 * (non-deterministic), while tests and a future server-authoritative mode
 * can pass a seeded generator so spins are replayable.
 */

export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max] inclusive (mirrors legacy pc.math.random usage). */
  int(min: number, max: number): number;
}

/** Default non-deterministic RNG backed by Math.random. */
export function mathRandom(): Rng {
  return {
    next: () => Math.random(),
    int: (min, max) => min + Math.floor(Math.random() * (max - min + 1)),
  };
}

/**
 * Deterministic mulberry32 PRNG. Same seed -> same spin sequence,
 * which powers golden regression tests against the legacy paytable.
 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
  };
}

/** Fisher–Yates shuffle on a copy — port of legacy `SlotMachineLogic.shuffle`. */
export function shuffle<T>(input: readonly T[], rng: Rng): T[] {
  const arr = input.slice();
  for (let e = arr.length; e !== 0; ) {
    const t = Math.floor(rng.next() * e);
    e -= 1;
    const tmp = arr[e];
    arr[e] = arr[t];
    arr[t] = tmp;
  }
  return arr;
}
