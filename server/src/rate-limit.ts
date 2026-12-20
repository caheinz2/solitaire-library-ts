export type RateLimit = (key: string) => boolean;

/**
 * Allows each key `limit` calls per window; returns false past that. All keys
 * share one window, so forgetting them all when it ends keeps memory bounded.
 */
export const createRateLimit = (limit: number, windowMs: number, now: () => number): RateLimit => {
  const counts = new Map<string, number>();
  let windowEnds = now() + windowMs;
  return (key) => {
    if (now() >= windowEnds) {
      counts.clear();
      windowEnds = now() + windowMs;
    }
    const count = (counts.get(key) ?? 0) + 1;
    if (count > limit) return false;
    counts.set(key, count);
    return true;
  };
};
