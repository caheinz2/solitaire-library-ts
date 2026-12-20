// Small seeded PRNG so every deal has a shareable number.
export const mulberry32 = (seed: number): (() => number) => {
  let state = seed | 0;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Random deals are numbers 1 to this. web/presolve solves every one of them.
export const MAX_RANDOM_SEED = 99999;

export const randomSeed = (): number => 1 + Math.floor(Math.random() * MAX_RANDOM_SEED);
