/// <reference types="node" />
import { readFileSync } from "node:fs";

import { layoutOf } from "../../src/search/cards.ts";
import { DealSearch } from "../../src/search/deal-search.ts";
import { rulesFingerprint } from "../../presolve/fingerprint.ts";
import { PRESOLVED_FILE, decodePresolved } from "../../src/presolved";
import { dealGame } from "../../src/recording-game";
import { MAX_RANDOM_SEED } from "../../src/rng";

// The answers the app ships.
const deals = decodePresolved(
  readFileSync(new URL(`../../public/${PRESOLVED_FILE}`, import.meta.url)),
)!;

// Spread over the whole range.
const sample = (count: number): number[] =>
  Array.from({ length: count }, (_, index) => 1 + ((index * 7919 + 47917) % MAX_RANDOM_SEED));

describe("winnable-deals.bin", () => {
  it("was worked out under the current shuffle, deal and rules", () => {
    // If this fails, the stored answers are about other deals. Delete
    // web/presolve/progress.log and run `npm run presolve` in web/.
    expect(deals.fingerprint).toBe(rulesFingerprint());
  });

  it("covers every random deal, at a plausible win rate", () => {
    expect(deals.count).toBe(MAX_RANDOM_SEED);
    const counts = { winnable: 0, unwinnable: 0, unknown: 0 };
    for (let seed = 1; seed <= deals.count; seed += 1) counts[deals.verdictFor(seed)!] += 1;
    // About 82% of draw-3 deals can be won when every card is known (Blake
    // and Gent, "The Winnability of Klondike Solitaire and Many Other
    // Patience Games").
    expect(counts.winnable / deals.count).toBeLessThan(0.825);
    expect((counts.winnable + counts.unknown) / deals.count).toBeGreaterThan(0.815);
    expect(counts.unknown / deals.count).toBeLessThan(0.05);
  });

  it("agrees with the live solver", () => {
    expect(deals.verdictFor(47918)).toBe("unwinnable");
    let settled = 0;
    for (const seed of sample(40)) {
      const live = dealGame(seed).solve({ maxNodes: 4_000 });
      if (live === "unknown") continue;
      expect({ seed, stored: deals.verdictFor(seed) }).toEqual({ seed, stored: live });
      settled += 1;
    }
    expect(settled).toBeGreaterThan(15);
  });

  it("agrees with a fresh pre-solve search", () => {
    const search = new DealSearch(15);
    let settled = 0;
    for (const seed of sample(300)) {
      const found = search.solve(layoutOf(dealGame(seed)), { maxNodes: 20_000 });
      if (found === "unknown") continue;
      expect({ seed, stored: deals.verdictFor(seed) }).toEqual({ seed, stored: found });
      settled += 1;
    }
    expect(settled).toBeGreaterThan(150);
  });
});
